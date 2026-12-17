<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep external market and public-figure feed access in `*.functions.ts` server functions so browser code never calls third-party sources directly; this centralizes validation and graceful failure behavior.
- Compute current Eastern-day session ranges in a shared pure module from reported one-minute bars, separate from candlestick timeframes; this preserves overlapping windows, testable boundaries, and honest missing-data states.
- Keep candlestick timeframe definitions and OHLC aggregation in a shared pure module; monthly uses calendar-month source bars and four-hour candles aggregate reported hourly bars, so controls match rendered intervals.
