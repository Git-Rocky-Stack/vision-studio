# Vision Studio - Agent Guide

Vision Studio is a professional, local-first AI image and video generation desktop app: Electron 45 + React 19 + TypeScript + Vite + Tailwind CSS v4, with a Python (FastAPI/PyTorch) backend. Generation runs on the user's GPU by default; the OpenRouter and Hugging Face routes are opt-in, with the user's own key. No subscription.

## Design System

**Read `DESIGN.md` before any visual or UI work.** It is the canonical design source of truth and mirrors the `Vision-Studio-X-website` Carbon Pro Workshop language.

- **Typography:** IBM Plex Sans Condensed (display >=48px) / IBM Plex Sans (body, headings) / IBM Plex Mono (control labels, values) - bundled locally in `src/fonts.ts`, never a runtime CDN. UI labels use `.mono-label` (Mono UPPERCASE +0.66px).
- **Color:** Carbon Pro - true-black AMOLED neutrals + a single chrome `#E6E6E6` accent. Canonical token names live in `src/index.css @theme`; the website `chrome/carbon/silver/led` names are aliased on top. Never edit the asserted tokens (`carbon-pro-tokens.test.ts`).
- **Radius:** machined - cards 2px, controls 4px, overlays 8px, pills round. Never a uniform 16px.
- **Motion:** hardware envelopes (`--ease-click/snap/glide/settle/vu/led`); everything collapses under `prefers-reduced-motion`.
- **Depth:** four-layer system - `.raised-panel` / `.recessed-well` / `.raised-control` / `.btn-chrome` (+ `.faceplate-stripe`; corner bolts and LED glow come from the `Faceplate` / `HexBolt` and `Led` components). Each surface declares one depth layer; never mix inset directions on one element.
- **Hardware primitives:** `src/components/hardware/` - every one must drive real state, never decoration.
- **Do not** add `--spacing-*` tokens (Tailwind v4 would generate conflicting spacing utilities; no test catches one, so review must); use the `--space-*` 8pt grid. Dark is canonical; the light theme is retained and inherits the new type/radii.
- **No icons, glyphs, emoji or em/en dashes, anywhere in the app.** `lucide-react` is removed. Controls, statuses and empty states are words in `.mono-label`; spinners are `BusyIndicator`, chevrons are `DisclosureState`, status icons are an `Led`. No ASCII/Unicode stand-ins (`+ x > ... -> ° ✓`). Enforced by `icon-free.test.ts` and `ui-glyphs.test.ts`.
- **Five type roles only:** `.type-title` (page), `.type-section` (heading), `.mono-label` (every control label), sans body / `.type-caption` (sentences, inputs), `.data-mono` (values). Never a sans control label, never a mono sentence, never an arbitrary `text-[Npx]`.
- **Shared primitives only:** `Button`, `segmentClass()` (every tab, filter and mode switch), `fieldClass()` (every select, input and textarea), `EmptyState`, `DialogCloseButton`, `BusyIndicator`, `DisclosureState` in `src/components/ui/`. No one-off variants, no card inside a card, no kicker above a heading.
- Flag any code that does not match `DESIGN.md` during review.

## Conventions

- Path alias `@/` resolves to `src/`.
- Zustand store in `src/store/`; use `useShallow` for multi-field selectors.
- Declare an IPC channel once, in the zod contract `shared/ipcContract.ts`: the preload bridge is generated from it, handlers register through `handleIpc` (`electron/ipc-handlers/ipcHandle.ts`), and `tests/ipc-contract-drift.test.ts` catches drift.
- Tests: `npm run typecheck`, `npm run lint` (zero warnings), `npm test` (Vitest), `npm run build` must all be green before shipping.