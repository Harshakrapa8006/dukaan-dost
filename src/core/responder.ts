// Responder — language-aware, max-2-sentence replies (shown + spoken).
// The numbers are ALWAYS stated explicitly (the misheard-number guard).

import type { Lang, LowItem } from "./domain/types";
import { digitGroup } from "./nlu/numbers";

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// Display unit words per language.
const UNIT: Record<Lang, Record<string, string>> = {
  hi: { pkt: "packets", kg: "kg", L: "litres", pc: "pcs" },
  te: { pkt: "ప్యాకెట్లు", kg: "కిలోలు", L: "లీటర్లు", pc: "పీసెస్" },
  en: { pkt: "packets", kg: "kg", L: "litres", pc: "pcs" },
};
const u = (l: Lang, unit: string) => UNIT[l][unit] ?? unit;

export const responder = {
  stockRead(lang: Lang, name: string, stock: number, unit: string, days: number): string {
    if (lang === "te")
      return `${stock} ${u(lang, unit)} ${unit === "pkt" ? "ప్యాకెట్లు" : u(lang, unit)} ఉన్నాయి, సుమారు ${days} రోజులు వస్తాయి.`;
    if (lang === "en")
      return `${name}: ${stock} ${u(lang, unit)} left, about ${days} days.`;
    return `${stock} ${u(lang, unit)} hain, lagbhag ${days} din chalenge.`;
  },

  confirmAdd(lang: Lang, name: string, qty: number, unit: string, from: number, to: number): string {
    if (lang === "te") return `${name} ${qty} ${u(lang, unit)} యాడ్ చేయాలా? అవును లేదా కాదు.`;
    if (lang === "en") return `Add ${qty} ${u(lang, unit)} of ${name}? ${from} to ${to}. Yes or no?`;
    return `${name} mein ${qty} ${u(lang, unit)} add karun? Haan ya nahi?`;
  },

  doneAdd(lang: Lang, name: string, from: number, to: number): string {
    if (lang === "te") return `అయింది! ${name} ${from} నుండి ${to}.`;
    if (lang === "en") return `Done! ${name} went from ${from} to ${to}.`;
    return `Done! ${from} se ${to} (${name}).`;
  },

  cancelAdd(lang: Lang, name: string, stock: number, unit: string): string {
    if (lang === "te") return `సరే, రద్దు చేశాను, ${name} ${stock} ${u(lang, unit)} ఉన్నాయి.`;
    if (lang === "en") return `Cancelled, ${name} stays at ${stock} ${u(lang, unit)}.`;
    return `Cancel kar diya, ${name} ${stock} ${u(lang, unit)} hi hai.`;
  },

  confirmSale(lang: Lang, name: string, qty: number, _unit: string): string {
    if (lang === "te") return `${qty} ${name} సేల్ రాయాలా? అవును లేదా కాదు.`;
    if (lang === "en") return `Log ${qty} ${name} sold? Yes or no?`;
    return `${qty} ${name} ki sale likhun? Haan ya nahi?`;
  },

  doneSale(lang: Lang, name: string, qty: number, remaining: number, unit: string): string {
    if (lang === "te") return `అయింది! ${qty} ${name} విక్రయించాయి, ${remaining} ${u(lang, unit)} మిగిలాయి.`;
    if (lang === "en") return `Done! Sold ${qty} ${name}, ${remaining} ${u(lang, unit)} left.`;
    return `Done! ${qty} ${name} bik gaye, ab ${remaining} ${u(lang, unit)} bache hain.`;
  },

  confirmCredit(lang: Lang, name: string, amount: number): string {
    if (lang === "te") return `${name} ఖాతాలో ${money(amount)} బాకీ రాయాలా? అవును లేదా కాదు.`;
    if (lang === "en") return `Add ${money(amount)} credit to ${name}? Yes or no?`;
    return `${name} ke khate mein ${money(amount)} udhaar likhun? Haan ya nahi?`;
  },

  doneCredit(lang: Lang, name: string, newBalance: number): string {
    if (lang === "te") return `అయింది! ${name} బాకీ ఇప్పుడు ${money(newBalance)}.`;
    if (lang === "en") return `Done! ${name}'s new balance is ${money(newBalance)}.`;
    return `Done! ${name} ka naya udhaar ${money(newBalance)} hai.`;
  },

  confirmPayment(lang: Lang, name: string, amount: number): string {
    if (lang === "te") return `${name} నుండి ${money(amount)} వచ్చింది, రాయాలా? అవును లేదా కాదు.`;
    if (lang === "en") return `Record ${money(amount)} payment from ${name}? Yes or no?`;
    return `${name} se ${money(amount)} mile, likhun? Haan ya nahi?`;
  },

  donePayment(lang: Lang, _name: string, remaining: number): string {
    if (lang === "te") return `అయింది! ఇప్పుడు ${money(remaining)} మిగిలింది.`;
    if (lang === "en") return `Done! ${money(remaining)} remaining.`;
    return `Done! Ab ${money(remaining)} baki hai.`;
  },

  balanceRead(lang: Lang, name: string, balance: number, daysUnpaid: number, flagged: boolean): string {
    if (lang === "te") return `${name} ${money(balance)} బాకీ, ${daysUnpaid} రోజులుగా చెల్లింపు లేదు${flagged ? " — జాగ్రత్త!" : "."}`;
    if (lang === "en") return `${name}: ${money(balance)} due, unpaid ${daysUnpaid} days${flagged ? " — flagged." : "."}`;
    return `${name}: ${money(balance)} baki, ${daysUnpaid} din se payment nahi${flagged ? " — dhyan rahe!" : "."}`;
  },

  lowStock(lang: Lang, items: LowItem[]): string {
    if (items.length === 0) {
      if (lang === "te") return `స్టాక్ మంచి స్థితిలో ఉంది, ఏదీ పోర్డర్ చేయనవసరం లేదు.`;
      if (lang === "en") return "Stock is healthy, nothing needs ordering.";
      return "Sab theek hai, abhi kuch order nahi karna.";
    }
    const top = items.slice(0, 3).map((i) => i.product.name).join(", ");
    if (lang === "te") return `${items.length} అయిటమ్లు రీఓర్డర్ పాయింట్ వద్ద/క్రింద ఉన్నాయి: ${top}. పోర్డర్: ${top}.`;
    if (lang === "en") return `${items.length} items at/below reorder: ${top}.`;
    return `${items.length} item reorder point par ya niche: ${top}.`;
  },

  salesSummary(lang: Lang, count: number, totalQty: number, totalValue: number): string {
    if (lang === "te") return `నేడు ${count} విక్రయాలు, ${totalQty} యూనిట్లు, ${money(totalValue)}.`;
    if (lang === "en") return `Today: ${count} sales, ${totalQty} units, ${money(totalValue)}.`;
    return `Aaj ${count} bikriyan, ${totalQty} units, ${money(totalValue)}.`;
  },

  // Guards / clarification
  noise(lang: Lang): string {
    if (lang === "te") return `వాయిస్ స్పష్టంగా లేదు, మళ్ళీ చెప్పండి.`;
    if (lang === "en") return "Couldn't hear that clearly, please say it again.";
    return "Awaaz saaf nahi aayi, phir se bolein.";
  },

  confirmYesNo(lang: Lang): string {
    if (lang === "te") return `అవును లేదా కాదు అని చెప్పండి.`;
    if (lang === "en") return "Please say yes or no.";
    return "Haan ya nahi bolein.";
  },

  bigNumber(lang: Lang, n: number): string {
    const g = digitGroup(n);
    if (lang === "te") return `${g}, తప్పు లేదా?`;
    if (lang === "en") return `${g}, correct?`;
    return `${g}, sahi?`;
  },

  numberAmbiguity(lang: Lang, options: string[]): string {
    const o = options.join(" ya ");
    if (lang === "te") return `${o.replace(" ya ", " లేదా ")}, ఏది?`;
    if (lang === "en") return o ? `${o}, which one?` : "Which number?";
    return o ? `${o}, sahi?` : "Pandrah ya pachaas?";
  },

  rejectSaleOverStock(lang: Lang, name: string, stock: number): string {
    if (lang === "te") return `కాదు, ${name} దగ్గర కేవలం ${stock} ఉన్నాయి.`;
    if (lang === "en") return `No, only ${stock} ${name} in stock.`;
    return `Nahi, sirf ${stock} ${name} hain.`;
  },

  rejectPaymentOverBalance(lang: Lang, name: string, balance: number): string {
    if (lang === "te") return `${name} బాకీ కేవలం ${money(balance)} మాత్రమే.`;
    if (lang === "en") return `Only ${money(balance)} due from ${name}.`;
    return `${name} ka sirf ${money(balance)} baki hai.`;
  },

  rejectZero(lang: Lang): string {
    if (lang === "te") return `మిగిలిన యూనిట్లు సున్నా లేదా రుణాత్మకం కాదు.`;
    if (lang === "en") return "Quantity can't be zero or negative.";
    return "Matra zero ya negative nahi ho sakti.";
  },

  expired(lang: Lang): string {
    if (lang === "te") return `సమయం ముగిసింది, మళ్ళీ చెప్పండి.`;
    if (lang === "en") return "Timed out, please say it again.";
    return "Timeout ho gaya, phir se bolein.";
  },

  unknownProduct(lang: Lang, name: string): string {
    if (lang === "te") return `${name} కనీసం కనిపించలేదు. చెప్పండి చేర్చాలా?`;
    if (lang === "en") return `Didn't find ${name}. Say yes to add it.`;
    return `${name} nahi mila. Add karein? Haan ya nahi?`;
  },

  unknownCustomer(lang: Lang, name: string): string {
    if (lang === "te") return `${name} ఖాతా లేదు. కొత్తగా కనీసం చేర్చాలా?`;
    if (lang === "en") return `No account for ${name}. Add as new? Yes or no?`;
    return `${name} ka khata nahi hai. Naya banayein? Haan ya nahi?`;
  },

  doneConfirmed(lang: Lang): string {
    if (lang === "te") return `అయింది! ధృరికరించబడింది.`;
    if (lang === "en") return "Done! Confirmed.";
    return "Done! Confirm ho gaya.";
  },

  queueNote(lang: Lang): string {
    if (lang === "te") return `ఆఫ్లైన్, పంపబడలేదు. ఆన్‌లైన్ అవ్వగానే ధృరికరించండి.`;
    if (lang === "en") return "Offline, not sent. Reconfirm when online.";
    return "Offline, pending nahi gaya. Online hote hi confirm karein.";
  },
};
