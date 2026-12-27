# EQUORA ABYSS — Responsive Intelligence Specification

## 1. Breakpoint Architecture
| Breakpoint | Shell Geometry | Primary Optimizations |
|---|---|---|
| **Ultra-Wide / 4K (`≥ 1600px`)** | `208px` expanded rail + `1fr` studio + `300px` optional inspector | Dual-pane Multi-chart side-by-side effortlessly preserves readability; full index strip (Nifty 50, BankNifty, Sensex, India VIX) sits cleanly in top `44px` ribbon. |
| **Desktop / Laptop (`1025px–1599px`, e.g. `1366×768`, `1440×900`)** | Collapsible `208px`/`56px` rail + condensed `44px` header + single-line `42px` symbol/timeframe bar + compact `38px` chart ribbon | Reduces above-chart vertical chrome from pre-ABYSS **`460–469px`** to **`~125–165px`**, lifting above-the-fold candlestick canvas height from `299px` -> **`~560px+` (`≥ 60%` viewport share on laptop/desktop)**. |
| **Tablet (`768px–1024px`)** | Auto-compact `56px` icon rail + single-column studio + stacked inspector below chart | Zero crushed columns; touch controls bumped to `32–36px` min height; tables remain cleanly inside bounded `.table-wrap`. |
| **Mobile (`≤ 767px`, verified at `430px`, `390px`, `360px`)** | Sticky `44px` top header + clean fixed bottom 4-tab switcher + `More` drawer for all 8 routes + vertically stacked workspace | **Eliminates the 5 stacked horizontal scrollbars** found in pre-ABYSS audit! Navigation moves to clean bottom dock (`Charts`, `Quotes`, `Flow`, `More`), ticker strips wrap into a clean `2×2` summary grid instead of mid-word clipping, `white-space: nowrap` wraps toolbar actions into clean multi-row pills without mid-label wrapping, and chart canvas occupies crisp immediate viewport share (`≥ 360px` canvas height). |

## 2. Mobile Anti-Overflow Rules
- Global `overflow-x: clip` on `body` / `.technical-app` while reserving explicit horizontal scroll **strictly** for wide multi-column financial tables (`.table-wrap { overflow-x: auto; max-width: 100%; }`) with subtle right-edge fade hints.
- All chart toolbar controls use explicit single-line pills (`white-space: nowrap; flex-shrink: 0`) inside clean wrapping flex groups (`flex-wrap: wrap; gap: 6px`), guaranteeing zero crushed multi-line buttons on `360px` Android devices.
