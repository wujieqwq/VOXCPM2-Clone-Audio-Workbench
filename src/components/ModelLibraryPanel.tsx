import { useCallback, useEffect, useState } from "react";
import { HardDrive, RefreshCw, CheckCircle2, AlertTriangle } from "lucide-react";
import { api } from "../api/client";
import { notifyModelChanged } from "../hooks/useActiveModel";
import type { ModelLibraryInfo } from "../types";

export function ModelLibraryPanel() {
  const [library, setLibrary] = useState<ModelLibraryInfo | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    api.models
      .available()
      .then((lib) => {
        setLibrary(lib);
        setError(null);
      })
      .catch(() => setError("模型库信息获取失败"));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleSwitch = async (version: string) => {
    if (!library || version === library.active || switching) return;
    setSwitching(version);
    setMessage(null);
    setError(null);
    try {
      const res = await api.models.switch(version);
      if (res.ok) {
        setMessage(res.changed ? `已切换到 ${version}，下次生成时自动加载` : `${version} 已是当前模型`);
        refresh();
        notifyModelChanged();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "切换失败");
    } finally {
      setSwitching(null);
    }
  };

  return (
    <div className="model-library">
      <div className="model-library-header">
        <span className="model-library-title">
          <HardDrive size={12} /> 模型库
        </span>
        <button className="icon-btn" onClick={refresh} title="重新扫描模型库">
          <RefreshCw size={11} />
        </button>
      </div>

      {library && library.versions.length === 0 && (
        <div className="model-library-empty">
          模型库为空。请把模型文件夹放入
          <code className="model-library-path">{library.models_dir}</code>
          后点击刷新。
        </div>
      )}

      {library?.versions.map((v) => {
        const isActive = v.name === library.active;
        const isSwitching = switching === v.name;
        return (
          <button
            key={v.name}
            className={`model-version-item ${isActive ? "active" : ""} ${v.valid ? "" : "invalid"}`}
            disabled={!v.valid || isActive || !!switching}
            onClick={() => handleSwitch(v.name)}
            title={v.valid ? v.path : `${v.reason}：${v.path}`}
          >
            <span className="model-version-name">
              {isActive && <CheckCircle2 size={11} />}
              {!v.valid && <AlertTriangle size={11} />}
              {v.name}
            </span>
            <span className="model-version-meta">
              {v.valid
                ? isSwitching
                  ? "切换中..."
                  : isActive
                    ? "使用中"
                    : `${v.size_gb} GB`
                : v.reason}
            </span>
          </button>
        );
      })}

      {message && <div className="model-library-msg ok">{message}</div>}
      {error && <div className="model-library-msg err">{error}</div>}
    </div>
  );
}
