import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { Wand2, AlertTriangle, Loader2, Play } from "lucide-react";
import { useState } from "react";
import { useRunContext } from "../hooks/RunContext";
import { ModelVersionBadge } from "../components/ModelVersionBadge";
import type { ParameterRange } from "../types";

type VoiceDesignData = {
  label?: string;
  model_id?: string;
  description?: string;
  cfg_value?: number;
  inference_timesteps?: number;
};

const DEFAULT_RANGES: Record<string, ParameterRange> = {
  cfg_value: { min: 1, max: 5, step: 0.5, default: 2.0, description: "控制生成音频与声音描述的匹配度" },
  inference_timesteps: { min: 5, max: 30, step: 1, default: 10, description: "扩散去噪步数" },
};

export function VoiceDesignNode({ data, id }: NodeProps) {
  const d = data as VoiceDesignData;
  const { runChain, runningNodeId, lastError, errorNodeId, clearError } = useRunContext();
  const isRunning = runningNodeId === id;
  const nodeError = errorNodeId === id ? lastError : null;
  const { updateNodeData } = useReactFlow();

  const [cfgValue, setCfgValue] = useState(d.cfg_value ?? 2.0);
  const [timesteps, setTimesteps] = useState(d.inference_timesteps ?? 10);

  const cfgRange = DEFAULT_RANGES.cfg_value;
  const stepsRange = DEFAULT_RANGES.inference_timesteps;

  return (
    <div className="studio-node voice-design-node">
      <Handle type="target" position={Position.Left} id="style" style={{ top: "35%" }} />
      <div className="handle-label target-label" style={{ top: "35%" }}>风格（可选）</div>
      <Handle type="target" position={Position.Left} id="text" style={{ top: "65%" }} />
      <div className="handle-label target-label" style={{ top: "65%" }}>内容文本</div>
      <div className="node-header">
        <Wand2 size={14} />
        <span>语音设计</span>
        {isRunning && <Loader2 size={12} className="spin" />}
      </div>
      <div className="node-desc">无需参考音频，用自然语言描述即可创造全新声音</div>
      <div className="node-body">
        <ModelVersionBadge />
        <label className="node-label">声音描述（如：年轻女性，温柔甜美）</label>
        <textarea
          className="node-textarea"
          rows={2}
          placeholder="如：年轻女性，温柔甜美"
          defaultValue={d.description || ""}
          onChange={(e) => {
            updateNodeData(id, { description: e.target.value });
          }}
        />

        <div className="node-param-group">
          <div className="node-param-header">
            <label className="node-label">引导强度 (CFG)</label>
            <span className="node-param-range">{cfgRange.min}~{cfgRange.max} 步长{cfgRange.step}</span>
          </div>
          <div className="node-slider-wrap">
            <input
              type="range"
              className="node-slider"
              min={cfgRange.min}
              max={cfgRange.max}
              step={cfgRange.step}
              value={cfgValue}
              onMouseDown={(e) => e.stopPropagation()}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setCfgValue(v);
                updateNodeData(id, { cfg_value: v });
              }}
            />
            <span className="node-slider-value">{cfgValue}</span>
          </div>
          <div className="node-param-hint">{cfgRange.description}</div>
        </div>

        <div className="node-param-group">
          <div className="node-param-header">
            <label className="node-label">推理步数</label>
            <span className="node-param-range">{stepsRange.min}~{stepsRange.max}</span>
          </div>
          <div className="node-slider-wrap">
            <input
              type="range"
              className="node-slider"
              min={stepsRange.min}
              max={stepsRange.max}
              step={stepsRange.step}
              value={timesteps}
              onMouseDown={(e) => e.stopPropagation()}
              onChange={(e) => {
                const v = parseInt(e.target.value);
                setTimesteps(v);
                updateNodeData(id, { inference_timesteps: v });
              }}
            />
            <span className="node-slider-value">{timesteps}</span>
          </div>
          <div className="node-param-hint">{stepsRange.description}</div>
        </div>

        {nodeError && (
          <div className="node-error" onClick={clearError}>
            <AlertTriangle size={11} /> {nodeError}
          </div>
        )}
        {isRunning && (
          <div className="node-progress">
            <div className="node-progress-bar">
              <div className="node-progress-fill" style={{ width: "100%" }} />
            </div>
          </div>
        )}
        <button
          className="node-run-btn"
          onClick={() => { clearError(); runChain(id); }}
          disabled={isRunning}
        >
          <Play size={12} /> {isRunning ? "生成中..." : "运行此链路"}
        </button>
      </div>
      <Handle type="source" position={Position.Right} id="audio" />
      <div className="handle-label source-label">生成音频</div>
    </div>
  );
}
