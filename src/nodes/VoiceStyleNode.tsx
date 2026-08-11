import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { VoiceStyleTemplate } from "../types";

type VoiceStyleData = {
  label?: string;
  style?: string;
};

export function VoiceStyleNode({ data, id }: NodeProps) {
  const d = data as VoiceStyleData;
  const [templates, setTemplates] = useState<VoiceStyleTemplate[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const { updateNodeData } = useReactFlow();

  useEffect(() => {
    api.templates.voiceStyles().then(setTemplates).catch(() => {});
  }, []);

  const applyTemplate = (t: VoiceStyleTemplate) => {
    updateNodeData(id, { style: t.description });
    setShowTemplates(false);
  };

  return (
    <div className="studio-node voice-style-node">
      <Handle type="target" position={Position.Left} id="in" />
      <div className="handle-label target-label">输入（可选）</div>
      <div className="node-header">
        <Sparkles size={14} />
        <span>语音风格</span>
      </div>
      <div className="node-desc">用自然语言描述期望的语气、情感、语速等风格特征</div>
      <div className="node-body">
        <textarea
          className="node-textarea"
          rows={3}
          placeholder="描述语气风格，如：温柔地，语速稍慢"
          value={d.style || ""}
          onChange={(e) => {
            updateNodeData(id, { style: e.target.value });
          }}
        />
        <button className="node-btn" onClick={() => setShowTemplates(!showTemplates)}>
          📋 风格模板 ▾
        </button>
        {showTemplates && (
          <div className="template-list">
            {templates.map((t) => (
              <div
                key={t.id}
                className="template-item"
                onClick={() => applyTemplate(t)}
              >
                <strong>{t.name}</strong>
                <span>{t.description}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Right} id="style" />
      <div className="handle-label source-label">风格输出</div>
    </div>
  );
}
