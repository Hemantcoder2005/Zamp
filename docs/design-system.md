# Zamp interface system

Zamp is an invoice review workspace. Its interface should make document state and source evidence easy to scan, while keeping payment decisions outside the product's readiness signal.

## Visual direction

- **Brand:** Zamp. The folded invoice mark represents the document; its check stroke represents a traceable review, not an approval.
- **Character:** calm, precise, private, and practical. Use clear language and keep the original document visible in review flows.
- **Layout:** a persistent dark navigation rail and a quiet, paper-colored work area. Lists stay table-like; the invoice itself remains the visual focus during review.

## Color tokens

| Token | Value | Use |
| --- | --- | --- |
| Evergreen | `#164A3E` | Primary actions, links, and the Zamp mark |
| Deep evergreen | `#10382F` | Navigation and the sign-in story panel |
| Signal leaf | `#D1EF79` | Focused brand accent and live/active indicators |
| Canvas | `#F4F6F2` | Application background |
| Surface | `#FFFFFF` | Forms, tables, review panels, and dialogs |
| Ink | `#18241F` | Main text |
| Muted | `#697770` | Supporting text and timestamps |
| Line | `#E2E9E2` | Quiet boundaries between related information |
| Ready | `#23734F` | Confirmed usable evidence |
| Attention | `#986A21` | Partial, queued, or processing state |
| Blocked | `#A33E38` | Failed or unusable processing state |

Readiness colors describe evidence quality only. They never imply payment authorization.

## Type and spacing

- Use the system sans-serif stack for a fast, local first render and familiar finance UI.
- Use sentence case in headings, navigation, and action labels. Use uppercase only for compact table column headers or source-document metadata.
- Keep headings tight and readable; use tabular numerals for counts, amounts, dates, and IDs.
- Use an 8 px rhythm for spacing. Inputs and primary actions should be at least 44 px high; status pills may be smaller because they are not controls.
- Use 8 px control corners and 11–14 px content-panel corners. Reserve shadows for overlays or the sign-in document preview.

## Interaction rules

- Keep every extracted value adjacent to its confidence, correction state, and source-page link.
- Keep the original page and evidence preview available during invoice review.
- Use the same label for an action and its resulting state. Make live processing visible without requiring a manual refresh.
- Preserve visible keyboard focus, readable contrast, responsive layouts, and reduced-motion preferences.
- Empty states should explain what the user can add. Errors should say what failed and how to recover.
