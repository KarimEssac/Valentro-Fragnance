import {NextResponse} from "next/server";

import type {NextRequest} from "next/server";
import {createCsrfToken, csrfCookieName, validateCsrfToken} from "@/lib/csrf";
import {checkoutTurnstileSiteKey} from "@/lib/turnstile";

export async function GET(request: NextRequest) {
  const existingCookie = request.cookies.get(csrfCookieName)?.value;
  const existingToken = existingCookie?.split(".")[0];
  const turnstileSiteKey = checkoutTurnstileSiteKey();
  const headers = {"Cache-Control": "no-store"};
  if (existingToken && validateCsrfToken(existingToken, existingCookie)) {
    return NextResponse.json({token: existingToken, turnstileSiteKey}, {headers});
  }
  const {token, cookieValue} = createCsrfToken();
  const response = NextResponse.json({token, turnstileSiteKey}, {headers});

  response.cookies.set(csrfCookieName, cookieValue, {
    httpOnly: true,
    maxAge: 60 * 60,
    path: "/",
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production"
  });

  return response;
}
