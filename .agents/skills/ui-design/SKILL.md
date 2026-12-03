---
name: ui-design
description: >-
  Standalone or project-integrated high-craft UI design & URL replication skill in Ardot (ardot-design MCP), backed by a self-contained visual style gallery, palette/font/media resource pool. Works standalone from a plain user prompt (zero codebase or project files required) or alongside a functional prototype: runs a zero-waste two-round funnel (Round 1: surface bundled visual style preview cards for instant user selection -> Round 2: author 00 Design System board + full screens + optional motion-preview.html), replicates reference URLs (visual + motion), and enforces autonomous style continuation on follow-up pages.
---

# UI Design (Ardot)

Core Mission: **Craft distinctive, high-taste interfaces, visual design systems, and motion specs in `ardot-design` MCP** — working seamlessly either **Standalone** (pure design from a prompt or reference URL, zero codebase needed) or **Project-Integrated** (redesigning a Stage 1 prototype inside a `.devflow/` project). Never modify business application code.

Read [resource-pool.md](references/resource-pool.md) (curated archetypes, `assets/styles/s01..s08-*.png` visual style gallery, `60-30-10` + `P01–P15` palettes, bundled CJK+Latin+Pixel+Poster fonts, 1–7 foundations, commercial-free + DOTOWN media), [pixel-craft.md](references/pixel-craft.md) (when `S07` Arcade Pixel Craft is selected), and [ardot-workflow.md](references/ardot-workflow.md) (MCP pitfalls, KeepAlive pacing, URL replication, `motion-preview.html`, Standalone vs. Project handoff) before authoring nodes.

---

## 0. Context Auto-Detection: Standalone vs. Project Mode

| Context | Trigger Condition | Scope Source | Gate & Output Behavior |
|---|---|---|---|
| **Standalone Mode**<br>*(Pure Design — Portable)* | No `.devflow/STATE.md` in workspace, `ui-design` installed alone, OR user asks for **design only** ("只出一份设计稿") | User prompt, brief, or reference URL (ask ≤1 short Chinese question only if core screens are ambiguous; otherwise propose 3–5 core screens in Round 1) | **Zero repo clutter**: Create NO `.devflow/` or `docs/` files unless asked to export. Present previews & pause gates **directly in Chinese chat**; store `00 · Design System` + `Variables` inside `.ardot` as the living source of truth (put `motion-preview.html` in `$TEMP`/scratch unless an export folder is requested). |
| **Project Mode**<br>*(Stage 1 Prototype Redesign or Existing `.ardot` Intake)* | `.devflow/STATE.md` exists and task is part of an active software build | Running Stage 1 prototype routes, actions, fields & `docs/prd.md` (**preserve 100% business capability**), or user's existing `.ardot` file in Mode D | Export clean files to `docs/ui/{design-spec.md, tokens.css, motion-preview.html, screens/*.png}` + bespoke SVGs to `public/assets/`, and sync gates (`awaiting-ui-direction` / `awaiting-ui-confirm` / `awaiting-intake-confirm`) in `.devflow/STATE.md` & `docs/PROGRESS.md`. |

---

## 1. Three Iron Laws of Design (Apply in Both Modes)

### Iron Law 1: Break Wireframe Bias & Ban Color-Swap Reskins
- **Never ship generic 3-equal-white-box SaaS templates, wireframes with lipstick, or lazy color-swapped reskins** (changing hexes/fonts on the same "header + wide chart + 3 equal cards" skeleton is **not** design). Every style must reshape **component anatomy itself** (e.g., `45°` chamfered HUD reticles, orbital neural core & node-topology graphs for `S02`; editorial rail & pull-quotes for `S01`; detached optical islands & foreground occlusion for `S03`; notched pixel frames, straddling `<legend>` captions, dashed card dividers & double-line dialogs for `S07` per [pixel-craft.md](references/pixel-craft.md); 3-layer figure-ground cutout occlusion & gravity-tilted pill clouds for `S08`).
- Match layout density, scale, and navigation chrome to the **UI Archetype** ([resource-pool.md §1](references/resource-pool.md#1-five-product-ui-archetypes-select-primary-form-first): Mobile / Web / B2B Admin / Workbench Tool / Landing Page) and apply **≥2 Anti-Rigidity Composition Moves** ([resource-pool.md §3](references/resource-pool.md#3-eight-signature-design-styles--anti-rigidity-composition-rules)).
- Collapse secondary/destructive actions into `...` menus, hover bars, or slide-over drawers so each zone highlights **one primary action**.

### Iron Law 2: Archetype-Aware "Show, Don't Tell" Copy Quota
- **For Mobile, Web Apps, B2B Admin & Workbench Tools** — **Strict 3-Category Quota** (concise Chinese):
  1. Essential view titles & core entity names;
  2. Realistic domain data & metric values (`tabular-nums` on numbers);
  3. Ultra-short action labels (2–4 CJK chars / 1–2 words; pair with **Lucide** `24×24` `1.75px` round-stroke SVG icons named `Icon/lucide:<name>`).
  - **Strictly Ban**: Header slogans/subtitles, commentary prose under KPI cards (use SVG rings, pulse grids, sparklines, status pills), verbose form helper paragraphs, and manual-style empty-state prose (empty state = **tinted SVG graphic + short title + 1 direct CTA**).
- **For Product Landing / Marketing Pages (`landing-page` Exemption)**:
  - Craft high-impact **outcome-led Hero headlines + 1 concise mechanism subheadline + social-proof/pricing bullets**, ban jargon walls, and alternate text sections with product visuals/bento blocks.

### Iron Law 3: `60-30-10` Tonal Coherence & Verified Media Integrity
- **Color**: Anchor on `60% Tinted Neutral Base` + `30% Primary-Derived 3-Step Tints` (`primarySubtle` ~5%, `primarySoft` ~12%, `primaryBorder` ~26%) + `10% Primary Solid & Independent Status Pairs` ([resource-pool.md §2](references/resource-pool.md#2-color-architecture-60-30-10--3-step-primary-tints--curated-palettes)). Honor user color themes first; otherwise select from `P01–P15`.
- **7 System Foundations**: Enforce Lucide `16/20/24px` `1.75px` icons (or stepped pixel icons / DOTOWN sprites for `S07`), 6-state control matrix (`Default/Hover/Active/Focus/Disabled/Error`), locked overlay widths (`400/560/480px`), max 3 font weights + truncation clamps, WCAG AA contrast (`≥4.5:1`), Z-index/backdrop stack (`45% + 4px blur`), and 5-color data-viz palette ([resource-pool.md §5](references/resource-pool.md#5-seven-mandatory-design-system-foundations-00--design-system-spec-board)).
- **Thematic Media**: Never invent unverified image URLs or leave gray placeholder boxes on key hero/showcase cards. Pull from pre-verified commercial-free pools (`Unsplash` / `Pexels` / `Picsum` / `DiceBear` / `DOTOWN`) or `HTTP 200`-verified URLs, download to `$TEMP`, and apply via `upload_images` ([resource-pool.md §6](references/resource-pool.md#6-commercial-free-thematic-image-pool--anti-broken-image-protocol)).

---

## 2. Entry Routing & Execution Workflows

Inspect context first to pick the exact workflow:
- **Confirmed Skill Baseline Exists** (`docs/ui/design-spec.md` `status: confirmed` in Project Mode, OR an existing `00 · Design System` frame + local `Variables` on `01-Design` in Standalone Mode) → route directly to **Mode C (Autonomous Continuation Lock)**.
- **Pre-Existing User/Designer `.ardot` File Provided** (an open `.ardot` file already holds business screens/components authored outside this skill, without `docs/ui/design-spec.md`) → route directly to **Mode D (Read-Only Readiness Audit & Spec Bridge)**. **Never** templatize the user's design or overwrite it with Round 1 style cards.
- **Reference Webpage URL Provided** (`https://...`) → route to **Mode B**.
- **New Design from Prompt / Stage 1 Prototype** → run **Mode A**.

### Mode A: New Design — Zero-Waste Two-Round Funnel

#### Round 1: Visual Style Selection via Bundled Gallery (`0` Canvas Edits → User Picks Visually)
1. **Scope & Style Matching**: Extract target capabilities and `3–5` core screens (from prompt in Standalone Mode; from running Stage 1 prototype + `docs/prd.md` in Project Mode). Identify the primary UI Archetype and pick **`1 Recommended Primary + 2–3 Best-Fit Alternatives`** from the bundled visual style cards in `.agents/skills/ui-design/assets/styles/s01..s08-*.png` ([resource-pool.md §3](references/resource-pool.md#3-eight-signature-design-styles--anti-rigidity-composition-rules)). **NEVER draw multiple exploration options from scratch in Ardot** — save 100% of canvas time and tokens for the user's chosen direction.
2. **⏸ Round 1 Gate (Show Visual Cards, Then Lock Direction)**:
   - **Always Show Real Images**: Embed and display the selected `s0x-*.png` style specimen images directly so the user sees actual typography, `60-30-10` color mood, shadow/glass texture, and card hierarchy before choosing (in hosts with visual Markdown artifacts/carousels, copy selected `assets/styles/s0x-*.png` to the artifact dir if required by host embedding rules and render inline; in Markdown files/chat, embed/link the image paths — never ask the user to pick from text descriptions alone).
   - *Standalone*: Present `1 Recommended + 2–3 Alternative` visual cards + domain fit rationale + planned Round 2 screen list in Chinese (create zero repo files; works even before `.ardot` is opened) and pause for the user to **pick 1 winning style and note any color/scope tweaks**.
   - *Project*: Reference `../.agents/skills/ui-design/assets/styles/s0x-*.png` in `docs/PROGRESS.md ## ⚡ 待你拍板` (create zero throwaway `r1-*.png` files), set `gate: awaiting-ui-direction` in `.devflow/STATE.md`, and pause for user selection.

#### Round 2: Direct Locked Build & Motion Sandbox Gate (`01-Design`)
1. **Verify Ardot & Author `00 · Design System`**: Once the user locks the direction, verify Ardot connection & Design Mode (`fetch_file_info` — catch `NO_ADAPTER` and **`m=dev` Dev-Mode Lock** per [ardot-workflow.md §1](references/ardot-workflow.md#1-on-demand-mcp-resources--connection-checks)), verify exact font styles (`get_available_fonts`), write global `Variables` (`color`, `space`, `radius` — alphabetic keys only) + `Styles`, and author the complete **`00 · Design System` Spec Board** at far left (`x: 0`) of `01-Design`.
2. **Complete All Target Screens**: Pacing at **`1` `batch_edit` call per turn (`12–20` ops/call, `<25s` streaming gap)** so LLM generation silence never exceeds Ardot's `45s` background Socket.IO `pingTimeout` ([ardot-workflow.md §2](references/ardot-workflow.md#2-variables-fonts-images--batch_edit-pitfalls-verified)), build the primary hero screen with verified thematic media (`upload_images`) — pausing early **only** if the user explicitly asked to preview a custom color/hybrid tweak on 1 screen first — then clone the confirmed App Shell via `C()` to author all target screens and key states (`empty / modal / drawer / mobile`) on `01-Design`.
3. **Audit & Strip**: Run `capture_layout(problemsOnly: true)` and `capture_screenshot` (`≤2` calls/batch to `$TEMP`, inspect via `read_file`); execute the **Text-Stripping Pass** (removing non-exempt static helper prose `>6` CJK chars).
4. **Deliverables & ⏸ Final Confirmation Gate**:
   - *Standalone*: Guide the user through the completed `01-Design` frames in Chinese chat; if motion was requested or replicated, provide the textual Motion Spec table + standalone `motion-preview.html` (in `$TEMP`/scratch or user-specified path). Export PNGs/`tokens.css`/`design-spec.md` only if requested.
   - *Project*: Export `docs/ui/tokens.css`, `docs/ui/screens/00-design-system.png`, `docs/ui/screens/<screen>.png`, bespoke SVGs (`public/assets/`), write `docs/ui/design-spec.md` + `docs/ui/motion-preview.html`, set `gate: awaiting-ui-confirm` in `.devflow/STATE.md`, update `docs/PROGRESS.md`, and pause for user approval before Stage 2 code restyle.

---

### Mode B: Reference Webpage UI + Motion Replication
When the user provides a benchmark URL (`https://...`) in either Standalone or Project Mode:
1. Run the **Dual Browser Probe** ([ardot-workflow.md §3](references/ardot-workflow.md#3-reference-webpage-ui--motion-replication-pipeline)) to extract computed static tokens (colors, fonts, radii, shadows, layout ratios) and live motion physics (`transition`, `@keyframes`, reveal/hover/overlay curves).
2. Adapt onto the user's target topic/screens in Ardot (`00 · Design System` + `01-Design` screens), output the structured Motion Spec table, and **always generate an interactive `motion-preview.html`** (`$TEMP`/scratch in Standalone Mode; `docs/ui/motion-preview.html` in Project Mode) for live feel confirmation.

---

### Mode C: Subsequent Pages / Iterations — 🔒 Autonomous Continuation Lock
Triggered whenever a confirmed baseline already exists (`docs/ui/design-spec.md` is `confirmed` in Project Mode, OR `01-Design` already holds a confirmed `00 · Design System` frame + local `Variables` in Standalone Mode) and the user asks to add/modify screens without requesting a global redesign:
- **Hard Lock**: **NEVER** re-run Round 1 multi-option exploration or `search_style_guide` / `build_style_guide`.
- **Read & Clone**: Read `docs/ui/design-spec.md` (if present) + `fetch_variables` + `batch_read` on `00 · Design System` and the main screen's App Shell → clone the shell via `C()` onto empty space on `01-Design` and build the new screens with 100% locked tokens, font pairs, and Lucide `1.75px` icons (updating `00 · Design System` in place if a new shared component emerges; archiving superseded frames to `99-Archive`).

---

### Mode D: Pre-Existing User/Designer `.ardot` Design — Read-Only Audit & Spec Bridge
Triggered when the user already has a human/designer-authored `.ardot` design open (or passes a `fileUrl`) and asks to evaluate readiness or drive project delivery from it:
1. **Strict Non-Mutation & Anti-Templatization Rules**:
   - **Never copy or abstract any content, colors, or domain structure of the user's `.ardot` file into skill templates.**
   - **Default to 100% read-only on `.ardot`** (works seamlessly even when `fileUrl` is in Dev Mode `m=dev`, because `fetch_*`, `batch_read`, `capture_layout`, `scan_exportable_resources`, `export_nodes`, `use_dev_mode`, and `capture_screenshot` require zero canvas writes). Ask to unlock「设计模式」**only** if the user explicitly wants AI to edit or add frames inside `.ardot`.
2. **6-Dimension Readiness Audit** ([ardot-workflow.md §6](references/ardot-workflow.md#6-pre-existing-user-ardot-design-intake--reverse-token-bridge-mode-d)):
   - Inspect `fetch_file_info`, `fetch_editor_state`, `fetch_variables`, `fetch_styles`, `batch_read` (top-level frames & component/spec sheets), `capture_layout(problemsOnly: true)`, `scan_exportable_resources`, and `capture_screenshot` (to `$TEMP`, inspected via `read_file`) to check: (1) editor mode (`m=dev` vs writable), (2) `Variables`/`Styles` presence vs raw inline literals, (3) screen + state coverage (`empty / loading / error / disabled / modal / popover`), (4) `Auto Layout` vs `layout: "none"` absolute coordinates & `OUTSIDE_PARENT` scroll-clipping warnings, (5) internal legend/status color contradictions, placeholder copy (`XXX`), & OS-specific font fallbacks, and (6) standard UI icons (`lucide` mappable) vs bespoke exportable SVGs/bitmaps + target viewport/motion expectations.
3. **Chinese Audit Report & Project Handoff (`ui_mode: ardot-existing`)**:
   - Report clearly in Chinese: **① 可直接复用的设计资产**、**② 可在代码规范层自动桥接的差异**（如无 Variables 反提炼 `tokens.css`、绝对定位转弹性布局与局部滚动、补齐常规交互态与动效曲线）、**③ 需用户拍板的业务/视觉冲突项**。
   - Once confirmed in Project Mode, reverse-extract `docs/ui/tokens.css` + `docs/ui/design-spec.md` (`status: confirmed`, `ui_mode: ardot-existing`) + `docs/ui/screens/*.png` + bespoke `public/assets/*`, so downstream `feature-development` builds **Token-First Vertical Slices** directly without a throwaway unstyled Stage 1 DOM.
