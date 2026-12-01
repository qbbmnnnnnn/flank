# Arcade Pixel Craft Specification (`S07` · Component & Asset Reproduction Guide)

Distilled visual and interaction design system for **`S07` Arcade Pixel Craft** (derived from `pixel-master` component grammar + **DOTOWN** pixel asset library). Contains **zero framework implementation code** — use these exact geometric, tonal, and motion specifications to design in Ardot and reproduce 1:1 in CSS/Canvas during Stage 2 frontend development.

---

## 1. Dual Pixel Font System & Scale (`assets/fonts/` → `public/fonts/`)

Bundle and load both fonts locally via `@font-face` (`font-display: swap`) — never fall back to smoothed system sans-serif:

| Token Role | Font Family & Bundled File (`.agents/skills/ui-design/assets/fonts/`) | Ardot Canvas Match | Usage Scope & Locked Scale |
|---|---|---|---|
| **`pixelNum`** *(Arcade Display / Latin / Digits)* | **`PressStart2P.ttf`** (`Press Start 2P`, Regular) + optional `silkscreen-latin-700-normal.woff2` | `Press Start 2P` (`"Regular"`) | Brand Logo (`32 / 28 / 24px`), Top Nav items (`16px`), Section `<legend>` captions (`20–24px`), numeric counters/levels, corner tags (`12–14px`). |
| **`pixelText`** *(CJK + Full UI Controls)* | **`pixel.ttf`** (`Zpix` 22,044-glyph CJK+Latin pixel font) + optional `dotgothic16-cjk-400.woff2` | `Fusion Pixel` (`"Regular"`) | Buttons (`16px` bold), Inputs & Textareas (`16px` bold, `line-height: 21px`), Card titles (`20–24px`) & copy (`14–16px`), Dialog header (`28–32px`), Toast ribbon (`32–40px`). |

---

## 2. Core Arcade Dark-Neon Color Architecture (Locked Signature Palette)

- **60% Arcade Night Base**:
  - `bgCanvas`: `#0B0E17` (Deep cabinet night) · `bgSurface`: `#111827` / `#141B2D` (Panel slate) · `bgElevated`: `#1B1435` (plum card) / `#10232A` (teal HUD) · `bgDialogCream`: `#FFFDF2` (high-contrast JRPG modal/banner contrast surface).
  - `textPrimary`: `#F8FAFC` (`#0F172A` on `#FFFDF2` cream) · `textSecondary`: `#CBD5E1` · `textMuted`: `#94A3B8`.
- **30% Structural Pixel Borders & Bevels**:
  - `borderEmerald`: `#00FF88` · `borderSky`: `#38BDF8` · `borderPurple`: `#A855F7` · `borderGold`: `#FFD700` · `borderSlate`: `#2E3B5E` · `inkDark`: `#0F172A` / `#333333`.
- **10% Semantic Action & Bevel Fills (`Base` / `+20% L Highlight` / `-20% L Shade`)**:
  - **Primary (Sky Electric)**: `#3898FF` · Highlight `#8CC5FF` · Shade `#1D5BB8`
  - **Success (Arcade Emerald)**: `#00E676` · Highlight `#80FFB8` · Shade `#00994D`
  - **Warning (Coin Gold)**: `#FFB300` · Highlight `#FFE082` · Shade `#B27D00`
  - **Error / Attack (Heart Crimson)**: `#FF3366` · Highlight `#FF80A0` · Shade `#A8183B`
  - **Forbid / Disabled**: `#8E9299` (`hsl(220, 4%, 58%)`) with `#FFFFFF` / `#CBD5E1` muted label.

---

## 3. Eight Signature Pixel Component Geometries (Mandatory — Never Use Plain `border-radius` Boxes)

1. **Notched-Corner Pixel Frame (`4px` / `5px` Stepped Open Corners — Sections, Cards, Buttons)**:
   - **Visual Structure**: Never draw ordinary `border-radius: 8px` or plain `1px` boxes. Construct containers with **stepped open corners**: vertical left/right `4–5px` solid bars sit `4–5px` outside the box width while horizontal top/bottom `4–5px` solid bars sit `4–5px` outside the box height, leaving crisp **`4×4px` or `5×5px` corner notches** (implemented in CSS via `::before`/`::after` orthogonal borders or 4-side zero-blur `box-shadow`).
2. **Legend-Capped Section Container (`sectionBase` + Top-Straddling Caption)**:
   - **Visual Structure**: A `5px` notched-corner panel with a **`40px`-tall `pixelNum` legend badge** (`padding: 0 20px`, `background: bgCanvas`) positioned at **`top: -20px, left: 36–50px`** so its opaque background cleanly interrupts the top pixel border. Pair with an optional bottom-right corner action tag (`right: 12px, bottom: 10px`).
3. **3D Beveled Notched Button & Skewed Arcade Oval Button (`p-button`)**:
   - **Standard Rectangular Pixel Button**: `height: 45px`, `padding: 0 20px`, `4px` notched outer frame + **asymmetric `2px` inner pixel bevel** (top & right inner `2px` highlight at `L + 20%`; bottom & left inner `2px` shadow at `L - 20%`). Active press shifts **`translateY(2px)`**.
   - **Arcade Controller Oval Button (`circle` variant)**: Elliptical pill (`min-width: 120px, height: 45px, border-radius: 50%`) tilted **`skewX(-8deg)`** with a `5px` zero-blur `L - 20%` solid bottom lip shadow; active press shifts **`translateY(5px)`** and collapses the bottom lip shadow to `0px`.
4. **4-Side Orthogonal-Ring Input & Textarea (`p-input` / `p-textarea`)**:
   - **Visual Structure**: `border-radius: 0`, zero standard border, framed by **4 orthogonal `4px` solid bars** (`±4px` X and `±4px` Y zero-blur shadows -> open `4×4px` corner notches), `height: 40–44px`, `padding: 0 15px`, `pixelText` `16px` bold (`#94A3B8` / `#C0C4CC` placeholder; disabled fill `#8E9299`).
5. **Dashed-Divider Pixel Card (`p-card`)**:
   - **Visual Structure**: `5px` notched-corner outer frame (`hover: scale(1.01)`), top media slot separated from content by a **`5px dashed` pixel rule** — supporting either:
     - *Banner Mode*: Full-width pixel scene/artwork (`height: 160px`) with a `5px dashed` bottom border;
     - *Emblem Mode*: Centered circular avatar/item frame (`96–150px`, `border-radius: 50%`) ringed by a **`5px dashed` border**.
   - Content stack below media: centered/aligned `Title` → concise `Stats/Copy` → bottom `Operate` beveled button row (+ optional `4×4`-grid stepped pixel eye counter).
6. **Double-Bordered Pixel Carousel (`p-carousel`)**:
   - **Visual Structure**: Concentric **double pixel border** (`8px–10px double` — outer solid ring + dark gap + inner solid ring), left/right navigation built from **`4×4`-grid stepped pixel chevrons (`<` `>`)**, and bottom indicator row built from **`6×6` pixel diamonds** (hollow `4`-block diamond for inactive slides; center-filled `5`-block diamond for active slide).
7. **Heavy Double-Line Modal Dialog & Two-Tone Ribbon Toast (`p-dialog` / `p-toast`)**:
   - **Dialog**: Centered modal over `45%–50%` dark mask, framed by a bold **`12px–15px double` pixel border** (high-contrast `#FFFDF2` cream or `#141B2D` dark fill), `28–32px` header, `20–24px` body, and bottom-right paired `Error (Cancel)` + `Success (Confirm)` notched beveled buttons.
   - **Toast**: Full-width or stage-wide horizontal ribbon featuring a **`+20%` lighter inner bottom band** (~`25%` of height), slamming into view via `scale(2 -> 1), opacity(0 -> 1)` over `200ms ease-out`.
8. **Header Sprite Nav, Custom Pixel Cursor & 10-Column Curtain Transition**:
   - **Top Header (`80px`)**: Pixel-textured dark bar (`bg-wool-dark` / subtle pixel dither), left `pixelNum` logo, right sprite+label nav items (`hover` turns label `#40BF40` / `#00FF88` and swaps sprite state); mobile collapses to a 3-bar (`30×4px` block) pixel burger.
   - **Page Wipe & Cursor**: Route/stage loading uses a **10-column staggered vertical curtain wipe** (`50ms` delay per column, `500ms cubic-bezier(0, 0, 0, 1.05)`); optional pixel pointer cursor + walking/jumping pixel-block mascot along the ground strip.

---

## 4. Commercial-Free Pixel Asset Library (`DOTOWN` Integration Protocol)

- **Primary Pixel Sprite Source**: **DOTOWN (`https://dotown.maeda-design-room.net/`)** — 800+ commercial-free, no-attribution-required coarse pixel art (`粗ドット`) PNG illustrations across `/category/creatures/`, `/category/town/`, `/category/food/`, `/category/vehicle/`, `/category/sports/`, `/category/plant/`, `/category/giveandgiven/`, and `/category/other/`.
- **Mandatory Crisp Pixel Upscaling & Rendering Rule (Zero Blur)**:
  1. **In Ardot Canvas (`upload_images`)**: DOTOWN source files are native low-res pixel grids (`~20–60px`). Uploading raw tiny PNGs into canvas `IMAGE` fills triggers bilinear blur — **always integer-upscale (`8x–16x` to `~480–800px`) using `NearestNeighbor` (`SmoothingMode::None`, `PixelOffsetMode::Half`) in `$TEMP` first**, then apply via `upload_images`. Check dark/light contrast so black-outlined sprites sit on light/tinted emblem pads (`#FFFDF2` / `#E2F2FD`) when needed.
  2. **In Frontend Code (Stage 2)**: Always apply `image-rendering: pixelated; image-rendering: crisp-edges;` on `<img>` / sprite backgrounds and `ctx.imageSmoothingEnabled = false;` on `<canvas>`. Never mix realistic photographic JPEGs inside an `S07` Pixel Craft screen unless passed through an intentional pixelation canvas filter.
