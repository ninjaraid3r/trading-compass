import { createFileRoute } from "@tanstack/react-router";
import { FuturesBoard } from "@/components/futures/FuturesBoard";

export const Route = createFileRoute("/futures")({
  head: () => ({
    meta: [
      { title: "Futures · ES NQ YM RTY" },
      {
        name: "description",
        content:
          "Delayed 2x2 candlestick grid for the named ES, NQ, YM, and RTY front-month contracts.",
      },
    ],
  }),
  component: FuturesBoard,
});
