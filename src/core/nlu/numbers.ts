// Deterministic number-word parsing. No LLM.
// Handles latin digits plus common Hindi/Telugu words and romanized (Hinglish)
// spellings. Returns null when no number is found so the caller can decide.

// 1..20 and a few common ones. (Tens for 21..99 live in TENS_HINDI below.)
const HINDI: Record<string, number> = {
  // "do" is intentionally NOT mapped: in commands it's the imperative verb
  // ("kar do", "likh do"), not the quantity 2. Quantities arrive as digits.
  ek: 1, teen: 3, chaar: 4, panch: 5, paanch: 5, chhe: 6, chis: 6,
  saath: 7, aath: 8, aat: 8, nau: 9, das: 10, gareh: 11, barte: 12,
  terte: 13, chordeh: 14, pandrah: 15, pandar: 15, chedeh: 16,
  satreh: 17, aatreh: 18, unchai: 19,
  // common standalone tens a shopkeeper actually says
  vish: 20,
};

const TELUGU: Record<string, number> = {
  naalu: 1, nalu: 1, randu: 2, muru: 3, nallu: 4, aidhu: 5,
  aaru: 6, muddudu: 7, ishtu: 8, mvunu: 9, naidu: 10,
  // romanized / phonetic that the brief explicitly calls out
  padihenu: 6,
};

// Tens used to combine 21..99 as "<tens> <unit>" (e.g. "tees ek" -> 31).
const TENS_HINDI: Record<string, number> = {
  pachaas: 50, chabbees: 60, satta: 70, attah: 80, nauvah: 90,
};

function normWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function parseNumber(text: string): { value: number; raw: string } | null {
  const t = text.toLowerCase();
  const digit = t.match(/\d+/);
  if (digit) return { value: parseInt(digit[0], 10), raw: digit[0] };

  const words = t
    .split(/\s+/)
    .map(normWord)
    .filter(Boolean);

  const known = new Map<string, number>();
  for (const [k, v] of Object.entries(HINDI)) known.set(k, v);
  for (const [k, v] of Object.entries(TELUGU)) known.set(k, v);

  let best: { value: number; raw: string } | null = null;
  for (const w of words) {
    const v = known.get(w);
    if (v !== undefined) best = { value: v, raw: w };
  }
  if (!best) {
    for (let i = 0; i < words.length - 1; i++) {
      const tens = TENS_HINDI[words[i]];
      const units = known.get(words[i + 1]);
      if (tens && units !== undefined && units < 10) {
        best = { value: tens + units, raw: `${words[i]} ${words[i + 1]}` };
        break;
      }
    }
  }
  return best;
}

/** Spoken, digit-grouped form used in "1-5-0, sahi?" style guards. */
export function digitGroup(n: number): string {
  return String(n).split("").join("-");
}

/**
 * Misheard-number guard. Collects every distinct quantity in a line —
 * digits AND number words — and returns them when two+ disagree
 * (e.g. "pandrah … pachaas" -> [15, 50]). Two conflicting numbers means the
 * ASR likely garbled one; the caller must clarify, not write.
 */
export function numberConflict(text: string): number[] | null {
  const found: number[] = [];
  const digits = text.toLowerCase().match(/\d+/g);
  if (digits) for (const d of digits) found.push(parseInt(d, 10));
  for (const w of text.toLowerCase().split(/\s+/)) {
    const v = HINDI[w.replace(/[^a-z0-9]/g, "")] ?? TELUGU[w.replace(/[^a-z0-9]/g, "")];
    if (v !== undefined) found.push(v);
  }
  const uniq = [...new Set(found)];
  return uniq.length >= 2 ? uniq : null;
}
