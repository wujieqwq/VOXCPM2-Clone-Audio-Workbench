from __future__ import annotations

import logging
import os

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/audio", tags=["audio"])


@router.get("/{audio_id}")
async def get_audio(audio_id: str):
    from backend.engine.audio_store import AudioStore

    if not hasattr(get_audio, "_store"):
        raise HTTPException(500, "Audio store not initialized")

    store: AudioStore = get_audio._store
    path = store.get_path(audio_id)
    if not path:
        raise HTTPException(404, "Audio not found")

    return FileResponse(
        path,
        media_type="audio/wav",
        filename=f"{audio_id}.wav",
        headers={"Accept-Ranges": "bytes"},
    )


def set_audio_store(store) -> None:
    get_audio._store = store
