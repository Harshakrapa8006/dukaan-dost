// Dukaan Dost — swappable voice input layers.
//
// The app holds a `voiceLayer` field (one of VoiceLayerName) plus a language
// toggle ("hi-IN" | "te-IN" | "en-IN"). Each layer is a mic- or passive-based
// source of dictation that the NLU parser consumes via TranscriptEvent.
//
// Note on terminology (src/core/domain/types.ts): a parsed utterance is a
// `Transcript` whose `via` field records the channel. This module's
// `TranscriptEvent.via` is the *layer* name ("webspeech" maps to the domain's
// "voice", "typed" -> "typed", etc.).

/** All input layers the app can switch between. */
export type VoiceLayerName = "webspeech" | "wispr" | "whisper" | "typed";

/** One piece of dictated text (interim or final) flowing to the app. */
export interface TranscriptEvent {
  text: string;
  confidence?: number; // 0..1 when the layer reports it
  lang?: string; // BCP-47 tag the layer was given, e.g. "hi-IN"
  final: boolean; // true = authoritative, safe to parse
  via: VoiceLayerName;
}

/** Options + callbacks passed into layer.start(). */
export interface LayerOpts {
  lang: "hi-IN" | "te-IN" | "en-IN";
  onResult: (e: TranscriptEvent) => void;
  onEnd: (ok: boolean) => void; // ok=true: session ended normally
  onError: (msg: string) => void;
}

/**
 * A swappable dictation source.
 *
 * - `micBased` layers grab the microphone; the app must call
 *   `setEnabled(false)` while TTS is speaking so the mic can't eat its own
 *   voice. Passive layers ignore setEnabled.
 * - `available()` is a cheap, synchronous capability check; async prep work
 *   (e.g. model download) is the layer's own business and reported via
 *   onResult/onEnd/onError at start() time.
 */
export interface VoiceLayer {
  name: VoiceLayerName;
  label: string; // human-facing, e.g. "Web Speech"
  micBased: boolean; // true = uses the mic; false = passive (typed/wispr)
  available: () => boolean;
  start: (o: LayerOpts) => void;
  stop: () => void;
  isRunning: () => boolean;
  /** Mic off while TTS speaks. Disabling while running stops the layer. */
  setEnabled: (b: boolean) => void;
}
