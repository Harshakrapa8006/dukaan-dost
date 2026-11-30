// Dukaan Dost — manual typing fallback.
//
// Always available: needs no mic, no browser API, no model. The app uses
// this layer when the mic is denied or unsupported — the user simply types
// the instruction into a text box and the app parses it like any transcript.
//
// start()/stop() are no-ops by design; the UI owns the text box.

import { VoiceLayer } from "./types";

export const typed: VoiceLayer = {
  name: "typed",
  label: "Type it out",
  micBased: false,

  available: () => true,

  start() {
    /* UI-owned: nothing to start */
  },

  stop() {
    /* UI-owned: nothing to stop */
  },

  isRunning: () => false,

  setEnabled() {
    /* no mic to gate */
  },
};
