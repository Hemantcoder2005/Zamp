// The router returns a small, validated request. It never returns an answer or a number to display.
export const intents = Object.freeze([
  "FindInvoice", "ListByStatus", "ListByDate", "TotalsSummary", "FieldLookup",
  "MissingFields", "Compare", "DuplicateCheck", "PageQuestion", "TopSellers",
  "ExportList", "HowTo", "NotFound",
]);

const consonants = {
  क: "k", ख: "kh", ग: "g", घ: "gh", च: "ch", छ: "chh", ज: "j", झ: "jh",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", व: "v",
  श: "sh", ष: "sh", स: "s", ह: "h", ण: "n", ङ: "ng", ञ: "ny",
};
const vowels = { अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऋ: "ri" };
const marks = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri" };
const digits = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };

export function normalizeSearch(value) {
  let output = "";
  for (const character of String(value).toLowerCase().normalize("NFKC")) {
    if (consonants[character]) output += consonants[character] + "a";
    else if (marks[character]) output = output.replace(/a$/, "") + marks[character];
    else if (character === "्") output = output.replace(/a$/, "");
    else if (vowels[character]) output += vowels[character];
    else if (digits[character]) output += digits[character];
    else if (character === "ं" || character === "ँ") output += "n";
    else output += character;
  }
  return output.replace(/\b(ji|jee)\b/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const has = (text, pattern) => pattern.test(text);
const periodFrom = (text) =>
  has(text, /last month|पिछले महीने|pichle mahine|pichhla mahina/) ? "last_month" :
  has(text, /this week|इस हफ्ते|इस सप्ताह|is hafte|is week/) ? "this_week" :
  has(text, /this month|इस महीने|is mahine|is month/) ? "this_month" : null;
const fieldFrom = (text) =>
  has(text, /tax|gst|कर\b|टैक्स/) ? "tax_amount" :
  has(text, /total|amount|कुल|राशि|paisa|kitna/) ? "total_amount" :
  has(text, /date|तारीख|दिनांक|kab/) ? "invoice_date" :
  has(text, /number|no\.?\b|नंबर|sankhya/) ? "invoice_number" :
  has(text, /seller|supplier|vendor|विक्रेता|बेचने|bikreta|bechne|kaun/) ? "vendor_name" : null;
const statusFrom = (text) =>
  has(text, /missing (?:a )?(?:field|total)|कुल.*नहीं|कमी|missing total/) ? "missing" :
  has(text, /could not read|unreadable|पढ़ नहीं|padh nahi/) ? "unreadable" :
  has(text, /looks good|ready|ठीक|sahi|accha/) ? "looks_good" :
  has(text, /need.*check|needs? attention|review|जाँच|जांच|check karne|dhyan/) ? "needs_check" : null;

export function routeQuestion(question, context = {}) {
  const text = String(question || "").trim().toLowerCase();
  const language = /[\u0900-\u097f]/u.test(text) ? "hi" : /\b(ji|dikhao|batao|kaunse|kaise|kya|hai|mahine|pachas|hazaar|hazar|mila|do|pe)\b/.test(text) ? "hinglish" : "en";
  const period = periodFrom(text);
  const custom = text.match(/(\d{4}-\d{2}-\d{2})\s*(?:to|through|से|तक|–|-)\s*(\d{4}-\d{2}-\d{2})/);
  const date = custom ? { from: custom[1], to: custom[2] } : period ? { period } : {};
  const field = fieldFrom(text);
  const scope = context.scopeIds || [];
  const lastResultIds = context.lastResultIds || [];
  const oneInvoice = scope.length === 1 || lastResultIds.length === 1;
  const base = { language, filters: { ...date } };
  const result = (intent, filters = {}) => ({ ...base, intent, filters: { ...base.filters, ...filters } });

  if (has(text, /export|download|csv|excel|निर्यात|डाउनलोड|bhejo|nikalo/)) return result("ExportList", { useLastResult: true });
  if (has(text, /how.*upload|how.*add|कैसे.*(जोड़|अपलोड)|kaise.*(upload|add)/)) return result("HowTo", { topic: "upload" });
  if (has(text, /duplicate|same invoice|दोहराया|डुप्लिकेट|dobara|do baar/)) return result("DuplicateCheck");
  if (has(text, /compare|difference|तुलना|अंतर|mukabla|farak/)) return result("Compare", { documentIds: lastResultIds.slice(0, 2) });
  if (has(text, /top sellers?|top vendors?|बड़े विक्रेता|शीर्ष विक्रेता|top (?:seller|vendor)/)) return result("TopSellers");
  const page = text.match(/(?:page|panna|panne|पन्ना|पेज)\s*(\d+|[०-९]+)/u);
  if (page) return result("PageQuestion", { page: Number([...page[1]].map((digit) => digits[digit] ?? digit).join("")) });
  if (has(text, /^(only this month|only last month|only this week|सिर्फ इस महीने|sirf is mahine|is mahine hi)$/))
    return result(context.previousIntent || "ListByDate", { ...context.previousFilters, ...date, documentIds: lastResultIds });
  if (has(text, /biggest|largest|सबसे बड़ा|sabse bada/)) return result("FindInvoice", { documentIds: lastResultIds, sort: "total_desc", limit: 1 });
  if (has(text, /first one|पहला|pehla/)) return result("FindInvoice", { documentIds: lastResultIds.slice(0, 1) });
  if (has(text, /missing|what.*not found|क्या.*(नहीं|गायब)|kya.*missing/)) {
    if (has(text, /invoices?|इनवॉइस|invoice/) && field) return result("ListByStatus", { status: "missing", missingField: field });
    return result("MissingFields", { documentIds: scope.length ? scope : lastResultIds });
  }
  const status = statusFrom(text);
  if (status && has(text, /which|list|show|किन|कौन|kaunse|dikhao|invoices?|इनवॉइस/)) return result("ListByStatus", { status, missingField: status === "missing" ? field : null });
  if (has(text, /sum|total.*(all|month|week|seller|invoices?)|कुल राशि|कुल जोड़|jod|total batao/) && (!oneInvoice || period || has(text, /all|सब|sab/))) return result("TotalsSummary");
  if (period || custom) return result("ListByDate");
  if (field && (oneInvoice || has(text, /this invoice|इस इनवॉइस|is invoice/))) return result("FieldLookup", { field, documentIds: scope.length ? scope : lastResultIds.slice(0, 1) });

  const singleDate = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  const invoiceNumber = text.match(/\b(?:inv[-/ ]?)?[a-z]{0,3}[-/]?\d{2,}[a-z0-9/-]*\b/i)?.[0]
    || text.match(/\b(?:find|number|no\.?|नंबर)\s+([a-z][a-z0-9]+(?:[-/][a-z0-9]+)+)\b/u)?.[1];
  const amountWords = has(text, /pachas hazaar|pachas hazar|पचास हजार|पचास हज़ार/) ? "50000" : null;
  const amount = text.match(/(?:₹|rs\.?|rupees?|रुपये?)\s*([\d,]+(?:\.\d{1,2})?)/)?.[1] || (has(text, /amount|total|राशि|paisa|rupay/) ? text.match(/\b\d[\d,]*(?:\.\d{1,2})?\b/)?.[0] : null) || amountWords;
  const sellerMatch = text.match(/(?:invoice from|invoices? from|seller|supplier|vendor)\s+([\p{L}\p{M}]+)(?:\s+ji)?/u)
    || text.match(/(?:find|show|search|दिखाओ|दिखाएं|इनवॉइस|invoice|ka invoice|ka bill)\s+([\p{L}\p{M}]+)(?:\s+ji)?/u);
  let seller = sellerMatch?.[1] || null;
  if (has(text, /(?:का|की|के|ka|ki|ke)\s+(?:invoice|इनवॉइस|bill)/u)) seller = text.match(/^([\p{L}\p{M}]+)(?:\s+ji)?\s+(?:का|की|के|ka|ki|ke)/u)?.[1] || seller;
  if (seller && /^(invoice|invoices|bill|number|seller|supplier|vendor|this|the|from|का|की|के|मेरा|मेरे|यह|dikhao|दिखाओ|दिखाएं|show|find|total|pachas)$/u.test(seller)) seller = null;
  if (singleDate && invoiceNumber === singleDate) return result("FindInvoice", { date: singleDate });
  if (invoiceNumber || amount || seller || singleDate) return result("FindInvoice", { invoiceNumber, seller: !invoiceNumber && seller ? normalizeSearch(seller) : null, amount: amount?.replaceAll(",", "") || null, date: singleDate });
  if (field && oneInvoice) return result("FieldLookup", { field, documentIds: scope.length ? scope : lastResultIds.slice(0, 1) });
  return result("NotFound");
}

export function validateIntent(candidate) {
  if (!candidate || !intents.includes(candidate.intent) || typeof candidate.filters !== "object" || !candidate.filters || Array.isArray(candidate.filters)) return null;
  const allowed = new Set(["period", "from", "to", "date", "field", "documentIds", "status", "missingField", "invoiceNumber", "seller", "amount", "page", "sort", "limit", "topic", "useLastResult"]);
  if (Object.keys(candidate.filters).some((key) => !allowed.has(key))) return null;
  return { intent: candidate.intent, filters: candidate.filters, language: ["en", "hi", "hinglish"].includes(candidate.language) ? candidate.language : "en" };
}
