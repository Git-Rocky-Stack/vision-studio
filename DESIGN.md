# Design System: Vision Studio (desktop app)

**Aesthetic direction:** Carbon Pro Workshop (Instrument-Grade)
**Status:** Canonical, governs all UI work in this app
**Mirrors:** `Vision-Studio-X-website` DESIGN.md (Carbon Pro Workshop). The website is the *showroom*; this app is the *instrument*. Typography, palette, depth system, motion envelopes, and the hardware primitive vocabulary are shared.
**Source of truth in code:** `src/index.css` (`@theme` tokens + hardware-language layer) and `src/fonts.ts` (bundled IBM Plex).

> The website and app share the Carbon Pro palette by design: the website was originally recolored to match this app's tokens. This document records the reverse pass: the app now also inherits the website's **typography** (IBM Plex), **machined radii**, **hardware motion envelopes**, and the **four-layer raised-hardware depth system**.

---

## Product Context

- **What this is:** Vision Studio is a professional, local-first AI image and video generation desktop app (Electron). Generation runs on the user's own GPU by default - FLUX.1, Stable Diffusion 3.5, SDXL, SD 1.5, LTX Video, Stable Video Diffusion, AnimateDiff. Hosted generation through OpenRouter or Hugging Face is opt-in and uses the user's own key. No subscription, no usage caps.
- **Who it's for:** Creators with serious GPU rigs who want a polished, local-first console: the "I run my own ComfyUI but want professional gear" audience.
- **Project type:** Electron 45 + React 19 + TypeScript + Vite + Tailwind CSS v4. Custom panel layout (`src/components/layout/DockviewLayout.tsx` - the name is historical; the `dockview` library is not a dependency), Konva canvas, Framer Motion, Zustand.
- **Memorable thing:** *"This isn't software. It's professional gear that happens to run on my machine. Built like a CDJ-3000."*

**App vs website (instrument vs showroom):** The website is a marketing surface you glance at; the app is a dense tool you operate for hours. The app inherits the *visual language*: IBM Plex type, mono-UPPERCASE labels, machined edges, hardware depth, mechanical motion, chrome accent: but applies hardware primitives (faceplates, LEDs, LCDs, VU meters) in service of real tool functions, never as decoration. Information density and usability win every tie.

---

## Typography

**IBM Plex family, bundled locally** via `@fontsource` in `src/fonts.ts`: never Google CDN at runtime (this is a local-first, offline-capable app). All weights SIL OFL.

| Role | Family | Token | Weights |
|------|--------|-------|---------|
| **Display** (heroes, big instrument labels, ≥48px) | **IBM Plex Sans Condensed** | `--font-cond` / `--font-family-cond` | 400 / 500 / 600 / 700 |
| **Body, headings & UI** | **IBM Plex Sans** | `--font-sans` / `--font-family-ui` | 300 / 400 / 500 / 600 / 700 |
| **Mono / data / UI labels** | **IBM Plex Mono** | `--font-mono` / `--font-family-mono` | 400 / 500 / 600 |

Only the `latin` + `latin-ext` subsets are bundled (mono is latin-only). The clean build ships a fixed set of woff2 with zero CDN references.

**Type utilities (in `index.css`):**
- `.display-xl`: Cond 84/88, -2.5px, 600 (largest hero)
- `.display-lg`: Cond 64/68, -1.8px, 500
- `.display-md`: Cond 48/52, -1.0px, 500
- `.cond-display`: Cond 600, -1.5px, lh 0.95 (generic condensed display)
- `.mono-label`: **Mono 11px UPPERCASE, +0.66px**: every UI label, badge, readout kicker
- `.data-mono`: Mono 12px: inspector values, metadata, LCD content

The app's existing `--font-size-*` rem scale and `.type-*` utilities remain for body/heading flow.

**Rules:**
- UI labels, status readouts, parameter values, metadata, and any LCD content are **always Mono**. Use `.mono-label` (it sets its own transform/tracking, so it is immune to the global `.uppercase`/`.tracking-*` resets the app applies elsewhere).
- Type ≥48px is **always Sans Condensed** (`.display-*` / `.cond-display`).
- Body and headings are Sans (the default body font is now IBM Plex Sans).

**The five type roles.** Every piece of text in the app is exactly one of these. A surface that mixes others is the "half-finished" look this system exists to prevent.

| Role | Utility | Spec | Used for |
|---|---|---|---|
| Page title | `.type-title` | Sans 18 / 600 | One per full-page surface (Foundry, a Settings section, Collections). |
| Section heading | `.type-section` | Sans 14 / 600 | Panel and section headings, empty-state titles. |
| Control label | `.mono-label` | Mono 11 / 500, UPPERCASE, +0.66px | Every button, tab, segment, chip, badge, field label, column header and status word. Never sans, never resized. |
| Body | default / `.type-caption` | Sans 14 / Sans 12 muted | Sentences: descriptions, helper lines, input text and placeholders. Never mono. |
| Value | `.data-mono` | Mono 12 / 400 | Numbers, paths, dimensions, timecodes, IDs. |

No kicker or eyebrow label above a heading; no arbitrary `text-[13px]` sizes; no mono sentences.

**Heading case.** A heading that names an area is Title Case (`Clip Inspector`, `Model Fit`, `Access Tokens`). A heading that is a message is a sentence (`No boards yet`, `Sequence preview unavailable`, `Install the model library`). A field's default is a sans placeholder, never a sentence typed into it as a mono value.

**Never use** as primary fonts: Inter, Roboto, Arial, Helvetica, Open Sans, Lato, Montserrat, Poppins, Space Grotesk, system-ui, `-apple-system`. (DM Sans / Instrument Sans / JetBrains Mono were the app's previous fonts: fully replaced.)

---

## Color: Carbon Pro Palette

Single accent: **chrome (`#E6E6E6`)**: not a hue. AMOLED-tuned cool neutrals everywhere; chromatic energy lives only in semantic LEDs. Already shared verbatim with the website.

The app's **canonical token names** are kept (the `carbon-pro-tokens.test.ts` contract depends on them). The website's hardware vocabulary is aliased on top in `index.css` so primitives port cleanly.

| App token (canonical) | Hex | Website alias | Use |
|---|---|---|---|
| `--color-void` | `#000000` | `--color-void` | OLED black, page/LCD bg |
| `--color-canvas` | `#050505` | `--color-carbon-950` | Canvas |
| `--color-surface` | `#0d0d0d` | `--color-carbon-900` | Surface |
| `--color-panel` | `#101010` | `--color-carbon-850` | Panel base |
| `--color-elevated` | `#141414` | `--color-carbon-800` | Elevated surface |
| `--color-panel-raised` | `#1a1a1a` | `--color-carbon-750` | Raised panel / modal |
| `--color-accent-primary` | `#e6e6e6` | `--color-chrome` | Primary CTA, focus ring, brand |
| `--color-accent-primary-hover` | `#ffffff` | `--color-chrome-bright` | Hover |
| `--color-accent-primary-pressed` | `#b8b8b8` | `--color-chrome-pressed` | Active |
| `--color-text-primary` | `#f5f5f5` | `--color-platinum` | Primary text |
| `--color-text-body` | `#b3b3b3` | `--color-silver` | Body text |
| `--color-text-muted` | `#888888` | `--color-silver-mute` | Tertiary text |
| `--color-border` | `rgba(255,255,255,0.08)` | `--color-hairline` | Default border |
| `--color-border-hover` | `rgba(255,255,255,0.16)` | `--color-hairline-strong` | Prominent border |

**LED palette (Pioneer-DJ semantic)**: aliased to the app's status/capability tokens. Render with the `Led` component, which carries its own glow (the `.led-glow` utility, `box-shadow: 0 0 8px currentColor`, exists for one-off cases but is unused today). Use only as pinpoint indicators / state badges, never as text or background fills.

| Website LED | App source token | Hex | Meaning |
|---|---|---|---|
| `--color-led-rec` | `--color-status-error` | `#ef4444` | REC, destructive, error |
| `--color-led-cue` | `--color-status-warning` | `#eab308` | Cue, warning, pending |
| `--color-led-play` | `--color-status-success` | `#22c55e` | Play, success, OK |
| `--color-led-jog` | `--color-status-info` | `#38bdf8` | Info, image capability |
| `--color-led-fx` | `--color-capability-edit` | `#e879f9` | Edit / FX |
| `--color-led-time` | `--color-capability-video` | `#f59e0b` | Video / render / clock |

**Capability colors** (`--color-capability-image/video/edit/local/cloud`, also aliased as `--color-cap-*`) tag model/runtime pipelines and are shared with the website.

### Theme policy

**Dark is canonical.** Unlike the website (dark-only), the app **retains its working light theme** (`[data-theme='light']`): it is a shipped feature and stays functional. Because typography, radii, and motion are theme-independent tokens, the light theme inherits IBM Plex + machined edges + hardware motion automatically.

**Hardware primitives stay dark in both themes.** A `.raised-panel`, `.btn-chrome`, LCD, or VU meter is a physical instrument surface: it renders in carbon/chrome regardless of theme, exactly as a CDJ is black in a bright room. Do not attempt to "light-mode" the hardware recipes.

---

## Spacing

The app's **8-point `--space-*` grid** is retained (4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 / 64 / 80 / 96). Do **not** introduce `--spacing-*` tokens: Tailwind v4 would generate conflicting spacing utilities. No test catches one (`tailwind-source.test.ts` only rejects placeholder arbitrary utilities), so review must. (The website's Fibonacci `--spacing-1..7` cadence is *not* mirrored, for this reason.) Density is **professional compact**.

---

## Border Radius: machined plate

Sharp, mirroring the website. The legacy `--radius-*` scale is re-pointed to machined values so existing components sharpen automatically.

```css
--radius-card:    2px;   /* faceplates, panels, cards */
--radius-control: 4px;   /* buttons, inputs, pads, switches */
--radius-overlay: 8px;   /* modals, dropdowns: the only soft surface */
--radius-pill:    9999px;/* chips, LED dots, avatars */
/* legacy re-pointed: sm 2, md 4, lg 6, xl 8, 2xl 8, 3xl 10, 4xl 12, full 9999 */
```

**Rule:** never a uniform 16px. The varied, sharp hierarchy is itself anti-slop signal.

---

## Motion: hardware envelopes

Mechanical, click-detent. No floating blobs, no gradient drift, no decorative shimmer. All collapse to instant under `prefers-reduced-motion` (already globally enforced in `index.css`).

```css
--ease-click:  cubic-bezier(0.45, 0.05, 0.55, 0.95);  --duration-click:  80ms;
--ease-snap:   cubic-bezier(0.32, 0.72, 0,    1);      --duration-snap:  120ms;
--ease-glide:  cubic-bezier(0.16, 1,    0.3,  1);      --duration-glide: 240ms;
--ease-settle: cubic-bezier(0.34, 1.56, 0.64, 1);      --duration-settle:380ms;
--ease-vu:     cubic-bezier(0.2,  0.85, 0.15, 1);      --duration-vu-attack/release: 300ms;
--ease-led:    cubic-bezier(0.2,  0.7,  0.3,  1);      --duration-led-on: 80ms / led-off: 240ms;
--ease-decay:  cubic-bezier(0.4,  0,    0.6,  0.4);    --duration-meter: 600ms;
--ease-meter:  cubic-bezier(0.4,  0,    0.2,  1);
```

The app's legacy `--duration-fast/normal/slow/slower` remain for existing components.

---

## Four-Layer Raised-Hardware Depth System

The single most identity-bearing technique beyond color and type. Every major surface declares **one** depth layer: never mix raised and recessed shadows on the same element.

| Layer | Utility | What it is |
|-------|---------|------------|
| 0, Chassis | (page bg) | Flat carbon. No shadow. |
| 1, Raised faceplate | `.raised-panel` | Section panels proud of the chassis. Edge-light strip + corner key light baked in via `::before`/`::after`. |
| 2, Recessed well | `.recessed-well` | Inner containers carved into the faceplate (LCD wells, tables, fader slots). |
| 3, Raised control | `.raised-control` | Buttons, pads, caps that sit on a well. |
| CTA | `.btn-chrome` | Primary action: polished metal cap gradient (not a hue gradient). |

Supporting utilities: `.faceplate-stripe` (brushed-aluminum header material, used by the dock panel headers). `index.css` also carries the website's `.hex-bolt` + `.tl/.tr/.bl/.br`, `.led-glow` and `.instrument-scanline` (opt-in display texture) recipes, but no app component uses those classes today: corner bolts come from the `HexBolt` component (rendered by `Faceplate`) and LED glow from the `Led` component, both of which draw their own styles. Recipes are copy-paste ready in `index.css` and documented at length in the website DESIGN.md `§Raised Hardware Depth System`.

---

## Component Vocabulary

**Shared UI primitives** (`src/components/ui/`) are the only way to draw these controls. A one-off variant is a bug:

- `Button`: variants primary (chrome cap) / secondary / ghost / danger / cinema; sizes change height and padding only, the label is always the mono instrument label.
- `segmentClass(active)` + `SEGMENT_GROUP_CLASS` (`segment.ts`, `.vs-segment`): the one look for every tab strip, segmented control, filter row, mode switch and vertical section nav, including the header's workspace tabs.
- `fieldClass(size)` (`field.ts`): the one box for every select, input and textarea not drawn by `Input` / `Textarea` (which use it too): a recessed well, sans body text, a muted placeholder, the well's own focus and error borders. `compact` is the h-7 toolbar height; callers add layout and `data-mono` for values only.
- `EmptyState`: title, one sentence, at most one or two actions. `size="compact"` in docks and strips.
- `DialogCloseButton`, `BusyIndicator`, `DisclosureState`: see Iconography.

Workspace navigation is a row of named tabs in the header (Generate, Canvas, Story, Workflows, then Assets, Collections, Foundry, Settings). There is no icon rail.


Hardware primitives live in `src/components/hardware/`. Each must do **real work**: drive a parameter, show real state, trigger an action. Cosplay-only primitives are anti-slop.

Ported / available (exported from `src/components/hardware/index.ts`): `MonoLabel`, `Led`, `Lcd` (the segmented-LCD readout), `Faceplate` (draws its own corner bolts through `HexBoltSet`; `HexBolt` is not used on its own anywhere in the app), `RecessedWell`, `PadButton`. The primary chrome-cap action is `Button` (variant `primary`, size `lg` for the large CTA); `ChromeButton` was folded into it. Extend from the website's library (`Knob`, `RockerSwitch`, VU meters, `JogWheel`, etc.) as real tool needs arise: port deliberately, wired to actual state.

---

## Iconography: none

**The app ships no icons.** No icon library, no hand-drawn icon SVGs, no emoji, and no Unicode or ASCII glyph standing in for one (arrows, checks, crosses, stars, triangles, plus signs, chevrons, the degree sign, middots, em/en dashes, three-dot ellipses). Every control, status and empty state says what it is in words, set in the instrument label. This matches the website, which is icon-free.

How each former icon job is done:

| Job | Words-only treatment |
|---|---|
| Icon-only button (close, delete, play, zoom) | A short word in `.mono-label`: Close, Delete, Play, In / Out. The `aria-label` stays. |
| Icon + text button | The text alone (`Button` has no icon prop). |
| Spinner | `BusyIndicator`: a pulsing cue `Led` and a word ("Loading", "Saving"). |
| Chevron on a collapsible header | `DisclosureState`: SHOW / HIDE at the right of the header; the button keeps `aria-expanded`. |
| Status icon (check, warning, error) | A semantic `Led` beside the text, or the text in its status color. |
| Checkmark on the current choice | The selected cap (`segmentClass(true)` / `.selected-cap`). |
| Empty-state icon tile | Nothing: `EmptyState` is title, one sentence, one action. |
| Drag-handle glyph | The handle keeps `cursor-grab`; a separate handle control reads "Move". |
| Key combo `Ctrl + S` | Key caps side by side, no plus glyph. |

Functional SVG is not iconography and stays: graph edges, masks, canvas overlays, charts of real values. `icon-free.test.ts` holds the list of files allowed to draw `<svg>`, bans the icon library, the glyph ranges, dashes and three-dot endings, and fails on anything new.

---

## Anti-Slop Validation

- NO Inter / Roboto / Arial / Helvetica / Open Sans / Lato / Montserrat / Poppins / Space Grotesk / system-ui / `-apple-system` as primary fonts
- NO purple-violet decorative gradients, indigo `#6366f1`, or cyan-blue Vercel accents
- NO 3-column feature grid with icons in colored circles
- NO uniform 16px border-radius (use the machined scale)
- NO hue-gradient CTAs (the chrome button is a metal-cap gradient: different semantics)
- NO softened dark `#0f0f11`: the app uses true black `#000000`
- NO flat-shadow components: every surface declares a depth layer; never mix inset directions on one element
- NO purely decorative hardware primitives: every knob/pad/VU/LCD must drive real state
- NO icons of any kind, and no glyph standing in for one (see Iconography)
- NO icon tile above an empty-state title, no decorative tile beside a panel heading
- NO card inside a card: an inner container is a recessed well or a hairline section
- NO kicker label above a heading, no happy-talk copy
- NO emoji, em/en dashes, middots or three-dot ellipses anywhere in the app
- NO Google Fonts / CDN at runtime: fonts are bundled

Re-validate on every UI change. Drift toward AI-default is a real risk in the AI-tools category specifically.

---

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-05-29 | Mirror the Vision-Studio-X website design language into the app | User request: the website launched with new typography + primitives; the app should mirror its typography and aesthetic. Scope chosen: **full hardware maximalism** (visual grammar + hardware primitives), with the **light theme kept and restyled** (dark canonical). |
| 2026-05-29 | Adopt IBM Plex (Cond/Sans/Mono), bundled locally via `@fontsource` | Mirrors website typography. Bundled (not Google CDN) because the app is local-first/offline/privacy-first; previous `local()`-only @font-face had no guaranteed font. Clean build ships latin/latin-ext woff2, zero CDN refs. |
| 2026-05-29 | Sharpen radii to machined 2/4/8 + add hardware motion envelopes + 4-layer depth system | Done at the token/utility layer so the entire existing app re-types in IBM Plex and sharpens automatically, with depth/motion primitives available for hardware surfaces. |
| 2026-05-29 | Keep canonical app token names; alias website vocabulary on top | `carbon-pro-tokens.test.ts` depends on `--color-void/canvas/accent-primary/...`. Website `chrome/carbon/silver/led/cap` names are aliased in `index.css` so ported primitives work verbatim without breaking the token contract. |
| 2026-05-29 | App keeps `lucide-react`; light theme retained | Superseded for icons on 2026-12-21 (below). The light theme stays a shipped feature. |
| 2026-12-21 | Remove every icon, glyph, emoji and em dash; one typography system; header navigation | Owner direction after a design review graded the UI C (typography D): four button styles, three tab styles, flat 14px heading hierarchy, mono body copy, up to four icon-tile empty states per screen. `lucide-react` is removed; the app now matches the icon-free website. Words in the mono instrument label replace icons; five type roles and shared primitives (`Button`, `segmentClass`, `EmptyState`, `BusyIndicator`, `DisclosureState`) are the only way to draw text and controls. The icon rail became named header tabs. Enforced by `icon-free.test.ts`. |

---

**This document is the source of truth for the app.** Where it is silent, fall back to the website `Vision-Studio-X-website/DESIGN.md` (the Carbon Pro Workshop progenitor). Where the app deliberately diverges (canonical token names, retained light theme, `--space-*` grid), the app wins.
