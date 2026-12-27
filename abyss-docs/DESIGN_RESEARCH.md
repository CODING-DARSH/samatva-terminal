# EQUORA ABYSS — Deep Design Research Report

> **Research Basis & Integrity Statement:** Every empirical finding below is grounded in retrieved peer-reviewed literature, formal accessibility/web standards (W3C WCAG 2.2, WAI-ARIA APG, Google Core Web Vitals), or official platform documentation (Apple HIG, IBM Carbon). Where journal full-text paywalls prevented reading full experimental tables beyond verified abstracts/summaries, that limitation is noted transparently. No user-study data or benchmark claims are fabricated.

---

## 1. Human Perception & Cognitive Psychology

### 1.1 Pre-attentive First Impressions & the Aesthetic-Usability Halo
- **Lindgaard, Fernandes, Dudek, & Browñ (2006)** — *"Attention web designers: You have 50 milliseconds to make a good first impression!"* (*Behaviour & Information Technology*):
  - **What Research Establishes:** Visual appeal judgments stabilize within **50 ms** and correlate strongly with evaluations made at 500 ms and beyond. Aesthetic impressions create a "halo effect" influencing subsequent trust and perceived usability.
  - **Limitations:** Tested general web page screenshots rather than prolonged 8-hour analytical workstations; initial aesthetics cannot sustain usability if real workflow latency fails.
  - **EQUORA Application:** The initial shell frame (logo lockup, deep luminance hierarchy, border crispness, and chart frame proportions) must render deterministically with zero FOUC or layout jitter so the first 50 ms communicates institutional discipline rather than generic web-card clutter.
  - **Verification Test:** First-paint visual inspection at `1366×768` and `1440×900`, CLS measurement ($\le 0.1$), and un-warmed cold-load screenshot capture.

### 1.2 Visual Complexity & Prototypicality
- **Tuch, Presslaber, Stöcklin, Opwis, & Bargas-Avila (2012)** — *"The role of visual complexity and prototypicality regarding first impression of websites"* (*IJHCS*, 70(11), 794–811):
  - **What Research Establishes:** Users judge beauty within 17–50 ms along two dimensions: **Visual Complexity (VC)** (processed earliest) and **Prototypicality (PT)** (alignment with familiar category mental models, growing stronger past 50 ms). **Low visual complexity combined with high prototypicality** consistently scores highest.
  - **Limitations:** High prototypicality does not require copying cluttered brokerage chrome; financial workstations need recognizable chart/rail/command anchors without visual ornamentation.
  - **EQUORA Application:** Replace the 7 stacked horizontal header/tab/pill bars seen in the pre-ABYSS audit with a high-prototypicality workstation silhouette: crisp left navigation rail, streamlined single-row market context strip, unified instrument bar, and immediate canvas dominance.
  - **Verification Test:** Measure above-the-chart vertical chrome height (`px`) and chart visible viewport share (`%`) across `1366×768` and `1440×900` before vs. after ABYSS.

### 1.3 Working Memory Capacity & Cognitive Load Theory
- **Sweller (1988+)** (*Cognitive Load Theory*) & **Cowan (2001)** (*4 ± 1 Working Memory Chunks*):
  - **What Research Establishes:** Unassisted human working memory retains roughly **4 ± 1 meaningful chunks** concurrently. Sweller distinguishes *intrinsic load* (inherent complexity of quantitative equity research), *extraneous load* (needless visual chrome, redundant borders, competing pill colors), and *germane load* (building mental models).
  - **Limitations:** Domain experts (quants, portfolio managers) form larger domain chunks (e.g., an OHLCV + BOS/CHoCH + RVOL constellation), yet extraneous chrome still taxes spatial search over an 8-hour shift.
  - **EQUORA Application:** Group navigation strictly into three semantic chunks of $\le 4$–5 items (Analysis, Market Intelligence, Data & Provenance); collapse secondary study pills behind concise inline summaries + an optional contextual Inspector; eliminate repetitive multi-border boxes.
  - **Verification Test:** Audit navigation/toolbar chunk counts, count distinct border/box nesting layers around Chart Studio, and inspect visual scan hierarchy.

---

## 2. Human-Computer Interaction (HCI) & Ergonomics

### 2.1 Movement & Decision Laws
- **Fitts's Law & Accot-Zhai Steering Law:**
  - **What Research Establishes:** Movement time scales with distance and inversely with target width; constrained tunnel steering (narrow nested hover submenus) causes high error rates.
  - **Applicability & EQUORA Decision:** Anchor primary chart controls along predictable horizontal command edges (`28px–36px` interactive hit height, `≥ 24×24 CSS px` minimum per WCAG 2.2 SC 2.5.8, `40–44px` on touch devices); convert popover menus (`Draw`, `Inspect`, `Options`, `View`, `Workspaces`) to explicit click/keyboard menus with generous padding and Escape dismissal rather than fragile hover tunnels.
- **Hick-Hyman Law & Keyboard Mastery:**
  - **What Research Establishes:** Choice reaction time increases logarithmically with unstructured options.
  - **EQUORA Decision:** Group indicators by analytical purpose (`Price Action & Structure`, `Trend & Volatility`, `Participation & Order Flow`, `Exchange & Context`) and add a **Global Command Palette (`Ctrl/Cmd+K` and `/`)** modeled on Linear/Raycast muscle memory so expert researchers jump between instruments (`TCS`, `RELIANCE`), timeframes (`1m`–`6M`), routes, and theme modes in 2 keystrokes without pointer travel.
- **Nielsen Norman Group — Response Time Limits (0.1s / 1.0s / 10s) & Progressive Disclosure:**
  - **What Research Establishes:** $\le 100\text{ ms}$ feels like direct manipulation (crosshair hover, zoom/pan); $\le 1.0\text{ s}$ keeps thought flow intact (route/symbol/tab switching); $> 1.0\text{ s}$ requires explicit non-blocking progress feedback; progressive disclosure prevents novice/expert overload while preserving 1-click access to deep parameters.
  - **EQUORA Decision:** Cache computed style tokens in `quant-chart.js`, schedule pointer/wheel renders cleanly inside single `requestAnimationFrame` frames (`< 16 ms`), route switches without blocking skeletons when local cache hits, and progressively disclose advanced study descriptions / Data Quality provenance in crisp inspector drawers rather than dumping raw JSON arrays inline.

---

## 3. Financial Information Visualization & Editorial Craft

### 3.1 Graphical Perception Hierarchy
- **Cleveland & McGill (1984)** & **Heer & Bostock (2010)**:
  - **What Research Establishes:** Quantitative decoding accuracy ranks strictly:
    1. Position along a **common scale** (price bars, bar histograms, scatter quadrants)
    2. Position along **unaligned scales** (small multiples / aligned stacked oscillators)
    3. **Length / Slope / Angle**
    4. **Area / Color Luminance** (least precise numerically — suited only for categorical/intensity heatmaps, never primary magnitude comparison).
  - **EQUORA Application:** Use **common aligned scales** for candlesticks, Volume/RVOL histograms, Relative Rotation scatter plots (`x`: Relative Ratio, `y`: Momentum), and Order Book bid-vs-ask depth bars. Pair any color intensity encoding with exact tabular numeric readouts.

### 3.2 Tufte Data-Ink Ratio & Stephen Few Perceptual Principles
- **Tufte (1983)** & **Few (Dashboard Design)**:
  - **What Research Establishes:** Maximize data-ink by removing heavy borders, redundant card boxes, ornamental badges, and high-contrast grid lines; integrate compact inline context (sparklines/badges) cleanly; avoid saturated neon "Christmas-tree" dashboards.
  - **EQUORA Application:** Replace thick glowing card outlines with crisp `1px` architectural hairlines (`var(--abyss-hairline)`), mute chart gridlines (`4%–7%` contrast), reserve semantic Emerald (`Bull/Positive`) and Crimson (`Bear/Negative`) + Amber (`Delayed/Warning`) exclusively for financial direction and data-state provenance—never for decorative chrome.

### 3.3 Dieter Rams' Principles & Swiss International Typographic Style
- **Rams (10 Principles: *"Less, but better"*, *"Honest"*, *"Unobtrusive"*)** & **Josef Müller-Brockmann Grid Discipline**:
  - **What Research Establishes:** A tool should never compete visually with the user's subject (in our case, market structure and capital risk). Mathematical grid proportions, clear asymmetric typographic hierarchy, and zero dishonest cosmetic gloss create enduring authority.
  - **EQUORA Application:** Strip out dated glossy gradients and clip-art icons (`equora-ivory.png` bull-vs-bear illustration); unify spacing strictly on a `4px / 8px` mathematical grid; enforce `font-variant-numeric: tabular-nums` and right-alignment on every financial table column so decimals and currency scales align across rows effortlessly.

---

## 4. Platform Standards & Engineering Research

- **Apple HIG Dark Mode, Materials & Vibrancy:** Use tiered tonal elevation (`obsidian slate` layers separated by micro-luminance shifts and hairlines) rather than flat `#000` boxes with heavy drop shadows; reserve subtle `backdrop-filter` glass strictly for transient popovers/command palettes where underlying scrolling content benefits from context retention.
- **IBM Carbon Data Tables & Density:** Support calibrated dense workspaces (`Compact` vs `Comfortable`) with matched header/row geometry, sticky headers, horizontal scroll containment **inside** `.table-wrap` without clipping page layouts, and explicit negative/positive polarity formatting.
- **W3C WCAG 2.2 & WAI-ARIA APG:** Enforce minimum `4.5:1` contrast for normal text (`3:1` for UI/large graphics), `≥ 24×24 CSS px` interactive target minimum (`SC 2.5.8`), unobstructed keyboard focus outlines (`SC 2.4.11`), `aria-expanded` / `aria-pressed` / `role="dialog"` patterns, and `prefers-reduced-motion` compliance.
- **Google Core Web Vitals:** Target `LCP ≤ 2.5s`, `INP ≤ 200ms`, `CLS ≤ 0.1` by collapsing 14 fragmented HTTP CSS files (`240.4 KB`) into a lean, clean semantic ABYSS CSS pipeline with self-hosted `InterVariable`, `IBMPlexSans`, and `IBMPlexMono` (`font-display: swap`).
