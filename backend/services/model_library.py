from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import List, Optional, TypedDict

logger = logging.getLogger(__name__)

# 权重文件扩展名:目录里至少要有一个才算有效模型
WEIGHT_EXTENSIONS = {".safetensors", ".pth", ".pt", ".bin", ".gguf"}


class ModelVersionInfo(TypedDict):
    name: str
    path: str
    valid: bool
    reason: str
    size_gb: float
    model_type: str


class ModelLibrary:
    """外置模型库:扫描 models_dir 下的子目录,每个子目录 = 一个可切换的模型版本。

    有效模型版本的判定标准:
    - 是目录
    - 含 config.json
    - 含至少一个权重文件(.safetensors/.pth/.pt/.bin/.gguf)
    """

    def __init__(self, models_dir: str):
        self._models_dir = Path(models_dir)

    @property
    def models_dir(self) -> str:
        return str(self._models_dir)

    def ensure_dir(self) -> None:
        try:
            self._models_dir.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            logger.warning("Cannot create models dir %s: %s", self._models_dir, e)

    def scan(self) -> List[ModelVersionInfo]:
        """扫描模型库,返回所有子目录及其有效性。无效目录也返回(带原因),方便前端提示。"""
        results: List[ModelVersionInfo] = []
        if not self._models_dir.is_dir():
            return results
        for entry in sorted(self._models_dir.iterdir()):
            if not entry.is_dir():
                continue
            if entry.name.startswith(".") or entry.name.startswith("__"):
                continue
            results.append(self._inspect(entry))
        return results

    def get_version_path(self, name: str) -> Optional[str]:
        """返回指定版本目录的绝对路径;无效或不存在返回 None。"""
        info = self.validate(name)
        if info and info["valid"]:
            return info["path"]
        return None

    def validate(self, name: str) -> Optional[ModelVersionInfo]:
        # 防路径穿越:版本名不允许带路径分隔符
        if not name or "/" in name or "\\" in name or ".." in name:
            return None
        entry = self._models_dir / name
        if not entry.is_dir():
            return None
        return self._inspect(entry)

    def _inspect(self, entry: Path) -> ModelVersionInfo:
        has_config = (entry / "config.json").is_file()
        weight_files = [
            f for f in entry.iterdir()
            if f.is_file() and f.suffix.lower() in WEIGHT_EXTENSIONS
        ]
        valid = has_config and len(weight_files) > 0
        if valid:
            reason = ""
        elif not has_config:
            reason = "缺少 config.json"
        else:
            reason = "缺少权重文件(.safetensors/.pth 等)"

        size_bytes = 0
        try:
            for f in entry.rglob("*"):
                if f.is_file():
                    size_bytes += f.stat().st_size
        except OSError:
            pass

        model_type = ""
        if has_config:
            try:
                with open(entry / "config.json", "r", encoding="utf-8") as fp:
                    cfg = json.load(fp)
                model_type = str(
                    cfg.get("model_type")
                    or cfg.get("architectures", [""])[0]
                    or ""
                )
            except (OSError, json.JSONDecodeError, IndexError):
                pass

        return ModelVersionInfo(
            name=entry.name,
            path=str(entry.resolve()),
            valid=valid,
            reason=reason,
            size_gb=round(size_bytes / (1024 ** 3), 2),
            model_type=model_type,
        )
