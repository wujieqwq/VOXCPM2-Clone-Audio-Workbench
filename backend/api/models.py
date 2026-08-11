from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from starlette.requests import Request

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/models", tags=["models"])


class SwitchRequest(BaseModel):
    version: str


@router.get("")
async def list_models(request: Request):
    manager = request.app.state.model_manager
    return manager.list_models()


@router.get("/available")
async def list_available_versions(request: Request):
    """扫描外置模型库,返回所有模型版本目录(含无效目录及原因)。"""
    library = request.app.state.model_library
    config = request.app.state.config
    versions = library.scan()
    return {
        "models_dir": library.models_dir,
        "active": config.models.active_model,
        "versions": versions,
    }


@router.post("/switch")
async def switch_model_version(payload: SwitchRequest, request: Request):
    """切换激活的模型版本:卸载旧实例 -> 指向新目录 -> 持久化到 config.yaml。

    新模型按需懒加载(下次生成任务时加载),避免切换动作本身卡住请求。
    """
    library = request.app.state.model_library
    config = request.app.state.config
    manager = request.app.state.model_manager

    version = payload.version.strip()
    info = library.validate(version)
    if info is None:
        raise HTTPException(404, f"模型版本不存在: {version}")
    if not info["valid"]:
        raise HTTPException(400, f"模型版本无效({info['reason']}): {version}")

    if version == config.models.active_model:
        return {"ok": True, "active": version, "changed": False}

    default_model = config.models.default
    # 1. 卸载当前已加载实例,释放显存
    manager.unload_model(default_model)
    # 2. 注册新路径(下次 get_model 时按新路径实例化并加载)
    manager.register_model_config(default_model, {"model_path": info["path"]})
    # 3. 写回 config.yaml,重启后保持选择
    try:
        config.persist_active_model(version)
    except Exception as e:
        logger.error("Failed to persist active_model: %s", e)
        raise HTTPException(500, f"配置写入失败: {e}")

    logger.info("Switched model version -> %s (%s)", version, info["path"])
    return {"ok": True, "active": version, "changed": True}


@router.get("/{model_id}/status")
async def model_status(model_id: str, request: Request):
    manager = request.app.state.model_manager
    models = manager.list_models()
    for m in models:
        if m["model_id"] == model_id:
            return m
    raise HTTPException(404, f"Model not found: {model_id}")


@router.get("/{model_id}/capabilities")
async def model_capabilities(model_id: str, request: Request):
    manager = request.app.state.model_manager
    try:
        model = manager.get_model(model_id)
        return model.info()
    except ValueError as e:
        raise HTTPException(404, str(e))
