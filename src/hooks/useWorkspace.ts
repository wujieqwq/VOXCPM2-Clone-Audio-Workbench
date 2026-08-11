import { useState, useEffect, useCallback } from "react";
import { api } from "../api/client";
import type { WorkspaceSummary } from "../types";

export function useWorkspace() {
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.workspaces.list();
      setWorkspaces(list);
    } catch {
      /* ignore */
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const create = async (name: string) => {
    const ws = await api.workspaces.create(name);
    setActiveId(ws.id);
    await refresh();
    return ws;
  };

  const remove = async (id: string) => {
    await api.workspaces.delete(id);
    if (activeId === id) setActiveId(null);
    await refresh();
  };

  const save = async (id: string, data: Record<string, unknown>) => {
    await api.workspaces.update(id, data);
    await refresh();
  };

  const rename = async (id: string, name: string) => {
    await api.workspaces.update(id, { name });
    await refresh();
  };

  const load = async (id: string) => {
    setActiveId(id);
    const data = await api.workspaces.get(id);
    return data;
  };

  return {
    workspaces,
    activeId,
    setActiveId,
    loading,
    create,
    remove,
    save,
    rename,
    load,
    refresh,
  };
}
