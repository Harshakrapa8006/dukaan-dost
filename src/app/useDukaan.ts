// The React glue: one hook that owns AppData + conversation memory + the
// pending-write, and drives the orchestrator so every reply is computed from
// stored data (no mockups). TTS + mic live alongside.

import { useCallback, useReducer, useRef, useState } from "react";
import type { AppData, Card, Lang, PendingWrite, Transcript } from "@/core/domain/types";
import { step as orchestratorStep, type Step } from "@/core/orchestrator";
import { parse } from "@/core/nlu/parser";
import { createMemory, recordTurn, type Memory } from "@/core/memory";
import { makeRepo, type Repo } from "@/data/repository";
import { seedData } from "@/data/seed";
import type { VoiceLayerName } from "@/voice";

export type Tone = "ok" | "confirm" | "warn" | "error" | "info";

export interface Msg {
  id: number;
  role: "user" | "assistant";
  text: string;
  tone?: Tone;
}

export interface UIState {
  data: AppData;
  memory: Memory;
  pending: PendingWrite | null;
  offline: boolean;
  lang: Lang;
  voiceLayer: VoiceLayerName;
  reply: { text: string; tone: Tone } | null;
  card: Card | null;
  thread: Msg[]; // the live conversation (conversational UI)
  speaking: boolean;
  verified: boolean; // last write passed the read-back check
}

let msgSeq = 1;

function initRepoThread(): Msg[] {
  const hello = "Reset ho gaya. Namaste! Boliye.";
  return [{ id: msgSeq++, role: "assistant", text: hello, tone: "info" }];
}

function init(repo: Repo): UIState {
  const hello = "Namaste! Boliye — stock, sale, udhaar, sab aapki awaaz se.";
  return {
    data: repo.load(),
    memory: createMemory(),
    pending: null,
    offline: false,
    lang: "hi",
    voiceLayer: "webspeech",
    reply: { text: hello, tone: "info" },
    card: null,
    thread: [{ id: msgSeq++, role: "assistant", text: hello, tone: "info" }],
    speaking: false,
    verified: true,
  };
}

type Action =
  | { type: "APPLY"; patch: Partial<UIState> }
  | { type: "RESET"; data: AppData };

function reducer(s: UIState, a: Action): UIState {
  switch (a.type) {
    case "APPLY":
      return { ...s, ...a.patch };
    case "RESET": {
      const fresh = initRepoThread();
      return { ...s, data: a.data, pending: null, card: null, memory: createMemory(), thread: fresh };
    }
    default:
      return s;
  }
}

export function useDukaan() {
  const repoRef = useRef<Repo | null>(null);
  if (!repoRef.current) repoRef.current = makeRepo(typeof localStorage !== "undefined" ? localStorage : undefined as unknown as Storage);
  const repo = repoRef.current;

  const [state, dispatch] = useReducer(reducer, repo, init);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [ttsOn, setTtsOn] = useState(true);

  // ---- TTS: mic stays off while speaking -------------------------------
  const speakTts = useCallback(
    (text: string, lang: Lang) => {
      if (!("speechSynthesis" in globalThis) || !ttsOn) return;
      dispatch({ type: "APPLY", patch: { speaking: true } });
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === "te" ? "te-IN" : lang === "en" ? "en-IN" : "hi-IN";
      u.rate = 1.02;
      u.onend = () => dispatch({ type: "APPLY", patch: { speaking: false } });
      u.onerror = () => dispatch({ type: "APPLY", patch: { speaking: false } });
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    },
    [ttsOn],
  );

  // ---- main pipeline ----------------------------------------------------
  const say = useCallback(
    (text: string, via: Transcript["via"] = "typed") => {
      const s = stateRef.current;
      if (!text.trim()) return;
      const step: Step = orchestratorStep(s.data, s.memory, text, {
        pending: s.pending,
        offline: s.offline,
        prefLang: s.lang,
      });

      // update memory from a fresh parse (cheap, deterministic)
      const parsed = parse(text, {
        products: s.data.products,
        customers: s.data.customers,
        language: s.lang,
        lastProduct: s.memory.lastProduct,
        lastIntent: s.memory.lastIntent,
      });
      const transcript: Transcript = { text, language: parsed.language, ts: Date.now(), via };
      const memory = recordTurn(s.memory, transcript, parsed);

      let data = s.data;
      let pending = step.pending ?? null;
      let card = step.card ?? null;
      let verified = s.verified;

      // A confirmed write carries nextData; persist + read-back-verify.
      if (step.nextData) {
        const ok = repo.commit(step.nextData);
        verified = ok;
        data = ok ? step.nextData : s.data; // on mismatch, keep what's on disk
        pending = null;
      }

      // conversational thread: the user's line + Dost's reply.
      const userMsg: Msg = { id: msgSeq++, role: "user", text: text.trim() };
      const asstMsg: Msg = { id: msgSeq++, role: "assistant", text: step.reply, tone: step.tone };
      const thread = [...s.thread, userMsg, asstMsg].slice(-40);

      dispatch({
        type: "APPLY",
        patch: {
          data, pending, card, memory, verified, thread,
          reply: { text: step.reply, tone: step.tone },
        },
      });
      speakTts(step.reply, parsed.language);
    },
    [repo, speakTts],
  );

  const reset = useCallback(() => {
    const fresh = repo.reset();
    dispatch({ type: "RESET", data: fresh });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLang = useCallback((lang: Lang) => dispatch({ type: "APPLY", patch: { lang } }), []);
  const setOffline = useCallback((offline: boolean) => {
    const s = stateRef.current;
    dispatch({ type: "APPLY", patch: { offline, pending: null, card: null } });
    void s;
  }, []);
  const setLayer = useCallback((voiceLayer: VoiceLayerName) => dispatch({ type: "APPLY", patch: { voiceLayer } }), []);
  const clearCard = useCallback(() => dispatch({ type: "APPLY", patch: { card: null } }), []);

  // quick-expire the pending write (demo button)
  const quickExpire = useCallback(() => {
    const s = stateRef.current;
    if (!s.pending) return;
    dispatch({
      type: "APPLY",
      patch: { pending: { ...s.pending, expiresAt: Date.now() + 1500 } },
    });
  }, []);

  return {
    ...state,
    ttsOn,
    setTtsOn,
    say,
    reset,
    setLang,
    setOffline,
    setLayer,
    clearCard,
    quickExpire,
    repo,
  };
}

// Keep seedData referenced so the reset path is tree-shake-safe.
void seedData;
