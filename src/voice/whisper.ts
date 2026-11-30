// Dukaan Dost — Whisper layer: fully offline on-device ASR via
// @xenova/transformers (Transformers.js). No server, no network after the
// one-time model download.
//
// Usage:
//   await loadWhisper();            // first call downloads + caches the model
//   whisper.start({ lang, ... });   // starts mic capture
//   whisper.stop();                 // the app triggers this; we transcribe
//
// Model cost: Xenova/whisper-small is ~10–50 MB on first run; the library
// caches weights to IndexedDB, so subsequent runs need no network.

import { VoiceLayer, LayerOpts } from "./types";

// Cached pipeline (module scope — one model for the whole app).
let pipeline: any = null;
let ready = false;
let defaultLanguage = "hi"; // last lang passed to loadWhisper()

let enabled = true; // mic off while TTS is speaking
let running = false;
let recorder: any = null;
let recMime = "";
let chunks: Blob[] = [];

/**
 * Download + warm up the ASR pipeline.
 *
 * Tries WebGPU first (fast on capable machines) and falls back to WASM.
 * The first call downloads the model (~10–50 MB for whisper-small); the
 * library caches it to IndexedDB, so after that there's no network use.
 *
 * @param modelId Hugging Face / Xenova model id, e.g. "Xenova/whisper-small"
 * @param lang    Default whisper language code ("hi"/"te"/"en"); used when a
 *                start() call doesn't carry a lang.
 */
export async function loadWhisper(
  modelId = "Xenova/whisper-small",
  lang = "hi"
) {
  const mod: any = await import("@xenova/transformers");
  defaultLanguage = lang;
  let p: any;
  try {
    // WebGPU is optional in the v2.x API — init it when the build exposes it.
    if (mod.WebGPU && typeof mod.WebGPU.init === "function") {
      await mod.WebGPU.init();
    }
    p = await mod.pipeline("automatic-speech-recognition", modelId, {
      device: "webgpu",
    });
  } catch {
    // No WebGPU (or failed init) — WASM always works in the browser.
    p = await mod.pipeline("automatic-speech-recognition", modelId, {
      device: "wasm",
    });
  }
  pipeline = p;
  ready = true;
  return p;
}

/** "hi-IN" -> "hi" (the short codes whisper accepts). */
function langCode(o: LayerOpts): string {
  const l = o.lang ? o.lang.split("-")[0] : defaultLanguage;
  return l || defaultLanguage;
}

async function beginRecording(o: LayerOpts) {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = [];
    // Opus-in-webm decodes cleanly via AudioContext.decodeAudioData in
    // Chromium/Safari; pick whatever the recorder supports.
    recMime =
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
    recorder = new MediaRecorder(stream, { mimeType: recMime });
    running = true;
    recorder.ondataavailable = (ev: any) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      void finishRecording(o, stream);
    };
    recorder.start();
  } catch (err) {
    running = false;
    recorder = null;
    o.onError(err instanceof Error ? err.message : String(err));
    o.onEnd(false);
  }
}

/**
 * MediaRecorder hands us opus/webm — whisper wants 16 kHz mono PCM, so
 * decode + resample via an OfflineAudioContext.
 */
async function decodeTo16kMono(blob: Blob): Promise<Float32Array> {
  const bytes = await blob.arrayBuffer();
  const AC: any =
    (window as any).AudioContext || (window as any).webkitAudioContext;
  const ctx = new AC();
  try {
    const decoded = await ctx.decodeAudioData(bytes.slice(0));
    const off = new OfflineAudioContext(
      1,
      Math.max(1, Math.ceil(decoded.duration * 16000)),
      16000
    );
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start(0);
    const rendered = await off.startRendering();
    return rendered.getChannelData(0);
  } finally {
    void ctx.close();
  }
}

async function finishRecording(o: LayerOpts, stream: MediaStream) {
  stream.getTracks().forEach((t) => t.stop());
  recorder = null;
  running = false;

  // Mic was gated off (TTS speaking) — drop the capture, don't transcribe.
  if (!enabled) {
    chunks = [];
    o.onEnd(false);
    return;
  }

  const blob = new Blob(chunks, { type: recMime });
  chunks = [];
  if (blob.size === 0) {
    o.onError("no audio captured");
    o.onEnd(false);
    return;
  }

  try {
    const audio = await decodeTo16kMono(blob);
    const result: any = await pipeline.transcribe(audio, {
      language: langCode(o),
      task: "transcribe",
    });
    const text: string = (result && result.text) || "";
    o.onResult({ text, final: true, via: "whisper", lang: o.lang });
    o.onEnd(true);
  } catch (err) {
    o.onError(err instanceof Error ? err.message : String(err));
    o.onEnd(false);
  }
}

export const whisper: VoiceLayer = {
  name: "whisper",
  label: "Whisper (on-device)",
  micBased: true,

  /** True once loadWhisper() has finished. */
  available: () => ready,

  start(o) {
    if (!ready) {
      o.onError("whisper not loaded — call loadWhisper() first");
      o.onEnd(false);
      return;
    }
    if (!enabled) {
      o.onError("whisper disabled (mic gated off)");
      o.onEnd(false);
      return;
    }
    if (running) {
      o.onError("whisper already recording");
      o.onEnd(false);
      return;
    }
    void beginRecording(o);
  },

  /** Stops capture; the transcribe-then-callback flow runs automatically. */
  stop() {
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        /* already stopped */
      }
    }
  },

  isRunning: () => running,

  setEnabled(b: boolean) {
    enabled = b;
    if (b === false && running) this.stop();
  },
};
