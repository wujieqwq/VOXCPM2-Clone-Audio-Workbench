import "@xyflow/react/dist/style.css";
import {
  ReactFlow,
  ReactFlowProvider,
  Controls,
  MiniMap,
  Background,
  BackgroundVariant,
  addEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type ReactFlowInstance,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { nodeTypes } from "./nodes";
import { api, subscribeTask } from "./api/client";
import { useWorkspace } from "./hooks/useWorkspace";
import { StreamingPlayer } from "./components/StreamingPlayer";
import { AudioPlayer } from "./components/AudioPlayer";
import { ContextMenu } from "./components/ContextMenu";
import { ModelLibraryPanel } from "./components/ModelLibraryPanel";
import { RunContext } from "./hooks/RunContext";
import type { TaskSummary, StashItem } from "./types";
import {
  Plus,
  Play,
  Save,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Download,
  Archive,
  FolderPlus,
  CheckCircle2,
  AlertTriangle,
  X,
  Pencil,
  Pause,
  Volume2,
  VolumeX,
} from "lucide-react";

function StashPlayButton({
  audioId,
  volume,
  onVolumeChange,
}: {
  audioId: string;
  volume: number;
  onVolumeChange: (v: number) => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volOpen, setVolOpen] = useState(false);

  // 音量变化时实时应用到正在播放的 audio 元素
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  const toggle = () => {
    if (!audioRef.current) {
      audioRef.current = new Audio(api.audio.url(audioId));
      audioRef.current.volume = volume;
      audioRef.current.onended = () => setPlaying(false);
    }
    if (playing) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setPlaying(false);
    } else {
      audioRef.current.play().catch(() => {});
      setPlaying(true);
    }
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [audioId]);

  return (
    <>
      <button className="stash-icon-btn stash-icon-play" onClick={toggle} title={playing ? "停止" : "播放"}>
        {playing ? <Pause size={12} /> : <Play size={12} />}
      </button>
      <button
        className={`stash-icon-btn stash-icon-vol ${volOpen ? "active" : ""}`}
        onClick={() => setVolOpen((o) => !o)}
        title="音量"
      >
        {volume === 0 ? <VolumeX size={12} /> : <Volume2 size={12} />}
      </button>
      {volOpen && (
        <div className="stash-vol-row" onWheel={(e) => e.stopPropagation()}>
          <VolumeX size={11} className="stash-vol-icon-min" />
          <input
            type="range"
            className="stash-vol-slider"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
          />
          <Volume2 size={12} className="stash-vol-icon-max" />
          <span className="stash-vol-value">{Math.round(volume * 100)}</span>
        </div>
      )}
    </>
  );
}

const defaultNodePositions: Record<string, { x: number; y: number }> = {
  referenceAudio: { x: 0, y: 0 },
  voiceStyle: { x: 0, y: 200 },
  prompt: { x: 0, y: 400 },
  voiceClone: { x: 350, y: 100 },
  voiceDesign: { x: 350, y: 300 },
  ultimateClone: { x: 350, y: 500 },
  artifact: { x: 700, y: 200 },
};

const nodeLabels: Record<string, string> = {
  referenceAudio: "参考音频",
  voiceStyle: "语音风格",
  prompt: "内容文本",
  voiceClone: "语音克隆",
  voiceDesign: "语音设计",
  ultimateClone: "终极克隆",
  artifact: "输出",
};

const nodeDescriptions: Record<string, string> = {
  referenceAudio: "上传/录制参考音频",
  voiceStyle: "描述语气风格",
  prompt: "输入合成文本",
  voiceClone: "克隆音色+风格控制",
  voiceDesign: "用描述创造声音",
  ultimateClone: "完美复刻所有细节",
  artifact: "播放/下载/暂存",
};

type ContextMenuState = {
  visible: boolean;
  x: number;
  y: number;
  screenX: number;
  screenY: number;
};

function FlowEditor() {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [rfInstance, setRfInstance] = useState<ReactFlowInstance | null>(null);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [chainRunningNodeId, setChainRunningNodeId] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [errorNodeId, setErrorNodeId] = useState<string | null>(null);
  const [stashItems, setStashItems] = useState<StashItem[]>([]);
  const [stashOpen, setStashOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renamingStashId, setRenamingStashId] = useState<string | null>(null);
  const [renamingStashValue, setRenamingStashValue] = useState("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    visible: false,
    x: 0,
    y: 0,
    screenX: 0,
    screenY: 0,
  });
  const [backendOffline, setBackendOffline] = useState(false);
  const canvasRef = useRef<HTMLElement>(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const edgesRef = useRef(edges);
  edgesRef.current = edges;
  const stashItemsRef = useRef(stashItems);
  stashItemsRef.current = stashItems;

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest(".studio-node") || target.closest(".template-list")) {
        e.stopPropagation();
      }
    };
    el.addEventListener("wheel", handler, { passive: false, capture: true });
    return () => el.removeEventListener("wheel", handler, { capture: true });
  }, []);

  useEffect(() => {
    let cancelled = false;
    let failCount = 0;
    const check = async () => {
      try {
        await fetch("/api/system/gpu", { method: "GET" });
        if (!cancelled) { setBackendOffline(false); failCount = 0; }
      } catch {
        if (!cancelled) {
          failCount += 1;
          // 首启后端可能仍在加载（spawn + 模型扫描 + torch import），
          // 前 8 次失败（约 16s）快速重试、不立即报错，避免误显示“未连接”。
          if (failCount > 8) setBackendOffline(true);
        }
      }
    };
    check();
    let fast = setInterval(check, 2000);
    // 16 秒后切到 10 秒常规轮询
    const stopFast = setTimeout(() => {
      clearInterval(fast);
      fast = setInterval(check, 10000);
    }, 16000);
    return () => { cancelled = true; clearInterval(fast); clearTimeout(stopFast); };
  }, []);

  const { screenToFlowPosition } = useReactFlow();

  const workspace = useWorkspace();

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge(params, eds)),
    [setEdges]
  );

  const addNode = useCallback(
    (type: string, position?: { x: number; y: number }) => {
      const id = `${type}_${Date.now()}`;
      const pos = position || defaultNodePositions[type] || { x: 200, y: 200 };
      const offset = position ? 0 : nodes.length * 20;
      setNodes((nds) => [
        ...nds,
        {
          id,
          type,
          position: { x: pos.x + offset, y: pos.y + offset },
          data: { label: nodeLabels[type] || type },
        },
      ]);
    },
    [nodes.length, setNodes]
  );

  const onPaneContextMenu = useCallback(
    (event: MouseEvent | React.MouseEvent) => {
      event.preventDefault();
      const bounds = (event.currentTarget as HTMLElement)?.getBoundingClientRect?.();
      setContextMenu({
        visible: true,
        x: 0,
        y: 0,
        screenX: event.clientX,
        screenY: event.clientY,
      });
    },
    []
  );

  const onContextMenuSelect = useCallback(
    (type: string) => {
      const position = screenToFlowPosition({
        x: contextMenu.screenX,
        y: contextMenu.screenY,
      });
      addNode(type, position);
    },
    [screenToFlowPosition, contextMenu, addNode]
  );

  const onPaneClick = useCallback(() => {
    if (contextMenu.visible) {
      setContextMenu((prev) => ({ ...prev, visible: false }));
    }
  }, [contextMenu.visible]);

  const buildTaskError = (data: TaskSummary): string => {
    const parts: string[] = [];
    if (data.error) {
      parts.push(`任务错误: ${data.error}`);
    }
    if (data.steps) {
      for (const [nid, step] of Object.entries(data.steps)) {
        if (step.error) {
          const node = nodes.find((n) => n.id === nid);
          const label = node
            ? `${nodeLabels[node.type || ""] || node.type}(${nid.slice(-6)})`
            : nid;
          parts.push(`节点 [${label}]: ${step.error}`);
        }
      }
    }
    return parts.length > 0 ? parts.join("\n") : "未知错误";
  };

  const validateChain = (targetNodeId: string): string | null => {
    const targetNode = nodes.find((n) => n.id === targetNodeId);
    if (!targetNode) return `目标节点 ${targetNodeId} 不存在`;

    const upstream = new Set<string>();
    const visited = new Set<string>();
    const stack = edges
      .filter((e) => e.target === targetNodeId)
      .map((e) => e.source);
    while (stack.length > 0) {
      const nid = stack.pop()!;
      if (visited.has(nid)) continue;
      visited.add(nid);
      upstream.add(nid);
      edges
        .filter((e) => e.target === nid)
        .forEach((e) => stack.push(e.source));
    }

    const nodeType = targetNode.type || "";
    const nodeLabel = nodeLabels[nodeType] || nodeType;

    if (nodeType === "voiceClone") {
      const hasAudioInput = edges.some(
        (e) => e.target === targetNodeId && e.targetHandle === "audio"
      );
      if (!hasAudioInput) {
        return `${nodeLabel}: 缺少参考音频输入，请连接参考音频节点`;
      }
      const hasTextInput = edges.some(
        (e) => e.target === targetNodeId && e.targetHandle === "text"
      );
      if (!hasTextInput) {
        return `${nodeLabel}: 缺少内容文本输入，请连接内容文本节点`;
      }
    }

    if (nodeType === "voiceDesign") {
      const hasTextInput = edges.some(
        (e) => e.target === targetNodeId && e.targetHandle === "text"
      );
      if (!hasTextInput) {
        return `${nodeLabel}: 缺少内容文本输入，请连接内容文本节点`;
      }
    }

    if (nodeType === "ultimateClone") {
      const hasAudioInput = edges.some(
        (e) => e.target === targetNodeId && e.targetHandle === "audio"
      );
      if (!hasAudioInput) {
        return `${nodeLabel}: 缺少参考音频输入，请连接参考音频节点`;
      }
      const hasTextInput = edges.some(
        (e) => e.target === targetNodeId && e.targetHandle === "text"
      );
      if (!hasTextInput) {
        return `${nodeLabel}: 缺少内容文本输入，请连接内容文本节点`;
      }
    }

    for (const upId of upstream) {
      const upNode = nodes.find((n) => n.id === upId);
      if (!upNode) continue;
      if (upNode.type === "referenceAudio") {
        const d = upNode.data as Record<string, unknown>;
        if (!d.audioBase64 && !d.audioPath) {
          return `参考音频节点未上传音频，请先上传或录制参考音频`;
        }
      }
      if (upNode.type === "prompt") {
        const d = upNode.data as Record<string, unknown>;
        if (!d.text) {
          return `内容文本节点未输入文本，请先填写要合成的文字内容`;
        }
      }
    }

    return null;
  };

  const runWorkflow = useCallback(async () => {
    setLastError(null);
    setErrorNodeId(null);
    try {
      const task = await api.tasks.submit(
        nodes.map((n) => ({
          id: n.id,
          type: n.type || "",
          position: n.position,
          data: n.data,
        })),
        edges.map((e) => ({
          id: e.id,
          source: e.source,
          sourceHandle: e.sourceHandle ?? undefined,
          target: e.target,
          targetHandle: e.targetHandle ?? undefined,
        }))
      );
      setRunningTaskId(task.id);

      subscribeTask(task.id, (data: TaskSummary) => {
        if (data.status === "completed") {
          for (const [nodeId, step] of Object.entries(data.steps || {})) {
            const audioId = step.result?.audio_id;
            if (!audioId) continue;
            setNodes((nds) =>
              nds.map((n) => {
                if (n.id !== nodeId) return n;
                if ((n.type || "") === "artifact") {
                  return { ...n, data: { ...n.data, audioId, sampleRate: step.result?.sample_rate } };
                }
                return n;
              })
            );
          }
          setRunningTaskId(null);
        } else if (data.status === "failed" || data.status === "cancelled") {
          const errMsg = buildTaskError(data);
          setLastError(errMsg);
          setErrorNodeId(null);
          setRunningTaskId(null);
        }
      });
    } catch (err) {
      setLastError(`执行失败: ${err}`);
      setErrorNodeId(null);
      setRunningTaskId(null);
    }
  }, [nodes, edges, setNodes]);

  const runChain = useCallback(async (nodeId: string) => {
    setLastError(null);
    setErrorNodeId(null);

    const validationError = validateChain(nodeId);
    if (validationError) {
      setLastError(validationError);
      setErrorNodeId(nodeId);
      return;
    }

    const payloadNodes = nodes.map((n) => ({
      id: n.id,
      type: n.type || "",
      position: n.position,
      data: n.data,
    }));

    try {
      setChainRunningNodeId(nodeId);
      const task = await api.tasks.submit(
        payloadNodes,
        edges.map((e) => ({
          id: e.id,
          source: e.source,
          sourceHandle: e.sourceHandle ?? undefined,
          target: e.target,
          targetHandle: e.targetHandle ?? undefined,
        })),
        nodeId
      );
      setRunningTaskId(task.id);

      subscribeTask(task.id, (data: TaskSummary) => {
        if (data.status === "completed") {
          for (const [nid, step] of Object.entries(data.steps || {})) {
            const audioId = step.result?.audio_id;
            if (!audioId) continue;
            setNodes((nds) =>
              nds.map((n) => {
                if (n.id !== nid) return n;
                if ((n.type || "") === "artifact") {
                  return { ...n, data: { ...n.data, audioId, sampleRate: step.result?.sample_rate } };
                }
                return n;
              })
            );
          }
          setRunningTaskId(null);
          setChainRunningNodeId(null);
        } else if (data.status === "failed" || data.status === "cancelled") {
          const errMsg = buildTaskError(data);
          setLastError(errMsg);
          setErrorNodeId(nodeId);
          setRunningTaskId(null);
          setChainRunningNodeId(null);
        }
      });
    } catch (err) {
      setLastError(`链路执行失败: ${err}`);
      setErrorNodeId(nodeId);
      setRunningTaskId(null);
      setChainRunningNodeId(null);
    }
  }, [nodes, edges, setNodes]);

  const saveWorkspace = useCallback(async () => {
    let wsId = workspace.activeId;

    if (!wsId) {
      const name = newName.trim() || "未命名工作区";
      try {
        const ws = await workspace.create(name);
        wsId = ws.id;
      } catch (err) {
        alert(`创建工作区失败: ${err}`);
        return;
      }
    }

    const currentNodes = nodesRef.current;
    const currentEdges = edgesRef.current;
    const currentStash = stashItemsRef.current;

    setSaving(true);
    try {
      await workspace.save(wsId, {
        nodes: currentNodes.map((n) => ({
          id: n.id,
          type: n.type,
          position: n.position,
          data: n.data,
        })),
        edges: currentEdges.map((e) => ({
          id: e.id,
          source: e.source,
          sourceHandle: e.sourceHandle,
          target: e.target,
          targetHandle: e.targetHandle,
        })),
        stash_items: currentStash,
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      alert(`保存失败: ${err}`);
    }
    setSaving(false);
  }, [workspace, newName]);

  const createNewWorkspace = useCallback(async () => {
    if (!creating) {
      setCreating(true);
      setNewName("");
      return;
    }
    const name = newName.trim();
    if (!name) return;
    try {
      await workspace.create(name);
      setNodes([]);
      setEdges([]);
      setStashItems([]);
      setCreating(false);
      setNewName("");
    } catch (err) {
      alert(`创建失败: ${err}`);
    }
  }, [workspace, setNodes, setEdges, creating, newName]);

  const loadWorkspace = useCallback(
    async (id: string) => {
      try {
        const data = await workspace.load(id);
        if (data) {
          const wsData = data as Record<string, unknown>;
          if (Array.isArray(wsData.nodes)) {
            setNodes(wsData.nodes as Node[]);
          } else {
            setNodes([]);
          }
          if (Array.isArray(wsData.edges)) {
            setEdges(wsData.edges as Edge[]);
          } else {
            setEdges([]);
          }
          if (Array.isArray(wsData.stash_items)) {
            setStashItems(wsData.stash_items as StashItem[]);
          } else {
            setStashItems([]);
          }
        }
      } catch (err) {
        alert(`加载失败: ${err}`);
      }
    },
    [workspace, setNodes, setEdges]
  );

  const removeStashItem = useCallback(
    (itemId: string) => {
      setStashItems((prev) => prev.filter((s) => s.id !== itemId));
      setTimeout(() => saveWorkspace(), 0);
    },
    [saveWorkspace]
  );

  const renameStashItem = useCallback(
    (itemId: string, newLabel: string) => {
      setStashItems((prev) =>
        prev.map((s) => (s.id === itemId ? { ...s, label: newLabel } : s))
      );
    },
    []
  );

  const setStashItemVolume = useCallback(
    (itemId: string, v: number) => {
      setStashItems((prev) =>
        prev.map((s) => (s.id === itemId ? { ...s, volume: v } : s))
      );
    },
    []
  );

  const addStashItem = useCallback(
    (audioId: string) => {
      setStashItems((prev) => [
        ...prev,
        {
          id: `stash_${Date.now()}`,
          audioId,
          label: `音频 ${prev.length + 1}`,
          createdAt: new Date().toISOString(),
        },
      ]);
    },
    []
  );

  const clearError = useCallback(() => {
    setLastError(null);
    setErrorNodeId(null);
  }, []);

  const runContextValue = useMemo(
    () => ({
      runChain,
      runningNodeId: chainRunningNodeId,
      lastError,
      errorNodeId,
      clearError,
      addStashItem,
      saveWorkspace,
    }),
    [runChain, chainRunningNodeId, lastError, errorNodeId, clearError, addStashItem, saveWorkspace]
  );

  return (
    <RunContext.Provider value={runContextValue}>
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-section">
          <h3>节点</h3>
          {Object.entries(nodeLabels).map(([type, label]) => (
            <button key={type} className="add-node-btn" onClick={() => addNode(type)} title={nodeDescriptions[type]}>
              <Plus size={12} /> {label}
            </button>
          ))}
        </div>

        <div className="sidebar-section">
          <h3>工作区</h3>
          {creating ? (
            <div className="workspace-create-inline">
              <input
                className="workspace-rename-input"
                value={newName}
                autoFocus
                placeholder="输入工作区名称..."
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") createNewWorkspace();
                  else if (e.key === "Escape") { setCreating(false); setNewName(""); }
                }}
              />
              <div className="workspace-create-actions">
                <button className="icon-btn" onClick={createNewWorkspace} title="确认创建">✓</button>
                <button className="icon-btn" onClick={() => { setCreating(false); setNewName(""); }} title="取消">✕</button>
              </div>
            </div>
          ) : (
            <button className="sidebar-btn" onClick={createNewWorkspace}>
              <FolderPlus size={12} /> 新建工作区
            </button>
          )}
          {workspace.workspaces.map((ws) => (
            <div
              key={ws.id}
              className={`workspace-item ${ws.id === workspace.activeId ? "active" : ""}`}
              onClick={() => {
                if (renamingId !== ws.id) loadWorkspace(ws.id);
              }}
              title={`点击加载: ${ws.name}`}
            >
              {renamingId === ws.id ? (
                <input
                  className="workspace-rename-input"
                  value={renameValue}
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && renameValue.trim()) {
                      await workspace.rename(ws.id, renameValue.trim());
                      setRenamingId(null);
                    } else if (e.key === "Escape") {
                      setRenamingId(null);
                    }
                  }}
                  onBlur={async () => {
                    if (renameValue.trim() && renameValue.trim() !== ws.name) {
                      await workspace.rename(ws.id, renameValue.trim());
                    }
                    setRenamingId(null);
                  }}
                />
              ) : (
                <span>{ws.name}</span>
              )}
              <div className="workspace-item-actions">
                <button
                  className="icon-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenamingId(ws.id);
                    setRenameValue(ws.name);
                  }}
                  title="重命名"
                >
                  <Pencil size={10} />
                </button>
                <button
                  className="delete-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`确定删除工作区 "${ws.name}" 吗？`)) {
                      workspace.remove(ws.id);
                    }
                  }}
                  title="删除"
                >
                  <Trash2 size={10} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="sidebar-section">
          <ModelLibraryPanel />
        </div>

        <div className="sidebar-actions">
          <button className="action-btn primary" onClick={runWorkflow} disabled={!!runningTaskId}>
            <Play size={14} /> {runningTaskId ? "生成中..." : "运行"}
          </button>
          <button className="action-btn" onClick={saveWorkspace} disabled={saving}>
            {saveSuccess ? (
              <><CheckCircle2 size={14} /> 已保存</>
            ) : (
              <><Save size={14} /> {saving ? "保存中..." : "保存"}</>
            )}
          </button>
        </div>
      </aside>

      <main className="canvas-area" ref={canvasRef}>
        {backendOffline && (
          <div className="error-banner" style={{ background: "#7c3aed" }}>
            <AlertTriangle size={14} />
            <span className="error-banner-text">后端服务未连接，请确认已运行 npm run dev</span>
          </div>
        )}
        {lastError && (
          <div className="error-banner">
            <AlertTriangle size={14} />
            <span className="error-banner-text">{lastError}</span>
            <button className="error-banner-close" onClick={() => setLastError(null)}>
              <X size={12} />
            </button>
          </div>
        )}
        <StreamingPlayer taskId={runningTaskId} />
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onInit={setRfInstance}
          nodeTypes={nodeTypes}
          onPaneContextMenu={onPaneContextMenu}
          onPaneClick={onPaneClick}
          panOnDrag={[1]}
          selectionOnDrag={false}
          fitView
        >
          <Controls />
          <MiniMap />
          <Background variant={BackgroundVariant.Dots} />
        </ReactFlow>
        {contextMenu.visible && (
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            screenX={contextMenu.screenX}
            screenY={contextMenu.screenY}
            onSelect={onContextMenuSelect}
            onClose={() => setContextMenu((prev) => ({ ...prev, visible: false }))}
          />
        )}
      </main>

      <aside className={`stash-panel ${stashOpen ? "open" : "closed"}`}>
        <button className="stash-toggle" onClick={() => setStashOpen(!stashOpen)}>
          {stashOpen ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          <Archive size={14} />
        </button>
        {stashOpen && (
          <div className="stash-content">
            <h3>暂存区</h3>
            {stashItems.map((item) => (
              <div key={item.id} className="stash-item">
                {renamingStashId === item.id ? (
                  <input
                    className="stash-rename-input"
                    value={renamingStashValue}
                    autoFocus
                    onChange={(e) => setRenamingStashValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && renamingStashValue.trim()) {
                        renameStashItem(item.id, renamingStashValue.trim());
                        setRenamingStashId(null);
                      } else if (e.key === "Escape") {
                        setRenamingStashId(null);
                      }
                    }}
                    onBlur={() => {
                      if (renamingStashValue.trim() && renamingStashValue.trim() !== item.label) {
                        renameStashItem(item.id, renamingStashValue.trim());
                      }
                      setRenamingStashId(null);
                    }}
                  />
                ) : (
                  <span
                    className="stash-item-label"
                    onClick={() => {
                      setRenamingStashId(item.id);
                      setRenamingStashValue(item.label);
                    }}
                    title="点击重命名"
                  >
                    {item.label}
                  </span>
                )}
                <StashPlayButton
                  audioId={item.audioId}
                  volume={typeof item.volume === "number" ? item.volume : 1}
                  onVolumeChange={(v) => setStashItemVolume(item.id, v)}
                />
                <a className="stash-icon-btn" href={api.audio.url(item.audioId)} download={`${item.audioId}.wav`} title="下载">
                  <Download size={12} />
                </a>
                <button className="stash-icon-btn stash-icon-delete" onClick={() => removeStashItem(item.id)} title="删除">
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
            {stashItems.length === 0 && <p className="stash-empty">暂无音频</p>}
          </div>
        )}
      </aside>
    </div>
    </RunContext.Provider>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <FlowEditor />
    </ReactFlowProvider>
  );
}
