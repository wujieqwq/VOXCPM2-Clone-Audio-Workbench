from __future__ import annotations

import asyncio
import logging
import os
import sys
from contextlib import asynccontextmanager
from typing import Any, Dict, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from backend.config import AppConfig
from backend.engine.audio_store import AudioStore
from backend.engine.model_manager import ModelManager
from backend.engine.task_scheduler import NodeData, NodeType, TaskScheduler
from backend.gpu_detect import check_gpu_on_startup
from backend.services.model_library import ModelLibrary
from backend.services.workspace_service import WorkspaceService

logger = logging.getLogger(__name__)


def create_app(config: Optional[AppConfig] = None) -> FastAPI:
    if config is None:
        config = AppConfig.load("config.yaml")

    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    if "HF_HUB_OFFLINE" in os.environ:
        del os.environ["HF_HUB_OFFLINE"]

    import backend.models.voxcpm2  # noqa: F401 - trigger registration

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        logger.info("Starting Voice Studio ...")
        gpu_warning = check_gpu_on_startup()
        if gpu_warning:
            logger.warning("GPU check: %s", gpu_warning)

        model_manager = ModelManager(
            cache_size=config.models.cache_size,
            vram_buffer_gb=config.models.vram_buffer_gb,
        )
        model_library = ModelLibrary(config.models.models_dir)
        model_library.ensure_dir()

        default_model = config.models.default
        model_cls = __import__("backend.models.registry", fromlist=["get_model_class"]).get_model_class(default_model)
        if model_cls:
            model_config = {}
            active_path = config.resolve_active_model_path()
            if active_path:
                model_config["model_path"] = active_path
                logger.info(
                    "Active model version: %s -> %s",
                    config.models.active_model or "(legacy model_path)",
                    active_path,
                )
            else:
                logger.warning(
                    "No valid model found. Put model folders into %s and select one in settings.",
                    model_library.models_dir,
                )
            model_manager.register_model_config(default_model, model_config)

        audio_store = AudioStore(config.paths.audio_dir)
        workspace_service = WorkspaceService(config.paths.workspaces_dir)
        scheduler = TaskScheduler()

        step_executor = _make_step_executor(model_manager, audio_store)
        scheduler.set_step_executor(step_executor)
        scheduler.start()

        app.state.model_manager = model_manager
        app.state.model_library = model_library
        app.state.audio_store = audio_store
        app.state.workspace_service = workspace_service
        app.state.scheduler = scheduler
        app.state.config = config

        from backend.api.audio import set_audio_store
        set_audio_store(audio_store)

        yield

        logger.info("Shutting down Voice Studio ...")
        scheduler.stop()
        model_manager.shutdown()

    app = FastAPI(
        title="Voice Studio",
        description="Node-based local voice cloning workstation",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
    )

    from starlette.responses import HTMLResponse
    from starlette.staticfiles import StaticFiles

    # 静态资源目录：开发态在 backend/static，PyInstaller 冻结态在 sys._MEIPASS/backend/static
    _static_candidates = [
        os.path.join(os.path.dirname(__file__), "static"),
        os.path.join(getattr(sys, "_MEIPASS", ""), "backend", "static"),
    ]
    _static_dir = next((p for p in _static_candidates if os.path.isdir(p)), None)
    if _static_dir:
        app.mount("/static", StaticFiles(directory=_static_dir), name="static")
    else:
        logger.warning("static 目录未找到，/docs 页面不可用（不影响主功能）")

    @app.get("/docs", include_in_schema=False)
    async def custom_swagger_ui():
        return HTMLResponse(content="""
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Voice Studio API</title>
<link rel="stylesheet" type="text/css" href="/static/swagger-ui.css">
</head>
<body>
<div id="swagger-ui"></div>
<script src="/static/swagger-ui-bundle.js"></script>
<script src="/static/swagger-ui-standalone-preset.js"></script>
<script>
SwaggerUIBundle({
    url: '/openapi.json',
    dom_id: '#swagger-ui',
    presets: [
        SwaggerUIBundle.presets.apis,
        SwaggerUIStandalonePreset
    ],
    layout: "StandaloneLayout"
})
</script>
</body>
</html>
""")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    from backend.api.audio import router as audio_router
    from backend.api.models import router as models_router
    from backend.api.system import router as system_router
    from backend.api.tasks import router as tasks_router
    from backend.api.templates import router as templates_router
    from backend.api.workspaces import router as workspaces_router

    app.include_router(tasks_router)
    app.include_router(audio_router)
    app.include_router(workspaces_router)
    app.include_router(models_router)
    app.include_router(templates_router)
    app.include_router(system_router)

    # 打包后由 Electron 加载本后端地址；同端口提供前端，/api 免 CORS。
    # 开发态 dist 在仓库根；PyInstaller 冻结态 dist 在 sys._MEIPASS/dist（由 spec 收集）。
    _frontend_candidates = [
        os.path.join(os.path.dirname(os.path.dirname(__file__)), "dist"),
        os.path.join(getattr(sys, "_MEIPASS", ""), "dist"),
    ]
    frontend_dist = next((p for p in _frontend_candidates if os.path.isdir(p)), None)
    if frontend_dist:
        app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")
        logger.info("Serving frontend from %s", frontend_dist)
    else:
        logger.warning("dist 未找到，仅提供 API 服务（前端需另行加载）")

    return app


def _make_step_executor(model_manager: ModelManager, audio_store: AudioStore):
    # 变速结果缓存:键为 (上游音频内容指纹, speed),值为变速后的 audio_id。
    # 进程内生命周期,后端重启后清空(首次重跑 TTS 自动重建)。
    speed_cache: Dict[tuple, str] = {}

    def _fingerprint(*parts) -> str:
        """对任意输入片段算 sha1,作为上游音频的内容指纹。"""
        import hashlib

        h = hashlib.sha1()
        for p in parts:
            h.update(str(p).encode("utf-8", errors="ignore"))
            h.update(b"\x1f")  # 分隔符,避免 "ab"+"c" 与 "a"+"bc" 撞指纹
        return h.hexdigest()

    def execute_step(node: NodeData, dep_results: Dict[str, Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        node_type = node.type
        data = node.data
        logger.info("execute_step: node=%s type=%s data_keys=%s dep_ids=%s", node.id, node_type, list(data.keys()), list(dep_results.keys()))

        if node_type == NodeType.REFERENCE_AUDIO:
            audio_path = data.get("audio_path") or data.get("audioPath")
            audio_b64 = data.get("audio_base64") or data.get("audioBase64")
            logger.info("REF_AUDIO node=%s: data_keys=%s audio_path=%s audio_b64_type=%s audio_b64_len=%s", 
                        node.id, list(data.keys()), audio_path, type(audio_b64).__name__, 
                        len(audio_b64) if audio_b64 else "N/A")
            if not audio_path and audio_b64:
                import base64 as b64
                import tempfile

                audio_bytes = b64.b64decode(audio_b64)
                tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
                tmp.write(audio_bytes)
                tmp.close()
                audio_path = tmp.name
            return {"audio_path": audio_path}

        if node_type == NodeType.VOICE_STYLE:
            style = data.get("style", "")
            return {"style": style}

        if node_type == NodeType.PROMPT:
            text = data.get("text", "")
            return {"text": text}

        if node_type == NodeType.ARTIFACT:
            input_audio_id = None
            source_fingerprint = None
            sample_rate = None
            for dep_id, dep_result in dep_results.items():
                if dep_result and "audio_id" in dep_result:
                    input_audio_id = dep_result["audio_id"]
                    source_fingerprint = dep_result.get("source_fingerprint")
                    sample_rate = dep_result.get("sample_rate")
            if not input_audio_id:
                return {"audio_id": None}

            # speed 默认 1.0 = 原速,短路转发,不落盘不读盘
            raw_speed = data.get("speed")
            try:
                speed = float(raw_speed) if raw_speed is not None else 1.0
            except (TypeError, ValueError):
                speed = 1.0
            if abs(speed - 1.0) < 1e-3:
                logger.info("ARTIFACT speed=1.0, forwarding source audio_id=%s", input_audio_id)
                return {"audio_id": input_audio_id, "sample_rate": sample_rate}

            # 命中缓存:同一上游音频 + 同一 speed 直接复用变速结果
            if source_fingerprint:
                cache_key = (source_fingerprint, round(speed, 3))
                cached = speed_cache.get(cache_key)
                if cached and audio_store.get_path(cached):
                    logger.info("ARTIFACT speed=%.2f cache hit -> audio_id=%s", speed, cached)
                    return {"audio_id": cached, "sample_rate": sample_rate}

            # 未命中:读出原 wav,librosa 变速不变调,存新 audio_id
            loaded = audio_store.load(input_audio_id)
            if not loaded:
                logger.warning("ARTIFACT source audio missing, forwarding as-is: %s", input_audio_id)
                return {"audio_id": input_audio_id, "sample_rate": sample_rate}
            wav, sr = loaded
            try:
                import librosa

                stretched = librosa.effects.time_stretch(wav, rate=speed)
            except Exception as e:
                logger.error("ARTIFACT time_stretch failed (speed=%.2f): %s", speed, e)
                return {"audio_id": input_audio_id, "sample_rate": sample_rate}

            new_audio_id = audio_store.save(stretched, sr)
            if source_fingerprint:
                speed_cache[(source_fingerprint, round(speed, 3))] = new_audio_id
            logger.info(
                "ARTIFACT speed=%.2f applied: %s -> %s (len %d -> %d)",
                speed, input_audio_id, new_audio_id, len(wav), len(stretched),
            )
            return {"audio_id": new_audio_id, "sample_rate": sr}

        model_id = data.get("model_id") or data.get("modelId") or "voxcpm2"
        model = model_manager.get_model(model_id)
        text = ""
        style = ""
        reference_audio = None

        for dep_id, dep_result in dep_results.items():
            if not dep_result:
                continue
            if "text" in dep_result:
                text = dep_result["text"]
            if "style" in dep_result:
                style = dep_result["style"]
            if "audio_path" in dep_result:
                reference_audio = dep_result["audio_path"]

        if not text:
            text = data.get("text") or data.get("content") or ""

        cfg_value = data.get("cfg_value") or data.get("cfgValue") or 2.0
        inference_timesteps = data.get("inference_timesteps") or data.get("inferenceTimesteps") or 10

        if node_type == NodeType.VOICE_CLONE:
            if not reference_audio:
                raise ValueError("Voice clone requires a reference audio input")
            result = model.clone(
                text=text,
                reference_audio=reference_audio,
                style=style,
                cfg_value=cfg_value,
                inference_timesteps=inference_timesteps,
            )
        elif node_type == NodeType.VOICE_DESIGN:
            description = data.get("description", style)
            result = model.voice_design(
                text=text,
                description=description,
                cfg_value=cfg_value,
                inference_timesteps=inference_timesteps,
            )
        elif node_type == NodeType.ULTIMATE_CLONE:
            transcript = data.get("transcript", "")
            if not reference_audio:
                raise ValueError("Ultimate clone requires a reference audio input")
            if not transcript:
                raise ValueError("Ultimate clone requires a transcript")
            result = model.ultimate_clone(
                text=text,
                reference_audio=reference_audio,
                transcript=transcript,
                cfg_value=cfg_value,
                inference_timesteps=inference_timesteps,
            )
        else:
            raise ValueError(f"Unhandled node type: {node_type}")

        audio_id = audio_store.save(result.wav, result.sample_rate)
        # 算内容指纹,供下游 artifact 变速缓存判断"上游是否变化"。
        # 包含所有会影响输出音频内容的输入;任一变化 -> 指纹变 -> 缓存自动失效。
        fp_parts = [
            model_id, text, style, reference_audio,
            cfg_value, inference_timesteps, node_type.value,
        ]
        if node_type == NodeType.VOICE_DESIGN:
            fp_parts.append(data.get("description", style))
        elif node_type == NodeType.ULTIMATE_CLONE:
            fp_parts.append(data.get("transcript", ""))
        source_fingerprint = _fingerprint(*fp_parts)
        return {
            "audio_id": audio_id,
            "sample_rate": result.sample_rate,
            "source_fingerprint": source_fingerprint,
        }

    return execute_step


def cli_entry():
    import argparse

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )

    parser = argparse.ArgumentParser(description="Voice Studio")
    parser.add_argument("--config", default="config.yaml", help="Config file path")
    parser.add_argument("--host", default=None, help="Override host")
    parser.add_argument("--port", type=int, default=None, help="Override port")
    parser.add_argument("--dev", action="store_true", help="Development mode")
    args = parser.parse_args()

    config = AppConfig.load(args.config)

    host = args.host or config.server.host
    port = args.port or config.server.port

    import uvicorn

    if args.dev:
        uvicorn.run(
            "backend.main:create_app",
            host=host,
            port=port,
            reload=True,
            factory=True,
            reload_dirs=["backend"],
        )
    else:
        app = create_app(config)
        uvicorn.run(app, host=host, port=port)


if __name__ == "__main__":
    cli_entry()
