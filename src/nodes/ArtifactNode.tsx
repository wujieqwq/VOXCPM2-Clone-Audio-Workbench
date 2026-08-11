import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { Download, Play, Archive, Trash2, Gauge } from "lucide-react";
import { useState } from "react";
import { api } from "../api/client";
import { useRunContext } from "../hooks/RunContext";
import { AudioPlayer } from "../components/AudioPlayer";

type ArtifactData = {
  label?: string;
  audioId?: string;
  sampleRate?: number;
  speed?: number;
};

const SPEED_MIN = 0.5;
const SPEED_MAX = 2.0;
const SPEED_STEP = 0.05;
const SPEED_DEFAULT = 1.0;

export function ArtifactNode({ data, id }: NodeProps) {
  const d = data as ArtifactData;
  const { addStashItem, saveWorkspace } = useRunContext();
  const { updateNodeData } = useReactFlow();
  const [speed, setSpeed] = useState<number>(
    typeof d.speed === "number" ? d.speed : SPEED_DEFAULT,
  );

  const handleDownload = () => {
    if (!d.audioId) return;
    const a = document.createElement("a");
    a.href = api.audio.url(d.audioId);
    a.download = `${d.audioId}.wav`;
    a.click();
  };

  const clearAudio = () => {
    updateNodeData(id, { audioId: undefined, sampleRate: undefined });
    setTimeout(() => saveWorkspace(), 0);
  };

  return (
    <div className="studio-node artifact-node">
      <Handle type="target" position={Position.Left} id="audio" />
      <div className="handle-label target-label">音频输入</div>
      <div className="node-header">
        <Play size={14} />
        <span>输出</span>
      </div>
      <div className="node-desc">接收生成的音频，可播放、下载或暂存</div>
      <div className="node-body">
        {d.audioId ? (
          <>
            <AudioPlayer src={api.audio.url(d.audioId)} />

            <div className="node-param-group">
              <div className="node-param-header">
                <label className="node-label">
                  <Gauge size={11} /> 语速
                </label>
                <span className="node-param-range">
                  {SPEED_MIN}~{SPEED_MAX}x 步长{SPEED_STEP}
                </span>
              </div>
              <div className="node-slider-wrap">
                <input
                  type="range"
                  className="node-slider"
                  min={SPEED_MIN}
                  max={SPEED_MAX}
                  step={SPEED_STEP}
                  value={speed}
                  onMouseDown={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setSpeed(v);
                    updateNodeData(id, { speed: v });
                  }}
                />
                <span className="node-slider-value">{speed.toFixed(2)}x</span>
              </div>
              <div className="node-param-hint">
                变速不变调。1.0x 为原速；调后需重新运行以应用，相同上游切换语速会走缓存（秒回）。
              </div>
            </div>

            <div className="node-actions">
              <button className="node-btn" onClick={handleDownload}>
                <Download size={12} /> 下载
              </button>
              <button className="node-btn" onClick={() => addStashItem(d.audioId!)}>
                <Archive size={12} /> 暂存
              </button>
              <button className="node-btn" onClick={clearAudio}>
                <Trash2 size={12} /> 删除
              </button>
            </div>
          </>
        ) : (
          <div className="node-placeholder">等待音频输入...</div>
        )}
      </div>
    </div>
  );
}
