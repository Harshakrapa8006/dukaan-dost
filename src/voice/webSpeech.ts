// Dukaan Dost — default voice layer: the browser's Web Speech API.
//
// Chrome/Edge/Safari expose `window.SpeechRecognition` (or the webkit-
// prefixed form). No @types are installed, so we cast defensively to `any`
// at the one place we touch the API.

import { VoiceLayer, TranscriptEvent } from "./types";

// Narrow any-cast: type-checks without @types/speech-recognition.
const SR: any =
  (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

let enabled = true; // mic must be off while TTS is speaking
let rec: any = null;
let running = false;

export const webSpeech: VoiceLayer = {
  name: "webspeech",
  label: "Web Speech",
  micBased: true,

  /** Synchronous capability check: does the browser ship the API at all? */
  available: () => typeof SR !== "undefined",

  start(o) {
    if (!enabled || running) {
      o.onEnd(false);
      o.onError(enabled ? "webSpeech already running" : "webSpeech disabled");
      return;
    }
    if (!SR) {
      o.onEnd(false);
      o.onError("SpeechRecognition not supported in this browser");
      return;
    }
    try {
      rec = new SR();
      rec.lang = o.lang;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.continuous = false;

      rec.onresult = (ev: any) => {
        const r = ev.results && ev.results[0];
        const a = r && r[0];
        if (!a) return;
        const e: TranscriptEvent = {
          text: a.transcript,
          confidence:
            typeof a.confidence === "number" ? a.confidence : undefined,
          lang: o.lang,
          final: ev.final ? true : false,
          via: "webspeech",
        };
        o.onResult(e);
      };

      rec.onend = () => {
        running = false;
        rec = null;
        o.onEnd(true);
      };

      rec.onerror = (ev: any) => {
        const code = (ev && ev.error) || "unknown";
        o.onError(`speech error: ${String(code)}`);
      };

      rec.start();
      running = true;
    } catch (err) {
      running = false;
      rec = null;
      o.onEnd(false);
      o.onError(err instanceof Error ? err.message : String(err));
    }
  },

  stop() {
    if (rec) {
      try {
        rec.stop();
      } catch {
        /* already ended */
      }
    }
  },

  isRunning: () => running,

  setEnabled(b: boolean) {
    enabled = b;
    // Mic must be off while TTS is speaking: disabling mid-recording stops it.
    if (b === false && running) this.stop();
  },
};
