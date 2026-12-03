# Stage 2 Frontend UI Restyle & 3-Step Self-Check

Use for Stage 2 UI restyle slices after the user explicitly confirms `docs/ui/design-spec.md` (and `docs/ui/motion-preview.html` when present), recorded in `.devflow/LOG.md`.

## Core Restyle Rules

1. **Preserve 100% Business Capability, Liberate DOM Structure**: Restructure frontend view components, asymmetric hierarchy, and interaction triggers freely to match the confirmed Ardot design (`00 · Design System` + screens) — keeping backend API contracts, persistence, and reachable business states intact while syncing moved `data-testid` / E2E selectors.
2. **Honor Archetype Copy Quota & Visual Constitution**: Reproduce graphical indicators (SVG rings, pulse grids, sparklines) and the locked `60-30-10` + 3-step primary tint system faithfully. **Never re-introduce banned header slogans, card commentary prose, or verbose helper paragraphs** (preserving outcome headlines/subheadlines only on `landing-page` routes per `docs/ui/design-spec.md`).
3. **Zero Broken Media & Mandatory Local CJK+English Font Extraction**:
   - **Fonts (Zero Missing-Font Fallback)**: Extract and copy **every** CJK and English `.ttf` / `.woff2` file listed in `docs/ui/design-spec.md ## 1. Visual Constitution` from `.agents/skills/ui-design/assets/fonts/` directly into `<project>/public/fonts/` with explicit `@font-face` rules (`font-display: swap`) in the live tokens/global CSS — **never rely on `fonts.googleapis.com` links that fail offline or in restricted networks, and never let custom display/serif/mono fonts fall back to OS defaults**. When `Source Han Sans CN` / `Noto Sans SC` or `Source Han Serif CN` / `Noto Serif SC` multi-weight is specified, also install `@fontsource-variable/noto-sans-sc` / `@fontsource-variable/noto-serif-sc` locally so full CJK weights bundle cleanly.
   - **Lucide Icons & Pixel Craft Exception**: Render `Icon/lucide:<kebab-name>` nodes via official `lucide-react` / `lucide-vue-next` / `lucide` components (`strokeWidth={1.75}`, locked `16 / 20 / 24px` sizes) — never hand-approximate icon paths or export dozens of loose icon SVGs. When `style_preset: S07` (Arcade Pixel Craft) is selected, follow `.agents/skills/ui-design/references/pixel-craft.md` to reproduce `4–5px` notched open-corner frames, `2px` inner pixel bevels, straddling `<legend>` headers, `5px dashed` card dividers, `double` borders, and `image-rendering: pixelated` on DOTOWN sprites.
   - **Thematic Images**: Use only `HTTP 200`-verified commercial-free URLs or clean staged files in `public/assets/` recorded in `design-spec.md`; never invent unverified image URLs.

---

## Mandatory 3-Step Execution Pipeline (Run 1 → 2 → 3 Sequentially)

Complete and verify each step before starting the next.

### Step 1: Static UI Reproduction via `ardot-design` MCP + Static Check
1. **Sync Guidelines, Tokens & Fonts**:
   - Call `fetch_guidelines(topic: "code")` (plus `topic: "tailwind"` if using Tailwind).
   - Merge `docs/ui/tokens.css` into the live tokens file (`AGENTS.md` path) and wire `@font-face` / cross-platform font stacks from `docs/ui/design-spec.md ## 1. Visual Constitution` (only call `export_variables` if the `.ardot` file actually defines local `Variables` — for `ui_mode: ardot-existing` files with `variableSets: []`, keep the reverse-extracted `docs/ui/tokens.css` intact).
2. **Read Nodes & Export Bespoke Assets**:
   - Using `design_system_frame` (or component annotation frame IDs in `ui_mode: ardot-existing`) and screen `nodeId`s in `docs/ui/design-spec.md`, call `batch_read` and `use_dev_mode(action: "generate_css")` — translating fixed `layout: "none"` coordinates, spacer placeholders, and `OUTSIDE_PARENT` clipped lists into fluid Flex/Grid layouts, `min-height: 0` / `overflow-y: auto` scroll containers, and CSS variables (**never copy fixed `x/y` coordinates or rigid root pixel heights**, except `100vh` locked workbench/HUD shells).
   - Export bespoke non-Lucide illustrations/graphics via `scan_exportable_resources` + `export_nodes` to `$TEMP` first, then move with clean semantic names to `public/assets/`. (If `NO_ADAPTER`, ask the user to open the `.ardot` file.)
3. **Layered Build**: Global app shell → shared base components (with full 6-state matrix: `Default / Hover / Active / Focus 2px ring / Disabled 40% / Error`, locked `400/560/480px` overlay widths, and Z-index stack `0..50`) → screen sections & states (`populated / empty / skeleton / error`).
4. **[Self-Check 1 · Static Fidelity]**: Open the reference viewport in a real browser, compare against `docs/ui/screens/00-design-system.png` and `docs/ui/screens/*.png`, verify custom fonts loaded (`document.fonts`), verify all `<img>` have `naturalWidth > 0`, and run automated tests for zero logic regression.

### Step 2: Confirmed Motion Spec Implementation + Motion Check
Implement the exact choreography approved in `docs/ui/design-spec.md ## 2. Motion & Micro-Interaction Spec` and `docs/ui/motion-preview.html` (never improvise conflicting curves):
1. **Port Confirmed Motion Tokens & 4 Slots**:
   - Copy `--dur-*` and `--ease-*` variables into live CSS tokens.
   - Apply the 4 approved slots: (1) **Mount / Reveal** (stagger capped `≤5` items), (2) **Hover / Press Micro-Feedback** (`120–180ms` tactile press, card lift/spotlight, async submit loading), (3) **Switch / Layout** (spring-gliding tab pill, accordion/drawer transitions), and (4) **Modal / Drawer Overlays** (`45%` mask + `4px` blur, `Esc` / backdrop close).
2. **Implementation Guardrails**: Animate `transform`, `opacity`, and `filter` only; handle rapid interruption without queueing lag; clean up listeners/timers on unmount; honor `@media (prefers-reduced-motion: reduce)`; **never tie business state updates to animation `onComplete` callbacks**.
3. **[Self-Check 2 · Motion Quality]**: Compare real browser interactions side-by-side with `docs/ui/motion-preview.html`, including **rapid repeated clicks/tab switches**. Verify zero layout shift (CLS), zero stuck backdrops blocking clicks, and 100% usability under `prefers-reduced-motion`.

### Step 3: Multi-Viewport Responsive Adaptation + Viewport Check
1. **Fluid Breakpoints** (fix Flex/Grid shrink chains with `min-width: 0` / `min-height: 0`, enforce `tabular-nums` & 1/2-line truncation clamps; **ban `zoom`, root `transform: scale()`, or global `overflow: hidden` hacks**):
   - **Wide Desktop (`1440px–1920px+`)**: Respect archetype container max-width (`1120–1280px` for Web/Landing; fluid multi-pane for Admin/Workbench).
   - **Laptop (`1280px–1366px`)**: Sidebar + workspace + table actions fit without ugly wrapping or clipping.
   - **Tablet (`768px–1024px`)**: Collapse multi-column grids and fold secondary rails/inspectors into drawers.
   - **Mobile (`375px–430px`)**: Single vertical wrapper (`16–20px` L/R padding), convert wide tables to cards, safe bottom pill nav / drawer, scrollable modal actions on short viewports, and tap targets `≥44×44px`.
2. **[Self-Check 3 · Responsive Verification]**: Test `1920×1080`, `1440×900`, `1280×800`, `768×1024`, and `390×844` (`375×812`) in a real browser — confirm zero unintended horizontal scroll, zero clipped focus rings/buttons, and clean scroll container ownership.

Record concise results for Static, Motion, and Responsive checks in `.devflow/STATE.md` upon completion.
