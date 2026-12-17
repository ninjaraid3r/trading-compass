import { Button } from "@/components/ui/button";
import { TIMEFRAMES } from "@/lib/chart-timeframes";

export function TimeframeControls({ symbol, value, onChange }: {
  symbol: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div role="group" aria-label={`${symbol} timeframe`} className="mb-3 flex flex-wrap gap-1">
      {TIMEFRAMES.map((frame) => (
        <Button key={frame.sec} type="button" size="sm"
          variant={value === frame.sec ? "default" : "outline"}
          aria-pressed={value === frame.sec} onClick={() => onChange(frame.sec)}
          className="h-8 px-3 text-xs">
          {frame.label}
        </Button>
      ))}
    </div>
  );
}