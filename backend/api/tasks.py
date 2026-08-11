from __future__ import annotations

import asyncio
import base64
import json
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from backend.engine.task_scheduler import (
    EdgeData,
    NodeData,
    NodeType,
    StepProgress,
    TaskStatus,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/tasks", tags=["tasks"])


class NodePayload(BaseModel):
    id: str
    type: str
    data: Dict[str, Any] = {}


class EdgePayload(BaseModel):
    id: str
    source: str
    sourceHandle: str = ""
    target: str
    targetHandle: str = ""


class SubmitTaskRequest(BaseModel):
    nodes: List[NodePayload]
    edges: List[EdgePayload]
    target_node: Optional[str] = None


class TaskSummary(BaseModel):
    id: str
    status: str
    current_step: Optional[str] = None
    error: Optional[str] = None
    steps: Dict[str, Any] = {}


@router.post("", response_model=TaskSummary)
async def submit_task(req: SubmitTaskRequest, request: Request):
    scheduler = request.app.state.scheduler

    valid_types = {t.value for t in NodeType}
    nodes = []
    for n in req.nodes:
        if n.type not in valid_types:
            raise HTTPException(400, f"Invalid node type: {n.type}")
        logger.info("Node %s type=%s data_keys=%s", n.id, n.type, list(n.data.keys()))
        if n.type in ("referenceAudio",):
            has_b64 = "audioBase64" in n.data or "audio_base64" in n.data
            has_path = "audioPath" in n.data or "audio_path" in n.data
            b64_len = len(n.data.get("audioBase64", n.data.get("audio_base64", ""))) if has_b64 else 0
            logger.info("  REF_AUDIO: hasBase64=%s hasPath=%s b64_len=%d", has_b64, has_path, b64_len)
        nodes.append(NodeData(id=n.id, type=NodeType(n.type), data=n.data))

    edges = [
        EdgeData(
            id=e.id,
            source=e.source,
            source_handle=e.sourceHandle,
            target=e.target,
            target_handle=e.targetHandle,
        )
        for e in req.edges
    ]

    task = scheduler.submit(nodes, edges, target_node=req.target_node)
    return _task_to_summary(task)


@router.get("/{task_id}", response_model=TaskSummary)
async def get_task(task_id: str, request: Request):
    scheduler = request.app.state.scheduler
    task = scheduler.get_task(task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    return _task_to_summary(task)


@router.delete("/{task_id}")
async def cancel_task(task_id: str, request: Request):
    scheduler = request.app.state.scheduler
    if not scheduler.cancel_task(task_id):
        raise HTTPException(400, "Task cannot be cancelled")
    return {"ok": True}


@router.get("/{task_id}/stream")
async def stream_task(task_id: str, request: Request):
    from fastapi.responses import StreamingResponse

    scheduler = request.app.state.scheduler

    async def event_generator():
        last_status = None
        while True:
            task = scheduler.get_task(task_id)
            if not task:
                yield f"event: error\ndata: {json.dumps({'error': 'Task not found'})}\n\n"
                break

            current = task.status.value
            steps = {}
            for nid, step in task.steps.items():
                steps[nid] = {
                    "type": step.node.type.value,
                    "status": step.status.value,
                    "result": step.result,
                    "error": step.error,
                }

            payload = {
                "id": task_id,
                "status": current,
                "current_step": task.current_step,
                "error": task.error,
                "steps": steps,
            }

            if current != last_status or steps != getattr(event_generator, "_last_steps", {}):
                yield f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
                last_status = current
                event_generator._last_steps = steps

            if current in ("completed", "failed", "cancelled"):
                break

            await asyncio.sleep(0.3)

    return StreamingResponse(event_generator(), media_type="text/event-stream")


def _task_to_summary(task) -> TaskSummary:
    steps = {}
    for nid, step in task.steps.items():
        steps[nid] = {
            "type": step.node.type.value,
            "status": step.status.value,
            "result": step.result,
            "error": step.error,
        }
    return TaskSummary(
        id=task.id,
        status=task.status.value,
        current_step=task.current_step,
        error=task.error,
        steps=steps,
    )
