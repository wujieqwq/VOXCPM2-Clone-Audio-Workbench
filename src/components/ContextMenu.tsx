import { useEffect, useRef, useState } from "react";
import type { XYPosition } from "@xyflow/react";

type Props = {
  x: number;
  y: number;
  screenX: number;
  screenY: number;
  onSelect: (type: string) => void;
  onClose: () => void;
};

const nodeMenuItems = [
  { type: "referenceAudio", label: "参考音频", desc: "上传/录制参考音频", icon: "🎤" },
  { type: "voiceStyle", label: "语音风格", desc: "描述语气风格", icon: "✨" },
  { type: "prompt", label: "内容文本", desc: "输入合成文本", icon: "📝" },
  { type: "voiceClone", label: "语音克隆", desc: "克隆音色+风格控制", icon: "🔊" },
  { type: "voiceDesign", label: "语音设计", desc: "用描述创造声音", icon: "🪄" },
  { type: "ultimateClone", label: "终极克隆", desc: "完美复刻所有细节", icon: "🎙️" },
  { type: "artifact", label: "输出", desc: "播放/下载/暂存", icon: "▶️" },
];

export function ContextMenu({ x, y, screenX, screenY, onSelect, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [onClose]);

  const menuStyle: React.CSSProperties = {
    position: "fixed",
    left: screenX,
    top: screenY,
    zIndex: 9999,
  };

  return (
    <div ref={ref} className="context-menu" style={menuStyle}>
      <div className="context-menu-title">添加节点</div>
      {nodeMenuItems.map((item, idx) => (
        <div
          key={item.type}
          className={`context-menu-item ${hoveredIdx === idx ? "hovered" : ""}`}
          onMouseEnter={() => setHoveredIdx(idx)}
          onMouseLeave={() => setHoveredIdx(null)}
          onClick={() => {
            onSelect(item.type);
            onClose();
          }}
        >
          <span className="context-menu-icon">{item.icon}</span>
          <div className="context-menu-text">
            <span className="context-menu-label">{item.label}</span>
            <span className="context-menu-desc">{item.desc}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
