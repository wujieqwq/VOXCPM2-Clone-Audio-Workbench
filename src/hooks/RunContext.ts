import { createContext, useContext } from "react";

type RunContextType = {
  runChain: (nodeId: string) => void;
  runningNodeId: string | null;
  lastError: string | null;
  errorNodeId: string | null;
  clearError: () => void;
  addStashItem: (audioId: string) => void;
  saveWorkspace: () => void;
};

export const RunContext = createContext<RunContextType>({
  runChain: () => {},
  runningNodeId: null,
  lastError: null,
  errorNodeId: null,
  clearError: () => {},
  addStashItem: () => {},
  saveWorkspace: () => {},
});

export function useRunContext() {
  return useContext(RunContext);
}
