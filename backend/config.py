from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import yaml


@dataclass
class ServerConfig:
    host: str = "127.0.0.1"
    port: int = 8808


@dataclass
class ModelsConfig:
    default: str = "voxcpm2"
    cache_size: int = 1
    vram_buffer_gb: float = 1.0
    # 旧版单模型路径(向后兼容,作为 models_dir/active_model 缺失时的回退)
    model_path: str = ""
    # 模型库根目录:每个子目录 = 一个可切换的模型版本
    models_dir: str = "models"
    # 当前激活的模型版本(models_dir 下的子目录名)
    active_model: str = ""


@dataclass
class PathsConfig:
    data_dir: str = "data"
    audio_dir: str = "data/audio"
    workspaces_dir: str = "data/workspaces"


@dataclass
class LLMConfig:
    enabled: bool = False
    provider: str = "ollama"
    base_url: str = "http://localhost:11434"
    model: str = "qwen2.5:7b"


@dataclass
class AppConfig:
    server: ServerConfig = field(default_factory=ServerConfig)
    models: ModelsConfig = field(default_factory=ModelsConfig)
    paths: PathsConfig = field(default_factory=PathsConfig)
    llm: LLMConfig = field(default_factory=LLMConfig)
    # 配置文件绝对路径,用于运行时持久化(如切换模型后写回 active_model)
    config_path: str = ""

    @classmethod
    def load(cls, path: Optional[str] = None) -> AppConfig:
        cfg = cls()
        if path and os.path.isfile(path):
            with open(path, "r", encoding="utf-8") as f:
                raw = yaml.safe_load(f) or {}
            if "server" in raw:
                cfg.server = ServerConfig(**raw["server"])
            if "models" in raw:
                cfg.models = ModelsConfig(**raw["models"])
            if "paths" in raw:
                cfg.paths = PathsConfig(**raw["paths"])
            if "llm" in raw:
                cfg.llm = LLMConfig(**raw["llm"])
            cfg.config_path = str(Path(path).resolve())
        base = Path(path).resolve().parent if path else Path.cwd()
        cfg.paths.data_dir = str(base / cfg.paths.data_dir)
        cfg.paths.audio_dir = str(base / cfg.paths.audio_dir)
        cfg.paths.workspaces_dir = str(base / cfg.paths.workspaces_dir)
        if cfg.models.model_path and not Path(cfg.models.model_path).is_absolute():
            cfg.models.model_path = str(base / cfg.models.model_path)
        if cfg.models.models_dir and not Path(cfg.models.models_dir).is_absolute():
            cfg.models.models_dir = str(base / cfg.models.models_dir)
        return cfg

    def resolve_active_model_path(self) -> Optional[str]:
        """解析当前应加载的模型权重目录。

        优先级:
        1. models_dir/active_model 存在 -> 用它
        2. 旧版 model_path 存在 -> 回退兼容
        3. 都没有 -> None(由调用方决定报错或提示)
        """
        if self.models.active_model:
            candidate = Path(self.models.models_dir) / self.models.active_model
            if candidate.is_dir():
                return str(candidate)
        if self.models.model_path and Path(self.models.model_path).is_dir():
            return self.models.model_path
        return None

    def persist_active_model(self, active_model: str) -> None:
        """把 active_model 写回 config.yaml(保持其它字段不动)。"""
        if not self.config_path or not os.path.isfile(self.config_path):
            return
        with open(self.config_path, "r", encoding="utf-8") as f:
            raw = yaml.safe_load(f) or {}
        models_raw = raw.setdefault("models", {})
        models_raw["active_model"] = active_model
        # models_dir 若 yaml 里还没有,写入相对目录名,保持可移植
        if "models_dir" not in models_raw:
            models_raw["models_dir"] = "models"
        with open(self.config_path, "w", encoding="utf-8") as f:
            yaml.safe_dump(raw, f, allow_unicode=True, sort_keys=False)
        self.models.active_model = active_model
