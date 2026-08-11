from __future__ import annotations

import logging
import threading
from collections import OrderedDict
from typing import Dict, Optional, Type

from backend.models.base import TTSModel
from backend.models.registry import get_model_class

logger = logging.getLogger(__name__)


class ModelManager:
    def __init__(self, cache_size: int = 1, vram_buffer_gb: float = 1.0):
        self._cache_size = max(1, cache_size)
        self._vram_buffer_gb = vram_buffer_gb
        self._instances: OrderedDict[str, TTSModel] = OrderedDict()
        self._lock = threading.Lock()
        self._model_configs: Dict[str, dict] = {}

    def register_model_config(self, model_id: str, config: dict) -> None:
        self._model_configs[model_id] = config

    def get_model(self, model_id: str) -> TTSModel:
        with self._lock:
            if model_id in self._instances:
                self._instances.move_to_end(model_id)
                instance = self._instances[model_id]
                if not instance.is_loaded:
                    instance.load()
                return instance

            cls = get_model_class(model_id)
            if cls is None:
                raise ValueError(f"Unknown model: {model_id}")

            config = self._model_configs.get(model_id, {})
            instance = cls(**config)

            self._evict_if_needed(instance.vram_required_gb)

            logger.info("Loading model: %s ...", model_id)
            instance.load()
            self._instances[model_id] = instance
            self._instances.move_to_end(model_id)
            logger.info("Model %s loaded, cache: %s", model_id, list(self._instances.keys()))
            return instance

    def unload_model(self, model_id: str) -> None:
        with self._lock:
            if model_id in self._instances:
                instance = self._instances.pop(model_id)
                instance.unload()
                logger.info("Model %s unloaded", model_id)

    def _evict_if_needed(self, incoming_vram_gb: float) -> None:
        while len(self._instances) >= self._cache_size:
            oldest_id = next(iter(self._instances))
            oldest = self._instances[oldest_id]
            logger.info("Evicting model %s to make room", oldest_id)
            oldest.unload()
            del self._instances[oldest_id]

    def get_loaded_model_id(self) -> Optional[str]:
        with self._lock:
            for mid, inst in self._instances.items():
                if inst.is_loaded:
                    return mid
        return None

    def list_models(self) -> list[dict]:
        from backend.models.registry import list_available_models

        models = list_available_models()
        with self._lock:
            for m in models:
                mid = m["model_id"]
                if mid in self._instances:
                    m["is_loaded"] = self._instances[mid].is_loaded
                else:
                    m["is_loaded"] = False
        return models

    def get_gpu_info(self) -> dict:
        try:
            import torch

            if not torch.cuda.is_available():
                return {"available": False, "reason": "No CUDA device detected"}

            device = torch.cuda.current_device()
            total = torch.cuda.get_device_properties(device).total_memory
            allocated = torch.cuda.memory_allocated(device)
            free = total - allocated
            return {
                "available": True,
                "device_name": torch.cuda.get_device_name(device),
                "total_gb": round(total / (1024**3), 2),
                "allocated_gb": round(allocated / (1024**3), 2),
                "free_gb": round(free / (1024**3), 2),
            }
        except ImportError:
            return {"available": False, "reason": "PyTorch not installed"}
        except Exception as e:
            return {"available": False, "reason": str(e)}

    def shutdown(self) -> None:
        with self._lock:
            for mid in list(self._instances.keys()):
                try:
                    self._instances[mid].unload()
                except Exception as e:
                    logger.error("Error unloading model %s: %s", mid, e)
            self._instances.clear()
        logger.info("ModelManager shutdown complete")
