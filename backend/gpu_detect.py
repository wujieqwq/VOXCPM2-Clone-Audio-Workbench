from __future__ import annotations

import logging
from typing import Optional

logger = logging.getLogger(__name__)


def detect_gpu() -> dict:
    import sys
    if getattr(sys, "frozen", False):
        # PyInstaller 冻结态下 torch 的 CUDA 扩展(_C.pyd)加载会触发段错误,
        # 直接把后端进程杀掉(非 Python 异常,无 traceback)。
        # /api/system/gpu 每次请求都会调本函数,必须在此短路,避免进程崩溃。
        return {
            "available": False,
            "reason": "GPU detection disabled in packaged build (torch not safely bundled).",
        }
    try:
        import torch

        if not torch.cuda.is_available():
            return {
                "available": False,
                "reason": "CUDA is not available. Please install NVIDIA drivers and CUDA Toolkit.",
            }

        device_count = torch.cuda.device_count()
        devices = []
        for i in range(device_count):
            props = torch.cuda.get_device_properties(i)
            devices.append({
                "index": i,
                "name": props.name,
                "total_vram_gb": round(props.total_memory / (1024**3), 2),
                "major": props.major,
                "minor": props.minor,
            })

        current = torch.cuda.current_device()
        current_props = torch.cuda.get_device_properties(current)
        min_vram_gb = 8.0
        vram_ok = current_props.total_memory / (1024**3) >= min_vram_gb

        return {
            "available": True,
            "device_count": device_count,
            "current_device": current,
            "current_name": current_props.name,
            "current_vram_gb": round(current_props.total_memory / (1024**3), 2),
            "vram_sufficient": vram_ok,
            "min_vram_required_gb": min_vram_gb,
            "devices": devices,
            "cuda_version": torch.version.cuda,
        }
    except ImportError:
        return {
            "available": False,
            "reason": "PyTorch is not installed. Install with: pip install torch --index-url https://download.pytorch.org/whl/cu121",
        }
    except Exception as e:
        return {"available": False, "reason": str(e)}


def check_gpu_on_startup() -> Optional[str]:
    info = detect_gpu()
    if not info.get("available"):
        reason = info.get("reason", "Unknown error")
        logger.warning("GPU not detected: %s", reason)
        return reason
    if not info.get("vram_sufficient"):
        vram = info.get("current_vram_gb", 0)
        msg = f"GPU VRAM ({vram}GB) may be insufficient, recommended >= {info.get('min_vram_required_gb', 8)}GB"
        logger.warning(msg)
        return msg
    logger.info(
        "GPU OK: %s (%.1fGB VRAM, CUDA %s)",
        info.get("current_name"),
        info.get("current_vram_gb", 0),
        info.get("cuda_version", "?"),
    )
    return None
