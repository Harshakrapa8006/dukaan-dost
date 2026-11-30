// Dukaan Dost — voice layer registry.
//
// The app holds `voiceLayer` (one of these) plus a lang toggle; whichever
// layer is selected drives input, and the parser is fed via the same
// TranscriptEvent contract.

import type { VoiceLayer, VoiceLayerName } from "./types";
import { webSpeech } from "./webSpeech";
import { wisprLayer } from "./wispr";
import { whisper } from "./whisper";
import { typed } from "./typed";

// Type-only re-exports (isolatedModules-safe: types via `export type`).
export type {
  VoiceLayer,
  VoiceLayerName,
  TranscriptEvent,
  LayerOpts,
} from "./types";
// Value re-exports.
export { webSpeech } from "./webSpeech";
export { wisprLayer, attach as wisprAttach } from "./wispr";
export { whisper, loadWhisper } from "./whisper";
export { typed } from "./typed";

/** All swappable layers, in preference order (webspeech is the default). */
export const VOICE_LAYERS: VoiceLayer[] = [webSpeech, wisprLayer, whisper, typed];

/** Look up a layer by name; falls back to the default (webspeech). */
export function getLayer(name: VoiceLayerName): VoiceLayer {
  return VOICE_LAYERS.find((l) => l.name === name) ?? webSpeech;
}

/** The app's active-layer selector — the UI persists one of these. */
export interface ActiveLayer {
  /** Currently selected layer. */
  name: VoiceLayerName;
  /** The language toggle that start() receives. */
  lang: "hi-IN" | "te-IN" | "en-IN";
}
