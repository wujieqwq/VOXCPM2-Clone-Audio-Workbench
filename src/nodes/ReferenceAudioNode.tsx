import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { FileAudio, X } from "lucide-react";
import { useRef, useState } from "react";
import { AudioPlayer } from "../components/AudioPlayer";
import { useRunContext } from "../hooks/RunContext";

type RefAudioData = {
  label?: string;
  audioPath?: string;
  audioBase64?: string;
  audioName?: string;
  transcript?: string;
};

export function ReferenceAudioNode({ data, id }: NodeProps) {
  const d = data as RefAudioData;
  const fileRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState<string | null>(d.audioName || null);
  const { updateNodeData } = useReactFlow();
  const { saveWorkspace } = useRunContext();

  const resolvedPreviewUrl = previewUrl
    || (d.audioBase64 ? `data:audio/wav;base64,${d.audioBase64}` : null)
    || (d.audioPath ? `/api/audio/${d.audioPath}` : null);
  const hasAudio = !!resolvedPreviewUrl;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(",")[1];
      updateNodeData(id, { audioBase64: base64, audioName: file.name, audioPath: undefined });
      setAudioName(file.name);
      setPreviewUrl(URL.createObjectURL(file));
    };
    reader.readAsDataURL(file);
  };

  const clearAudio = () => {
    updateNodeData(id, { audioBase64: undefined, audioName: undefined, audioPath: undefined });
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setAudioName(null);
    setTimeout(() => saveWorkspace(), 0);
  };

  return (
    <div className="studio-node ref-audio-node">
      <div className="node-header">
        <FileAudio size={14} />
        <span>参考音频</span>
      </div>
      <div className="node-desc">上传参考音频，作为声音克隆的音色来源</div>
      <div className="node-body">
        {!hasAudio ? (
          <div className="node-audio-actions">
            <button className="node-btn" onClick={() => fileRef.current?.click()}>
              上传音频
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="audio/*"
              style={{ display: "none" }}
              onChange={handleFile}
            />
          </div>
        ) : (
          <div className="node-audio-preview">
            <div className="node-audio-header">
              <span className="node-audio-name">📎 {audioName}</span>
              <button className="node-btn-icon" onClick={clearAudio} title="删除音频">
                <X size={12} />
              </button>
            </div>
            <AudioPlayer src={resolvedPreviewUrl!} />
          </div>
        )}
        <label className="node-label">参考音频文本（可选，终极克隆时使用）</label>
        <textarea
          className="node-textarea"
          rows={2}
          placeholder="输入参考音频对应的文字内容..."
          defaultValue={d.transcript || ""}
          onChange={(e) => {
            updateNodeData(id, { transcript: e.target.value });
          }}
        />
      </div>
      <Handle type="source" position={Position.Right} id="audio" />
      <div className="handle-label source-label">音频输出</div>
    </div>
  );
}