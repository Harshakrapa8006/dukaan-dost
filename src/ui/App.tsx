import { useEffect, useMemo, useRef, useState } from "react";
import { useDukaan } from "@/app/useDukaan";
import { useVoice } from "./useVoice";
import { CardView } from "./Cards";
import { daysLeft, flagBalance, today } from "@/core/tools";
import type { Lang } from "@/core/domain/types";
import { HomeIcon, StockIcon, LedgerIcon, ClockIcon, GearIcon, MicIcon, SendIcon } from "./icons";
import { wisprAttach } from "@/voice";

function readQuery() {
  const q = new URLSearchParams(window.location.search);
  const valid = ["home", "inventory", "udhaar", "activity", "settings"];
  const tab = q.get("tab");
  return {
    tab: valid.includes(tab ?? "") ? (tab as string) : "home",
    cmd: q.get("do") ?? undefined, // run a command on load (e.g. the add-Maggi flow)
  };
}

const LANGS: Lang[] = ["hi", "te", "en"];
const langToBcp = (l: Lang) => (l === "te" ? "te-IN" : l === "en" ? "en-IN" : "hi-IN");

const CHIPS = [
  { t: "Maggi ke kitne packets bache hain?", c: "hi" },
  { t: "Aur Parle-G ka?", c: "hi" },
  { t: "Maggi ke 10 packets add kar do.", c: "hi" },
  { t: "2 Parle-G bech diye.", c: "hi" },
  { t: "Ramesh ka 200 udhaar likh do.", c: "hi" },
  { t: "Maggi enni unnayi?", c: "te" },
];

export function App() {
  const d = useDukaan();
  const [tab, setTab] = useState(() => readQuery().tab);
  const [input, setInput] = useState("");
  const [heard, setHeard] = useState("—");

  // apply ?theme= on mount (deep-link)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const theme = q.get("theme");
    if (theme === "dark" || theme === "light")
      document.documentElement.setAttribute("data-theme", theme);
    else document.documentElement.setAttribute("data-theme", "light");
  }, []);

  const langBcp = langToBcp(d.lang);
  const usedVoice = useRef(false); // has the user been engaging the mic (for auto-reopen)?
  // One shared voice session: both mic controls (the big one + the dictation
  // chip) drive this, so their state and waveform stay in sync.
  const { listening, start: micStart, stop: micStop } = useVoice(
    d.voiceLayer,
    langBcp,
    (text) => {
      usedVoice.current = true;
      setHeard(text || "…");
      if (text) d.say(text, "voice");
    },
    (t) => setHeard(t),
  );

  // toggle the shared session (used by both mic controls)
  const inputRef = useRef<HTMLInputElement>(null);
  const listeningRef = useRef(listening);
  listeningRef.current = listening;
  const toggleMic = () => {
    usedVoice.current = true;
    if (listening) micStop();
    else {
      micStart();
      // Wispr dictates into the focused box — put the caret there.
      if (d.voiceLayer === "wispr") inputRef.current?.focus();
    }
  };

  // Wispr Flow model: system dictation types into the focused input. While a
  // dictation session is on, anything that lands in the box is sent straight
  // through the pipeline (attach() debounces so a whole phrase arrives as one
  // emit). Typed entry without the mic still uses Enter/Send as before.
  useEffect(() => {
    if (d.voiceLayer !== "wispr" || !inputRef.current) return;
    const teardown = wisprAttach(inputRef.current, (value) => {
      if (!listeningRef.current || !value.trim()) return;
      setInput("");
      setHeard(value);
      d.say(value, "wispr");
    });
    return teardown;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.voiceLayer]);

  // ---- computed home metrics (from stored data) ----
  const low = useMemo(() => d.data.products.filter((p) => p.stock <= p.reorder), [d.data.products]);
  const todaySales = useMemo(() => {
    const t = today();
    return d.data.sales.filter((s) => s.at === t);
  }, [d.data.sales]);
  const todayValue = todaySales.reduce(
    (a, s) => a + (d.data.products.find((p) => p.id === s.productId)?.price ?? 0) * s.qty,
    0,
  );
  const todayCount = todaySales.reduce((a, s) => a + s.qty, 0);

  const canSend = input.trim().length > 0;
  const submitText = () => {
    const v = input.trim();
    setInput("");
    if (v) {
      setHeard(v);
      d.say(v, "typed");
    }
  };

  // Conversational, not "speak then tap": when Dost asks a yes/no confirm and
  // the reply has finished speaking, auto-reopen the mic to catch the spoken
  // "haan"/"nahi". Only if the user has actually been using voice (usedVoice),
  // so it never auto-requests the mic on a fresh page load. Taps stay as fallback.
  useEffect(() => {
    if (d.pending && !d.speaking && usedVoice.current && !listening) {
      micStart();
      if (d.voiceLayer === "wispr") inputRef.current?.focus();
    }
  }, [d.pending?.id, d.speaking, usedVoice.current, listening, micStart]);

  // ?do=<command> preview: run one command so a real conversation renders in the thread.
  // Guarded by a ref so StrictMode's double-mount runs it exactly once.
  const doRan = useRef(false);
  useEffect(() => {
    const c = readQuery().cmd;
    if (!c || doRan.current) return;
    doRan.current = true;
    setHeard(c);
    d.say(c, "typed");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isDone = d.reply?.tone === "ok" && /Done!|అయింది|Confirmed/i.test(d.reply.text || "");

  return (
    <div className="shell">
      <div className="device" data-theme={document.documentElement.getAttribute("data-theme") ?? "light"}>
        <div className="app">
          {/* header (glass) */}
          <div className="header">
            <div className="brand">
              <div className="brand-mark">दू</div>
              <div>
                <div className="brand-name">Dukaan Dost</div>
                <div className="brand-sub">आपकी दुकान, आपकी आवाज़</div>
              </div>
            </div>
            <div className="header-badges">
              <span className={`badge ${low.length ? "warn" : ""}`}>
                <span className="dot" /> {low.length ? `${low.length} low` : "Stock ok"}
              </span>
              <span className={`badge ${d.offline ? "warn" : ""}`}>
                <span className="dot" /> {d.offline ? "Offline" : "Online"}
              </span>
            </div>
          </div>

          {/* scroll */}
          <div className="scroll">
            {/* HOME — a live conversation, not "speak then tap" */}
            <section className={`panel ${tab === "home" ? "active" : ""}`}>
              <div className="home">
                <div className="hero">
                  Namaste! <em>Boliye.</em>
                </div>

                {/* primary control: the mic (auto-reopens for the yes/no answer) */}
                <div className="mic-zone">
                  <div className={`mic-wrap ${listening ? "listening" : ""}`}>
                    <div className="mic-ring" />
                    <div className="mic-ring-2" />
                    <button
                      className="mic-btn"
                      aria-label={d.pending ? "Confirm by voice: haan ya nahi" : "Boliye"}
                      onClick={toggleMic}
                    >
                      {listening ? <WaveBars /> : <MicIcon />}
                    </button>
                  </div>
                  <div className="mic-hint">
                    {listening
                      ? heard.trim() ? `“${heard.trim()}"` : "Sun raha hoon…"
                      : d.pending
                        ? "Jawab bolein — Haan ya Nahi"
                        : "Sab kuch awaaz se — mic dabayein"}
                    <small>हिंदी · తెలుగు · English</small>
                  </div>
                </div>

                {/* the conversation */}
                <div className="thread" aria-live="polite">
                  {d.thread.map((m) => (
                    <div key={m.id} className={`msg ${m.role}`}>
                      {m.role === "assistant" && <div className="byline">Dost</div>}
                      <div className={`bubble ${m.tone ?? ""}`}>{m.text}</div>
                    </div>
                  ))}

                  {/* the pending-write card lives inside the conversation */}
                  {d.card && d.card.kind === "pending" && (
                    <div className="msg assistant">
                      <CardView
                        card={d.card}
                        data={d.data}
                        onConfirm={() => d.say("haan", "voice")}
                        onCancel={() => d.say("nahi", "voice")}
                      />
                    </div>
                  )}
                </div>

                {/* quiet fallback: type / dictate (Wispr Flow) — shares the same session */}
                <div className="fallback">
                  <button
                    className={`dictate ${listening ? "on" : ""}`}
                    onClick={toggleMic}
                    title="Ya type / dictate karein"
                    aria-label="Dictate (Wispr Flow)"
                  >
                    {listening ? <WaveBars small /> : <MicIcon />}
                  </button>
                  <div className="input-box">
                    <input
                      ref={inputRef}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && submitText()}
                      placeholder="Ya likhein / dictation — e.g. “Maggi ke 10 packets add kar do”"
                      aria-label="Type or dictate"
                    />
                    <div className={`dictate-ind ${listening ? "show" : ""}`}>
                      <i /> Listening
                    </div>
                  </div>
                  <button
                    className={`send-btn ${canSend ? "" : "disabled"}`}
                    onClick={submitText}
                    disabled={!canSend}
                    aria-label="Bhejein"
                  >
                    <SendIcon />
                  </button>
                </div>

                {/* at-a-glance context (information density, not decoration) */}
                <div className="tiles">
                  <div className="tile">
                    <div className="k">Aaj ki bikri</div>
                    <div className="v">
                      {todayValue ? `₹${todayValue.toLocaleString("en-IN")}` : "₹0"}
                      {todayCount ? <small> · {todayCount} items</small> : null}
                    </div>
                  </div>
                  <div className={`tile ${low.length ? "attn" : ""}`}>
                    <div className="k">{low.length ? "Reorder zaroori" : "Sab theek"}</div>
                    <div className="v">{low.length}</div>
                  </div>
                </div>

                {/* demo chips — same pipeline, one tap */}
                <div>
                  <div className="chips-title">Try one — same pipeline, one tap</div>
                  <div className="chips">
                    {CHIPS.map((ch) => (
                      <button
                        key={ch.t}
                        className={`chip ${ch.c}`}
                        onClick={() => {
                          setHeard(ch.t);
                          d.say(ch.t, "typed");
                        }}
                      >
                        <span className="cdot" />
                        {ch.t}
                      </button>
                    ))}
                  </div>
                </div>

                {/* how it works — fills the empty space intentionally */}
                <HowItWorks />
              </div>
            </section>

            {/* INVENTORY */}
            <section className={`panel ${tab === "inventory" ? "active" : ""}`}>
              <div className="tab-title">Inventory</div>
              <div className="tab-sub">Live stock · 14-day velocity · reorder points</div>
              <div className="list">
                {d.data.products.map((p) => {
                  const flagged = p.stock <= p.reorder;
                  const dl = daysLeft(p);
                  return (
                    <div className={`row ${flagged ? "flagged" : ""}`} key={p.id}>
                      <div className="avatar">{p.name[0]}</div>
                      <div className="who">
                        <div className="nm">
                          {p.name} {flagged && <span className="pill-low">LOW</span>}
                        </div>
                        <div className="mm">
                          {p.stock} {p.unit} · reorder {p.reorder} · ₹{p.price}
                        </div>
                      </div>
                      <div className="amt" style={{ color: flagged ? "var(--warn)" : "var(--ink)" }}>
                        {dl === Infinity ? "—" : dl}
                        <small>din</small>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* UDHAAR */}
            <section className={`panel ${tab === "udhaar" ? "active" : ""}`}>
              <div className="tab-title">Udhaar</div>
              <div className="tab-sub">Customer credit · outstanding · overdue flags</div>
              <div className="list">
                {d.data.customers.map((c) => {
                  const flagged = flagBalance(c.balance, c.daysUnpaid);
                  return (
                    <div className={`row ${flagged ? "flagged" : ""}`} key={c.id}>
                      <div className={`avatar ${flagged ? "flagged" : ""}`}>{c.name[0]}</div>
                      <div className="who">
                        <div className="nm">
                          {c.name} {flagged && <span className="pill-low">FLAG</span>}
                        </div>
                        <div className="mm">
                          {c.daysUnpaid} din se{c.balance ? " · payment nahi" : " · clear"}
                        </div>
                      </div>
                      <div className={`amt ${c.balance > 0 ? "" : "zero"}`}>
                        {`₹${c.balance.toLocaleString("en-IN")}`}
                        <small>{c.balance > 0 ? "baki" : "clear"}</small>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* ACTIVITY */}
            <section className={`panel ${tab === "activity" ? "active" : ""}`}>
              <div className="tab-title">Activity</div>
              <div className="tab-sub">What was logged, today</div>
              <ActivityFeed data={d.data} offline={d.offline} />
            </section>

            {/* SETTINGS */}
            <section className={`panel ${tab === "settings" ? "active" : ""}`}>
              <div className="tab-title">Settings</div>
              <div className="tab-sub">Language · voice layer · demo data</div>
              <SettingsPanel
                lang={d.lang}
                onLang={d.setLang}
                layer={d.voiceLayer}
                onLayer={d.setLayer}
                offline={d.offline}
                onOffline={d.setOffline}
                ttsOn={d.ttsOn}
                onTts={d.setTtsOn}
                onReset={d.reset}
              />
            </section>
          </div>

          {/* bottom nav — Apple Music pill */}
          <nav className="nav">
            <div className="nav-ind" style={{ transform: `translateX(${navIndex(tab) * 100}%)` }} />
            <NavItem icon={<HomeIcon />} label="Dost" on={tab === "home"} onClick={() => setTab("home")} />
            <NavItem icon={<StockIcon />} label="Stock" on={tab === "inventory"} onClick={() => setTab("inventory")} />
            <NavItem icon={<LedgerIcon />} label="Udhaar" on={tab === "udhaar"} onClick={() => setTab("udhaar")} />
            <NavItem icon={<ClockIcon />} label="Activity" on={tab === "activity"} onClick={() => setTab("activity")} />
            <NavItem icon={<GearIcon />} label="Tune" on={tab === "settings"} onClick={() => setTab("settings")} />
          </nav>

          {/* done overlay */}
          <div className={`done ${isDone ? "show" : ""}`} onClick={() => undefined}>
            <div className="dcard">
              <svg viewBox="0 0 58 58">
                <circle className="ck-circle" cx="29" cy="29" r="26" />
                <path className="ck-tick" d="M18 30 l7 7 l15 -15" />
              </svg>
              <div className="dt">Done!</div>
              <div className="ds">Saved & verified</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function WaveBars({ small = false }: { small?: boolean }) {
  const bars = 5;
  return (
    <span className={`wave ${small ? "small" : ""}`} aria-hidden="true">
      {Array.from({ length: bars }).map((_, i) => (
        <i key={i} style={{ animationDelay: `${i * 0.12}s` }} />
      ))}
    </span>
  );
}

function HowItWorks() {
  const steps = [
    { n: "1", t: "Boliye", d: "Stock, sale, ya udhaar — apni bhaasha mein bolein. Mic, Wispr Flow, ya typing." },
    { n: "2", t: "Samjho", d: "Dost product, matra, aur daam samajhta hai. Jitne ho, utne batata hai." },
    { n: "3", t: "Pakka karein", d: "Kisi bhi likhai se pehle Haan ya Nahi. Do min ki timer, phir auto-cancel." },
    { n: "4", t: "Rakhein", d: "Save hone par pakhda, aur aas-paas ke numbers naya dikhaata hai." },
  ];
  return (
    <div className="card how" style={{ marginTop: 18 }}>
      <div className="card-label">How it works</div>
      <div className="how-grid">
        {steps.map((s) => (
          <div key={s.n} className="how-step">
            <div className="how-num">{s.n}</div>
            <div>
              <div className="how-t">{s.t}</div>
              <div className="how-d">{s.d}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function navIndex(tab: string) {
  return ["home", "inventory", "udhaar", "activity", "settings"].indexOf(tab);
}

function NavItem({
  icon,
  label,
  on,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button className={on ? "on" : ""} onClick={onClick} aria-label={label}>
      {icon}
      <span>{label}</span>
    </button>
  );
}

function ActivityFeed({ data, offline }: { data: import("@/core/domain/types").AppData; offline: boolean }) {
  const t = today();
  const sales = data.sales.filter((s) => s.at === t);
  const name = (id: string) => data.products.find((p) => p.id === id)?.name ?? id;
  if (sales.length === 0 && !offline) {
    return (
      <div className="tab-sub" style={{ marginTop: 6 }}>
        Abhi aaj kuch nahi log hua. Mic dabayein ya demo chip tap karein.
      </div>
    );
  }
  return (
    <>
      <div className="feed">
        {sales.map((s, i) => (
          <div className="fe sale" key={i}>
            <div className="fdot" />
            <div className="fbody">
              <div className="ft">Bikri: {s.qty} {name(s.productId)}</div>
              <div className="fm">ab {data.products.find((p) => p.id === s.productId)?.stock ?? 0} bache</div>
            </div>
          </div>
        ))}
      </div>
      {offline && (
        <div className="queue-note">
          <b>Offline.</b> Naye entries “Pending, not sent” queue hote hain — online hote hi re-confirm honge.
        </div>
      )}
    </>
  );
}

function SettingsPanel(props: {
  lang: Lang;
  onLang: (l: Lang) => void;
  layer: import("@/voice").VoiceLayerName;
  onLayer: (l: import("@/voice").VoiceLayerName) => void;
  offline: boolean;
  onOffline: (b: boolean) => void;
  ttsOn: boolean;
  onTts: (b: boolean) => void;
  onReset: () => void;
}) {
  const LAYERS: { id: import("@/voice").VoiceLayerName; label: string; sub: string }[] = [
    { id: "wispr", label: "Wispr Flow", sub: "default" },
    { id: "webspeech", label: "Web Speech", sub: "live mic fallback" },
    { id: "whisper", label: "Whisper (offline)", sub: "Transformers.js" },
    { id: "typed", label: "Typed", sub: "always on" },
  ];
  return (
    <>
      <div className="set-group">
        <div className="set-row">
          <div>
            <div className="l">Language</div>
            <div className="d">Recognition + replies</div>
          </div>
          <div className="seg">
            {LANGS.map((l) => (
              <button key={l} className={props.lang === l ? "on maroon" : ""} onClick={() => props.onLang(l)}>
                {l}-IN
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="set-group">
        <div className="set-row" style={{ display: "block" }}>
          <div style={{ marginBottom: 10 }}>
            <div className="l">Voice layer</div>
            <div className="d">Swappable — default is Web Speech</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {LAYERS.map((l) => (
              <button key={l.id} className={`layer-opt ${props.layer === l.id ? "on" : ""}`} onClick={() => props.onLayer(l.id)}>
                {l.label}
                <span className="tag">{l.sub}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="set-group">
        <div className="set-row">
          <div>
            <div className="l">Offline mode</div>
            <div className="d">Queue writes for later re-confirm</div>
          </div>
          <button className={`toggle ${props.offline ? "on" : ""}`} onClick={() => props.onOffline(!props.offline)} aria-label="Offline toggle">
            <i />
          </button>
        </div>
        <div className="set-row">
          <div>
            <div className="l">Voice replies</div>
            <div className="d">Speak each reply out loud</div>
          </div>
          <button className={`toggle ${props.ttsOn ? "on" : ""}`} onClick={() => props.onTts(!props.ttsOn)} aria-label="TTS toggle">
            <i />
          </button>
        </div>
      </div>

      <div className="set-group">
        <div className="set-row danger-row">
          <div>
            <div className="l">Reset demo data</div>
            <div className="d">Restore seed products & customers</div>
          </div>
          <button id="resetBtn" onClick={props.onReset}>
            Reset
          </button>
        </div>
      </div>
    </>
  );
}
