# Ardot MCP Operational Guide, URL Replication & Handoff Schema

MCP Server: `ardot-design` (`http://127.0.0.1:50501/api/v1/mcp`).

## 1. On-Demand MCP Resources & Connection Checks

Read once per session via `read_resource` before calling the corresponding tools — never guess schemas:

| Before Doing What | Resource URI (`ServerName="ardot-design"`) |
|---|---|
| Any canvas node creation/editing | `text://ardot/edit-rules/design-rules` + `text://ardot/tool-usage/batch-edit` |
| Creating/updating design variables | `text://ardot/tool-usage/apply-variables` + `text://ardot/edit-rules/design-variables` |
| Creating/updating shared styles | `text://ardot/tool-usage/apply-styles` + `text://ardot/edit-rules/shared-styles` |
| Using/detaching component instances | `text://ardot/edit-rules/component-instance` |
| Importing running/reference HTML | `text://ardot/tool-usage/html-to-ardot` |

**Connection, Dev-Mode & Background-Sleep Guard (Mandatory Step 1)**:
1. Call `fetch_file_info` (lock `fileUrl` if multiple files open).
2. **Check three blockers**:
   - **Initial `NO_ADAPTER`** (no `.ardot` file open yet);
   - **Mid-Session `NO_ADAPTER` (`Target adapter not connected` — Background Tab Sleep)**: `mcp-server` bridges to the Ardot renderer over Socket.IO (`ws/adapters`), while Ardot's `KeepAliveCoordinator` holds a Chromium Web Lock **only while a request is actively executing (`inFlight > 0`)** (`conversationActive` stays `false` for external MCP). If the Ardot window is backgrounded/occluded (`document.hidden`) and `>40s` elapses between MCP calls, Chromium throttles renderer timers — dropping the Socket.IO `pingTimeout` (~45s) and freezing `scheduleReconnect` until the window regains visibility (`reconnectOnVisibility`). On mid-session `NO_ADAPTER`, retry once after a `3s` timer; if still disconnected, ask the user in Chinese **simply to bring the Ardot/CoCraft window to the foreground for 1–2s** (triggers `visibilitychange` self-heal with **zero node loss** — no file reload needed);
   - **Dev Mode Lock (`m=dev` in `fileUrl` or `createFrame` rejected in dev mode)**: While read/inspect/export tools (`fetch_*`, `batch_read`, `capture_layout`, `scan_exportable_resources`, `export_nodes`, `use_dev_mode`, `capture_screenshot`) and `apply_variables` work in Dev Mode, canvas authoring via `batch_edit` (`createFrame`) is blocked (`Calling the plugin API "createFrame" is not allowed in dev mode`). **Exception for Mode D (Existing User Design Intake)**: Because Mode D audits and reverse-extracts specs read-only from the user's `.ardot` file without mutating the canvas, `m=dev` is **not** a blocker unless the user explicitly asks to modify or add frames inside `.ardot`.
   - On initial `NO_ADAPTER` or `m=dev`:
     - **Standalone Mode**: Prompt the user directly in Chinese chat to open a writable `.ardot` file or switch Ardot from「开发模式」to「设计模式」(create zero local files).
     - **Project Mode**: Do not stall Stage 1 code prototype delivery — update `docs/PROGRESS.md`, set `gate: awaiting-ardot` in `.devflow/STATE.md`, and prompt the user in Chinese to open/unlock `.ardot` (or explicitly waive Ardot).
3. Once writable, call `fetch_editor_state(includeSchema: false, includeGeneralEditInstructions: false)`. In Standalone follow-up turns, inspect `pageList` / `currentPageTopLevelNodes` + `fetch_variables`: if `00 · Design System` and local variables already exist on `01-Design`, engage **Mode C Autonomous Continuation Lock** directly from canvas truth.

---

## 2. Variables, Fonts, Images & `batch_edit` Pitfalls (Verified)

- **Variables (`apply_variables`) — Primary Execution Backbone**:
  - Bind tokens by semantic name (`fill: "$:color:bgCanvas"`, `padding: "$:space:lg"`, `cornerRadius: "$:radius:lg"`) so subsequent sessions never depend on dynamic `nodeId` lookups.
  - **Naming Guardrails**: Never use `$`, `:`, `-`, or **pure numeric variable names** (e.g., `"4"` exports invalid CSS `--space-"4": 16px;`). Use `camelCase` / alphabetic keys (`xs`, `sm`, `md`, `lg`, `xl`, `xxl`, `section`) inside `color`, `space`, `radius`, `fontSize` sets so `export_variables(format: "css", pathSeparator: "-")` directly emits `--color-bgCanvas`, `--space-lg`, `--radius-lg`. Colors use `0..1` `{r, g, b, a}` floats (2 decimal places).
- **Shared Styles (`apply_styles`) — Keep Lean**:
  - Use primarily for `EFFECT` elevation shadows (`ShadowCard`, `ShadowModal`). Avoid `/` in style names (returns escaped quotes) and avoid relying on `TEXT` styles for colors/tokens (`TEXT` styles hold no color and do not export via `export_variables`).
- **Font Verification (Mandatory)**:
  - Always call `get_available_fonts(keywords: [...])` and pass exact `{family, style}` pairs (e.g., `IBM Plex Mono` uses `"Semi Bold"`, `Noto Sans SC` uses `"Regular"|"Medium"|"Bold"`). Pass specific family prefixes (`"Noto Sans SC"`, `"Source Han Sans CN"`, `"TsangerYuYangT"`, `"zcool"`) rather than broad `"Noto"` / `"Noto Sans"` (which matches `>180` script variants and truncates CJK results). Never guess style strings.
- **Canvas Editing, KeepAlive Pacing & Component Restraint**:
  - Call `locate_available_space` (`pageId` OR `nodeId`, never both) before inserting root Frames.
  - **KeepAlive Pacing (`1` `batch_edit` call per LLM turn, `12–20` ops/call, `<25s` generation time)**: Ardot's Socket.IO `pingInterval + pingTimeout` is `~45s`. Even `2` parallel `25`-op `batch_edit` calls (`~5k+` output tokens) can take `60–90s` to stream while `inFlight === 0`, dropping an occluded (`document.hidden`) Ardot window into `NO_ADAPTER` before dispatch. Keep each LLM turn to **1 focused `batch_edit` (`12–20` ops)** when Ardot may be occluded (or advise the user to keep Ardot partially visible side-by-side so `document.hidden === false` disables Chromium timer throttling completely). Never append to the same `parentId` across concurrent calls.
  - Explicitly state `width` & `height` (`"fill_container"`, `"hug_contents"`, or outer fixed px) whenever setting `layout`, and avoid fixed small heights with `clipsContent: true` on multi-line headers.
  - **Never pass a same-batch binding variable inside `{type: "ref", ref: ...}`** (`ref` requires a quoted `nodeId` string from a prior batch). Only turn fixed atoms (buttons/badges) into `COMPONENT`s; for cross-screen App Shells in Round 2 and subsequent iterations, **clone the confirmed shell via `C(shellFrameId, pageId, ...)`** and swap main content.
  - **Strict Text & Icon Hygiene**: Never put Emoji or Unicode dingbats/arrows (`U+2300–U+27BF`, `U+1F300–U+1FAFF`, `→`, `✓`, `●`, `⋯`) inside `text` nodes (`->` / `...` ASCII only). Build all icons as `type: "frame", layout: "none"` with Lucide `24×24` `1.75px` SVG markup named `Icon/lucide:<kebab-name>`.
  - **Thematic Real Images (`upload_images`)**: Verify `HTTP 200` on external URLs first, download to `$TEMP`, and call `upload_images` (`≤10` items/call) to apply real `IMAGE` fills onto hero/media frames instead of leaving gray `G("placeholder")` boxes.

---

## 3. Reference Webpage UI + Motion Replication Pipeline

When the user provides a benchmark URL (`https://...`) to replicate its design language and motion feel:

1. **Dual Browser Probe (Visual DNA + Motion DNA)**:
   - Inspect the live page in a real browser (if gated by auth/CAPTCHA/anti-bot, report clearly and accept local saved HTML/recording — never bypass gates):
     - **Static Visual DNA**: Extract computed root/surface/accent colors, font families & typographic ratios, corner-radius hierarchy, border/shadow/blur recipes, and asymmetric layout proportions. Optionally run `html_to_ardot(htmlUrl, pageId: refPageId, waitMs: 3000, reducedMotion: true, scrollReveal: false, captureAnimations: false, embedFonts: false)` into `99-Archive` / `00-Ref` solely to study layer geometry — **never copy third-party business copy or ship raw imported nodes**.
     - **Motion DNA**: Extract stylesheet & active element `transition-duration`, `transition-timing-function` (`cubic-bezier` / spring parameters), `@keyframes`, `element.getAnimations()`, scroll/mount reveal transforms (`translateY`, `scale`, `blur`, stagger ms), hover spotlight/elevation deltas, and modal/drawer curves.
2. **Adapt onto Project Capabilities (Direct Build)**:
   - Map extracted tokens into `60-30-10` + 3-step tints and author `00 · Design System` + all target iteration screens directly on `01-Design` (pausing after 1 hero screen only if the user explicitly asked to check the adapted direction before full rollout).
3. **Textual Motion Spec + Interactive `motion-preview.html` Lab**:
   - Record concrete CSS timing/easing/property rules (never vague prose like "smooth animation") in `docs/ui/design-spec.md ## Motion & Micro-Interaction Spec` (Project Mode) or directly in the Chinese delivery summary / user-requested spec path (Standalone Mode).
   - Generate/overwrite **a single self-contained, zero-dependency `motion-preview.html`** (`docs/ui/motion-preview.html` in Project Mode; `$TEMP` / conversation scratch path in Standalone Mode unless the user asks to save it in the workspace) inlining confirmed color tokens, `@font-face` / font stack (`assets/fonts/`), and interactive demos for all 4 motion slots:
     1. **Top Inspector Bar**: `0.3x 慢放检视` toggle (`--speed-scale: 3.5`) + `重播入场动效` button;
     2. **Mount / Scroll Reveal**: Staggered cards (`≤5` items) demonstrating exact `opacity / translateY / filter` curves;
     3. **Micro-Feedback & Switch**: Tactile button press/hover/focus, spotlight/lift cards, and spring-gliding segmented tabs;
     4. **Overlays & Reduced Motion**: Live trigger buttons for Modal & Slide-over Drawer (`45%` mask + `4px` blur, `Esc` to close) + `@media (prefers-reduced-motion: reduce)` fallback + bottom parameter summary table.
   - Surface `docs/ui/motion-preview.html` alongside Ardot screen PNGs at the user confirmation gate so the user experiences and approves exact motion physics before Stage 2 frontend coding starts.

---

## 4. Layout Check, Screenshot Quota & Zero-Garbage Export

1. **Tiered Validation**:
   - Run `capture_layout(problemsOnly: true)` on each top-level Frame ID (never Page ID); fix real overlaps/clipping/zero-size vectors in one `batch_edit`.
   - **Max 2 `capture_screenshot` calls per batch** (`<10` `nodeIds` `<2000px` per call, `screenShotDir` in `$TEMP`). Read every returned PNG via `read_file` to verify font rendering, contrast, alignment, and archetype copy rules; apply all visual fixes in a single corrective `batch_edit`.
2. **Zero-Garbage Export Protocol**:
   - **Standalone Mode (Default: Canvas-Only, Zero Repo Files)**: Keep the user's directory untouched. Write temporary validation screenshots to `$TEMP` only. Export PNGs, `tokens.css`, or `design-spec.md` to a workspace folder **only when the user explicitly requests file exports**.
   - **Project Mode (`export_nodes` emits `<nodeId>-<timestamp>` by default — always export to `$TEMP/ardot-export` first, then move/overwrite clean targets)**:
     - **Round 1 Style Picker**: Reference bundled `../.agents/skills/ui-design/assets/styles/s0x-*.png` directly in `docs/PROGRESS.md` (zero Ardot exports, zero `r1-*.png` throwaway files).
     - **Round 2 & Ongoing Exports**:
       - `export_variables(format: "css", pathSeparator: "-")` → `docs/ui/tokens.css`;
       - `00 · Design System` Frame → `docs/ui/screens/00-design-system.png`;
       - Business Screens → `docs/ui/screens/<screen-name>.png`;
       - Bespoke non-Lucide graphics/illustrations only → `public/assets/<semantic-name>.svg` (never duplicate in `docs/ui/`, and never export standard Lucide icons as loose files).

---

## 5. Living Design Spec Template (`docs/ui/design-spec.md`)

Maintain **one single AI-facing file** updated in place (split by domain only if >8 screen groups):

```markdown
# UI Design Spec

status: {{awaiting-direction-confirm | awaiting-ui-confirm | confirmed YYYY-MM-DD (D0xx)}}
archetype: {{mobile-app | web-app | b2b-admin | workbench-tool | landing-page | hybrid}}
style_preset: {{S01..S08 or custom/url-replicated}} | palette: {{P01..P15 or user-seed}} | font_pair: {{Pair 01..08}}
reference_source: {{none | https://...}}
ardot_file: {{fileName}} (`{{fileUrl}}`) | design_page: `{{01-Design}}` (`{{pageId}}`)
design_system_frame: `{{nodeId}}` ([00-design-system.png](screens/00-design-system.png)) | app_shell_frame: `{{nodeId}}`
tokens_staged: `docs/ui/tokens.css` -> live_target: `{{src/styles/tokens.css}}`
motion_sandbox: {{`docs/ui/motion-preview.html` | standard-css}}

## 1. Visual Constitution (Locked on Confirmation — Inherit on All Subsequent Iterations)
- **Color Roles (`60-30-10` + 3-Step Tints)**:
  - 60% Base: `bgCanvas {{hex}}` · `bgSurface {{hex}}` · `bgMuted {{hex}}` · `textPrimary {{hex}}` · `textSecondary {{hex}}` · `textMuted {{hex}}` · `borderSubtle {{hex}}`
  - 30% Primary Tints: `primarySubtle {{hex}}` (active row/zone) · `primarySoft {{hex}}` (hover/pill) · `primaryBorder {{hex}}` (`2px` focus ring/highlight)
  - 10% Focal & Status: `primary {{hex}}` · `primaryHover {{hex}}` · `accentSecondary {{hex}}` · `success/warning/danger` pairs
- **Typography & Bundled Font Sync**:
  - Latin Heading: `{{Fraunces / Bricolage Grotesque / ...}}` | Latin Body: `{{Plus Jakarta Sans / Geist}}` | Mono (`tabular-nums`): `{{IBM Plex Mono / Geist Mono}}`
  - CJK Heading: `{{TsangerYuYangT W05 / zcoolwenyiti / ...}}` | CJK Body: `{{TsangerYuYangT W03 / Alibaba PuHuiTi 2.0 / Source Han Sans CN}}`
  - Local font files (`assets/fonts/` -> `public/fonts/`): `{{exact .ttf / .woff2 files to copy in Stage 2, plus @fontsource-variable/noto-* when multi-weight CJK used}}`
  - Style-specific craft spec: `{{standard | .agents/skills/ui-design/references/pixel-craft.md for S07}}`
  - Scale & Truncation (max 3 weights `400/500/700`): `Hero {{px/lh}}` · `H1 {{px/lh}}` · `H2 {{px/lh}}` · `Body {{px/lh}}` · `Micro {{px/lh}}` | card title 2-line clamp, cell 1-line clamp
- **Spacing, Radius, Overlays & Z-Index**:
  - Spacing scale: `xs=4, sm=8, md=12, lg=16, xl=24, xxl=32, section={{80}}` | Radii: `control={{px}}, card={{px}}, pill=999px`
  - Overlays & Z-Index: Confirm `400px` / Form Modal `560px` / Drawer `{{480}}px` | Mask `rgba(..., 0.45) + blur(4px)` | `0 < 10 < 20 < 30 < 40 < 50`
- **Iconography & Data-Viz**:
  - Icons: `lucide` (`lucide-react` / `lucide-vue-next`), `strokeWidth={1.75}`, sizes `16 / 20 / 24px` (match `Icon/lucide:<name>` nodes)
  - Data-Viz Series: `[{{primary}}, #0D9488, #0284C7, #D97706, #9333EA]` + `1px` hairline grid

## 2. Motion & Micro-Interaction Spec
- **Motion Tokens**: `--dur-micro: {{140ms}}` · `--dur-base: {{260ms}}` · `--dur-layout: {{380ms}}` · `--dur-enter: {{500ms}}` | `--ease-out: {{cubic-bezier(0.16,1,0.3,1)}}` · `--ease-spring: {{cubic-bezier(0.34,1.42,0.64,1)}}`
- **4 Motion Slots** (animate `transform` / `opacity` / `filter` only; honor `prefers-reduced-motion: reduce`):
  1. `Mount / Reveal`: {{e.g., `opacity 0->1, translateY(14px->0)`, stagger `60ms` cap 5}}
  2. `Hover / Press`: {{e.g., button active `scale(0.96)`, card hover `translateY(-3px)` + border highlight}}
  3. `Switch / Layout`: {{e.g., spring sliding tab pill `380ms`, drawer/accordion transition}}
  4. `Modal / Drawer`: {{e.g., backdrop `240ms`, modal `scale(0.95->1)` spring, drawer `translateX(100%->0)` expo}}

## 3. Screens & Anti-Rigidity Structural Map

| Screen / State | Route / Trigger | Frame `nodeId` | Viewport | Preview |
|---|---|---|---|---|
| `00 · Design System` | Visual Spec Baseline | `{{nodeId}}` | `1560xhug` | [00-design-system.png](screens/00-design-system.png) |
| `{{Workspace - Main}}` | `/workspace` | `{{nodeId}}` | `1440x900` | [workspace.png](screens/workspace.png) |
| `{{Workspace - Empty/Modal}}` | `/workspace` (0 items) | `{{nodeId}}` | `1440x900` | [workspace-empty.png](screens/workspace-empty.png) |
| `{{Workspace - Mobile}}` | `/workspace` | `{{nodeId}}` | `390x844` | [workspace-mobile.png](screens/workspace-mobile.png) |

- **Key Structural & Composition Upgrades**:
  - `spatial_hierarchy`: {{how wireframe bias & rigid 3-equal-boxes were broken}}
  - `nesting_collapse`: {{row actions collapsed into `...` / slide-over inspector}}
  - `graphics_and_media`: {{bespoke SVGs + verified HTTP 200 thematic image URLs / `public/assets/*`}}
  - `testid_updates`: {{moved/renamed `data-testid` hooks to sync in E2E}}

## 4. Subsequent U1 Adjustments
<!-- Append 1-line notes here when U1 tweaks modify code directly without redrawing Ardot -->
- {{none}}
```

---

## 6. Pre-Existing User `.ardot` Design Intake & Reverse-Token Bridge (Mode D)

Real-world designer/imported `.ardot` files frequently omit Ardot `Variables`, `00 · Design System` frames, and strict Auto Layout. Never reject or overwrite them, and never leak their project-specific content into skill templates. Execute this lossless read-only bridge:

1. **Reverse-Cluster Inline Styles into `docs/ui/tokens.css`** (when `fetch_variables` returns `variableSets: []`):
   - Sample `fills`, `strokes`, `effects` (`BACKGROUND_BLUR`, `DROP_SHADOW`, `INNER_SHADOW`), `cornerRadius`, `fontName`, and `fontSize` from the main screens and any designer component/annotation frames via `batch_read`.
   - Deduplicate near-identical floats (e.g., `1px` vs `1.0001px`, `0.9499` vs `0.95` alpha) and organize into clean `60-30-10` semantic CSS variables (`--color-bg-canvas`, `--color-bg-surface`, `--color-border-subtle`, `--color-primary`, `--color-primary-soft`, `--color-status-*`, `--space-*`, `--radius-*`, `--blur-*`, `--shadow-*`).
2. **Normalize Layout & Scroll Clipping Rules in `docs/ui/design-spec.md`**:
   - Run `capture_layout(problemsOnly: true)` on every main screen frame. Designer files using `layout: "none"` or fixed-height sidebars often flag `OUTSIDE_PARENT` on overflowing list/timeline children or include empty spacer frames.
   - Explicitly document in `design-spec.md`: (a) target shell architecture (e.g., `100vh` 3-column workbench HUD vs. scrolling document), (b) which panels require `overflow-y: auto` + `min-height: 0` instead of `clipsContent` truncation, and (c) minimum supported viewport breakpoints.
3. **Catch Internal Design Contradictions Before Coding**:
   - Cross-check component annotation sheets against main screens: flag mismatched status badge/legend colors, placeholder copy (`XXX`), or missing states (`loading / empty / error / disabled`), asking the user once to lock canonical business rules while proposing sensible defaults.
4. **Hybrid Icon & Asset Extraction**:
   - Map generic UI chrome icons (search, chevrons, close, calendar, play/pause, upload/export) to `lucide` (`1.75px` or design-matched stroke) for crisp DOM scaling; export bespoke domain markers, Decorative HUD headers, and raster previews via `scan_exportable_resources` + `export_nodes` into `$TEMP` first, then move with semantic names to `public/assets/`.
