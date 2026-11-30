// Dukaan Dost — Wispr Flow layer (passive dictation).
//
// How Wispr actually works: it is a system-wide dictation app that TYPES the
// dictated text directly into whatever text box has focus. It does NOT push
// transcripts into our app through an API we can call. So this layer does
// not drive transcription itself — the app detects dictation by watching the
// focused box with `attach()`, which emits the box's value on input events
// (debounced), and hands it to the NLU parser like any other transcript.
//
// Consequence of that model:
// - `available()` is always true (there's always a box we can watch).
// - `micBased` is false (Wispr owns the mic; we never ask for it).
// - `start(o)` is a no-op: the attach() subscription does the real work.
//   The app is expected to wire attach() up alongside start().

import { VoiceLayer, LayerOpts } from "./types";

/**
 * Passively watch a text box for Wispr-driven input.
 *
 * Listens to `input` events on `box`. Wispr inserts whole phrases at once,
 * so any input event is a candidate dictation; we simply emit the box's
 * current value (debounced 150 ms so a full inserted phrase is captured in
 * one emit, not per-character). Call the returned teardown to unlisten.
 *
 * Note: we cannot reliably distinguish dictation from manual typing — that's
 * inherent to the Wispr model — so every input event is emitted and the app
 * decides whether to run the parser.
 */
export function attach(
  box: HTMLTextAreaElement | HTMLInputElement,
  emit: (text: string) => void
): () => void {
  let timer: number | undefined;

  const onInput = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const value = box.value;
      if (value) emit(value);
    }, 150);
  };

  box.addEventListener("input", onInput);

  return () => {
    window.clearTimeout(timer);
    box.removeEventListener("input", onInput);
  };
}

export const wisprLayer: VoiceLayer = {
  name: "wispr",
  label: "Wispr Flow",
  micBased: false,

  // We can always watch a box; dictation quality depends on the user's
  // system having Wispr running, which we can't detect from the browser.
  available: () => true,

  // No-op by design: attach() is the real entry point (see JSDoc above).
  start(_o: LayerOpts) {
    /* nothing to do — the app drives us via attach() */
  },

  stop() {
    /* no running session to cancel; teardown is attach()'s return value */
  },

  isRunning: () => false,

  setEnabled() {
    // Passive layer — nothing to gate.
  },
};
