import { useEffect, useState } from "react";
import { api } from "../api/client";

const EVT = "voice-studio:model-changed";

let cached: string | null = null;
let inFlight: Promise<string | null> | null = null;

function load(): Promise<string | null> {
  if (inFlight) return inFlight;
  inFlight = api.models
    .available()
    .then((lib) => {
      cached = lib.active ?? null;
      return cached;
    })
    .catch(() => null)
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** 读取当前激活的模型版本名称（全站共享一次请求，随左下角面板切换自动刷新）。 */
export function useActiveModelVersion() {
  const [active, setActive] = useState<string | null>(cached);
  useEffect(() => {
    let alive = true;
    const apply = (v: string | null) => {
      if (alive) setActive(v);
    };
    if (cached == null) {
      load().then(apply);
    } else {
      apply(cached);
    }
    const onEvt = () => load().then(apply);
    window.addEventListener(EVT, onEvt);
    return () => {
      alive = false;
      window.removeEventListener(EVT, onEvt);
    };
  }, []);
  return { active };
}

/** 模型版本切换成功后调用，通知所有徽章刷新。 */
export function notifyModelChanged() {
  window.dispatchEvent(new Event(EVT));
}
