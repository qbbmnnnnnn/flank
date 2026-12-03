# UI Curated Resource Pool & Industry Foundations

Authoritative built-in asset & design system pool for `ui-design`. When starting a new project's Round 1 exploration, autonomously match **Archetype + Style + Palette + Font Pair + Thematic Media** to the product domain in `docs/prd.md` (honoring any explicit user theme override).

---

## 1. Five Product UI Archetypes (Select Primary Form First)

| Dimension | 1. Mobile App / Mini-Program | 2. Collaborative / Consumer Web | 3. B2B Admin / Data Console | 4. Creative / Dev / AI Workbench | 5. Product Landing / Marketing |
|---|---|---|---|---|---|
| **Core Goal** | One-handed thumb reach, single-task clarity | Low cognitive load, airy browsing & habit | High data throughput, fast scan & triage | **≥70% central canvas dominance**, zero chrome noise | 3-second value hook, narrative conversion funnel |
| **Ref Viewport** | `390×844` (or `375×812`) | `1440×900` (content max `1120–1280px` centered) | `1440×900` (fluid `fill_container`) | `1440×900` (`100vh` locked shell, zero outer page scroll) | `1440×hug_contents` (vertical sections, max `1200px`) |
| **Density & Gaps** | Medium · Single wrapper `16–20px` L/R pad, `16–24px` gap | Airy/Medium · `16 / 24 / 32 / 48px` | Compact · `8 / 12 / 16 / 20px` | Extreme in panels (`4 / 6 / 8 / 12px`, `1px` seams) | Spacious · `80–120px` section Y-pad, `32–64px` gap |
| **Body & Scale** | Body `15–16px`; App Title locked uniform `20–22px` | Body `14–16px` (`lh 1.55`); H1 `24–30px`; H2 `18–20px` | Body/Cell `13–14px` (`tabular-nums`); H1 `18–20px`; H2 `15–16px` | Micro labels `11–12px`; Inputs `12–13px`; Topbar `13px` | Body `16–18px`; Hero `48–68px`; Section `32–40px`; Sub `18–22px` |
| **Radius Tier** | Card `16–20px` · Bottom pill `28–36px` | Card `12–16px` · Control `8–10px` | Card `8–10px` · Control `6px` | Control `4–6px` · Floating panel `8–10px` | Card `16–24px` (or sharp editorial/brutalist) · Pill CTA |
| **Spatial Skeleton** | `62px` OS Status Bar + **1 Single Vertical Wrapper** + `≥44×44px` tap targets + Safe Pill TabBar | Subtle top/rail nav + Bento/feed/split view + contextual drawer | Collapsible `220–240px` rail + `44px` filter bar + KPI/table + right slide-over inspector | `40–44px` header + `220px` left tree + **unobstructed center stage** + `256px` right inspector | Sticky Header → Hero (`≥50%` product visual above fold) → Alternating sections → Final CTA → Footer |
| **Copy Quota** | Strict Show-Don't-Tell (ban `>6` CJK helper prose; convert wide tables to cards) | Strict Show-Don't-Tell (depth via L-step & ultra-light shadow, not heavy dividers) | Strict Show-Don't-Tell (collapse edit/archive/delete into `⋯` or drawer; sparklines over text) | Strict Show-Don't-Tell (**ban colorful blocks in side panels**; accent only on active tool/selection) | **Conversion Exemption**: Allow outcome Hero headline + 1 concise mechanism subheadline + social proof/pricing bullets; alternate text & visual sections |
| **Ardot `scene`** | `mobile-app`, `mobile-miniprogram`, `mobile-productivity`, `mobile-social` | `web-content-platform`, `web-ecommerce-storefront`, `web-ai-product` | `web-console`, `web-dashboard`, `ad-web-console` | `desktop-creative-tool`, `web-developer-tool`, `desktop-ai-agent-client` | `web-saas-marketing`, `web-buy-page`, `ad-landing-page` |

> **Hybrid Projects** (e.g., public marketing landing + authenticated console/workbench): Share one brand palette & font family pair in `00 · Design System`, while applying Landing rules to `/` and Admin/Tool density rules to `/app/*`.

---

## 2. Color Architecture (`60-30-10` + 3-Step Primary Tints) & Curated Palettes

### Structural Color Law
- **60% Tinted Neutral Base** (`bgCanvas` → `bgSurface` → `bgMuted` + `textPrimary` / `textSecondary` / `textMuted` + `borderSubtle` / `borderStrong`): Never use dead `#808080` gray; infuse neutrals with `2%–5%` of the primary hue undertone. Separate tiers via lightness steps rather than heavy dark borders.
- **30% Primary-Derived 3-Step Tints** (anchored to the single primary hue rather than introducing rainbow card colors):
  1. `primarySubtle` (~`5%` tint on light / `14%` alpha on dark): Active nav row, selected table row, highlighted bento/section zone;
  2. `primarySoft` (~`12%` tint on light / `22%` alpha on dark): Hover state, filter/tag pill fill, icon container backing;
  3. `primaryBorder` (~`26%` tint): `2px` focus ring, highlighted card hairline border.
  *(Optional `accentSecondary` capped at `≤5%` area for dual-series charts or badge contrast.)*
- **10% Focal Primary & Independent Status Pairs**: `primary` + `primaryHover` reserved strictly for the single screen Primary CTA, active progress/chart primary line, and key toggles. `success` / `warning` / `danger` (+ `*Subtle` soft fills) express real business status only — never decorative color blocks.
- **User Theme Priority**: If the user specifies a brand hex or color theme, derive the 16 tokens below from that seed hue; otherwise pick from `P01–P15` matching domain mood.

### Curated Built-In Palettes (`P01–P15`)

| ID & Name | Best For | 60% Base (`bgCanvas` / `bgSurface` / `textPrimary` / `textMuted`) | 30% Primary Tints (`primarySubtle` / `primarySoft` / `primaryBorder`) | 10% Focal & Secondary (`primary` / `primaryHover` / `accentSecondary`) |
|---|---|---|---|---|
| **`P01` Terracotta Atelier**<br>*(陶土羊皮纸 · Light)* | AI chat/knowledge, reading, notes, lifestyle & cultural apps | `#F6F2EA` / `#FCFBF7` / `#1C1917` / `#57534E` | `#F2E5DC` / `#E8D1C3` / `#D6B39E` | `#C85A32` / `#A94824` / `#4A6B53` (Sage) |
| **`P02` Titanium Braun**<br>*(钛灰信号橙 · Light/Dark)* | Pro creative/dev tools, hardware/IoT, audio/AI workbenches | `#EAEAE4` / `#F4F4EF` / `#141413` / `#52524E` | `#DCDCD4` / `#FBE9E2` / `#B8B8AE` | `#FF4F17` / `#E03E0B` / `#141413` (Carbon) |
| **`P03` Abyssal Mint**<br>*(极光深海翡翠 · Dark)* | Next-gen mobile apps, spatial AI-native clients, telemetry | `#060B14` / `#111928` / `#F1F5F9` / `#94A3B8` | `#0F292E` / `#133C42` / `#2DD4BF66` | `#2DD4BF` / `#14B8A6` / `#818CF8` (Aurora Indigo) |
| **`P04` Alpine Pine**<br>*(森林松石雾白 · Light)* | Fintech, healthcare, enterprise B2B SaaS & analytics consoles | `#F2F7F4` / `#FFFFFF` / `#0B1914` / `#4B6358` | `#E3EFEA` / `#CBE2D8` / `#9EC5B5` | `#0E6F52` / `#0A5840` / `#A3E635` (Signal Lime) |
| **`P05` Cream & Berry Pop**<br>*(奶油莓果暖阳 · Light)* | High-conversion landing pages, indie creator tools, youth social | `#FFFDF5` / `#FFFFFF` / `#18181B` / `#3F3F46` | `#FCE7F3` / `#FBCFE8` / `#18181B` (`2px` ink) | `#E11D48` / `#BE123C` / `#FACC15` (Sunburst) |
| **`P06` Obsidian Champagne**<br>*(黑曜石香槟金 · Dark)* | Private wealth/asset admin, VIP enterprise portals, flagship sites | `#09090B` / `#121216` / `#F4F4F5` / `#A1A1AA` | `#1C1710` / `#2E2516` / `#5C4827` | `#D4AF37` / `#E5C158` / `#E4E4E7` (Platinum) |
| **`P07` Sky & Hot Pink**<br>*(晴空白配电光热粉 · Light)* | Youth social, trendy consumer apps, creative AI assistants, campaign landings | `#F4FAFF` / `#FFFFFF` / `#0C1B2A` / `#52657A` | `#E0F2FE` / `#BAE6FD` / `#7DD3FC` | `#0EA5E9` / `#0284C7` / **`#FF2E93`** (Hot Pink) |
| **`P08` Midnight Electric**<br>*(午夜黑配电蓝琥珀橙 · Dark)* | AI coding/agent workbenches, pro creative/hardware tools, telemetry consoles | `#070B14` / `#0F172A` / `#F8FAFC` / `#94A3B8` | `#111E3B` / `#1D3566` / `#3B82F666` | `#2563EB` / `#3B82F6` / **`#FF6B2C`** (Signal Orange) |
| **`P09` Regal Navy & Blossom**<br>*(深海稳蓝配出镜粉 · Light)* | Modern enterprise SaaS, fintech dashboards, CRM/workplace & content hubs | `#F7F9FC` / `#FFFFFF` / `#0F172A` / `#475569` | `#EEF2FF` / `#DBEAFE` / `#93C5FD` | `#1E3A8A` / `#1D4ED8` / **`#F43F5E`** (Blossom Pink) |
| **`P10` Cloud Sky & Amber**<br>*(天蓝云白配琥珀红 · Light)* | Task/schedule apps, travel & mobility, healthcare, airy utility mini-programs | `#F2F7FB` / `#FFFFFF` / `#0E2130` / `#536B7E` | `#E2F2FD` / `#C4E4FA` / `#7CC4F8` | `#0284C7` / `#0369A1` / **`#E03E1A`** (Amber Red) |
| **`P11` Vermilion & Acid**<br>*(橙红雪白配荧光黄 · Light)* | High-conversion launches, habit/sprint trackers, maker tools, pop campaigns | `#FFFDFB` / `#FFFFFF` / `#141414` / `#525252` | `#FFF1ED` / `#FFE0D6` / `#141414` (`2px` ink) | `#FF441F` / `#E03512` / **`#E6FF00`** (Acid Yellow) |
| **`P12` Sapphire & Neon**<br>*(宝石海蓝配霓虹绿 · Dark)* | Quant/market terminals, cyber data decks, wearable rings, AI command centers | `#040E21` / `#0A1B38` / `#F0F9FF` / `#8EA6C4` | `#0D284D` / `#133A6C` / `#06B6D466` | `#1D4ED8` / `#06B6D4` / **`#00F59B`** (Neon Green) |
| **`P13` Palladian & Abyssal Flame**<br>*(帕拉迪奥暖石配深海焰橙 · Dual)* | Avant-garde editorial portfolios, design studios, fashion/brand flagships | `#EEE9DF` / `#C9C1B1` / `#1B2632` / `#2C3B4D` | `#E3DDD0` / `#2C3B4D` / `#1B2632` | **`#A35139`** (Truffle) / `#1B2632` / **`#FFB162`** (Burning Flame) |
| **`P14` Prussian Ink & Vermilion**<br>*(普鲁士暗夜配炽焰橘 · Dark/Split)* | Fashion lookbooks, creative director folios, high-impact launch posters | `#0A0C12` / `#023661` / `#F4F6F8` / `#76828E` | `#141A26` / `#3F3A42` / `#76828E66` | **`#DB5227`** (Vermilion Lens) / `#E8643A` / `#023661` (Prussian) |
| **`P15` Holographic Neural Cyan**<br>*(深空电光青配等离子紫 · Tech Dark)* | AI platforms, autonomous/robotics HUDs, cloud/cybersecurity & sci-fi tech sites | `#040714` / `#081126` / `#F0F7FF` / `#8BA4C4` | `#0B1733` / `#122947` / `#00F0FF66` | **`#00F0FF`** (Electric Cyan) / `#2563EB` / **`#8B5CF6`** (Plasma Violet) |

*(Standard Status Pairs on Light: `success #059669 / #ECFDF5`, `warning #D97706 / #FFFBEB`, `danger #DC2626 / #FEF2F2`; on Dark: `success #34D399 / #06281E`, `warning #FBBF24 / #291D05`, `danger #F87171 / #2C0B0E`.)*

---

## 3. Eight Signature Design Styles & Anti-Rigidity Composition Rules

**Bundled Visual Style Preview Gallery (`assets/styles/s01..s08-*.png` — `1200×820` Verified Boards)**:
- Pre-rendered `1200×820` specimen boards live inside `.agents/skills/ui-design/assets/styles/`. **In Round 1, always display `1 Recommended + 2–3 Best-Fit` `s0x-*.png` preview images directly to the user for visual selection — NEVER draw multiple throwaway exploration screens in Ardot.**
- **Anti-Reskin & Anti-Cookie-Cutter Mandate**: Changing hexes and font names on a generic "header + wide chart + 3 equal cards" skeleton is **reskinning, not design**. Every primary screen in Round 2 MUST combine the user-selected **Signature Style** below with **style-authentic component anatomy** and **≥2 non-rigid composition moves**:

1. **`S01` Warm Editorial Atelier (温润纸感杂志风 · Default with `P01` + `Pair 01` · Preview: `assets/styles/s01-warm-editorial.png`)**
   - *DNA*: Unbleached warm bone paper (`#F4EFE6` → `#FAF7F2`, never sterile `#FFFFFF`) accented by **10% ink-black (`#141312`) issue pills + muted botanical sage (`#DCE6DF`) + rust-terracotta (`#C85A32`)**; `1 : 2.4` asymmetric magazine split, exposed `1px #C9C3BA` print index hairlines (`01 / 02 / 03` + diagonal `↗`), oversized italic serif numerals (`64–84px`), left-bordered pull-quotes, and staggered photography cards.
2. **`S02` Holographic Neural Tech (全息星轨科技风 · Default with `P15` / `P08` + `Pair 02/04` · Preview: `assets/styles/s02-holographic-tech.png`)**
   - *DNA*: Deep-space cosmic void (`#040714` + `1px #0F2942` coordinate matrix & radial cobalt-violet nebula bloom), **`45°` chamfered HUD panels (`clip-path: polygon(...)`) pinned by `2px #00F0FF` L-bracket corner reticles (`⌜ ⌝`)**, `////` diagonal slash-hatch section headers, **3D orbital AI neural-constellation sphere centerpiece** with `45°` leader-line callouts, cyan→cobalt→plasma-violet (`#00F0FF` → `#2563EB` → `#8B5CF6`) glowing dual-arc ring gauges, and automated node-topology graphs.
3. **`S03` Aero Liquid Spatial Glass (晴空流体视窗玻璃风 · Default with `P07` + `Pair 03` · Preview: `assets/styles/s03-aero-glass.png`)**
   - *DNA*: Ambient sky (`#0EA5E9`) & hot-pink (`#FF2E93`) volumetric light wash + **edge-detached optical islands** with **directional iridescent specular rims** (crisp white top-left to cyan/pink dispersion bottom-right), recessed frosted capsule switches (`#E2EFF9` track + floating refractive white thumb), glowing dual-wave area lenses, and foreground 3D overlapping cards (`Spatial Occlusion`).
4. **`S04` Executive Clean Bento (深海稳蓝现代看板风 · Default with `P09` + `Pair 04` · Preview: `assets/styles/s04-executive-bento.png`)**
   - *DNA*: Cool alabaster gutter canvas (`#F2F4F8`) giving pure white `#FFFFFF` tiles crisp separation without heavy shadows, anchored by **1 deep-navy spotlight card (`#0D1B3E`)** with blossom-pink (`#F43F5E`) glowing curve + **1 soft pastel-tinted KPI tile** (`#EEF2FF` / `#FEF3C7`) with compact pill bar micro-charts and circular cluster indicators.
5. **`S05` Kinetic Pop Neo-Brutalism (雪白炽橙先锋波普风 · Default with `P11` + `Pair 05` · Preview: `assets/styles/s05-kinetic-pop.png`)**
   - *DNA*: Warm oat/snow paper (`#FFFDF7`), `2.5px solid #141414` ink borders, **zero-blur hard offset shadows** (`offset: {x: 6, y: 6}, radius: 0`), subtle tactile dot-grid card textures, jet-black `#141414` uppercase marquee ticker strips with `#E6FF00` acid-volt type, tilted (`-3deg`) promo stickers, starburst badges, and `#FF441F` vermilion blocks.
6. **`S06` Airy Cloud & Amber Utility (云白天蓝呼吸感卡片风 · Default with `P10` + `Pair 03` · Preview: `assets/styles/s06-airy-cloud.png`)**
   - *DNA*: Breathable cloud-mist canvas (`#F2F7FB`) + soft `#FFFFFF` cards (`1px #DCEAF7`), calm capsule segmented tabs (`全部 | 待办 | 进行中`), **vertical dashed timeline rails with low-saturation pastel semantic pills** (`#FEF3C7` warm amber, `#E0F2FE` sky, `#DCFCE7` sage-emerald check rings), sunlit lifestyle media, and `#E03E1A` amber-red primary CTAs.
7. **`S07` Arcade Pixel Craft (新世代街机像素组件风 · Default with Arcade Neon Palette + `Pair 07` · Preview: `assets/styles/s07-pixel-arcade.png` · Mandatory Spec: [pixel-craft.md](pixel-craft.md))**
   - *DNA*: `0px` radius throughout + **8 authentic pixel component geometries** ([pixel-craft.md](pixel-craft.md)): `4–5px` notched-corner open pixel frames with stepped corner rivets, top-border-straddling `<legend>` captions, `2px` inner-beveled (`L+20%` / `L-20%`) buttons + `-8deg` skewed arcade oval keys, `4`-side orthogonal-shadow inputs, segmented `1px`-shine HP/EXP bars, `5px dashed` card dividers, `8–12px double` carousel/dialog frames, and crisp `NearestNeighbor` **DOTOWN** pixel sprites.
8. **`S08` Avant-Garde Cutout & Kinetic Poster (破格穿插先锋海报风 · Default with `P13` / `P14` + `Pair 08` · Preview: `assets/styles/s08-avant-poster.png`)**
   - *DNA*: **Exposed `1px` architectural construction gridlines + `+` intersection registration crosshairs & `L` corner crop marks** on `#EEE9DF` Palladian bone → **3-Layer Z-Axis Figure-Ground Occlusion** (`z-1` `120–186px` `Anton` display type ← overlapped by `z-2` monochrome cutout portrait + `#DB5227` chamfered block ← `z-3` floating pill CTA) + **Italic Serif × Condensed Sans clash** + full-bleed `#023661` / `#0A0C12` color bands, `-90deg` spine strips, and **gravity-tilted (`±8°–16°`) capability pill clouds**.

---

## 4. Self-Contained CJK + English Font Pool (`assets/fonts/` → Zero Missing Fonts)

**Mandatory Stage 2 Font Extraction Rule**: Every CJK and English font family used in `00 · Design System` is pre-bundled inside `.agents/skills/ui-design/assets/fonts/` so frontend implementation **never** suffers missing-font OS fallback or blocked Google Fonts CDN timeouts. Always record the exact `.ttf` / `.woff2` files in `docs/ui/design-spec.md` for Stage 2 copying into `<project>/public/fonts/` with `@font-face` (`font-display: swap`):

- **Bundled Chinese Fonts (`.ttf`)**:
  - `tsanger-yuyang-w01-extralight.ttf` .. `tsanger-yuyang-w05-bold.ttf` → **仓耳渔阳体** (Ardot: `TsangerYuYangT` `"W05"`; Web CSS loads `W01–W05` weights `200..700`).
  - `zcool-wenyi.ttf` → **站酷文艺体** (Ardot: `zcoolwenyiti` `"Regular"`).
  - `zcool-qingke-huangyou-regular.ttf` → **站酷庆科黄油体** (Ardot: `ZCOOL QingKe HuangYou` `"Regular"`).
  - `zcool-happy-2016.ttf` → **站酷快乐体** (Ardot: `ZCOOL KuaiLe` `"Regular"`).
  - `zcool-kuhei.ttf` → **`Alibaba PuHuiTi 2.0 55 Regular`** (clean CJK body font; when `Source Han Sans CN` / `Noto Sans SC` or `Source Han Serif CN` / `Noto Serif SC` multi-weight is used on canvas, Stage 2 installs local `@fontsource-variable/noto-sans-sc` / `@fontsource-variable/noto-serif-sc` Unicode-sliced `.woff2` packages alongside bundled display fonts so CJK weights never degrade to SimSun/Arial).
- **Bundled English Display, Sans & Mono Fonts (`.woff2` / `.ttf` — 100% Offline Ready)**:
  - `fraunces-latin-wght-normal.woff2` + `fraunces-latin-wght-italic.woff2` → **`Fraunces`** (`300..900` Normal & Italic).
  - `plus-jakarta-sans-latin-wght-normal.woff2` → **`Plus Jakarta Sans`** (`200..800`).
  - `bricolage-grotesque-latin-wght-normal.woff2` → **`Bricolage Grotesque`** (`200..800`).
  - `syne-latin-wght-normal.woff2` → **`Syne`** (`400..800`).
  - `cormorant-garamond-latin-600-italic.woff2` + `cormorant-garamond-latin-700-normal.woff2` → **`Cormorant Garamond`** (`SemiBold Italic` & `Bold`).
  - `geist-variable.ttf` + `geist-mono-latin-wght-normal.woff2` → **`Geist`** & **`Geist Mono`** (`100..900`).
  - `ibm-plex-mono-regular.ttf` + `ibm-plex-mono-latin-700-normal.woff2` → **`IBM Plex Mono`** (`Regular` & `Bold`).
  - `jetbrains-mono-latin-wght-normal.woff2` → **`JetBrains Mono`** (`100..800`).
  - `space-mono-latin-400-normal.woff2` + `space-mono-latin-700-normal.woff2` → **`Space Mono`** (`Regular` & `Bold`).
  - **`pixel.ttf`** (`Zpix` 22,044-glyph CJK+Latin pixel font, CSS `pixelText`) + **`PressStart2P.ttf`** (`Press Start 2P`, CSS `pixelNum`) + `dotgothic16-cjk-400.woff2` + `press-start-2p-latin-400-normal.woff2` + `silkscreen-latin-400-normal.woff2` + `silkscreen-latin-700-normal.woff2` + `vt323-latin-400-normal.woff2` + `pixelify-sans-latin-wght-normal.woff2` → **Pixel CJK + Latin Arcade Suite** (Ardot CJK: `Fusion Pixel` / `DotGothic16` `"Regular"`; Latin: `Press Start 2P`, `Silkscreen`, `VT323`, `Pixelify Sans`).
  - `anton-latin-400-normal.woff2` + `instrument-serif-latin-400-italic.woff2` + `instrument-serif-latin-400-normal.woff2` + `playfair-display-latin-wght-italic.woff2` → **Avant-Garde Poster Condensed & Editorial Italic Suite** (`Anton` + `Instrument Serif` + `Playfair Display Italic`).

### Eight Curated CJK + English Font Pairings (`Pair 01–08`)

| Pair ID | Vibe & Archetype Fit | English Display / Body / Mono | Chinese Heading + Body | Exact Files to Extract (`assets/fonts/` → `public/fonts/`) |
|---|---|---|---|---|
| **`Pair 01`** | Editorial / Reading / Wellness | `Fraunces` (`Bold Italic`/`SemiBold`) + `Plus Jakarta Sans` + `Geist Mono` | `TsangerYuYangT` (`W05`) + `W03` body | `tsanger-yuyang-w03-regular.ttf`, `tsanger-yuyang-w05-bold.ttf`, `fraunces-latin-wght-italic.woff2`, `fraunces-latin-wght-normal.woff2`, `plus-jakarta-sans-latin-wght-normal.woff2`, `geist-mono-latin-wght-normal.woff2` |
| **`Pair 02`** | `S02` Holographic Tech / Dev Pro | `Plus Jakarta Sans` (`ExtraBold`) / `IBM Plex Mono` (`Bold`) + `Geist` + `JetBrains Mono` | `Source Han Sans CN` (`Bold`) + `Alibaba PuHuiTi 2.0` / `Source Han Sans CN` | `zcool-kuhei.ttf` (+ `@fontsource-variable/noto-sans-sc`), `plus-jakarta-sans-latin-wght-normal.woff2`, `geist-variable.ttf`, `jetbrains-mono-latin-wght-normal.woff2`, `ibm-plex-mono-regular.ttf`, `ibm-plex-mono-latin-700-normal.woff2` |
| **`Pair 03`** | Spatial Glass / Airy Mobile / AI | `Plus Jakarta Sans` (`Bold`/`ExtraBold`) + `Geist Mono` | `TsangerYuYangT` (`W05` heading / `W03` body) | `tsanger-yuyang-w03-regular.ttf`, `tsanger-yuyang-w05-bold.ttf`, `plus-jakarta-sans-latin-wght-normal.woff2`, `geist-mono-latin-wght-normal.woff2` |
| **`Pair 04`** | Kinetic Bento / Modern SaaS | `Bricolage Grotesque` (`Bold`/`ExtraBold`) + `Geist` + `JetBrains Mono` | `zcoolwenyiti` (`≥20px` headings) + `Alibaba PuHuiTi 2.0` / `Source Han Sans CN` | `zcool-wenyi.ttf`, `zcool-kuhei.ttf` (+ `@fontsource-variable/noto-sans-sc`), `bricolage-grotesque-latin-wght-normal.woff2`, `geist-variable.ttf`, `jetbrains-mono-latin-wght-normal.woff2` |
| **`Pair 05`** | Pop Neo-Brutalism / Launch | `Syne` (`ExtraBold`/`Bold`) + `Plus Jakarta Sans` + `Space Mono` | `ZCOOL QingKe HuangYou` (`≥22px` hero/badges) + `Alibaba PuHuiTi 2.0` / `Source Han Sans CN` | `zcool-qingke-huangyou-regular.ttf`, `zcool-kuhei.ttf`, `syne-latin-wght-normal.woff2`, `plus-jakarta-sans-latin-wght-normal.woff2`, `space-mono-latin-400-normal.woff2`, `space-mono-latin-700-normal.woff2` |
| **`Pair 06`** | Quiet Luxury / Executive | `Cormorant Garamond` (`SemiBold Italic`/`Bold`) + `Geist` + `Geist Mono` | `Source Han Serif CN` (`Semi Bold`) + `TsangerYuYangT` `W02`/`W03` | `tsanger-yuyang-w02-light.ttf`, `tsanger-yuyang-w03-regular.ttf` (+ `@fontsource-variable/noto-serif-sc`), `cormorant-garamond-latin-600-italic.woff2`, `cormorant-garamond-latin-700-normal.woff2`, `geist-variable.ttf`, `geist-mono-latin-wght-normal.woff2` |
| **`Pair 07`** | `S07` Pixel Arcade / Gamified UI | `Press Start 2P` (`Regular` · `pixelNum`) + `Silkscreen` (`Bold`/`Regular`) + `VT323` | `Fusion Pixel` (`Regular` in Ardot) / `Zpix` (`pixel.ttf` · `pixelText` in Web) | **`pixel.ttf`**, **`PressStart2P.ttf`**, `dotgothic16-cjk-400.woff2`, `silkscreen-latin-700-normal.woff2`, `vt323-latin-400-normal.woff2` |
| **`Pair 08`** | `S08` Avant-Garde Cutout Poster | **`Anton`** (`Regular` uppercase) × **`Playfair Display`** (`Italic`) + `Space Mono` | `Source Han Sans CN` (`Heavy`/`Bold`) + `Source Han Serif CN` (`Semi Bold`) | `anton-latin-400-normal.woff2`, `playfair-display-latin-wght-italic.woff2`, `instrument-serif-latin-400-italic.woff2`, `space-mono-latin-400-normal.woff2`, `zcool-kuhei.ttf` (+ `@fontsource-variable/noto-sans-sc`) |

> **Display Font Guardrail**: Never set body copy, form inputs, or dense tables in `ZCOOL QingKe HuangYou`, `zcoolwenyiti`, `ZCOOL KuaiLe`, or `Syne`. Always verify exact style strings via `get_available_fonts` before `batch_edit`.

---

## 5. Seven Mandatory Design System Foundations (`00 · Design System` Spec Board)

1. **Lucide Iconography (`24×24` Grid · Uniform `1.75px` Round Stroke)**:
   - Sizes locked to **3 tiers**: `16px` (inline/table header), `20px` (nav/buttons), `24px` (section/feature entry).
   - Author in Ardot as `type: "frame", layout: "none", svg: "<svg viewBox='0 0 24 24' ... stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'>..."` named **`Icon/lucide:<kebab-name>`** (e.g., `Icon/lucide:plus`, `Icon/lucide:layout-dashboard`). Stage 2 imports official `lucide-react` / `lucide-vue-next` / `lucide` components directly — **do not export per-icon `.svg` files**.
2. **6-State Interactive Control Matrix**: Explicitly define `Default`, `Hover`, `Active (Pressed)`, `Focus (2px primaryBorder outer ring, never clipped by overflow)`, `Disabled (40% opacity)`, and `Error / Async Loading` for buttons & inputs.
3. **Locked Overlay Widths, Skeleton & Empty State**:
   - Confirm dialog `400px` · Standard form modal `560px` · Slide-over inspector drawer `480–640px`.
   - Skeleton shimmer bars (`bgMuted` / `borderSubtle`) + Single-hue expressive SVG empty state (`≤120×120px` tinted to `primary`) + 1 short title + 1 direct CTA button.
4. **3-Weight Cap & Overflow Truncation**: Max 3 weights project-wide (`400`, `500`, `700`/`600`); paragraph measure `≤36–40` CJK chars (`60–75` Latin chars); card titles clamp at `2` lines (`...`), table cells clamp at `1` line (`...`), numeric columns enforce `tabular-nums`.
5. **WCAG AA/AAA Contrast Redlines**: Primary text `≥7:1` (min `4.5:1`), secondary/muted text `≥4.5:1` (`≥3.5:1` for large text/UI borders), button label contrast verified against `primary` fill.
6. **Z-Index & Optical Backdrop Stack**: `Canvas(0) < Sticky Nav(10) < Slide Drawer(20) < Modal(30 · 45% dark mask + 4px backdrop-blur) < Popover/Select(40) < Toast(50)`.
7. **5-Color Accessible Data-Viz Sequence**: `1st: primary` → `2nd: #0D9488 (Teal)` → `3rd: #0284C7 (Sky)` → `4th: #D97706 (Amber)` → `5th: #9333EA (Violet)`, on `1px` subtle horizontal gridlines (`borderSubtle`) with high-contrast floating tooltip.

---

## 6. Commercial-Free Thematic Image Pool & Anti-Broken-Image Protocol

**Hard Rules**:
- **NEVER** use dead `source.unsplash.com` endpoints or invent unverified `photo-...` URLs.
- **NEVER** leave gray `G("placeholder")` boxes on key showcase/hero cards when a real thematic photo or recolored vector illustration fits: verify `HTTP 200`, download to `$TEMP`, and apply onto Ardot frames via **`upload_images`**.

### Tier 1 · Pre-Verified Zero-Key Commercial-Free CDN Pool (`HTTP 200` Ready)
- **Modern Workspace / SaaS / B2B Collaboration**:
  - `https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80` (Minimal sunlit architectural office)
  - `https://images.pexels.com/photos/3184291/pexels-photo-3184291.jpeg?auto=compress&cs=tinysrgb&w=1200` (Team strategy & studio desk)
- **Minimal Architecture / Quiet Luxury / Fintech**:
  - `https://picsum.photos/id/24/1200/800` (Editorial open book / knowledge archive)
  - `https://picsum.photos/id/48/1200/800` (Clean hardware laptop & aluminum desk)
  - `https://picsum.photos/id/180/1200/800` (Minimalist creator notebook & workspace)
- **Lifestyle / Cafe / Consumer / Wellness**:
  - `https://picsum.photos/id/42/1200/800` (Warm cafe table & tactile ceramics)
  - `https://picsum.photos/id/106/1200/800` (Botanical calm & soft natural light)
  - `https://picsum.photos/id/292/1200/800` (Fresh culinary / ingredients aesthetic)
- **Zero-Key Deterministic Avatars, Notion-Style & Abstract Covers (`DiceBear` MIT/CC0)**:
  - Notion-style line art: `https://api.dicebear.com/9.x/notionists/png?seed={Name}&size=160` (use `/png` for `upload_images`, which only accepts `PNG/JPEG/WEBP`; use `/svg` only for inline `svg` frames)
  - Editorial portrait avatars: `https://api.dicebear.com/9.x/lorelei/png?seed={Name}&size=160`
  - Spatial glass / geometric covers: `https://api.dicebear.com/9.x/glass/png?seed={Topic}&size=400` or `https://api.dicebear.com/9.x/shapes/png?seed={Topic}&size=400`
- **Pixel-Art Sprites & Icons (`S07` Arcade Pixel Craft — DOTOWN Commercial-Free Pool, Zero Attribution Required)**:
  - Official Library: **`https://dotown.maeda-design-room.net/`** (browse `/category/creatures/`, `/category/town/`, `/category/food/`, `/category/vehicle/`, `/category/sports/`, `/category/plant/`, `/category/giveandgiven/`, `/category/other/`).
  - Pre-Verified `HTTP 200` Sprite Examples:
    - Game Controller: `https://dotown.maeda-design-room.net/wp-content/uploads/2023/12/give_procon_01.png`
    - Pixel Castle: `https://dotown.maeda-design-room.net/wp-content/uploads/2024/09/town_oskacastle_01.png`
    - Winged Pegasus: `https://dotown.maeda-design-room.net/wp-content/uploads/2025/10/thing_whitepegasus_01.png`
    - Snow Bird (`Shimaenaga`): `https://dotown.maeda-design-room.net/wp-content/uploads/2023/12/thing_shimaenaga.png`
  - **Crisp Upscale Guardrail**: Always integer-upscale low-res DOTOWN PNGs (`8x–16x`) with **`NearestNeighbor` (zero smoothing)** in `$TEMP` before calling `upload_images` in Ardot, and set `image-rendering: pixelated` in frontend CSS ([pixel-craft.md §4](pixel-craft.md#4-commercial-free-pixel-asset-library-dotown-integration-protocol)).

### Tier 2 · Domain-Specific Search, Recolored SVGs & Bespoke Generation
1. **Specific Industry Photo**: If `PEXELS_API_KEY` or `UNSPLASH_ACCESS_KEY` exists in env, query by English domain keywords; otherwise locate a real Unsplash/Pexels CDN URL via web search and **run a fast `HEAD/GET` check (`HTTP 200`, timeout `≤5s`)** before downloading to `$TEMP` for `upload_images` (never let a stalled external CDN request block an active canvas session for `>15s`, which starves Ardot's background WebSocket heartbeat; fall back immediately to Tier 2.2/2.3 local assets if unreachable).
2. **Brand-Tinted Open-Source Vector Illustrations**: For empty states, onboarding, or feature cards (`unDraw`, `Open Peeps`, `Popsy` style), author or adapt clean SVG markup replacing default `#6C63FF` accent fills with the project's exact `primary` / `primarySoft` hex so illustrations never clash with the palette.
3. **Bespoke Palette-Matched Visual**: When no stock photo fits the exact palette/concept, generate a tailored asset (via `image-generator` if available) into `$TEMP`, apply in Ardot with `upload_images`, and stage clean runtime assets under `public/assets/`.
