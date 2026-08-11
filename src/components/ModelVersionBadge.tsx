import { Layers } from "lucide-react";
import { useActiveModelVersion } from "../hooks/useActiveModel";

/** 节点内只读的"当前模型版本"徽章，取代原先的下拉选择框。版本切换统一在左下角「模型库」面板。 */
export function ModelVersionBadge() {
  const { active } = useActiveModelVersion();
  return (
    <div className="node-model-badge" title="在左下角「模型库」面板切换模型版本">
      <Layers size={11} />
      <span className="node-model-name">模型：{active ?? "—"}</span>
      <span className="node-model-hint">左下角切换</span>
    </div>
  );
}
