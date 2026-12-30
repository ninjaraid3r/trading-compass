import { createFileRoute } from "@tanstack/react-router";
import { SessionClocks } from "@/components/dashboard/SessionClocks";
import { DeskSessionPanel } from "@/components/dashboard/DeskSessionPanel";
import { QuoteBoard } from "@/components/dashboard/QuoteBoard";
import { MonthCalendar } from "@/components/dashboard/MonthCalendar";
import { OptionsPanel } from "@/components/dashboard/OptionsPanel";
import { SpxChart, SymbolChart, LiveDot } from "@/components/dashboard/Charts";
import { TimeframeControls } from "@/components/dashboard/TimeframeControls";
import { BondsPanel } from "@/components/dashboard/BondsPanel";
import { FedMeter } from "@/components/dashboard/FedMeter";
import { XSentiment } from "@/components/dashboard/XSentiment";
import { MarketPositioning } from "@/components/dashboard/MarketPositioning";
import { SeasonalityPanel } from "@/components/dashboard/SeasonalityPanel";
import { TrumpWire } from "@/components/dashboard/TrumpWire";
import { SettingsButton } from "@/components/dashboard/SettingsButton";
import { TradeTicket } from "@/components/dashboard/TradeTicket";
import { DeskNav } from "@/components/dashboard/DeskNav";
import { TickerTape } from "@/components/dashboard/TickerTape";
import { NewsKey } from "@/components/dashboard/NewsKey";
import { SessionLevelsPanel } from "@/components/dashboard/SessionLevelsPanel";
import { FuturesDesk } from "@/components/dashboard/FuturesDesk";
import { CorrelationPanel } from "@/components/dashboard/CorrelationPanel";
import { IndexHeatmap } from "@/components/dashboard/IndexHeatmap";
import { SessionRangeChart } from "@/components/dashboard/SessionRangeChart";
import { Button } from "@/components/ui/button";
import { SettingsProvider, useSettings } from "@/lib/settings";
import { SESSIONS } from "@/lib/sessions";
import { useState } from "react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Trading Journal Desk · Sessions, Macro & Options Flow" },
      {
        name: "description",
        content:
          "One-page trading desk: PST/EST session clocks, macro calendar, futures quotes, SPX chart and dealer gamma levels.",
      },
      { property: "og:title", content: "Trading Journal Desk" },
      {
        property: "og:description",
        content: "Session clocks, macro calendar, quotes and options analytics in a single scroll.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function Rail() {
  return (
    <aside className="sticky top-0 hidden h-screen w-14 shrink-0 flex-col items-center justify-between border-r-2 border-foreground bg-sidebar py-6 lg:flex">
      <span className="num text-xs font-bold">TJ</span>
      <div className="flex flex-col items-center gap-3">
        {SESSIONS.map((s) => (
          <span
            key={s.key}
            title={s.label}
            className="h-6 w-1.5 rounded-full"
            style={{ backgroundColor: s.color }}
          />
        ))}
      </div>
      <span className="text-[0.6rem] tracking-[0.3em] [writing-mode:vertical-rl]">DESK</span>
    </aside>
  );
}

function Dashboard() {
  return (
    <SettingsProvider>
      <DashboardBody />
    </SettingsProvider>
  );
}

const SYMBOLS = [
  { symbol: "ES · S&P 500", base: 5720, color: "#c0392b", ticker: "ES=F" },
  { symbol: "NQ · NASDAQ 100", base: 20450, color: "#0b7fd4", ticker: "NQ=F" },
  { symbol: "YM · DOW 30", base: 42180, color: "#1c3f94", ticker: "YM=F" },
];

function DashboardBody() {
  const { settings } = useSettings();
  const [showWalls, setShowWalls] = useState(true);
  const [spxTf, setSpxTf] = useState(86400);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {settings.showRail && <Rail />}
      <div className="min-w-0 flex-1">
      <TickerTape />
      <main className="mx-auto w-full max-w-[1500px] space-y-6 px-4 py-8 sm:px-8">
        <header className="flex items-end justify-between border-b-2 border-foreground pb-4">
          <h1 className="text-2xl font-bold tracking-[0.25em] sm:text-3xl">TRADING JOURNAL</h1>
          <div className="flex items-center gap-4">
            <DeskNav />
            {settings.liveSync && <LiveDot />}
            <SettingsButton />
          </div>
        </header>

        <SessionClocks />
        <NewsKey />
        <SessionLevelsPanel />
        <FuturesDesk />
        <DeskSessionPanel />
        {settings.showQuotes && <QuoteBoard />}
        {settings.showFedMeter && <FedMeter />}
        <XSentiment />
        {settings.showCalendar && <MonthCalendar />}

        {settings.showSpx && (
          <section className="rounded-lg border border-foreground/25 bg-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xs tracking-[0.3em] text-muted-foreground">
                SPX · CANDLES WITH DEALER LEVELS
              </h2>
              <Button
                type="button"
                size="sm"
                variant={showWalls ? "default" : "outline"}
                onClick={() => setShowWalls((v) => !v)}
                aria-pressed={showWalls}
                className="text-[0.7rem] tracking-[0.15em]"
              >
                {showWalls ? "PUT / CALL WALLS: ON" : "PUT / CALL WALLS: OFF"}
              </Button>
            </div>
            <TimeframeControls symbol="SPX" value={spxTf} onChange={setSpxTf} />
            <SpxChart showWalls={showWalls} intervalSec={spxTf} />
            <SessionRangeChart ticker="^GSPC" symbol="SPX" />
            <div className="mt-5">
              <OptionsPanel />
            </div>
          </section>
        )}

        {settings.showTrading && <TradeTicket />}

        {settings.showSymbols && (
          <section className="rounded-lg border border-foreground/25 bg-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xs tracking-[0.3em] text-muted-foreground">ES · NQ · YM</h2>
            </div>
            <div className="flex flex-col gap-6">
              {SYMBOLS.map((s) => (
                <SymbolChart key={s.symbol} {...s} />
              ))}
            </div>
          </section>
        )}

        {settings.showBonds && <BondsPanel />}
        <MarketPositioning />
        {settings.showSeasonality && <SeasonalityPanel />}
        <TrumpWire />
        <CorrelationPanel />
        <IndexHeatmap />
      </main>
      </div>
    </div>
  );
}
