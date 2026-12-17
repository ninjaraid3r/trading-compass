import { Settings as SettingsIcon } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { useSettings, type Settings } from "@/lib/settings";
import { REFRESH_SPEEDS } from "@/lib/feed-policy";

type BoolKey = {
  [K in keyof Settings]: Settings[K] extends boolean ? K : never;
}[keyof Settings];

type Row = { key: BoolKey; label: string; hint: string };

const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: "CLOCKS",
    rows: [{ key: "showSeconds", label: "Show seconds", hint: "Display the seconds counter" }],
  },
  {
    title: "DATA SYNC",
    rows: [
      {
        key: "liveSync",
        label: "Live sync",
        hint: "Refresh quotes, charts, and bonds while this tab is open",
      },
    ],
  },
  {
    title: "SECTIONS",
    rows: [
      { key: "showRail", label: "Session rail", hint: "Left colour rail with session markers" },
      {
        key: "showQuotes",
        label: "Quote board",
        hint: "Delayed Yahoo futures, FX, commodities, and VIX",
      },
      { key: "showCalendar", label: "Macro calendar", hint: "USD releases tagged by impact" },
      {
        key: "showSpx",
        label: "SPX & options flow",
        hint: "Live candles, walls, and the strike ladder",
      },
      { key: "showTrading", label: "Order ticket", hint: "Alpaca paper or live orders" },
      { key: "showSymbols", label: "NQ · ES · YM charts", hint: "Coloured candle comparison row" },
      { key: "showBonds", label: "Bonds vs yields", hint: "Treasury par curve and CME futures" },
      {
        key: "showFedMeter",
        label: "Fed funds futures",
        hint: "Delayed ZQ strip and a manual hawkish or dovish note",
      },
      {
        key: "showXSentiment",
        label: "X sentiment",
        hint: "VolSignals, SpotGamma, and Menthor Q posts",
      },
      {
        key: "showSeasonality",
        label: "Commodity seasonality",
        hint: "Mock month-by-month tendencies",
      },
      { key: "showCot", label: "CFTC positioning", hint: "Latest leveraged-fund COT release" },
      {
        key: "showDarkPool",
        label: "Dark pool metrics",
        hint: "Latest official FINRA ATS release",
      },
      {
        key: "showTrumpWire",
        label: "Trump market wire",
        hint: "Truth Social posts and market tone",
      },
      {
        key: "showTrumpSpeech",
        label: "Trump speech schedule",
        hint: "Next confirmed official appearance",
      },
    ],
  },
];

export function SettingsButton() {
  const { settings, setSetting } = useSettings();

  return (
    <Sheet>
      <SheetTrigger
        aria-label="Open settings"
        className="inline-flex h-9 w-9 items-center justify-center rounded-md border-2 border-foreground text-foreground transition-colors hover:bg-foreground hover:text-background"
      >
        <SettingsIcon size={16} />
      </SheetTrigger>
      <SheetContent className="overflow-y-auto bg-card">
        <SheetHeader>
          <SheetTitle className="tracking-[0.2em]">SETTINGS</SheetTitle>
          <SheetDescription>Desk preferences are saved on this device.</SheetDescription>
        </SheetHeader>
        <div className="space-y-6 px-4 pb-8">
          {GROUPS.map((group) => (
            <div key={group.title} className="space-y-4">
              <Separator />
              <p className="text-[0.65rem] font-bold tracking-[0.3em] text-muted-foreground">
                {group.title}
              </p>
              {group.rows.map((row) => (
                <div key={row.key} className="flex items-start justify-between gap-4">
                  <div className="space-y-0.5">
                    <Label htmlFor={row.key} className="text-sm font-medium">
                      {row.label}
                    </Label>
                    <p className="text-xs text-muted-foreground">{row.hint}</p>
                  </div>
                  <Switch
                    id={row.key}
                    checked={settings[row.key]}
                    onCheckedChange={(v) => setSetting(row.key, v)}
                  />
                </div>
              ))}
              {group.title === "DATA SYNC" && (
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Refresh rate</Label>
                  <p className="text-xs text-muted-foreground">
                    Quotes and charts follow this pace. Bonds and session ranges stay at a minute or
                    slower. Hidden tabs pause.
                  </p>
                  <div className="flex gap-1">
                    {REFRESH_SPEEDS.map((s) => (
                      <button
                        key={s.ms}
                        type="button"
                        onClick={() => setSetting("refreshMs", s.ms)}
                        aria-pressed={settings.refreshMs === s.ms}
                        className={`flex-1 rounded border px-2 py-1 text-[0.65rem] font-semibold tracking-[0.15em] transition-colors ${
                          settings.refreshMs === s.ms
                            ? "border-foreground bg-foreground text-background"
                            : "border-foreground/40 text-foreground hover:bg-foreground/10"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
