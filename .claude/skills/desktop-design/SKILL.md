---
name: desktop-design
description: Design rules for any new or changed UI in the desktop app (`apps/web`) — what a redesign may touch, the three reference components that set the quality bar, motion, density, layering and how to check the result. Load before building, restyling or reviewing any screen, view, dialog, bar, menu or card under `apps/web`; every UI run reads it.
---

# Desktop design rules

These rules were approved together with the before/after designs they came from. They apply to every UI change in `apps/web`, next to `web-conventions` (how the code is laid out), `brand-guidelines` (colours, type) and `frontend-design` (taste).

1. **A change touches only the view it names.** Anything it removes is listed as removed in the approved brief or design. No feature disappears because a drawing had no place for it; if the work seems to need removing something, stop and ask. Everything else on a screen stays pixel-identical: screenshot the screen before the change and compare the regions you did not touch.

2. **Three components set the bar.** Read their code before writing UI, and build to their finish (spacing, easing, states, focus, reduced motion):
    - the upload modal: `apps/web/src/components/upload/UploadModal.tsx`
    - the bottom selection bar: `apps/web/src/components/documents/SelectionBanner.tsx`
    - the info dropdown on the document page: `apps/web/src/components/document-viewer/insights/InsightPanel.tsx`

    Review compares new UI with them.

3. **Everything that appears, leaves or moves is animated** (Motion).
    - Bars and sheets slide in on a spring: the selection bar's is `{ type: 'spring', stiffness: 320, damping: 30 }`.
    - Menus and popovers fade and scale from 0.96 in about 160 ms.
    - Lists and grids animate items to their new places instead of jumping. Where that stutters (about 30 visible cards is the test), a short cross-fade is the fallback; say so in the evidence.
    - Hover: cards lift 2 px in 150 ms.
    - Respect reduced motion (`useReducedMotion`, or a `MotionConfig` with `reducedMotion="user"`).

4. **Details open over the content, never beside it.** No permanent pane takes width from the page. Dropdowns, popovers and modals are fine.

5. **Desktop density.** List rows are 40 to 44 px. Cards run five per row at a 1440 px window and six at 1920. Pages use the full width: no narrow centred column on a wide window.

6. **Depth by layers, not borders.** Ground, card, raised card: `bg-background`, `bg-card`, `bg-secondary`. Teal only for actions, selection and links.

7. **Judge on a library shaped like a real one.** Long file names, APKs and zips, a locked folder, 100+ items, at 1440×900 and 1920×1080, dark and light. A thin made-up library hides every density and truncation problem.

8. **Drawings first.** A view gets a before/after drawing and approval before code starts; the built result is then checked against the approved "after", and every visible difference is listed with its reason.
