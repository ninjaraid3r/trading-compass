import holdings from "./index-holdings.json";

export type Holding = { symbol: string; name: string; weight: number };

export type IndexBaskets = {
  asOf: string;
  source: string;
  es: Holding[];
  nq: Holding[];
};

function equityRows(rows: Holding[]): Holding[] {
  return rows.filter((row) => row.weight > 0 && /^[A-Z]{1,5}(-[A-Z])?$/.test(row.symbol));
}

const RAW = holdings as IndexBaskets;

export const INDEX_BASKETS: IndexBaskets = {
  ...RAW,
  es: equityRows(RAW.es),
  nq: equityRows(RAW.nq),
};

export function basketSplit(es: Holding[], nq: Holding[]) {
  const esSet = new Set(es.map((row) => row.symbol));
  const nqSet = new Set(nq.map((row) => row.symbol));
  return {
    shared: es.filter((row) => nqSet.has(row.symbol)).map((row) => row.symbol),
    esOnly: es.filter((row) => !nqSet.has(row.symbol)).map((row) => row.symbol),
    nqOnly: nq.filter((row) => !esSet.has(row.symbol)).map((row) => row.symbol),
  };
}

export function toneOf(changePct: number | null): "up" | "down" | "flat" {
  if (changePct == null || Math.abs(changePct) < 0.05) return "flat";
  return changePct > 0 ? "up" : "down";
}
