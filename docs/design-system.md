# Zamp product interface

The workspace is designed for a shopkeeper who needs to find a document or understand a reading, without learning worker internals.

## Pages and navigation

- `/dashboard`: actual library counts, upload activity, readiness, Jev classifications, recent documents and next actions.
- `/drive`: searchable folders and invoices, list/grid views, upload, rename and moves.
- `/documents/:id`: original page preview, extracted fields, page findings, human corrections and immutable attempt history.
- `/chat` and `/chat/:id`: whole-library or selected-document questions, saved conversations and source cards.
- `/profile` and `/login`: independent account screens.

The shared route layout owns the sidebar, processing popover and single EventSource connection. There is no Runs navigation destination; history belongs to its document. The top activity control distinguishes queued and running jobs and opens the relevant document.

## Visual direction

White navigation and surfaces, a cool light canvas, slate text and a violet accent replace the former green system. Lavender/blue/pink gradients are used for the dashboard welcome, document assistant mark and quiet illustrative elements. Document previews and source crops remain the original uploaded evidence. Decorative paper shapes never impersonate an uploaded document or a processing result.

Cards group related information, rather than placing a control for every backend operation on the first screen. Tables and grid views share the same document actions. Empty states offer an upload or a clear route back to the library. Status labels and every Jev check come from persisted state, not decorative completion.

## Components and behavior

`web/components` separates layout, dashboard, drive, document review, chat, profile and authentication. Base UI supplies dialogs, alert dialogs, menus, tabs and popovers. Lucide supplies icons. Motion supplies brief opacity/translation entrances with reduced-motion handling. Running icons and thinking indicators stop animating for reduced motion; no animation is used to invent progress.

Keyboard focus stays visible. Page ordering has labeled up/down controls. Errors sit beside the action that failed. Chat supports Enter to send and Shift+Enter for a new line, with a send button as an alternative. Sources open the original document page; browser Back restores the conversation. No readiness label authorizes payment.
