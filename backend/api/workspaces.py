from __future__ import annotations

import logging
from typing import Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/workspaces", tags=["workspaces"])


class CreateWorkspaceRequest(BaseModel):
    name: str
    type: str = "board"


class UpdateWorkspaceRequest(BaseModel):
    name: Optional[str] = None
    nodes: Optional[list] = None
    edges: Optional[list] = None
    stash_items: Optional[list] = None


@router.get("")
async def list_workspaces(request: Request):
    svc = request.app.state.workspace_service
    return svc.list_workspaces()


@router.post("")
async def create_workspace(req: CreateWorkspaceRequest, request: Request):
    svc = request.app.state.workspace_service
    ws = svc.create_workspace(req.name, req.type)
    return ws.to_dict()


@router.get("/{workspace_id}")
async def get_workspace(workspace_id: str, request: Request):
    svc = request.app.state.workspace_service
    ws = svc.get_workspace(workspace_id)
    if not ws:
        raise HTTPException(404, "Workspace not found")
    return ws.to_dict()


@router.put("/{workspace_id}")
async def update_workspace(workspace_id: str, req: UpdateWorkspaceRequest, request: Request):
    svc = request.app.state.workspace_service
    updates = {k: v for k, v in req.model_dump().items() if v is not None}
    ws = svc.update_workspace(workspace_id, updates)
    if not ws:
        raise HTTPException(404, "Workspace not found")
    return ws.to_dict()


@router.delete("/{workspace_id}")
async def delete_workspace(workspace_id: str, request: Request):
    svc = request.app.state.workspace_service
    if not svc.delete_workspace(workspace_id):
        raise HTTPException(404, "Workspace not found")
    return {"ok": True}


from starlette.requests import Request  # noqa: E402
