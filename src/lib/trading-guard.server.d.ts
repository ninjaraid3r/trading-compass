export function signedInTrader(): Promise<
  { ok: true; sub: string } | { ok: false; error: string }
>;
