from __future__ import annotations

import logging
import threading
import uuid
from collections import deque
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable, Deque, Dict, List, Optional

logger = logging.getLogger(__name__)


class TaskStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class NodeType(str, Enum):
    REFERENCE_AUDIO = "referenceAudio"
    VOICE_STYLE = "voiceStyle"
    PROMPT = "prompt"
    VOICE_CLONE = "voiceClone"
    VOICE_DESIGN = "voiceDesign"
    ULTIMATE_CLONE = "ultimateClone"
    ARTIFACT = "artifact"


@dataclass
class NodeData:
    id: str
    type: NodeType
    data: Dict[str, Any] = field(default_factory=dict)


@dataclass
class EdgeData:
    id: str
    source: str
    target: str
    source_handle: str = ""
    target_handle: str = ""


@dataclass
class TaskStep:
    node: NodeData
    dependencies: List[str] = field(default_factory=list)
    status: TaskStatus = TaskStatus.PENDING
    result: Optional[Dict[str, Any]] = None
    error: Optional[str] = None


@dataclass
class Task:
    id: str
    steps: Dict[str, TaskStep] = field(default_factory=dict)
    status: TaskStatus = TaskStatus.PENDING
    current_step: Optional[str] = None
    error: Optional[str] = None
    _cancel_flag: bool = field(default=False, repr=False)

    def cancel(self):
        self._cancel_flag = True
        if self.status in (TaskStatus.PENDING, TaskStatus.RUNNING):
            self.status = TaskStatus.CANCELLED


@dataclass
class StepProgress:
    task_id: str
    node_id: str
    node_type: str
    status: TaskStatus
    progress: float = 0.0
    audio_id: Optional[str] = None
    error: Optional[str] = None


ProgressCallback = Callable[[StepProgress], None]


def topological_sort(steps: Dict[str, TaskStep]) -> List[str]:
    in_degree: Dict[str, int] = {nid: 0 for nid in steps}
    adj: Dict[str, List[str]] = {nid: [] for nid in steps}

    for nid, step in steps.items():
        for dep in step.dependencies:
            if dep in steps:
                adj[dep].append(nid)
                in_degree[nid] += 1

    queue: Deque[str] = deque()
    for nid, deg in in_degree.items():
        if deg == 0:
            queue.append(nid)

    order: List[str] = []
    while queue:
        nid = queue.popleft()
        order.append(nid)
        for neighbor in adj[nid]:
            in_degree[neighbor] -= 1
            if in_degree[neighbor] == 0:
                queue.append(neighbor)

    if len(order) != len(steps):
        raise ValueError("Cycle detected in node graph")

    return order


class TaskScheduler:
    def __init__(self):
        self._tasks: Dict[str, Task] = {}
        self._lock = threading.Lock()
        self._worker_thread: Optional[threading.Thread] = None
        self._queue: Deque[str] = deque()
        self._running = False
        self._step_executor: Optional[Callable] = None

    def set_step_executor(self, executor: Callable) -> None:
        self._step_executor = executor

    def start(self) -> None:
        self._running = True
        self._worker_thread = threading.Thread(target=self._worker_loop, daemon=True)
        self._worker_thread.start()
        logger.info("TaskScheduler started")

    def stop(self) -> None:
        self._running = False
        if self._worker_thread:
            self._worker_thread.join(timeout=5)
        logger.info("TaskScheduler stopped")

    def submit(
        self,
        nodes: List[NodeData],
        edges: List[EdgeData],
        on_progress: Optional[ProgressCallback] = None,
        target_node: Optional[str] = None,
    ) -> Task:
        task_id = uuid.uuid4().hex[:12]
        task = Task(id=task_id)

        dep_map: Dict[str, List[str]] = {n.id: [] for n in nodes}
        for edge in edges:
            if edge.target in dep_map:
                dep_map[edge.target].append(edge.source)

        if target_node:
            included = self._collect_upstream(target_node, dep_map)
            included.add(target_node)
            downstream_map: Dict[str, List[str]] = {n.id: [] for n in nodes}
            for edge in edges:
                if edge.source in downstream_map:
                    downstream_map[edge.source].append(edge.target)
            included.update(self._collect_downstream(target_node, downstream_map))
            nodes = [n for n in nodes if n.id in included]
            dep_map = {nid: deps for nid, deps in dep_map.items() if nid in included}

        for node in nodes:
            task.steps[node.id] = TaskStep(
                node=node,
                dependencies=dep_map.get(node.id, []),
            )

        with self._lock:
            self._tasks[task_id] = task
            self._queue.append(task_id)

        logger.info("Task %s submitted with %d nodes", task_id, len(nodes))
        return task

    def get_task(self, task_id: str) -> Optional[Task]:
        return self._tasks.get(task_id)

    def cancel_task(self, task_id: str) -> bool:
        task = self._tasks.get(task_id)
        if task and task.status in (TaskStatus.PENDING, TaskStatus.RUNNING):
            task.cancel()
            logger.info("Task %s cancelled", task_id)
            return True
        return False

    def _worker_loop(self) -> None:
        while self._running:
            task_id = None
            with self._lock:
                if self._queue:
                    task_id = self._queue.popleft()
            if task_id is None:
                import time
                time.sleep(0.1)
                continue

            task = self._tasks.get(task_id)
            if not task or task._cancel_flag:
                continue

            try:
                self._execute_task(task)
            except Exception as e:
                logger.error("Task %s failed: %s", task_id, e)
                task.status = TaskStatus.FAILED
                task.error = str(e)

    def _execute_task(self, task: Task) -> None:
        task.status = TaskStatus.RUNNING
        try:
            order = topological_sort(task.steps)
        except ValueError as e:
            task.status = TaskStatus.FAILED
            task.error = str(e)
            return

        step_results: Dict[str, Dict[str, Any]] = {}

        for node_id in order:
            if task._cancel_flag:
                task.status = TaskStatus.CANCELLED
                return

            step = task.steps[node_id]
            step.status = TaskStatus.RUNNING
            task.current_step = node_id

            try:
                result = self._execute_step(step, step_results)
                step.result = result
                step.status = TaskStatus.COMPLETED
                step_results[node_id] = result or {}
            except Exception as e:
                step.status = TaskStatus.FAILED
                step.error = str(e)
                task.status = TaskStatus.FAILED
                task.error = f"Step {node_id} failed: {e}"
                logger.error("Task %s step %s failed: %s", task.id, node_id, e)
                return

        task.status = TaskStatus.COMPLETED
        task.current_step = None
        logger.info("Task %s completed", task.id)

    def _execute_step(
        self,
        step: TaskStep,
        step_results: Dict[str, Dict[str, Any]],
    ) -> Optional[Dict[str, Any]]:
        if self._step_executor is None:
            raise RuntimeError("No step executor configured")

        dep_results = {
            dep_id: step_results.get(dep_id, {})
            for dep_id in step.dependencies
            if dep_id in step_results
        }

        return self._step_executor(step.node, dep_results)

    @staticmethod
    def _collect_upstream(
        node_id: str,
        dep_map: Dict[str, List[str]],
    ) -> set:
        visited: set = set()
        stack = list(dep_map.get(node_id, []))
        while stack:
            nid = stack.pop()
            if nid in visited:
                continue
            visited.add(nid)
            stack.extend(dep_map.get(nid, []))
        return visited

    @staticmethod
    def _collect_downstream(
        node_id: str,
        downstream_map: Dict[str, List[str]],
    ) -> set:
        visited: set = set()
        stack = list(downstream_map.get(node_id, []))
        while stack:
            nid = stack.pop()
            if nid in visited:
                continue
            visited.add(nid)
            stack.extend(downstream_map.get(nid, []))
        return visited
