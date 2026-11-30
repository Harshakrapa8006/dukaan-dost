// Responder — language-aware, max-2-sentence replies (shown + spoken).
// Display language follows the toggle: hi -> Devanagari, te -> Telugu script,
// en -> English. Numbers are ALWAYS stated explicitly (the misheard-number
// guard). This is why a Hindi reply renders in Devanagari, not roman Hinglish.

import type { Lang, LowItem } from "./domain/types";
import { digitGroup } from "./nlu/numbers";

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// Display unit words per language.
const UNIT: Record<Lang, Record<string, string>> = {
  hi: { pkt: "पैकेट", kg: "किलो", L: "लीटर", pc: "पिसे" },
  te: { pkt: "ప్యాకెట్లు", kg: "కిలోలు", L: "లీటర్లు", pc: "పీసెస్" },
  en: { pkt: "packets", kg: "kg", L: "litres", pc: "pcs" },
};
const u = (l: Lang, unit: string) => UNIT[l][unit] ?? unit;

export const responder = {
  stockRead(lang: Lang, name: string, stock: number, unit: string, days: number): string {
    if (lang === "te") return `${stock} ${u(lang, unit)} ఉన్నాయి, సుమారు ${days} రోజులు వస్తాయి.`;
    if (lang === "en") return `${name}: ${stock} ${u(lang, unit)} left, about ${days} days.`;
    return `${stock} ${u(lang, unit)} हैं, लगभग ${days} दिन चलेंगे।`;
  },

  confirmAdd(lang: Lang, name: string, qty: number, unit: string, from: number, to: number): string {
    if (lang === "te") return `${name} ${qty} ${u(lang, unit)} एड చేయాలా? అవును లేదా కాదు.`;
    if (lang === "en") return `Add ${qty} ${u(lang, unit)} of ${name}? ${from} to ${to}. Yes or no?`;
    return `${name} में ${qty} ${u(lang, unit)} जोड़ें? ${from} से ${to}। हाँ या नहीं?`;
  },

  doneAdd(lang: Lang, name: string, from: number, to: number): string {
    if (lang === "te") return `అయింది! ${name} ${from} నుండి ${to}.`;
    if (lang === "en") return `Done! ${name} went from ${from} to ${to}.`;
    return `हो गया! ${name} ${from} से ${to} हो गया।`;
  },

  cancelAdd(lang: Lang, name: string, stock: number, unit: string): string {
    if (lang === "te") return `సరే, రద్దు చేశాను, ${name} ${stock} ${u(lang, unit)} ఉన్నాయి.`;
    if (lang === "en") return `Cancelled, ${name} stays at ${stock} ${u(lang, unit)}.`;
    return `रद्द कर दिया, ${name} ${stock} ${u(lang, unit)} ही हैं।`;
  },

  confirmSale(lang: Lang, name: string, qty: number, _unit: string): string {
    if (lang === "te") return `${qty} ${name} సేల్ రాయాలా? అవును లేదా కాదు.`;
    if (lang === "en") return `Log ${qty} ${name} sold? Yes or no?`;
    return `${qty} ${name} की बिक्री लिखूँ? हाँ या नहीं?`;
  },

  doneSale(lang: Lang, name: string, qty: number, remaining: number, unit: string): string {
    if (lang === "te") return `అయింది! ${qty} ${name} విక్రయించాయి, ${remaining} ${u(lang, unit)} మిగిలాయి.`;
    if (lang === "en") return `Done! Sold ${qty} ${name}, ${remaining} ${u(lang, unit)} left.`;
    return `हो गया! ${qty} ${name} बिक गए, अब ${remaining} ${u(lang, unit)} बचे हैं।`;
  },

  confirmCredit(lang: Lang, name: string, amount: number): string {
    if (lang === "te") return `${name} ఖాతాలో ${money(amount)} బాకీ రాయాలా? అవును లేదా కాదు.`;
    if (lang === "en") return `Add ${money(amount)} credit to ${name}? Yes or no?`;
    return `${name} के खाते में ${money(amount)} उधार लिखूँ? हाँ या नहीं?`;
  },

  doneCredit(lang: Lang, name: string, newBalance: number): string {
    if (lang === "te") return `అయింది! ${name} బాకీ ఇప్పుడు ${money(newBalance)}.`;
    if (lang === "en") return `Done! ${name}'s new balance is ${money(newBalance)}.`;
    return `हो गया! ${name} का नया उधार ${money(newBalance)} है।`;
  },

  confirmPayment(lang: Lang, name: string, amount: number): string {
    if (lang === "te") return `${name} నుండి ${money(amount)} వచ్చింది, రాయాలా? అవును లేదా కాదు.`;
    if (lang === "en") return `Record ${money(amount)} payment from ${name}? Yes or no?`;
    return `${name} से ${money(amount)} मिले, लिखूँ? हाँ या नहीं?`;
  },

  donePayment(lang: Lang, _name: string, remaining: number): string {
    if (lang === "te") return `అయింది! ఇప్పుడు ${money(remaining)} మిగిలింది.`;
    if (lang === "en") return `Done! ${money(remaining)} remaining.`;
    return `हो गया! अब ${money(remaining)} बकाया है।`;
  },

  balanceRead(lang: Lang, name: string, balance: number, daysUnpaid: number, flagged: boolean): string {
    if (lang === "te") return `${name} ${money(balance)} బాకీ, ${daysUnpaid} రోజులుగా చెల్లింపు లేదు${flagged ? " — జాగ్రత్త!" : "."}`;
    if (lang === "en") return `${name}: ${money(balance)} due, unpaid ${daysUnpaid} days${flagged ? " — flagged." : "."}`;
    return `${name}: ${money(balance)} बकाया, ${daysUnpaid} दिन से भुगतान नहीं${flagged ? " — ध्यान रखें!" : "."}`;
  },

  lowStock(lang: Lang, items: LowItem[]): string {
    if (items.length === 0) {
      if (lang === "te") return `స్టాక్ మంచి స్థితిలో ఉంది, ఏదీ పోర్డర్ చేయనవసరం లేదు.`;
      if (lang === "en") return "Stock is healthy, nothing needs ordering.";
      return "सब ठीक है, अभी कुछ ऑर्डर नहीं करना।";
    }
    const top = items.slice(0, 3).map((i) => i.product.name).join(", ");
    if (lang === "te") return `${items.length} అయిటమ్లు రీఓర్డర్ పాయింట్ వద్ద/క్రింద ఉన్నాయి: ${top}.`;
    if (lang === "en") return `${items.length} items at/below reorder: ${top}.`;
    return `${items.length} आइटम रीऑर्डर पॉइंट पर या नीचे: ${top}.`;
  },

  salesSummary(lang: Lang, count: number, totalQty: number, totalValue: number): string {
    if (lang === "te") return `నేడు ${count} విక్రయాలు, ${totalQty} యూనిట్లు, ${money(totalValue)}.`;
    if (lang === "en") return `Today: ${count} sales, ${totalQty} units, ${money(totalValue)}.`;
    return `आज ${count} बिक्री, ${totalQty} यूनिट, ${money(totalValue)}.`;
  },

  // Guards / clarification
  noise(lang: Lang): string {
    if (lang === "te") return `వాయిస్ స్పష్టంగా లేదు, మళ్ళీ చెప్పండి.`;
    if (lang === "en") return "Couldn't hear that clearly, please say it again.";
    return "आवाज़ साफ़ नहीं आई, फिर से बोलिए।";
  },

  confirmYesNo(lang: Lang): string {
    if (lang === "te") return `అవును లేదా కాదు అని చెప్పండి.`;
    if (lang === "en") return "Please say yes or no.";
    return "हाँ या नहीं बोलिए।";
  },

  bigNumber(lang: Lang, n: number): string {
    const g = digitGroup(n);
    if (lang === "te") return `${g}, తప్పు లేదా?`;
    if (lang === "en") return `${g}, correct?`;
    return `${g}, सही?`;
  },

  numberAmbiguity(lang: Lang, options: string[]): string {
    if (lang === "te") return `${options.join(" లేదా ")}, ఏది?`;
    if (lang === "en") return options.length ? `${options.join(", ")}, which one?` : "Which number?";
    return options.length ? `${options.join(" या ")}, सही?` : "पंद्रह या पचास?";
  },

  rejectSaleOverStock(lang: Lang, name: string, stock: number): string {
    if (lang === "te") return `కాదు, ${name} దగ్గర కేవలం ${stock} ఉన్నాయి.`;
    if (lang === "en") return `No, only ${stock} ${name} in stock.`;
    return `नहीं, सिर्फ ${stock} ${name} हैं।`;
  },

  rejectPaymentOverBalance(lang: Lang, name: string, balance: number): string {
    if (lang === "te") return `${name} బాకీ కేవలం ${money(balance)} మాత్రమే.`;
    if (lang === "en") return `Only ${money(balance)} due from ${name}.`;
    return `${name} का सिर्फ ${money(balance)} बकाया है।`;
  },

  rejectZero(lang: Lang): string {
    if (lang === "te") return `మిగిలిన యూనిట్లు సున్నా లేదా రుణాత్మకం కాదు.`;
    if (lang === "en") return "Quantity can't be zero or negative.";
    return "मात्रा शून्य या नकारात्मक नहीं हो सकती।";
  },

  expired(lang: Lang): string {
    if (lang === "te") return `సమయం ముగిసింది, మళ్ళీ చెప్పండి.`;
    if (lang === "en") return "Timed out, please say it again.";
    return "टाइम आउट हो गया, फिर से बोलिए।";
  },

  unknownProduct(lang: Lang, name: string): string {
    if (lang === "te") return `${name} కనీసం కనిపించలేదు. చెప్పండి చేర్చాలా?`;
    if (lang === "en") return `Didn't find ${name}. Say yes to add it.`;
    return `${name} नहीं मिला। जोड़ें? हाँ या नहीं?`;
  },

  unknownCustomer(lang: Lang, name: string): string {
    if (lang === "te") return `${name} ఖాతా లేదు. కొత్తగా కనీసం చేర్చాలా?`;
    if (lang === "en") return `No account for ${name}. Add as new? Yes or no?`;
    return `${name} का खाता नहीं है। नया बनाएँ? हाँ या नहीं?`;
  },

  doneConfirmed(lang: Lang): string {
    if (lang === "te") return `అయింది! ధృరికరించబడింది.`;
    if (lang === "en") return "Done! Confirmed.";
    return "हो गया! पक्का हो गया।";
  },

  queueNote(lang: Lang): string {
    if (lang === "te") return `ఆఫ్లైన్, పంపబడలేదు. ఆన్‌లైన్ అవ్వగానే ధృరికరించండి.`;
    if (lang === "en") return "Offline, not sent. Reconfirm when online.";
    return "ऑफ़लाइन, भेजा नहीं गया। ऑनलाइन होते ही कन्फर्म करें।";
  },
};
