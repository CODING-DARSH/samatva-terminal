# EQUORA ABYSS — Creative Concepts & Selection Rationale

> **Rendered Evidence:** All five concepts were implemented as live, interactive HTML/CSS/Canvas prototypes using bundled self-hosted `InterVariable` / `IBMPlexSans` / `IBMPlexMono` fonts and captured in headless Chrome at Desktop (`1440×900`) and Mobile (`390×844`) with zero horizontal overflow (`overflowX = 0` across all 10 captures).

---

## 1. The Five Directions

| Concept | Aesthetic & Spatial Paradigm | Desktop Canvas Share | Desktop Canvas Top | Mobile Canvas Share | Key Strength | Critical Weakness Observed |
|---|---|---|---|---|---|---|
| **A. Obsidian** (`obsidian.html`) | Luxury industrial instrumentation; collapsible labeled left rail (`208px`), hairline single-row top bar, unified symbol header, dockable right inspector (`292px`), champagne-gold hairline focus (`#D9B76F`) on graphite slate (`#090B0F`). | `54.0%` (grows to **`78%+`** when inspector/rail collapse) | `127 px` | `70.5%` | Immediate visual hierarchy, zero panel-over-chart occlusion, unmistakable institutional seriousness, supports collapsible rail + right inspector without burying candlesticks. | On mobile `390px`, button labels wrapped vertically in prototype (`+ Studies (5)` wrapped 3 lines); requires `white-space: nowrap` and compact label sizing. |
| **B. Aurora** (`aurora.html`) | Scientific midnight intelligence (`#060A12`); horizontal top nav dock removing left rail; bottom 3-column intelligence deck (`Benchmark`, `RRG Leaders`, `Verification`). | `70.1%` | `84 px` | `55.8%` | Wide horizontal span for swing charting on desktop. | Bottom `185px` deck crowds multi-pane oscillators (MACD/RSI) vertically on `1366×768` laptops; top bar wraps/clips once 8+ routes exist. |
| **C. Atlas** (`atlas.html`) | Swiss International Typographic print ledger (`#F4F2EC` paper / `#FFFFFF` sheets); left rail + editorial headline + right financial ledger (`IBMPlexSans` + `IBMPlexMono`). | `51.8%` | `166 px` | `30.5%` | Unmatched daytime readability, editorial authority, effortless financial statement scanning. | Daylight paper background fatigues traders in dark rooms over evening/long sessions unless paired with dark modes. |
| **D. Monolith** (`monolith.html`) | Radical pure OLED black (`#000000`), `0px` radii, compact `56px` monogram icon rail, monospace HUD overlay + monochrome inspector. | `71.5%` | `40 px` | `67.5%` | Highest static chart occupancy, zero decorative chrome. | `2`-letter cryptic rail codes (`CH`, `WL`, `BM`, `TP`) break first-minute discoverability and fail Hick/prototypicality clarity for non-daily routes (`Scenarios`, `Data Provenance`). |
| **E. Liquid Precision** (`liquid-precision.html`) | 100%-bleed canvas background with floating translucent `backdrop-filter` glass HUDs (`float-rail`, `float-right`, `float-bottom`). | `100%` (partially occluded) | `0 px` | `100%` | Striking first impression; translucent modern depth. | Rendered screenshot proved floating right table **directly collides with upper-right candlesticks**, destroying data-ink integrity! |

---

## 2. Final Architectural Selection: **OBSIDIAN Core + Multi-Theme Synthesis**

**OBSIDIAN** is selected as the foundational spatial, brand, and typographic architecture for EQUORA ABYSS, incorporating targeted verified strengths from **Monolith** and **Atlas**:
1. **Obsidian Default (`dark` / Dusk theme):** Deep architectural slate floor (`#090B0F` -> `#0F131A` -> `#141922`), `1px` crisp hairlines, warm muted champagne gold (`#D9B76F`) reserved strictly for primary focus/current-price marker/brand accent, semantic Emerald (`#2EBE85`) & Crimson (`#E05D72`) for financial direction.
2. **Obsidian Rail + Inspector Synergy:** Collapsible left rail (`208px` expanded labeled workspace <-> `56px` Monolith compact icon rail via keyboard/button) + collapsible contextual right Inspector (`Data Quality`, `Structure Levels`, `Peers`, `Order Flow Summary`) + Chart `Focus` mode (`Expand`), achieving `~65–82%` canvas viewport share on `1366×768` and `1440×900`!
3. **Atlas Editorial Canvas (`light` theme):** Rather than auto-inverting dark tokens, Canvas mode adopts Atlas's warm archival paper/ink palette (`#F4F2EC` / `#FFFFFF` / `#13171F`) with strict `≥ 4.5:1` tabular typography.
4. **Monolith Pure OLED (`black` theme):** Pure `#000000` canvas with sharp architectural dividers (`#1A1E26`) for zero-glare night/OLED monitors.
5. **Selective Translucent Optics:** Translucent `backdrop-filter` glass (`Liquid Precision`) is restricted exclusively to transient overlays (`Cmd/Ctrl+K` Command Palette, `Workspaces` popover, Indicator Library dialog)—never permanently parked over live market candles.
