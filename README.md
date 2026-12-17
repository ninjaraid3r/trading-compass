# Trading Compass

I want to Build a Trading Journal Where i can Have a One-pager Scrolling dashboard That Is A Light Tan Color And all of the icons, rails, accents, Sidebars will all be black, as well as the Main Text Color Of the Whole App. for The Main Display I want to See a Big Digital Clock that shows the seconds in PST and EST . This Will Display Inbetween the 2 clocks What session It is With That sessions Color Being shown for each Respected session. For Asia which is From 6pm to 1:30am = Red , London is from 1:30-11:00 = Blue , Pre-Market is from 6am to 9:29am. NYAM is from 9:30-11:30am = Lime green, NYLunch is from 11:30am-1:30pm = Yellow , NYPM is from 1:30pm to 3pm This will Be Purple. Then Power-Hour Is from 3pm-4pm This Will Be Orange And MarKet-on-Close is from 3:50pm-4pm. Whenever it is that sessions time then there name will Populate Inbetween the 2 Clocks. Under the Market Clocks display I want to See the current Month that we are in with the current day highlighted to have a visual That fades Transparent Around that Current Day. i want this Monthly display to be synced with FRED free API for the news . And i Want to be able to see Different Letter icons That Represent the Impact rating thats on that day. So when there is news On the day that is High that will be a capital H that is Red, Orange capital M for medium L for Low, When there Is a key Release I want to See a Lime green K when there , for the Options Expirations every 3rd friday of each month i want to See a Black O, For VIX Expirations on every Wed i want to see a Capital V That Is Violet . When We Have A fed Chair speech that day I want to See A Maroon "FED" , and make sure everything fits inside the days Properly so its Easy To Read In a Good And clean looking Way, i want to be able to hover over the day and it should show me Everything thats going on for that Day As a Tooltip Card, this card should Show All of the news for that day for the united states Only You can Include a Seperate Button The user can click that will Bring up and show the Rest of the Worlds Important News Releases , World News Articles Of Anything with the Current affairs going on across the water and in China. Then In between The Month Display And The clocks i want to Show The Quotes Of some important Tickers Like FUTURES NQ, ES , YM, Nifty50, EUROStoxx GER40 6E ,DXY, THE COMMODITIES , AND Then Just the Majors For the Currencies and The USDJPN, The Options VIX and the Futures VIX for ES. Aswell As there TOTAL Volume for today For SPX i Want to See A Lightweight Chart Candlestick Chart Of the Week It Needs To Show That has the Time on the x and PRICE on the y axis, I want you to also SHow what the Expected Move for 1-DAY % is and The 5 -Day Expected %. I want to Also sync With The Tastytrade API to Get all the Options DATA Synced so we can see All the IV Rank And the Dealers Gamma, What regime , Is Dealer In Positive or negative Ganma Areas With the Call Wall And Put Wall Shown with a Horizontal Line With The Text of each On the Left side of the Line. Then i want A seperste Smaller Chart That just has a simple X and y axis with Time and Price That Shows 2 Lines In Cyan Color That shows How many Point the Opening Range High and Low Were the opening range is from 9:30am to 10:00am. Then i want to see another small Chart of the NEW DAY Opening Range Which Is from 12:00am to 12:30am

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/192e76be-378e-4c98-a60a-64e7f1d857e9).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Trading

Order placement stays on the server. The browser never receives `ALPACA_API_KEY_ID` or `ALPACA_API_SECRET_KEY`.

- `ALPACA_TRADING_MODE` defaults to paper (`https://paper-api.alpaca.markets`). Set it to `live` only when orders should go to `https://api.alpaca.markets`.
- `TRADING_PASSCODE` is required on the server before an order can be placed or canceled. Pick a passphrase of at least 4 characters and type it in the confirmation dialog. If this variable is missing, the ticket refuses every trade so a public deploy cannot send orders.
- SPX and NDX index options are not tradable on Alpaca. The ticket only offers SPY and QQQ stock and single-leg contracts.

## Today and journal

`/today` reads Yahoo one-minute and daily bars on the server and the same options board as the desk. Each level names its source and the pull time in ET and PT. External posts from VolSignals, SpotGamma, and Menthor Q are pasted as JSON and stored in the browser. The morning ATM straddle is snapshotted locally the first time the board loads that day; “Log close vs straddle” compares that snapshot with the day’s high-low range. `/journal` keeps trades in the browser, can import CSV, JSON, or Alpaca paper fills, and exports a markdown recap.

## Fed funds and X

The Fed meter reads delayed CME 30-day Fed funds futures from Yahoo (`ZQ*.CBT`). The price is 100 minus the contract month’s average effective rate. The next-meeting lean solves that month as a day-weighted blend of the pre-announcement rate and the first later month with no meeting. It is not a CME FedWatch probability. A hawkish or dovish note can be stored in the browser beside it.

`X_BEARER_TOKEN` is optional and stays on the server. With it, the desk requests recent posts from @VolSignals, @SpotGamma, and @MenthorQpro. Without it, the panel says X is not connected and accepts pasted posts in the browser. Level tags and the bullish/bearish mark are text rules, not a model.

## Options freshness

SPY and QQQ use Alpaca `feed=opra` when that call succeeds, which needs an OPRA subscription, and otherwise the indicative feed or the Cboe delayed chain. SPX and NDX use Polygon's options snapshot when `POLYGON_API_KEY` has an options plan, then Tradier when `TRADIER_TOKEN` is set. Tradier is labeled real-time only if `TRADIER_REALTIME=live`. Everything else stays labeled delayed, about 15 minutes, with the feed timestamp.
