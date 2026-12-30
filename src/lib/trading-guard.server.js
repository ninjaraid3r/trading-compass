import { getRequest } from "@tanstack/react-start/server";
import { requireIdentity } from "../../cursor/identity";

/** Order and account calls stay with the signed-in person who opened the app. */
export async function signedInTrader() {
  const request = getRequest();
  if (!request) return { ok: false, error: "Sign in to use the trading ticket." };
  try {
    const identity = await requireIdentity(request, { onFailure: "throw" });
    if (identity.kind !== "person") {
      return { ok: false, error: "Only a signed-in person can use the trading ticket." };
    }
    return { ok: true, sub: identity.sub };
  } catch {
    return { ok: false, error: "Sign in to use the trading ticket." };
  }
}
