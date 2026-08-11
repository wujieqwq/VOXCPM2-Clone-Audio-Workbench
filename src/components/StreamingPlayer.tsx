import { useMemo } from "react";

type Props = {
  taskId: string | null;
};

export function StreamingPlayer({ taskId }: Props) {
  const status = useMemo(() => {
    if (!taskId) return "idle" as const;
    return "streaming" as const;
  }, [taskId]);

  return (
    <div className="streaming-player">
      {status === "streaming" && <span className="streaming-indicator">⏳ 生成中...</span>}
    </div>
  );
}
