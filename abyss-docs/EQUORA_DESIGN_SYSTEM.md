# EQUORA ABYSS — Atomic Design System Architecture

## 1. Architecture Overview (14 Files -> 3 Semantic Layers)
Pre-ABYSS shipped **14 fragmented stylesheets (`240,397 B`)** across three conflicting token namespaces (`--pro-*`, `--glass-*`, `--desk-*`). ABYSS consolidates styling into three strictly ordered layers (targeting `< 45 KB` uncompressed total, loaded synchronously in `<head>` with zero FOUC):
1. `abyss-tokens.css` — Raw primitive scales + semantic theme tokens (`dark` Obsidian default, `black` Pure Black OLED, `light` Atlas Canvas) + legacy alias bridges so chart scripts reading CSS custom properties (`--chart-bg`, `--chart-grid`, `--chart-text`, `--up`, `--down`) seamlessly render exact theme calibration.
2. `abyss-shell.css` — Master workstation grid (Header ribbon, Collapsible Workspace Rail, Context Ribbon, Chart Studio Frame, Contextual Inspector, Command Palette, Toast & Dialog geometry, Responsive Mobile Rail/Nav).
3. `abyss-workspaces.css` — Institutional Tables (`tabular-nums`, sticky headers, density variants), Market Intelligence (`Rotation`, `Money Flow`), Calculators (`Trade Planner`, `Scenarios`), `Provenance & Connections`, `Screener Queue`, and Provenance Taxonomy Pills.

## 2. Semantic Token Taxonomy

### Surface & Hairline Elevation Ladder
| Token | Dusk (`dark`, Default) | Pure Black (`black`) | Canvas (`light`) | Semantic Role |
|---|---|---|---|---|
| `--ab-bg-floor` | `#090B0F` | `#000000` | `#F4F2EC` | Master viewport & canvas floor |
| `--ab-bg-surface` | `#0F131A` | `#07080B` | `#FFFFFF` | Navigation rail, top bar, inspector panels |
| `--ab-bg-elevated` | `#151B24` | `#0E1117` | `#FAF9F5` | Toolbars, table sticky headers, cards |
| `--ab-bg-interactive` | `#1C2330` | `#161A22` | `#ECE9E0` | Segmented active pills, control fill |
| `--ab-hairline` | `#1E2633` | `#1A1E27` | `#DCD7CC` | Architectural `1px` dividers |
| `--ab-hairline-strong` | `#2E3A4E` | `#2B3240` | `#B8B1A3` | Input borders, focused edges |

### Typography & Contrast Hierarchy (Verified WCAG AA `≥ 4.5:1`)
| Token | Dusk (`dark`) | Pure Black (`black`) | Canvas (`light`) | Usage |
|---|---|---|---|---|
| `--ab-ink-primary` | `#EDF1F7` | `#F4F6FA` | `#13171F` | Headings, active symbols, key table metrics |
| `--ab-ink-secondary` | `#A9B5C7` | `#B0BACB` | `#424C5C` | Navigation links, OHLC bars, secondary metrics |
| `--ab-ink-muted` | `#7E8B9F` | `#848FA2` | `#5E6878` | Group captions, subtle axis labels (`≥4.5:1` on floor!) |

### Financial & Data-Provenance Color Semantics
| Token | Dusk / Black | Canvas | Rule |
|---|---|---|---|
| `--ab-accent` | `#D9B76F` | `#8E6312` | Primary focus, active workspace border, current-price marker (never decorative sprawl) |
| `--ab-bull` | `#34C78E` | `#0B6B4B` | Positive returns, bid volume, higher price comparison |
| `--ab-bear` | `#E8687D` | `#B4233C` | Negative returns, ask volume, lower price comparison |
| `--ab-derived` | `#5BA8FF` | `#1E4E8C` | Mathematically derived / modeled outputs |
| `--ab-warn` | `#E5A542` | `#9A5B06` | Delayed / stale snapshots, awaiting NSE verification |
| `--ab-synth` | `#A78BFA` | `#6D3EC4` | Isolated synthetic test fixtures only |

### Typography & Spacing Rhythm
- **Type Families:** `--ab-font-sans: 'InterVar', 'PlexSans', system-ui, sans-serif`; `--ab-font-mono: 'PlexMono', ui-monospace, monospace` (all self-hosted in `/fonts/*.woff2`, `font-display: swap`).
- **Numeric Discipline:** `.num, td.num, th.num, .kpi-val, .ticker-price` strictly apply `font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1;`.
- **Spacing Scale (`4px` grid):** `4, 8, 12, 16, 20, 24, 32` (`--ab-sp-1` through `--ab-sp-7`).
- **Radius Discipline:** Sharp technical restraint (`--ab-r-sm: 4px`, `--ab-r-md: 6px`, `--ab-r-lg: 8px`). Zero bubbly consumer pill bloat.
