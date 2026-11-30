// useVoice — drives the active swappable VoiceLayer and exposes a "listening"
// state. Mic-based layers (webspeech, whisper) are started/stopped here;
// passive layers (wispr, typed) just focus the box (the extension types the
// dictation straight into the input, the Wispr Flow model).

import { useCallback, useRef, useState } from "react";
import { getLayer, type VoiceLayerName, type LayerOpts } from "@/voice";

export function useVoice(
  layerName: VoiceLayerName,
  lang: "hi-IN" | "te-IN" | "en-IN",
  onFinal: (text: string, via: VoiceLayerName) => void,
  onInterim?: (text: string) => void,
) {
  const [listening, setListening] = useState(false);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;
  const onInterimRef = useRef(onInterim);
  onInterimRef.current = onInterim;

  const start = useCallback(() => {
    const layer = getLayer(layerName);
    if (layerName === "wispr" || layerName === "typed") {
      // Passive: the user types / the Wispr extension dictates into the box.
      setListening(true);
      return;
    }
    if (!layer.available()) {
      // Unsupported browser / mic denied: signal so the UI can focus the box.
      onFinalRef.current("", layerName);
      return;
    }
    const opts: LayerOpts = {
      lang,
      onResult: (e) => {
        if (e.final) onFinalRef.current(e.text, layerName);
        else onInterimRef.current?.(e.text);
      },
      onEnd: () => setListening(false),
      onError: () => setListening(false),
    };
    setListening(true);
    layer.start(opts);
  }, [layerName, lang]);

  const stop = useCallback(() => {
    getLayer(layerName).stop();
    setListening(false);
  }, [layerName]);

  return { listening, start, stop };
}
