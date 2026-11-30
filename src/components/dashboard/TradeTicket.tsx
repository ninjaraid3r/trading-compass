import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  cancelOrder,
  getTradingDesk,
  listOptionContracts,
  placeOrder,
  type OptionContractChoice,
} from "@/lib/alpaca-trading.functions";
import type { OrderDraft } from "@/lib/alpaca-trading";

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function TradeTicket() {
  const queryClient = useQueryClient();
  const fetchDesk = useServerFn(getTradingDesk);
  const fetchContracts = useServerFn(listOptionContracts);
  const submitOrder = useServerFn(placeOrder);
  const removeOrder = useServerFn(cancelOrder);
  const desk = useQuery({
    queryKey: ["trading-desk"],
    queryFn: () => fetchDesk(),
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const [asset, setAsset] = useState<"stock" | "option">("stock");
  const [underlying, setUnderlying] = useState<"SPY" | "QQQ">("SPY");
  const [contract, setContract] = useState("");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [type, setType] = useState<"market" | "limit">("limit");
  const [qty, setQty] = useState("1");
  const [tif, setTif] = useState<"day" | "gtc">("day");
  const [limitPrice, setLimitPrice] = useState("");
  const [passcode, setPasscode] = useState("");
  const [livePhrase, setLivePhrase] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const contracts = useQuery({
    queryKey: ["option-contracts", underlying],
    queryFn: () => fetchContracts({ data: { underlying } }),
    enabled: asset === "option" && Boolean(desk.data?.keysConfigured),
    staleTime: 60_000,
  });
  const mode = desk.data?.mode ?? "paper";
  const draft = (): OrderDraft => ({
    asset,
    symbol: asset === "stock" ? underlying : contract,
    side,
    type,
    qty: Number(qty),
    timeInForce: asset === "option" ? "day" : tif,
    limitPrice: type === "limit" ? Number(limitPrice) : null,
  });
  const summary = draft();
  const chosen = (contracts.data?.contracts ?? []).find((item) => item.symbol === contract);

  async function send() {
    setMessage(null);
    const result = await submitOrder({ data: { passcode, draft: draft() } });
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    setConfirming(false);
    setLivePhrase("");
    setMessage(`Order accepted${result.order ? ` · ${result.order.id}` : ""}.`);
    await queryClient.invalidateQueries({ queryKey: ["trading-desk"] });
  }

  async function cancel(orderId: string) {
    const typed = window.prompt("Trading passcode to cancel this order");
    if (!typed) return;
    const result = await removeOrder({ data: { passcode: typed, orderId } });
    setMessage(result.ok ? "Cancel requested." : result.error);
    if (result.ok) await queryClient.invalidateQueries({ queryKey: ["trading-desk"] });
  }

  return (
    <section className="rounded-lg border border-foreground/25 bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs tracking-[0.3em] text-muted-foreground">ALPACA ORDER TICKET</h2>
        <span
          className={`rounded border px-2 py-1 text-[0.65rem] font-bold tracking-[0.16em] ${
            mode === "live"
              ? "border-[var(--tag-high)] text-[var(--tag-high)]"
              : "border-[var(--session-nyam)] text-[var(--session-nyam)]"
          }`}
        >
          {mode === "live" ? "LIVE" : "PAPER"}
        </span>
      </div>
      <p className="mb-4 text-xs text-muted-foreground">
        SPX and NDX index options are not tradable on Alpaca. This ticket sends single-leg SPY and
        QQQ stock or option orders only.
        {mode === "live"
          ? " Live mode uses the live trading API."
          : " Orders go to the paper trading API unless ALPACA_TRADING_MODE=live."}
      </p>
      {desk.data?.error && <p className="mb-3 text-sm">{desk.data.error}</p>}
      {desk.data?.account && (
        <div className="mb-4 grid grid-cols-3 gap-3 text-sm">
          <p>
            <span className="block text-[0.6rem] tracking-[0.16em] text-muted-foreground">
              EQUITY
            </span>
            <span className="num">
              {desk.data.account.equity == null ? "—" : money.format(desk.data.account.equity)}
            </span>
          </p>
          <p>
            <span className="block text-[0.6rem] tracking-[0.16em] text-muted-foreground">
              BUYING POWER
            </span>
            <span className="num">
              {desk.data.account.buyingPower == null
                ? "—"
                : money.format(desk.data.account.buyingPower)}
            </span>
          </p>
          <p>
            <span className="block text-[0.6rem] tracking-[0.16em] text-muted-foreground">
              OPTIONS LEVEL
            </span>
            <span className="num">{desk.data.account.optionsLevel ?? "—"}</span>
          </p>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-xs">
          Asset
          <select
            value={asset}
            onChange={(event) => setAsset(event.target.value as "stock" | "option")}
            className="mt-1 w-full rounded border border-foreground/40 bg-background px-2 py-1"
          >
            <option value="stock">Stock / ETF</option>
            <option value="option">Single-leg option</option>
          </select>
        </label>
        <label className="text-xs">
          Symbol
          <select
            value={underlying}
            onChange={(event) => {
              setUnderlying(event.target.value as "SPY" | "QQQ");
              setContract("");
            }}
            className="mt-1 w-full rounded border border-foreground/40 bg-background px-2 py-1"
          >
            <option value="SPY">SPY</option>
            <option value="QQQ">QQQ</option>
          </select>
        </label>
        {asset === "option" && (
          <label className="text-xs md:col-span-2">
            Contract
            <select
              value={contract}
              onChange={(event) => setContract(event.target.value)}
              className="mt-1 w-full rounded border border-foreground/40 bg-background px-2 py-1"
            >
              <option value="">Select a contract</option>
              {(contracts.data?.contracts ?? []).map((item: OptionContractChoice) => (
                <option key={item.symbol} value={item.symbol}>
                  {item.expiration} {item.type} {item.strike} · {item.symbol}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="text-xs">
          Side
          <select
            value={side}
            onChange={(event) => setSide(event.target.value as "buy" | "sell")}
            className="mt-1 w-full rounded border border-foreground/40 bg-background px-2 py-1"
          >
            <option value="buy">Buy</option>
            <option value="sell">Sell</option>
          </select>
        </label>
        <label className="text-xs">
          Type
          <select
            value={type}
            onChange={(event) => setType(event.target.value as "market" | "limit")}
            className="mt-1 w-full rounded border border-foreground/40 bg-background px-2 py-1"
          >
            <option value="market">Market</option>
            <option value="limit">Limit</option>
          </select>
        </label>
        <label className="text-xs">
          Quantity
          <input
            value={qty}
            onChange={(event) => setQty(event.target.value)}
            inputMode="numeric"
            className="num mt-1 w-full rounded border border-foreground/40 bg-background px-2 py-1"
          />
        </label>
        <label className="text-xs">
          Time in force
          <select
            value={asset === "option" ? "day" : tif}
            onChange={(event) => setTif(event.target.value as "day" | "gtc")}
            disabled={asset === "option"}
            className="mt-1 w-full rounded border border-foreground/40 bg-background px-2 py-1"
          >
            <option value="day">Day</option>
            <option value="gtc">GTC</option>
          </select>
        </label>
        {type === "limit" && (
          <label className="text-xs">
            Limit price
            <input
              value={limitPrice}
              onChange={(event) => setLimitPrice(event.target.value)}
              inputMode="decimal"
              className="num mt-1 w-full rounded border border-foreground/40 bg-background px-2 py-1"
            />
          </label>
        )}
      </div>
      <Button
        type="button"
        className="mt-4"
        onClick={() => {
          setMessage(null);
          setConfirming(true);
        }}
      >
        Review order
      </Button>
      {message && <p className="mt-3 text-sm">{message}</p>}
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-[0.65rem] tracking-[0.16em] text-muted-foreground">POSITIONS</p>
          {(desk.data?.positions ?? []).length === 0 && (
            <p className="text-xs text-muted-foreground">No open positions.</p>
          )}
          {(desk.data?.positions ?? []).map((position) => (
            <p key={position.symbol} className="num border-b border-foreground/10 py-1 text-xs">
              {position.symbol} {position.side} {position.qty}
            </p>
          ))}
        </div>
        <div>
          <p className="mb-2 text-[0.65rem] tracking-[0.16em] text-muted-foreground">OPEN ORDERS</p>
          {(desk.data?.openOrders ?? []).length === 0 && (
            <p className="text-xs text-muted-foreground">No open orders.</p>
          )}
          {(desk.data?.openOrders ?? []).map((order) => (
            <div
              key={order.id}
              className="flex items-center justify-between gap-2 border-b border-foreground/10 py-1 text-xs"
            >
              <span className="num">
                {order.side} {order.qty} {order.symbol} {order.type}
              </span>
              <button
                type="button"
                className="tracking-[0.12em]"
                onClick={() => void cancel(order.id)}
              >
                CANCEL
              </button>
            </div>
          ))}
          <p className="mb-1 mt-3 text-[0.65rem] tracking-[0.16em] text-muted-foreground">
            RECENT FILLS
          </p>
          {(desk.data?.history ?? []).slice(0, 8).map((order) => (
            <p key={order.id} className="num text-xs text-muted-foreground">
              {order.status} {order.side} {order.qty} {order.symbol}
            </p>
          ))}
        </div>
      </div>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="bg-card">
          <DialogHeader>
            <DialogTitle className="tracking-[0.14em]">
              CONFIRM {mode.toUpperCase()} ORDER
            </DialogTitle>
            <DialogDescription>
              {summary.side.toUpperCase()} {summary.qty} {summary.symbol || "—"} {summary.type}
              {summary.type === "limit" ? ` @ ${summary.limitPrice ?? "—"}` : ""} ·{" "}
              {summary.timeInForce.toUpperCase()} · {mode.toUpperCase()}
              {chosen ? ` · ${chosen.expiration} ${chosen.type} ${chosen.strike}` : ""}
            </DialogDescription>
          </DialogHeader>
          <label className="block text-xs">
            Trading passcode
            <input
              type="password"
              value={passcode}
              onChange={(event) => setPasscode(event.target.value)}
              autoComplete="off"
              className="mt-1 w-full rounded border border-foreground/40 bg-background px-2 py-1"
            />
          </label>
          {mode === "live" && (
            <label className="mt-3 block text-xs">
              Type LIVE to submit to the live account
              <input
                value={livePhrase}
                onChange={(event) => setLivePhrase(event.target.value)}
                className="mt-1 w-full rounded border border-foreground/40 bg-background px-2 py-1"
              />
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)}>
              Back
            </Button>
            <Button
              type="button"
              disabled={mode === "live" && livePhrase.trim() !== "LIVE"}
              onClick={() => void send()}
            >
              Submit {mode} order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
