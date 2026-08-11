import type { NodeTypes } from "@xyflow/react";
import { ReferenceAudioNode } from "./ReferenceAudioNode";
import { VoiceStyleNode } from "./VoiceStyleNode";
import { PromptNode } from "./PromptNode";
import { VoiceCloneNode } from "./VoiceCloneNode";
import { VoiceDesignNode } from "./VoiceDesignNode";
import { UltimateCloneNode } from "./UltimateCloneNode";
import { ArtifactNode } from "./ArtifactNode";

export const nodeTypes: NodeTypes = {
  referenceAudio: ReferenceAudioNode,
  voiceStyle: VoiceStyleNode,
  prompt: PromptNode,
  voiceClone: VoiceCloneNode,
  voiceDesign: VoiceDesignNode,
  ultimateClone: UltimateCloneNode,
  artifact: ArtifactNode,
};
