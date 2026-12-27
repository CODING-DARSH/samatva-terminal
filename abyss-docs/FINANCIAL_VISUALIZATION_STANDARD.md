# EQUORA ABYSS — Financial Visualization Standard

## 1. Perceptual Encoding Rules (Cleveland & McGill / Tufte / Few)
1. **Primary Quantitative Scale:** Candlesticks, OHLC bars, Volume histograms, RVOL overlays, and Order Book Depth bars encode magnitudes strictly by **aligned linear/log position and bar length** from a common zero or price baseline. Zero pie/donut charts, 3D perspectives, or variable-radius bubble guesswork.
2. **Chart Canvas Chrome Budget:** Keep chart gridlines subtle (`4.5%` alpha dark / `#EAE6DC` light) so candlesticks, confirmed `BOS`/`CHoCH` markers, `FVG` zones, and `Support/Resistance` lines maintain unambiguous figure-ground separation.
3. **Price & Direction Semantics:** Semantic Bullish (`#34C78E` dark / `#0B6B4B` light) and Bearish (`#E8687D` dark / `#B4233C` light) are calibrated so red/green distinguish lightness as well as hue (improving protanopia/deuteranopia separability) and are never reused for generic brand accents.
4. **Right-Edge Price Axis & Current Marker:** Active LTP pill highlights in high-contrast `--ab-accent` (`#D9B76F` on dark, `#13171F` on light) while crosshairs project an exact dashed reference rule and aligned date badge.

## 2. Structural & Provenance Honesty in Charts
- **Observed vs. Estimated Overlay Distinction:**
  - *Observed OHLCV / Confirmed Pivots (`3L/3R`):* Crisp solid strokes and explicit labels.
  - *Estimated Profile / Regression Fit:* Subtle translucent shading + explicit `(Est · OHLCV proxy)` disclosure in legend/caption so analysts never mistake bar-interpolated profiles for exchange trade-at-price tick prints.
- **Zero Synthetic Substitution:** When NSE delivery CSVs, FII/DII sector series, or live broker feeds are disconnected or unimported, affected chart context panels show clear `Unavailable` / `Awaiting import` states—never zero-filled curves.

## 3. Tabular Data & Microstructure Standards
- **Numerical Columns:** Right-aligned (`text-align: right`), `font-variant-numeric: tabular-nums`, consistent unit suffixes (`₹`, `%`, `pp`, `×`). Missing values render strictly as em-dash `—`, never `0` or `NaN`.
- **Relative Rotation Graph (RRG):** Preserves exact Cartesian quadrant semantics (`Leading` top-right, `Weakening` bottom-right, `Lagging` bottom-left, `Improving` top-left) centered around `(100, 100)`, using consistent tail trajectories (`2–8 weeks`) with excluded incomplete current-week bar disclosure.
- **Order Book / Money Flow:** Explicitly differentiates 5-level vs. total imbalance and separates snapshot observation time from retrieval timestamp.
