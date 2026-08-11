# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec: bundle the FastAPI backend (+ full deps) into one onedir.

Run from repo root with the .venv python:
    .venv/Scripts/pyinstaller.exe backend/build_backend.spec --noconfirm \
        --distpath build --workpath build/.pyiwork

Output: build/backend-dist/backend.exe
"""
import os
from PyInstaller.utils.hooks import collect_all

PROJECT_ROOT = os.path.abspath(os.getcwd())

# Project modules (also picked up via pathex, listed explicitly for safety)
HIDDEN_IMPORTS = [
    "backend", "backend.main", "backend.config", "backend.gpu_detect",
    "backend.models", "backend.models.base", "backend.models.registry",
    "backend.models.voxcpm2",
    "backend.engine", "backend.engine.audio_store",
    "backend.engine.model_manager", "backend.engine.task_scheduler",
    "backend.services", "backend.services.model_library",
    "backend.services.workspace_service",
    "backend.api", "backend.api.audio", "backend.api.models",
    "backend.api.system", "backend.api.tasks", "backend.api.templates",
    "backend.api.workspaces",
]

EXCLUDES = [
    "matplotlib", "tkinter", "PyQt5", "PyQt6", "PySide2", "PySide6",
    "test", "tests", "pytest", "pip", "setuptools",
    "ensurepip", "wheel", "build", "pyinstaller", "jaraco", "cryptography",
]

# Fully collect (incl. .pyd C-extensions + data files + submodules).
# CRITICAL: uvicorn's HTTP stack (httptools/h11/...) ships C extensions.
# Listing them only in hiddenimports is NOT enough -- in the frozen build the
# server binds the port but cannot accept any request (curl returns 000,
# nothing reaches the app log). collect_all pulls the .pyd/dll/data files too.
_collect_targets = [
    # uvicorn / fastapi runtime stack (contains C extensions)
    "uvicorn", "starlette", "fastapi",
    "httptools", "h11", "websockets", "wsproto",
    "anyio", "sniffio", "orjson", "watchfiles",
    "pydantic", "pydantic_core",
    # torch + torchaudio (CUDA wheels; large but required for TTS inference)
    "torch", "torchaudio",
    # voxcpm inference chain (+ data files)
    "voxcpm", "transformers", "huggingface_hub", "tokenizers", "safetensors",
    "librosa", "soundfile",
    # numeric / config
    "numpy", "scipy", "yaml",
]

_extra_datas = []
_extra_binaries = []
_extra_hidden = []
for _pkg in _collect_targets:
    try:
        _d, _b, _h = collect_all(_pkg)
        _extra_datas += _d
        _extra_binaries += _b
        _extra_hidden += _h
    except Exception as _e:
        print(f"[spec] WARN collect_all({_pkg}) failed: {_e}")

# Project data files
_base_datas = [
    (os.path.join(PROJECT_ROOT, "backend", "static"), "backend/static"),
]
_frontend_dist = os.path.join(PROJECT_ROOT, "dist")
if os.path.isdir(_frontend_dist):
    _base_datas.append((_frontend_dist, "dist"))
else:
    print("[spec] WARN: dist/ not found (run `npm run build` first)")

_all_datas = _base_datas + _extra_datas

a = Analysis(
    [os.path.join(PROJECT_ROOT, "run.py")],
    pathex=[PROJECT_ROOT],
    binaries=_extra_binaries,
    datas=_all_datas,
    hiddenimports=HIDDEN_IMPORTS + _extra_hidden,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=EXCLUDES,
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    exclude_binaries=True,
    name="backend",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
    disable_windowed_traceback=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="backend-dist",
)
