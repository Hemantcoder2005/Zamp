import assert from "node:assert/strict";
import { routeQuestion, normalizeSearch } from "../lib/chat-intents.mjs";

const one = { scopeIds: ["invoice-1"] };
const lastTwo = { lastResultIds: ["invoice-1", "invoice-2"] };
const examples = [
  ["FindInvoice", "Find Sharma's invoice", "शर्मा का इनवॉइस दिखाओ", "Sharma ji ka invoice dikhao", {}],
  ["ListByStatus", "Which invoices need my check?", "किन इनवॉइस की जाँच चाहिए?", "Kaunse invoice check karne hain?", {}],
  ["ListByDate", "Invoices this month", "इस महीने के इनवॉइस", "Is mahine ke invoice", {}],
  ["TotalsSummary", "Total for this month", "इस महीने की कुल राशि", "Is mahine ka total batao", {}],
  ["FieldLookup", "What is the total of this invoice?", "इस इनवॉइस की कुल राशि?", "Is invoice ka total kya hai?", one],
  ["MissingFields", "What is missing?", "क्या जानकारी नहीं मिली?", "Kya field missing hai?", one],
  ["Compare", "Compare these two invoices", "इन दो इनवॉइस की तुलना करो", "Do invoice compare karo", lastTwo],
  ["DuplicateCheck", "Any duplicate invoices?", "क्या कोई दोहराया इनवॉइस है?", "Duplicate invoice hai kya?", {}],
  ["PageQuestion", "What is written on page 2?", "पन्ना 2 पर क्या लिखा है?", "Page 2 pe kya likha hai?", one],
  ["TopSellers", "Top sellers this month", "इस महीने बड़े विक्रेता", "Is mahine top sellers", {}],
  ["ExportList", "Export this list", "यह सूची डाउनलोड करो", "Ye list CSV me do", lastTwo],
  ["HowTo", "How do I upload?", "इनवॉइस कैसे जोड़ूँ?", "Invoice kaise upload karun?", {}],
  ["NotFound", "Tell me about the weather", "मौसम कैसा है?", "Aaj mausam kaisa hai?", {}],
];
for (const [intent, english, hindi, hinglish, context] of examples) {
  for (const phrase of [english, hindi, hinglish]) {
    assert.equal(routeQuestion(phrase, context).intent, intent, `${intent}: ${phrase}`);
  }
}
assert.equal(normalizeSearch("शर्मा"), "sharma");
assert.equal(routeQuestion("Sharma ji ka invoice dikhao").filters.seller, "sharma");
assert.equal(routeQuestion("pachas hazaar ka invoice dikhao").filters.amount, "50000");
assert.equal(routeQuestion("pachas hazaar ka invoice dikhao").filters.seller, null);
assert.equal(routeQuestion("only this month", { previousIntent: "ListByStatus", previousFilters: { status: "needs_check" }, lastResultIds: ["a", "b"] }).filters.status, "needs_check");
console.log("39 intent phrasings and follow-up filters passed");
