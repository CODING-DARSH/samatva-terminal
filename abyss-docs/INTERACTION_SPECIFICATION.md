# EQUORA ABYSS — Command & Interaction Specification

## 1. Response-Time Contracts (NN/g Calibrated)
- **Immediate Direct Manipulation (`≤ 100 ms`):** Crosshair scrub (`requestAnimationFrame` clamped), candlestick zoom/pan, inspector toggle, rail collapse toggle, tab focus changes. Zero layout recalculation inside pointer handlers (`readStyleTokens()` cached once per theme swap).
- **Flow Preservation (`≤ 1,000 ms`):** Workspace route switching (`#technicals`, `#watch-quotes`, `#benchmark`, `#trade-planner`, `#scenarios`, `#rotation`, `#money-flow`, `#connections`), timeframe toggles (`1m`–`6M`), Command Palette queries.
- **Explicit Progress Feedback (`> 1,000 ms`):** Inline non-blocking status messages + Cancel/Retry controls on live exchange verification, Screener Queue batch scans, and NSE CSV parsing. Never swallow errors or fake loaded rows.

## 2. Keyboard Command Grammar
| Shortcut | Scope | Action |
|---|---|---|
| `Ctrl+K` / `Cmd+K` | Global (any route) | Open/close **EQUORA Command Palette** (`Jump symbol`, `Switch workspace`, `Switch theme`, `Toggle Focus / Rail`) |
| `/` | Global (outside inputs) | Focus header quick instrument search (`#global-search input`) |
| `Escape` | Modals / Popovers / Search | Close open popover (`Workspaces`, `View`, `Draw`, `Options`, `Inspect`), Command Palette, Indicator Library, or blur active search |
| `[` or `Alt+1` | Desktop Workspace Shell | Collapse / expand left workspace rail (`208px` <-> `56px` compact icon rail, persisted in `localStorage`) |
| `F` | Chart Studio (outside inputs) | Toggle full-focus expanded chart studio |
| `1`–`8` | Command Palette / Alt-Nav | Fast jump across the 8 primary workspaces |

## 3. Interaction Safety & Reversibility
- All destructive resets (`Trade Planner` Reset, `Scenarios` Reset, Clear Drawings, Clear Saved Workspace) remain reversible or guarded by explicit confirmation (`#confirm-dialog`) / draft recovery (`localStorage` bounded backup).
- Cross-tab workspace updates (`storage` event listener on `aether:shared-workspace:v14`) synchronize seamlessly without full-page reloads.
- Clicking outside anchored popovers (`Workspaces`, Chart `Draw` / `Options` / `View`) cleanly dismisses the open menu and synchronizes `aria-expanded="false"`.
