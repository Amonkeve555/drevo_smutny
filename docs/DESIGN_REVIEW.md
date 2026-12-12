# Business Hub — Focused design review

Requested by the user during v0.8, 2026-12-11. A separate design-review agent named Amonkeve inspected the actual desktop/mobile overview, pipeline, and assistant reference screenshots. The initial parity migration retained the original layout. The user subsequently authorized the focused polish pass described below.

## Direction

The existing indigo/graphite identity is clean and credible. Make the workspace feel more modern through hierarchy, spacing, and interaction quality. Preserve system typography, generous whitespace, rounded surfaces, and restrained motion. Avoid ornamental charts or promotional hero treatments in the daily operational dashboard.

## Priorities for the next polish pass

1. Make the assistant layout intentional: dock it without covering actions on desktop; use a properly labeled modal with background interaction disabled on mobile. Address the current 1440px overlay/1450px docking discontinuity.
2. Make mobile navigation discoverable: a clear overflow affordance or a Czech “Další” menu should expose modules beyond Zakázky.
3. Give “Vyžaduje pozornost” stronger hierarchy with restrained amber action indicators; keep KPI cards compact and neutral.
4. Reduce repeated “Zobrazit” buttons by making metric cards clearly navigable, retaining descriptive accessible names and focus states.
5. Improve pipeline continuation cues and metadata consistency; keep seven phases and quiet empty columns.
6. Increase secondary-text contrast, normalize icon sizing, and consolidate spacing into shared tokens. Keep subtle hover/focus feedback and reduced-motion support.

Use before/after screenshots and keyboard/mobile checks for each change. The recommendations define the polish scope; they do not replace the approved business workflows.

## Applied polish

The React workspace now implements the six recommendations: a non-overlapping desktop assistant dock and smaller-screen modal; visible mobile “Další” navigation; amber attention hierarchy and a clear next action; fully linked KPI cards; operable pipeline continuation controls and quieter columns; improved secondary-text contrast, consistent icon sizes, and shared spacing/surface tokens. The indigo/graphite identity and restrained motion remain.

CSS changes are isolated in `src/app/dashboard.css`; `index.html` and the original screenshot references are unchanged. Only the migrated workspace is polished; prototype-bridge modules remain as before. Separate polished snapshots and keyboard, breakpoint, accessibility, and workflow tests cover the change. See [baseline evidence](BASELINE.md) and [validation](VALIDATION.md).
