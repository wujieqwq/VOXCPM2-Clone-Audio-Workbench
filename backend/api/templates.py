from __future__ import annotations

import json
import logging
import os

from fastapi import APIRouter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/templates", tags=["templates"])

_STYLES_CACHE = None


@router.get("/voice-styles")
async def list_voice_styles():
    global _STYLES_CACHE
    if _STYLES_CACHE is not None:
        return _STYLES_CACHE

    templates_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "templates")
    path = os.path.join(templates_dir, "voice_styles.json")
    if os.path.isfile(path):
        with open(path, "r", encoding="utf-8") as f:
            _STYLES_CACHE = json.load(f)
    else:
        _STYLES_CACHE = []

    return _STYLES_CACHE
