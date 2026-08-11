import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { BookOpen } from "lucide-react";

type PromptData = {
  label?: string;
  text?: string;
};

export function PromptNode({ data, id }: NodeProps) {
  const d = data as PromptData;
  const { updateNodeData } = useReactFlow();

  return (
    <div className="studio-node prompt-node">
      <Handle type="target" position={Position.Left} id="in" />
      <div className="handle-label target-label">输入（可选）</div>
      <div className="node-header">
        <BookOpen size={14} />
        <span>内容文本</span>
      </div>
      <div className="node-desc">输入要合成为语音的文本内容</div>
      <div className="node-body">
        <textarea
          className="node-textarea"
          rows={4}
          placeholder="输入要合成的文本..."
          defaultValue={d.text || ""}
          onChange={(e) => {
            updateNodeData(id, { text: e.target.value });
          }}
        />
      </div>
      <Handle type="source" position={Position.Right} id="text" />
      <div className="handle-label source-label">文本输出</div>
    </div>
  );
}
