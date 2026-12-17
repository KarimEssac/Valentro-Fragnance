import "server-only";

import {takeRequestSlot} from "@/lib/request-limits";

export function checkoutTurnstileSiteKey() {
  return process.env.TURNSTILE_SITE_KEY?.trim() || null;
}

export async function verifyCheckoutChallenge(token: unknown) {
  const siteKey = checkoutTurnstileSiteKey();
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!siteKey && !secret) return true;
  if (!siteKey || !secret || typeof token !== "string" || !token || token.length > 2048) return false;

  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({secret, response: token}),
      signal: AbortSignal.timeout(5_000)
    });
    const data = await response.json() as {success?: boolean; hostname?: string; action?: string};
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXTAUTH_URL;
    const hostname = new URL(siteUrl ?? "http://localhost:3000").hostname;
    return response.ok && data.success === true && data.hostname === hostname && data.action === "checkout"
      && await takeRequestSlot("checkout-challenge", token, 1, 24 * 60);
  } catch {
    return false;
  }
}
