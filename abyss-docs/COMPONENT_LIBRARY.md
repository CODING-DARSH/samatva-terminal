# EQUORA ABYSS — Component Library & State Matrix

Every atomic and composite UI component uses strict semantic tokens (`--ab-*`), `≥ 24×24px` target sizing (WCAG 2.2 SC 2.5.8), unambiguous `:focus-visible` outlines (`SC 2.4.11`), and explicit data-state support.

| Component | Variants | Interactive & Data States | Keyboard & Accessibility |
|---|---|---|---|
| **Buttons (`.ab-btn`, `button`)** | Primary (`accent-outline` / subtle fill, zero glaring neon), Secondary (`surface`), Ghost, Segmented (`tf` group), Destructive/Reset | `default`, `hover`, `active`, `focus-visible`, `disabled`, `loading` (`aria-busy="true"`), `aria-pressed` toggle | `Enter`/`Space`; `min-height: 28px` desktop, `36px` mobile touch |
| **Inputs & Selects** | Text search, Numerical input (`Trade Planner`, `Scenarios`), Compact dropdown (`History`, `Tail length`, `Density`) | `default`, `focus` (`1px --ab-accent`), `invalid` (`--ab-bear` + inline error), `disabled` | Paired `<label>` or explicit `aria-label`; no placeholder-only fields |
| **Provenance Badges (`.ab-prov`)** | `verified` (Exchange CSV), `derived` (Computed Quant), `delayed` (Snapshot / Stale), `unavailable` (Disabled), `synthetic` (Test fixture only) | Non-clickable status or button expanding full methodology/timestamp panel | Clear text label alongside subtle hue tint—never color alone |
| **Financial Tables (`.table-wrap table`)** | Dense Analytical Ledger (`Compact` 28px row / `Comfortable` 36px row) | Sticky `<thead>`, hairline hover highlight, sortable header hint, right-aligned `.num` with `tabular-nums`, inline horizontal scroll only inside `.table-wrap` | Semantic `<table>`, `<thead>`, `<th scope="col">` |
| **Command Palette (`#ab-cmdk`)** | Global modal dialog (`Ctrl/Cmd+K` or header trigger) | Instant fuzzy jump across all 8 workspaces, quick-switching tickers (`RELIANCE`, `TCS`, `INFY`, `HDFCBANK`), timeframes (`5m`..`1M`), themes (`Dusk`, `Black`, `Canvas`), and Focus Mode | `Ctrl/Cmd+K` toggles; `↑`/`↓` moves focus; `Enter` executes; `Escape` restores prior focus |
| **Context Inspector (`.ab-inspector`)** | Collapsible right panel in Chart Studio | Open / Collapsed / Compact Drawer on tablet | `aria-expanded` toggle + persistent user preference |
| **Toast & Confirm Dialog (`#toast`, `#confirm-dialog`)** | Bottom-right unobtrusive toast (never occluding center canvas/tables), centered modal `<dialog>` confirm | Timed auto-dismiss + screen-reader `aria-live="polite"` | Native `<dialog>` top-layer focus trap & `Escape` |
