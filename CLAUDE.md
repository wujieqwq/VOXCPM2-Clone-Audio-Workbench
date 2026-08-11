# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

铸光音频工作站 (Voice Studio) — a node-based visual workstation for **local** voice cloning and voice design. It was adapted from an earlier cloud-API-based project and now runs entirely on the local **VoxCPM2** model — no network calls, no API keys. Users wire together reference audio, voice style instructions, text prompts, and TTS nodes on a React Flow canvas; the backend executes the resulting DAG on a local NVIDIA GPU. The UI is entirely in Chinese.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start full dev environment (Vite frontend on :5173 + FastAPI backend on :8808, `/api` proxied) |
| `npm run dev:client` | Vite frontend only |
| `npm run dev:backend` | FastAPI backend only, hot-reload via Uvicorn `.venv\Scripts\python.exe run.py --dev` |
| `npm run build` | Production build: `tsc -b` + `vite build` → `dist/` |
| `python run.py` | Start backend in production mode |
| `python run.py --dev` | Start backend with Uvicorn reload |
| `python run.py --host 0.0.0.0 --port 9000` | Override host/port |
| `pip install -e .` | Install backend deps (FastAPI, Uvicorn, voxcpm, soundfile, numpy, pyyaml) |

No test runner, linter, or formatter is configured. Optional dev deps (`pytest`, `httpx`) are declared in `pyproject.toml` under `[project.optional-dependencies]`.

## Environment

- **Node.js** ≥ 22, **npm** (frontend)
- **Python** ≥ 3.10, < 3.13 (backend) — a `.venv` virtualenv is expected at the repo root
- **NVIDIA GPU** with ≥ 8GB VRAM, CUDA Toolkit installed
- PyTorch must be installed separately matching the local CUDA version, e.g. `pip install torch --index-url https://download.pytorch.org/whl/cu121`
- Model weights live in the external model library `models/` — each subdirectory is one switchable model version (e.g. `models/VoxCPM2/`). A directory is considered a valid version when it contains `config.json` plus at least one weight file (`.safetensors`/`.pth`/`.pt`/`.bin`/`.gguf`). Scan/switch via `GET /api/models/available` and `POST /api/models/switch`, or in the frontend sidebar "模型库" panel. Switching persists `models.active_model` back into `config.yaml` (comments in the file are stripped on rewrite) and takes effect lazily on the next generation task — no backend restart needed.
- All runtime config is in `config.yaml` (NOT `.env`). Key fields:
  - `server.host` / `server.port` — backend bind address (default `127.0.0.1:8808`)
  - `models.default` — default model id (`voxcpm2`)
  - `models.cache_size` — LRU model cache size (default `1`)
  - `models.vram_buffer_gb` — VRAM to reserve for the OS (default `1.0`)
  - `models.models_dir` — external model library root (default `./models`)
  - `models.active_model` — currently active version (subdirectory name in `models_dir`)
  - `models.model_path` — legacy single-model path, used as fallback when `active_model` is unset/missing
  - `paths.audio_dir` / `paths.workspaces_dir` — runtime data locations

## Architecture

This is a full-stack app with a **React/TypeScript frontend** and a **Python/FastAPI backend**. There is no Electron layer anymore (the old `electron/` and `server/` directories are empty and superseded).

### Backend (`backend/`, Python)

The backend is a FastAPI app built in `main.py` via a `create_app(config)` factory with a lifespan that wires up the engine:

- **`main.py`** — `create_app()`, the `_make_step_executor()` step executor, and `cli_entry()` (argparse + Uvicorn). Wires up ModelManager / AudioStore / WorkspaceService / TaskScheduler.
- **`config.py`** — `AppConfig.load(path)` parses `config.yaml` into nested dataclasses (`ServerConfig`, `ModelsConfig`, `PathsConfig`, `LLMConfig`). Resolves relative paths against the config file's directory.
- **`gpu_detect.py`** — `detect_gpu()` probes CUDA, `check_gpu_on_startup()` returns a warning string if VRAM < 8GB.
- **`engine/task_scheduler.py`** — the DAG runtime. `TaskScheduler` runs a background worker thread that pops tasks off a deque, runs `topological_sort()` (Kahn's algorithm, raises on cycles), and executes each `TaskStep` in order, threading dependency results forward. Supports `target_node` to run just an upstream+downstream subgraph (`_collect_upstream` / `_collect_downstream`).
- **`engine/model_manager.py`** — `ModelManager` lazily loads `TTSModel` instances, keeps them in an `OrderedDict` LRU cache, evicts when `len >= cache_size`, and reports GPU info via `torch.cuda`.
- **`engine/audio_store.py`** — `AudioStore` persists WAV files to `data/audio/<id>.wav` (via `soundfile`). Also supports streaming buffers (`start_stream` / `append_chunk` / `finalize_stream`).
- **`models/`** — pluggable TTS model layer:
  - `base.py` — `TTSModel` ABC + `ModelCapabilities` / `ParameterRange` / `TTSResult` dataclasses
  - `registry.py` — `@register_model` decorator + `get_model_class()` / `list_available_models()`
  - `voxcpm2.py` — the only registered model; implements `generate`, `clone`, `voice_design`, `ultimate_clone`, `generate_streaming` on top of the `voxcpm.VoxCPM` package. Styles are applied by wrapping text as `(style)text`.
- **`services/workspace_service.py`** — per-workspace JSON files under `data/workspaces/`.
- **`api/`** — FastAPI routers (all prefixed `/api`):
  - `tasks.py` — `POST /tasks`, `GET/DELETE /tasks/{id}`, `GET /tasks/{id}/stream` (SSE polling the task every 0.3s)
  - `audio.py` — `GET /audio/{id}` returns the WAV via `FileResponse`
  - `workspaces.py` — CRUD
  - `models.py` — `GET /models`, `GET /models/{id}/status`, `GET /models/{id}/capabilities`
  - `templates.py` — `GET /templates/voice-styles` (reads `templates/voice_styles.json`)
  - `system.py` — `GET /system/gpu`, `GET /system/status`

If `frontend/dist/` exists at build time, the backend mounts it at `/` to serve the built SPA alongside the API (single-process deployment). Swagger UI is served at `/docs` using vendored assets in `backend/static/`.

### Frontend (`src/`, React + TypeScript)

- **`App.tsx`** (~820 lines) — main `FlowEditor`: React Flow canvas, sidebar (add-node + workspace management + run/save buttons), stash panel, SSE subscription, chain-run validation. Top-level `App` wraps it in `ReactFlowProvider`.
- **`api/client.ts`** — typed `api` object (models / tasks / audio / workspaces / templates / system) + `subscribeTask()` helper that wraps an `EventSource` over `/api/tasks/{id}/stream`.
- **`nodes/`** — 7 custom React Flow node components (`referenceAudio`, `voiceStyle`, `prompt`, `voiceClone`, `voiceDesign`, `ultimateClone`, `artifact`) registered via `nodes/index.ts`.
- **`components/`** — `AudioPlayer`, `StreamingPlayer`, `ContextMenu` (right-click node insertion), `ModelSelector`.
- **`hooks/`** — `useWorkspace` (workspace CRUD state), `RunContext` (exposes `runChain` / errors / stash actions to nodes).
- **`types/index.ts`** — shared TS types (`StudioNode`, `StudioEdge`, `TaskSummary`, `StashItem`, `ModelInfo`, etc.).

### Node Types (backend ↔ frontend)

| Node type | Backend step behaviour |
|---|---|
| `referenceAudio` | decode `audio_base64` to a temp file, or use `audio_path`; emits `{"audio_path": ...}` |
| `voiceStyle` | emits `{"style": ...}` |
| `prompt` | emits `{"text": ...}` |
| `voiceClone` | requires upstream `audio_path`; merges upstream `text`/`style`; calls `model.clone()` |
| `voiceDesign` | uses `description` (falls back to `style`); calls `model.voice_design()` |
| `ultimateClone` | requires upstream `audio_path` + a `transcript`; calls `model.ultimate_clone()` |
| `artifact` | forwards first upstream `audio_id` to its own output |

TTS outputs are saved via `AudioStore.save(wav, sample_rate)` → an `audio_id` that the frontend loads through `GET /api/audio/{id}`.

### Key Patterns

- **DAG execution, not direct API calls**: The frontend never calls the TTS model directly — it submits the whole node/edge graph to `/api/tasks` and the backend's `TaskScheduler` topologically orders and executes it. The step executor lives in `main.py:_make_step_executor()` and is injected into the scheduler via `set_step_executor()`.
- **File-based audio transport**: Audio is saved to disk and referenced by `audio_id` — NOT base64 data URLs (this differs from the original cloud project). Only `referenceAudio` payloads still carry base64 on the way in.
- **Lazy model loading + LRU cache**: VoxCPM2 (~8GB VRAM) is only loaded on first inference. `ModelManager` evicts the oldest model when `len(instances) >= cache_size`.
- **SSE for progress**: The frontend subscribes to `/api/tasks/{id}/stream`; the backend polls the in-memory task every 0.3s and emits a delta when status or step results change.
- **Chain run**: `runChain(nodeId)` submits the graph with `target_node` set, so only that node's upstream (deps) + downstream (outputs) run.
- **Config-driven**: Everything tunable lives in `config.yaml`; there is no `.env`.

## Tech Stack

React 19 + TypeScript + Vite + @xyflow/react (React Flow) + Lucide; FastAPI + Uvicorn + Pydantic + voxcpm + PyTorch + soundfile + numpy. Python package metadata in `pyproject.toml` (`name = "voice-studio"`, exposes `voice-studio` console script → `backend.main:cli_entry`). ESM modules on the JS side (`"type": "module"`).

## Build Outputs

- `dist/` — Vite frontend build (gitignored)
- `data/audio/` — generated audio files (gitignored)
- `data/workspaces/` — per-workspace JSON state (gitignored)
- `models/` — external model library; each subdirectory = one switchable model version, e.g. `models/VoxCPM2/` (gitignored)
- `.venv/` — Python virtualenv (gitignored)
- `__pycache__/`, `*.egg-info/`, `*.tsbuildinfo` — also gitignored

## Notes for Contributors

- The original README/CLAUDE described an Express + Electron + cloud MiMo API architecture. Those directories (`server/`, `electron/`) are now empty stubs. If you reference old docs, ignore the Node/Electron/MiMo parts — the source of truth is this file, `config.yaml`, and the code under `backend/` + `src/`.
- Adding a new TTS model: subclass `TTSModel` in `backend/models/`, decorate with `@register_model`, register its config in `main.py:create_app()`, and add a matching node component in `src/nodes/` + entry in `nodes/index.ts`.
- The frontend's `nodeLabels` / `nodeDescriptions` / `defaultNodePositions` maps in `App.tsx` must stay in sync with the backend `NodeType` enum in `task_scheduler.py`.
