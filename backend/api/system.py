from __future__ import annotations

import logging

from fastapi import APIRouter

from backend.gpu_detect import detect_gpu

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/system", tags=["system"])


@router.get("/gpu")
async def gpu_info():
    return detect_gpu()


@router.get("/status")
async def system_status(request: Request):
    manager = request.app.state.model_manager
    return {
        "gpu": manager.get_gpu_info(),
        "loaded_model": manager.get_loaded_model_id(),
        "available_models": manager.list_models(),
    }


from starlette.requests import Request  # noqa: E402
