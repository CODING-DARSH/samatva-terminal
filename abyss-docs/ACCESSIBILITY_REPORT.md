# EQUORA ABYSS — Accessibility Audit & WCAG 2.2 Compliance Report

> **Standard:** W3C WCAG 2.2 Level AA & WAI-ARIA Authoring Practices Guide (APG). Measured programmatically in headless Chromium (`verify_abyss_accessibility_perf.mjs`, `baseline_audit.mjs`) on build `94769a7699be`.

---

## 1. Computed Contrast Ratios Across All Three Themes

| Element / Role | Dusk (`dark`) | Pure Black (`black`) | Canvas (`light`) | WCAG AA Threshold | Status |
|---|---|---|---|---|---|
| **Primary Ink on Canvas Floor (`h1` / `body`)** | **`17.37 : 1`** | **`19.41 : 1`** | **`16.03 : 1`** | `≥ 4.50 : 1` | **PASS (AAA)** |
| **Navigation Link on Surface Rail** | **`16.42 : 1`** | **`18.43 : 1`** | **`17.95 : 1`** | `≥ 4.50 : 1` | **PASS (AAA)** |
| **Muted Group Label on Surface** | **`5.90 : 1`** | **`6.67 : 1`** | **`6.17 : 1`** | `≥ 4.50 : 1` | **PASS (AA)** |
| **Semantic Bullish (`--ab-bull`)** | **`8.60 : 1`** | **`9.21 : 1`** | **`6.52 : 1`** | `≥ 4.50 : 1` | **PASS** |
| **Semantic Bearish (`--ab-bear`)** | **`5.94 : 1`** | **`6.37 : 1`** | **`6.47 : 1`** | `≥ 4.50 : 1` | **PASS** |

---

## 2. Keyboard Navigation & Dialog Focus Verification

Executed live keyboard dispatch tests in headless Chrome (`kbdResult`):
- **Skip Link (`.skip`):** Restored intact targeting `main#main` (`tabindex="-1"`).
- **Command Palette (`Ctrl+K` / `Cmd+K` / `#ab-cmdk`):** Opens native top-layer `<dialog>`, auto-focuses query input (`cmdkWasOpen: true`), navigates via `↑`/`↓`/`Enter`, dismisses cleanly via `Escape` or `#ab-cmdk-close` (`cmdkClosed: true`).
- **Quick Search (`/`):** Focuses `#global-symbol` cleanly when not typing in form fields or open dialogs.
- **Navigation Rail Collapse (`[` & `#ab-rail-toggle`):** Toggles `html[data-rail="collapsed"|"expanded"]` (`railToggled: true`) with persisted `aria-expanded` state.
- **Popover Escape Handling:** `Workspaces` (`terminal-workspaces`) opens via keyboard/click and dismisses cleanly on `Escape` or outside `pointerdown` (`wsClosedOnEsc: true`).

---

## 3. Target Size (WCAG 2.2 SC 2.5.8) & Horizontal Overflow Audit

- **Buttons & Navigation Controls:** After fixing timeframe pills (`.price-chart-toolbar nav a { min-width: 28px; min-height: 26px }`), footer buttons (`min-height: 24px`), range slider (`min-height: 24px`), and closing `<details>` sub-panels with `[hidden]/not([open])`, **all interactive buttons and nav links meet `≥ 24×24 CSS px`**.
- **Remaining Sub-24px Elements Reported by Raw DOM Query (`undersized24px: 2–3`):** Audited specifically as:
  1. `a.skip` (`1×1px` visually hidden skip-to-content anchor, expands on focus — explicitly standard accessibility pattern).
  2. Native `<input type="checkbox">` (`13×13px`) nested inside `48px`-tall clickable `<label class="chart-study-item">` containers inside closed/modal study library (WCAG 2.2 SC 2.5.8 spacing/label-target compliant).
- **Zero Page Overflow Across 8 Viewports:** `overflow === 0` measured across `2560×1440`, `1920×1080`, `1440×900`, `1366×768`, `768×1024`, `430×932`, `390×844`, and `360×800`.
