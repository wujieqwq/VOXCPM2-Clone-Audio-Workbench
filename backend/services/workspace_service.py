from __future__ import annotations

import json
import logging
import os
import uuid
from dataclasses import dataclass, field, asdict
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass
class Workspace:
    id: str = ""
    name: str = ""
    type: str = "board"
    created_at: str = ""
    updated_at: str = ""
    nodes: List[Dict[str, Any]] = field(default_factory=list)
    edges: List[Dict[str, Any]] = field(default_factory=list)
    stash_items: List[Dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict) -> Workspace:
        return cls(
            id=data.get("id", ""),
            name=data.get("name", ""),
            type=data.get("type", "board"),
            created_at=data.get("created_at", ""),
            updated_at=data.get("updated_at", ""),
            nodes=data.get("nodes", []),
            edges=data.get("edges", []),
            stash_items=data.get("stash_items", []),
        )


class WorkspaceService:
    def __init__(self, workspaces_dir: str):
        self._dir = workspaces_dir
        self._index_path = os.path.join(workspaces_dir, "index.json")
        self._write_lock = False
        os.makedirs(workspaces_dir, exist_ok=True)

    def list_workspaces(self) -> List[dict]:
        index = self._load_index()
        return list(index.values())

    def get_workspace(self, workspace_id: str) -> Optional[Workspace]:
        file_path = self._get_workspace_path(workspace_id)
        if not os.path.isfile(file_path):
            return None
        with open(file_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return Workspace.from_dict(data)

    def create_workspace(self, name: str, ws_type: str = "board") -> Workspace:
        now = datetime.now().isoformat()
        ws = Workspace(
            id=uuid.uuid4().hex[:12],
            name=name,
            type=ws_type,
            created_at=now,
            updated_at=now,
        )
        self._save_workspace(ws)
        self._update_index(ws)
        logger.info("Created workspace: %s (%s)", ws.name, ws.id)
        return ws

    def update_workspace(self, workspace_id: str, updates: dict) -> Optional[Workspace]:
        ws = self.get_workspace(workspace_id)
        if ws is None:
            return None
        for key, value in updates.items():
            if hasattr(ws, key) and key not in ("id", "created_at"):
                setattr(ws, key, value)
        ws.updated_at = datetime.now().isoformat()
        self._save_workspace(ws)
        self._update_index(ws)
        return ws

    def delete_workspace(self, workspace_id: str) -> bool:
        file_path = self._get_workspace_path(workspace_id)
        if not os.path.isfile(file_path):
            return False
        os.remove(file_path)
        self._remove_from_index(workspace_id)
        logger.info("Deleted workspace: %s", workspace_id)
        return True

    def _save_workspace(self, ws: Workspace) -> None:
        file_path = self._get_workspace_path(ws.id)
        tmp_path = file_path + ".tmp"
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(ws.to_dict(), f, ensure_ascii=False, indent=2)
        os.replace(tmp_path, file_path)

    def _update_index(self, ws: Workspace) -> None:
        index = self._load_index()
        index[ws.id] = {
            "id": ws.id,
            "name": ws.name,
            "type": ws.type,
            "created_at": ws.created_at,
            "updated_at": ws.updated_at,
            "node_count": len(ws.nodes),
            "edge_count": len(ws.edges),
            "stash_count": len(ws.stash_items),
        }
        self._save_index(index)

    def _remove_from_index(self, workspace_id: str) -> None:
        index = self._load_index()
        index.pop(workspace_id, None)
        self._save_index(index)

    def _load_index(self) -> dict:
        if not os.path.isfile(self._index_path):
            return {}
        with open(self._index_path, "r", encoding="utf-8") as f:
            return json.load(f)

    def _save_index(self, index: dict) -> None:
        tmp_path = self._index_path + ".tmp"
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(index, f, ensure_ascii=False, indent=2)
        os.replace(tmp_path, self._index_path)

    def _get_workspace_path(self, workspace_id: str) -> str:
        return os.path.join(self._dir, f"{workspace_id}.json")
