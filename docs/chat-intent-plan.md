# Document chat audit and intent plan

## Confirmed problems in the current code

1. The empty chat has four suggestions, but tapping one only fills the text box. The remaining input gives no example of an invoice number, seller, or one-tap answer.
2. `evidenceReply()` returns the same generic explanation when different files have no readable text. It does not report each file's specific missing field, unread page, or failed processing state.
3. The first question becomes the conversation title. Repeated searches such as “Find INV-1001” create almost identical titles and separate threads.
4. The chat CSS uses 7–13px text and pale grey-purple labels for the scope, hints, cards, and citations. The send target is 32px.
5. Retrieval starts from every owned document. It does not filter confidently identified non-invoices, and the answer joins raw document names with page text rather than showing a clear invoice card.

## Screen sketch

- **Top:** “Ask about invoices” and a two-choice scope control: **This invoice** / **All invoices**. A line below says answers come from stored invoices and link to pages.
- **Empty state:** six large question cards. Tap sends the question immediately. The invoice-specific cards use the open invoice; list cards use the selected scope. English, Hindi, and Hinglish text is available on each card.
- **Answer:** one large direct line, then status groups and up to five invoice cards. Each card shows seller, number, date, Indian-formatted total, a plain status with text/icon, a file-specific reason, a page link, and a link to Review for a missing field. A “Show more” control reveals further rows.
- **Below every answer:** three context-specific follow-up chips. Tap sends immediately. A single calm note says checking does not approve payment.
- **Bottom:** an always-visible input, 48px send/mic/stop targets, and a specific retry action if a request fails. On a narrow screen the cards stack, the message area scrolls, and the input stays above the on-screen keyboard.
- **Left side on desktop:** conversations grouped by Today, This week, Older. Repeated intent and scope reopen the existing conversation.

## Intent contract

The optional model returns only `{intent, filters}` under a strict schema. A deterministic parser supports the same requests when the model is unavailable. The server validates filters and executes read-only database queries. It formats the answer from rows and never asks the model for a number, count, list, or total.

| Intent | English / Hindi / Hinglish examples | Filters | Data read and card |
| --- | --- | --- | --- |
| FindInvoice | “Find Sharma's invoice” / “शर्मा का इनवॉइस दिखाओ” / “Sharma ji ka invoice dikhao” | number, seller, amount, date | Current corrected fields and owned document metadata; matching invoice cards. |
| ListByStatus | “Which need my check?” / “किन इनवॉइस की जाँच चाहिए?” / “Kaunse invoice check karne hain?” | needs-check, looks-good, unreadable, missing field | Current run/readiness, required-field gaps and page warnings; grouped status cards. |
| ListByDate | “Invoices this month” / “इस महीने के इनवॉइस” / “Is mahine ke invoice” | week, month, last month, custom dates | Stored invoice date, with upload date shown separately; date-filtered cards. |
| TotalsSummary | “Total for this month” / “इस महीने की कुल राशि” / “Is mahine ka total batao” | date, seller, status, currency | SQL sum of current corrected total values for confirmed invoices, with used/excluded counts. |
| FieldLookup | “What is the total of this invoice?” / “इस इनवॉइस की कुल राशि?” / “Is invoice ka total kya hai?” | open/last invoice, field | One current corrected field and its page; one answer card. |
| MissingFields | “What is missing?” / “क्या जानकारी नहीं मिली?” / “Kya field missing hai?” | invoice or current list | Required-field gaps and page warnings; each invoice gets its own reason. |
| Compare | “Compare these two invoices” / “इन दो इनवॉइस की तुलना करो” / “Do invoice compare karo” | two document IDs | Two sets of corrected fields and dates; side-by-side differences. |
| DuplicateCheck | “Any duplicates?” / “क्या कोई दोहराया इनवॉइस है?” / “Duplicate invoice hai kya?” | seller+number or total+date | Pairwise matches among owned confirmed invoices; both cards with “May be a duplicate.” |
| PageQuestion | “What is on page 2?” / “पन्ना 2 पर क्या लिखा है?” / “Page 2 pe kya likha hai?” | invoice, page | Stored readable page text and page ID; page card/link, or unread-page explanation. |
| TopSellers | “Top sellers this month” / “इस महीने बड़े विक्रेता” / “Is mahine top sellers” | period, currency | SQL grouped totals of valid confirmed invoice amounts; ranked seller cards. |
| ExportList | “Export this list” / “यह सूची डाउनलोड करो” / “Ye list CSV me do” | last result filters | The same query and row IDs as the visible result; one CSV download. |
| HowTo | “How do I upload?” / “इनवॉइस कैसे जोड़ूँ?” / “Invoice kaise upload karun?” | topic | Two fixed help steps and a link that opens/highlights the upload control. |
| NotFound | “Show an unknown invoice” / “नहीं मिला तो?” / “Ye invoice nahi mila” | attempted filters | No rows; a specific not-found line and two useful chips. |

## Existing-data limits requiring a decision

- `users` has no owner/staff role or permission table. Role-specific visibility and role-based export checks need an approved data model or an existing external role source.
- There is no archive state or restore endpoint. The requested **Ignore this file** action cannot honestly claim archival within a chat-only change. It can open the file's review screen until archive behavior is approved.
- A durable conversation intent/result snapshot is absent. Follow-ups can derive the last result from saved assistant `citations` and the current database, but exact historical result replay would need new stored state. The planned behavior always re-queries current values.
