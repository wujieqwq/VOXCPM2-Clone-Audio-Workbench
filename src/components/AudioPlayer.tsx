import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Pause, Volume2, VolumeX } from "lucide-react";

type AudioPlayerProps = {
  src: string;
  /** 紧凑模式:隐藏音量条与文件名,高度更小(用于节点内空间受限场景) */
  compact?: boolean;
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/**
 * 通用可拖拽进度条 / 音量条。
 * 通过 pointer events 统一处理鼠标和触摸,挂载全局监听以保证拖出元素后仍能继续拖动。
 */
function useDrag(
  railRef: React.RefObject<HTMLDivElement | null>,
  onChange: (ratio: number) => void,
) {
  const draggingRef = useRef(false);

  const updateFromEvent = useCallback(
    (clientX: number) => {
      const rail = railRef.current;
      if (!rail) return;
      const rect = rail.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      onChange(ratio);
    },
    [railRef, onChange],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.preventDefault();
      draggingRef.current = true;
      railRef.current?.setPointerCapture?.(e.pointerId);
      updateFromEvent(e.clientX);
    },
    [railRef, updateFromEvent],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      e.stopPropagation();
      updateFromEvent(e.clientX);
    },
    [updateFromEvent],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      e.stopPropagation();
      draggingRef.current = false;
      try {
        railRef.current?.releasePointerCapture?.(e.pointerId);
      } catch {
        /* pointer id 可能已释放,忽略 */
      }
    },
    [railRef],
  );

  return { onPointerDown, onPointerMove, onPointerUp };
}

export function AudioPlayer({ src, compact }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const progressRailRef = useRef<HTMLDivElement | null>(null);
  const volumeRailRef = useRef<HTMLDivElement | null>(null);

  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [ready, setReady] = useState(false);

  // 进度拖动期间暂停 timeupdate 回写,避免数值跳变
  const seekingRef = useRef(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoaded = () => {
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
      setReady(true);
    };
    const onTime = () => {
      if (!seekingRef.current) setCurrent(audio.currentTime);
    };
    const onEnd = () => {
      setPlaying(false);
      setCurrent(0);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("durationchange", onLoaded);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("ended", onEnd);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);

    return () => {
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("durationchange", onLoaded);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("ended", onEnd);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
    };
  }, []);

  // src 切换时重置状态
  useEffect(() => {
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
    setReady(false);
  }, [src]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().catch(() => {
        /* 自动播放策略拒绝时静默处理 */
      });
    } else {
      audio.pause();
    }
  }, []);

  const seekToRatio = useCallback((ratio: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const d = Number.isFinite(audio.duration) ? audio.duration : 0;
    const target = ratio * d;
    if (Number.isFinite(target)) {
      audio.currentTime = target;
      setCurrent(target);
    }
  }, []);

  const setVolumeRatio = useCallback((ratio: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const v = Math.min(1, Math.max(0, ratio));
    audio.volume = v;
    setVolume(v);
    if (v > 0 && audio.muted) {
      audio.muted = false;
      setMuted(false);
    }
  }, []);

  const toggleMute = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = !audio.muted;
    audio.muted = next;
    setMuted(next);
  }, []);

  const progress = useDrag(progressRailRef, (ratio) => {
    seekingRef.current = true;
    setCurrent(ratio * (Number.isFinite(duration) ? duration : 0));
    seekToRatio(ratio);
  });
  const volumeDrag = useDrag(volumeRailRef, setVolumeRatio);

  // 拖动结束后让 timeupdate 重新接管
  useEffect(() => {
    if (!seekingRef.current) return;
    const id = window.setTimeout(() => {
      seekingRef.current = false;
    }, 120);
    return () => window.clearTimeout(id);
  }, [current]);

  const progressRatio = duration > 0 ? current / duration : 0;
  const volumeRatio = muted ? 0 : volume;

  return (
    <div
      className={`audio-player ${compact ? "audio-player-compact" : ""}`}
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <audio ref={audioRef} src={src} preload="metadata" />

      <div className="ap-row ap-main-row">
        <button
          className="ap-play-btn"
          onClick={togglePlay}
          onPointerDown={(e) => e.stopPropagation()}
          title={playing ? "暂停" : "播放"}
          aria-label={playing ? "暂停" : "播放"}
        >
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </button>

        <div className="ap-times">
          <span className="ap-time ap-time-current">{formatTime(current)}</span>
          <span className="ap-time-sep">/</span>
          <span className="ap-time ap-time-duration">
            {ready ? formatTime(duration) : "--:--"}
          </span>
        </div>

        <div
          className="ap-rail ap-progress-rail"
          ref={progressRailRef}
          onPointerDown={progress.onPointerDown}
          onPointerMove={progress.onPointerMove}
          onPointerUp={progress.onPointerUp}
          onPointerCancel={progress.onPointerUp}
        >
          <div className="ap-track" />
          <div className="ap-fill" style={{ width: `${progressRatio * 100}%` }} />
          <div
            className="ap-thumb"
            style={{ left: `${progressRatio * 100}%` }}
          />
        </div>
      </div>

      {!compact && (
        <div className="ap-row ap-volume-row">
          <button
            className="ap-mute-btn"
            onClick={toggleMute}
            onPointerDown={(e) => e.stopPropagation()}
            title={muted ? "取消静音" : "静音"}
            aria-label={muted ? "取消静音" : "静音"}
          >
            {muted || volume === 0 ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>
          <div
            className="ap-rail ap-volume-rail"
            ref={volumeRailRef}
            onPointerDown={volumeDrag.onPointerDown}
            onPointerMove={volumeDrag.onPointerMove}
            onPointerUp={volumeDrag.onPointerUp}
            onPointerCancel={volumeDrag.onPointerUp}
          >
            <div className="ap-track" />
            <div className="ap-fill" style={{ width: `${volumeRatio * 100}%` }} />
            <div
              className="ap-thumb"
              style={{ left: `${volumeRatio * 100}%` }}
            />
          </div>
          <span className="ap-volume-value">{Math.round(volumeRatio * 100)}</span>
        </div>
      )}
    </div>
  );
}
