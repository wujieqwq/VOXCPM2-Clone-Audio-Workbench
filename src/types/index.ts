export type ParameterRange = {
  min: number;
  max: number;
  step: number;
  default: number;
  description: string;
};

export type ModelCapabilities = {
  voice_design: boolean;
  controllable_clone: boolean;
  ultimate_clone: boolean;
  streaming: boolean;
  style_control: boolean;
  languages: string[];
  parameter_ranges: Record<string, ParameterRange>;
};

export type ModelInfo = {
  model_id: string;
  display_name: string;
  is_loaded: boolean;
  vram_required_gb: number;
  capabilities: ModelCapabilities;
};

export type VoiceStyleTemplate = {
  id: string;
  name: string;
  description: string;
  category: string;
};

export type WorkspaceSummary = {
  id: string;
  name: string;
  type: string;
  created_at: string;
  updated_at: string;
  node_count?: number;
  edge_count?: number;
  stash_count?: number;
};

export type TaskStatus = "pending" | "running" | "completed" | "failed" | "cancelled";

export type TaskSummary = {
  id: string;
  status: TaskStatus;
  current_step: string | null;
  error: string | null;
  steps: Record<string, {
    type: string;
    status: TaskStatus;
    result: Record<string, unknown> | null;
    error: string | null;
  }>;
};

export type ModelVersionInfo = {
  name: string;
  path: string;
  valid: boolean;
  reason: string;
  size_gb: number;
  model_type: string;
};

export type ModelLibraryInfo = {
  models_dir: string;
  active: string;
  versions: ModelVersionInfo[];
};

export type GpuInfo = {
  available: boolean;
  reason?: string;
  device_count?: number;
  current_name?: string;
  current_vram_gb?: number;
  vram_sufficient?: boolean;
  cuda_version?: string;
};

export type StudioNodeData = {
  label?: string;
  [key: string]: unknown;
};

export type StudioNode = {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: StudioNodeData;
};

export type StudioEdge = {
  id: string;
  source: string;
  sourceHandle?: string;
  target: string;
  targetHandle?: string;
};

export type StashItem = {
  id: string;
  audioId: string;
  label: string;
  createdAt: string;
  volume?: number;
};
