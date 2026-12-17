import type {
  IChartApiBase,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import type { SessionBand } from "@/lib/chart-sessions";

/** Draws one translucent band per resolved session behind the candles. */
export class SessionShade implements ISeriesPrimitive<Time> {
  private chart: IChartApiBase<Time> | null = null;
  private requestUpdate: (() => void) | null = null;
  private bands: SessionBand[] = [];
  private readonly renderer: IPrimitivePaneRenderer;
  private readonly paneView: IPrimitivePaneView;

  constructor() {
    const self = this;
    this.renderer = {
      draw(target) {
        const chart = self.chart;
        if (!chart || self.bands.length === 0) return;
        const scale = chart.timeScale();
        target.useBitmapCoordinateSpace((scope) => {
          const ctx = scope.context;
          const width = scope.bitmapSize.width;
          const height = scope.bitmapSize.height;
          const ratio = scope.horizontalPixelRatio;
          const cssWidth = width / ratio;
          for (const band of self.bands) {
            const rawStart = scale.timeToCoordinate(band.start as UTCTimestamp);
            const rawEnd = scale.timeToCoordinate(band.end as UTCTimestamp);
            const start = rawStart ?? (rawEnd != null ? 0 : null);
            const end = rawEnd ?? (rawStart != null ? cssWidth : null);
            if (start == null || end == null || end <= start) continue;
            const left = start * ratio;
            const bandWidth = (end - start) * ratio;
            ctx.fillStyle = band.color;
            ctx.fillRect(left, 0, bandWidth, height);
            ctx.fillStyle = "rgba(26, 24, 21, 0.55)";
            ctx.fillRect(left, 0, Math.max(ratio, 1), height);
            if (bandWidth / ratio < 44) continue;
            ctx.font = `${Math.round(10 * scope.verticalPixelRatio)}px "IBM Plex Mono", monospace`;
            ctx.fillText(band.label, left + 5 * ratio, 14 * scope.verticalPixelRatio);
          }
        });
      },
    };
    this.paneView = {
      zOrder: () => "bottom",
      renderer: () => this.renderer,
    };
  }

  attached(param: SeriesAttachedParameter<Time>) {
    this.chart = param.chart;
    this.requestUpdate = param.requestUpdate;
  }

  detached() {
    this.chart = null;
    this.requestUpdate = null;
  }

  paneViews() {
    return [this.paneView];
  }

  setBands(bands: SessionBand[]) {
    this.bands = bands;
    this.requestUpdate?.();
  }
}
