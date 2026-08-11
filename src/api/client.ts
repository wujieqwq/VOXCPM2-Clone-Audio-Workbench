import type {
  ModelInfo,
  ModelLibraryInfo,
  TaskSummary,
  VoiceStyleTemplate,
  WorkspaceSummary,
  GpuInfo,
  StudioNode,
  StudioEdge,
} from "../types";

const API_BASE = "/api";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { "Content-Type": "application/json", ...options?.headers },
      ...options,
    });
  } catch (err) {
    if (err instanceof TypeError && err.message === "Failed to fetch") {
      throw new Error(
        "无法连接到后端服务，请确认后端已启动（在项目目录运行 npm run dev）"
      );
    }
    throw new Error(`网络请求失败: ${err}`);
  }
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API ${res.status}: ${body}`);
  }
  return res.json();
}

export const api = {
  models: {
    list: () => request<ModelInfo[]>("/models"),
    status: (id: string) => request<ModelInfo>(`/models/${id}/status`),
    capabilities: (id: string) => request<ModelInfo>(`/models/${id}/capabilities`),
    available: () => request<ModelLibraryInfo>("/models/available"),
    switch: (version: string) =>
      request<{ ok: boolean; active: string; changed: boolean }>(
        "/models/switch",
        { method: "POST", body: JSON.stringify({ version }) }
      ),
  },

  tasks: {
    submit: (nodes: StudioNode[], edges: StudioEdge[], targetNode?: string) =>
      request<TaskSummary>("/tasks", {
        method: "POST",
        body: JSON.stringify({
          nodes: nodes.map((n) => ({
            id: n.id,
            type: n.type,
            data: n.data,
          })),
          edges: edges.map((e) => ({
            id: e.id,
            source: e.source,
            sourceHandle: e.sourceHandle || "",
            target: e.target,
            targetHandle: e.targetHandle || "",
          })),
          target_node: targetNode || null,
        }),
      }),
    get: (id: string) => request<TaskSummary>(`/tasks/${id}`),
    cancel: (id: string) =>
      request<{ ok: boolean }>(`/tasks/${id}`, { method: "DELETE" }),
    streamUrl: (id: string) => `${API_BASE}/tasks/${id}/stream`,
  },

  audio: {
    url: (audioId: string) => `${API_BASE}/audio/${audioId}`,
  },

  workspaces: {
    list: () => request<WorkspaceSummary[]>("/workspaces"),
    create: (name: string, type = "board") =>
      request<WorkspaceSummary>("/workspaces", {
        method: "POST",
        body: JSON.stringify({ name, type }),
      }),
    get: (id: string) => request<Record<string, unknown>>(`/workspaces/${id}`),
    update: (id: string, data: Record<string, unknown>) =>
      request<Record<string, unknown>>(`/workspaces/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/workspaces/${id}`, { method: "DELETE" }),
  },

  templates: {
    voiceStyles: () => request<VoiceStyleTemplate[]>("/templates/voice-styles"),
  },

  system: {
    gpu: () => request<GpuInfo>("/system/gpu"),
    status: () =>
      request<{
        gpu: GpuInfo;
        loaded_model: string | null;
        available_models: ModelInfo[];
      }>("/system/status"),
  },
};

export function subscribeTask(
  taskId: string,
  onEvent: (data: TaskSummary) => void,
  onError?: (err: Error) => void
): () => void {
  const url = api.tasks.streamUrl(taskId);
  const es = new EventSource(url);

  es.onmessage = (e) => {
    try {
      const data = JSON.parse(e.data);
      onEvent(data);
      if (["completed", "failed", "cancelled"].includes(data.status)) {
        es.close();
      }
    } catch {
      /* ignore parse errors */
    }
  };

  es.onerror = () => {
    es.close();
    onError?.(new Error("与后端的实时连接断开，请检查后端服务是否正常运行"));
  };

  return () => es.close();
}
