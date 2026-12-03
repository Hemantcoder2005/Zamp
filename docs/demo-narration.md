# Invoice demo — what to say while you show it

Aim for **4 to 4½ minutes**. Talk to the screen as you click; do not read every sentence word for word. Use a searchable invoice PDF for the first run and `bruno/fixtures/missing-number.pdf` for the edge case. The interview guide asks for a live process rather than slides, so keep the [architecture image](demo-architecture.png) for questions afterward.

## 0:00–0:25 · Start on the dashboard

**Point at the past runs.**

**Speak this:**

> Imagine I’m on an accounts payable team and a few more invoices have just arrived. I need to know what’s in each PDF and which ones need my attention. This dashboard is where I can come back and see what happened to earlier uploads. Let me put a new one through the process.

## 0:25–1:00 · Upload the first PDF

**Open My Drive. Upload the searchable invoice. Open it, show the original, confirm page order, then press Process.**

**Speak this:**

> Here’s the actual PDF, not a prefilled form. I can check the page order before processing, so the page references in the result stay meaningful. Once I press Process, you can see it enter the queue. The run is saved first, then a separate worker picks it up.

**If the worker takes a moment, speak this:**

> That queued state is real. The browser isn’t playing an animation; it’s waiting for the worker’s recorded progress.

## 1:00–1:55 · Follow the stages

**Point to each stage as it appears. Open one page finding.**

**Speak this:**

> First, it looks at the page and reads any text already inside the PDF. It also keeps the location of that text, so we can get back to the source. Next comes classification: is this an invoice, a purchase order, or something else? The configured model can suggest fields too. Before a suggested value reaches this screen, the app checks that the value is actually present in the cited page region. A local extractor also looks for labels like invoice number, vendor, date, total, and currency.

**If classification completes, speak this:**

> Here’s the model’s classification for this run. I still treat it as evidence to review, not as authority to approve payment.

**If classification says Pending, speak this:**

> The model didn’t give a valid answer this time. The app says Pending instead of inventing a classification. The text and fields it could read locally are still here.

## 1:55–2:30 · Explain the result

**Point to readiness, then open a field’s page or evidence crop.**

**Speak this:**

> This status answers a practical question: do we have enough reliable information for someone to check this invoice? I can click the total and see exactly where it came from. If it’s wrong, I can correct it with a reason, and the original machine reading stays in the history. So a reviewer can follow what changed.

**Optional:** Ask chat “What is the total?” and open its source reference.

**Speak this:**

> The chat uses this same saved evidence; it doesn’t make up a separate number.

## 2:30–3:20 · Show an edge case

**Upload `missing-number.pdf`, confirm its page, process it, and point to the missing field.**

**Speak this:**

> Now look at this one. It resembles an invoice, but there’s no invoice number. The system doesn’t fill in a plausible-looking number. It marks the gap and leaves it for a person to check. That’s more useful to an AP team than a confident but wrong answer.

**If showing `skipped-page.pdf`, speak this:**

> This page is an image. We built an OCR step for scanned regions, but this demo deployment doesn’t have the GPU-backed OCR service available. So that region is marked skipped and readiness stays partial. Any native text on the other page still goes through. I want that limitation to be visible.

## 3:20–4:10 · Explain how it runs

**Return to the run history or dashboard. Keep the live app on screen.**

**Speak this:**

> Behind the screen, Next.js handles the UI and API. The original PDF and source crops live privately in MinIO. PostgreSQL holds the document, fields, corrections, run history, and progress events. Redis Streams passes queued work to the Python worker. As the worker saves each stage, the open page receives the update through a live event stream. On the server, Docker Compose runs the five services, and Coolify with Traefik gives the web app an HTTPS address. Provider keys stay in server-side settings.

## 4:10–4:30 · Finish

**Speak this:**

> What I’d hand to an AP reviewer is a clear trail: what we found, where we found it, what we couldn’t read, and what needs a human decision. The next step is to validate OCR on real scanned invoices, then connect vendor and purchase-order data for matching and duplicate checks. This version stops at evidence readiness; it doesn’t approve or pay an invoice.

## If asked: “Why this classification model instead of Jev?”

**Speak this:**

> For this demo, the classification adapter is configured to call **Gemini through an OpenAI-compatible endpoint**. The code calls that stage ‘JEV,’ but it is **not a native Jev API call**. A general-purpose model can handle classification and field suggestions, but it charges according to its own input and output usage. Jev is aimed at smaller structured decisions, like choosing invoice versus purchase order with a confidence score. [TypeSafe’s official price](https://help.typesafe.ai/articles/5187202169-how-much-does-jev-cost) is currently **$0.042 per million input tokens, with free output**. For a 1,000-token request, that would be $0.000042 for the Jev call alone. I’d compare real accuracy, latency, and total cost per accepted invoice before changing providers; I haven’t measured a Jev deployment here.

**Pricing note for yourself:** [jevai.net](https://jevai.net/) displays **$0.084 per million input tokens**, different from TypeSafe’s official help page. If someone cites that site, acknowledge its displayed figure and say you would confirm the current contracted rate with TypeSafe. Neither figure includes OCR, hosting, or human review.

## Before you record

- Open the live site and confirm `/api/health/ready` says `{"status":"ready"}` over trusted HTTPS.
- Run your chosen first PDF once. Check whether classification says **Complete** or **Pending**, then use the matching line above.
- Keep both PDFs ready. Show one happy path and at least one edge case within five minutes.
- Keep environment variables, API keys, and passwords off screen.
