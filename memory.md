# Zamp ASA case study — project context

Updated: 2026-11-29

## Confirmed direction

- Build PS-1: supplier invoice PDF → extract fields → compare with purchase-order and vendor records → produce a clear, reasoned decision.
- User agreed to focus on three major invoice-processing issues. The three below translate the research discussion into a practical project scope; they are not a claim that all three rank highest in an industry survey.
- Understand the business workflow before implementation. When discussing architecture, ask the user questions one at a time and explain the reasoning and tradeoffs so they can defend the design in the interview.

## Three issues to solve

### 1. Invoice mismatches and exceptions

Problem: invoice prices, quantities, or totals differ from the purchase order, or required information is missing.

Intended behavior: extract the invoice, identify the relevant PO, compare the values, and show the exact discrepancy and evidence. Apply documented tolerance rules; send ambiguous cases for human review.

Example: 10 chairs billed at ₹4,800 each against an agreed ₹4,500 each → show the ₹3,000 difference and hold if it exceeds the chosen tolerance.

### 2. Slow approvals and unclear next steps

Problem: invoices wait because reviewers cannot quickly understand what is blocking approval or who needs to act.

Intended behavior: show each processing stage, a clear final status, reasons, and the next action. Provide run history and a review queue so blocked invoices are visible.

Boundary: automated approval routing, notifications, and human-review actions still need discussion. A dashboard alone does not resolve an approval bottleneck.

### 3. Duplicate invoices and double-payment risk

Problem: the same invoice is submitted again, possibly with a different filename or slightly altered invoice number.

Intended behavior: compare submissions with invoice history; detect exact duplicates and flag possible near duplicates with supporting evidence. Do not assume matching amount and date alone prove a duplicate.

Boundary: this build produces an approval recommendation; actual payment execution is not currently in scope.

## Submission requirements checked against the candidate guide

- One week; Day 7 submission consists of a live runnable process link and a demo video of at most five minutes. Exact coordinator deadline is not confirmed.
- The process must execute on real inputs, rather than simulate execution. Realistic synthetic invoice PDFs and PO data are allowed.
- Show execution stages and a dashboard with run history, status, and outputs; the UI is part of the grade.
- Design and implement 2–4 meaningful edge-case scenarios. These scenarios are distinct from the three business issues above and remain to be selected.
- Video: show the happy path and at least one edge case; explain decisions for a nontechnical buyer.
- Prepare for a live interview demo without slides.
- Zamp and Pace tools are prohibited.

## Suggestions awaiting decisions

- Claude suggested Python/FastAPI, React, SQLite, and SSE; none is selected yet.
- Suggested design: AI extracts information and optionally explains results; explicit, auditable rules make the decision. Not yet finalized.
- Still decide invoice fields, country/currency/tax scope, tolerances, required reference data, duplicate policy, review workflow, model/provider, hosting, and two-way versus three-way matching.
- Bank-detail fraud checks, OCR fallback, and cumulative billing against a PO were discussed as possible extensions, not committed requirements.
- Current workspace contains the candidate-guide PDF and this context file; implementation has not started.

## Research informing scope

- Ardent Partners, State of AP 2026: slow invoice/payment approvals and high exception levels were joint top challenges, each cited by 48% of respondents. This is a percentage of respondents, not a percentage of erroneous invoices.
  https://ardentpartners.com/P26/ArdentPartners-TheStateofAP2026-AI-Rising-Multi-FINAL.pdf
- Oracle matching controls describe price, quantity, and amount tolerances and matching holds:
  https://docs.oracle.com/en/cloud/saas/financials/fafpa/configure-matching-controls.html
- Oracle duplicate detection illustrates checks beyond exact invoice-number matching:
  https://docs.oracle.com/cd/A60725_05/html/comnls/us/ap/duplinv.htm
- AFP 2026 survey: 76% of surveyed organizations experienced attempted or actual payments fraud in 2025. This statistic covers payments broadly, not just invoice fraud. Fraud was discussed but is not one of the three selected issues.
  https://www.financialprofessionals.org/training-resources/resources/survey-research-economic-data/Details/payments-fraud

## Context provenance

Read Claude Code's latest workspace session, `6d0c2049-eeda-4fd4-913e-2f96c2325d12`, and its project notes, then checked the candidate-guide PDF directly. This file records the subsequent discussion with Codex as well.
