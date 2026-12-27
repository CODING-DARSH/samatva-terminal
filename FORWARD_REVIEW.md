# Forward review

The deployed entry point is `worker-src/review-entry.mjs`. It imports the private worker, preserves the scheduled jobs and delegates the new market report to the same account guard. Keep this wrapper as the Wrangler entry point when rebuilding the underlying worker. The API is read-only.

## Evidence

- Conviction uses the initial `nse-full-v2` score publication in `conviction_score_cohorts` and the OHLC and corporate action packets in `conviction_exchange_days`. It does not reconstruct earlier predictions from later Deep Audit scores.
- The review window covers up to 126 completed exchange sessions. The first eligible observation within this window starts the overlap rule for each stock, horizon and direction. Calls require at least ₹10 crore turnover and 60 absolute points. Missing, invalid or late publications are flagged. The current verified calendar ends in December 2026. Update the shared exchange calendar before admitting 2027 sessions.
- Next open to the seventh or 42nd close measures directional performance. Bearish direction is a hypothetical inverse price return. It makes no assumption that borrowing is available. Costs are scenarios of 0.50 and 1.00 percentage points per round trip. Worst adverse movement excludes costs. A missing or locked bar or unverified factor leaves the outcome unresolved. The entry open already reflects entry-day corporate actions.
- The first later opposite score within the window is descriptive. Swing breadth is the sign of positive minus negative swing counts for liquid rows at the original publication. Comparisons by sign flip, initial disagreement and breadth are observational.
- The first eligible live three-reading Order Book sample per stock on the first holding day is browser-local. Use the second open for every pressure comparison group. Recorded quotes never supply these observations. Browser storage is scoped per signed-in account. Clearing browser storage erases this evidence and the Emerging paper history.
- Emerging uses the original five-check setup and invalidation level. A gap through the level skips entry. A close through the level exits at the next open, with a maximum holding period of five sessions. Existing observations without entry dates remain visible. The screen updates up to eight outstanding records per visit, with a 15-minute minimum interval per observation.

## Pauses

A decision needs 30 mature entry dates with at least one observed outcome each and 90% total coverage. Profit factor below 1 and negative equal-date means in both 15-date halves pause the group. The last eligible decision within the window stands through gaps. Observations continue, including during suspension. Overlapping repeat calls are excluded from the decision and aggregate metrics. This is a monitoring rule, with no claim of predictive significance.

Conviction applies the rule by horizon and direction and within the current breadth category. Bullish swing suspension also pauses the leader filter. Emerging applies it to its browser-specific paper history. These decisions affect research visibility only.

## Operations

The account guard runs on every request. Only packed public market observations and aggregate D1 build counters enter the internal 15-minute cache. Responses to clients use private no-store headers. The `forward_review_build` log records database statements, rows read, database execution time and packed size. These counters exclude background ingestion, CPU and other routes. An unavailable metric appears as a dash.

Run `node --test test-forward-review.mjs` with Node 24. The browser fixture `node verify-performance.mjs` uses the same Chrome and Playwright configuration as `verify-closing.mjs`. It covers the pause state, missing price notices, retained searches and responsive layouts. Synthetic results are test inputs only.
