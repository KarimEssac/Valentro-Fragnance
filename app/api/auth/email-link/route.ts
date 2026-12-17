import {randomBytes} from "node:crypto";
import {NextResponse} from "next/server";

import {isReservedAdminEmail} from "@/lib/auth";
import {normalizeEmail} from "@/lib/email-address";
import {prisma} from "@/lib/prisma";
import {privateKey, requestIp, takeRequestSlot} from "@/lib/request-limits";

export async function POST(request: Request) {
  const payload = await request.json().catch(() => null) as {email?: unknown; locale?: unknown; callbackUrl?: unknown} | null;
  const email = normalizeEmail(payload?.email);
  if (!email) return NextResponse.json({message: "Enter a valid email address."}, {status: 400});
  if (!(await takeRequestSlot("email-link-ip", requestIp(request.headers), 25, 15))) {
    return NextResponse.json({message: "Too many attempts. Please try again shortly."}, {status: 429});
  }

  const success = {message: "Check your inbox for a sign-in link."};
  if (!(await takeRequestSlot("email-link-address", email, 3, 15))) return NextResponse.json(success);

  const admin = await prisma.user.findFirst({where: {email, role: "ADMIN"}, select: {id: true}});
  if (admin || isReservedAdminEmail(email)) return NextResponse.json(success);

  const sender = process.env.AUTH_FROM_EMAIL ?? process.env.NEWSLETTER_FROM_EMAIL;
  const apiKey = process.env.RESEND_API_KEY;
  const siteUrl = process.env.NEXTAUTH_URL ?? process.env.NEXT_PUBLIC_SITE_URL;
  if (!sender || !apiKey || !siteUrl) {
    return NextResponse.json({message: "Email sign-in is temporarily unavailable."}, {status: 503});
  }

  const token = randomBytes(32).toString("hex");
  const tokenHash = privateKey(`customer-sign-in:${token}`);
  const locale = payload?.locale === "ar" ? "ar" : "en";
  const link = new URL(`/${locale}/login`, siteUrl);
  if (typeof payload?.callbackUrl === "string" && /^\/(?:en|ar)\/(?:account|checkout|orders\/[a-z0-9]{12,40})$/i.test(payload.callbackUrl)) {
    link.searchParams.set("callbackUrl", payload.callbackUrl);
  }
  link.hash = `sign-in=${token}`;
  await prisma.customerSignInToken.create({
    data: {email, tokenHash, expiresAt: new Date(Date.now() + 15 * 60_000)}
  });

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json"},
    body: JSON.stringify({
      from: sender,
      to: [email],
      subject: "Your Valentro sign-in link",
      text: `Sign in to Valentro using this link: ${link.toString()}\n\nThis link expires in 15 minutes. If you didn't request it, you can ignore this email.`
    }),
    signal: AbortSignal.timeout(8_000)
  }).catch(() => null);
  if (!response?.ok) {
    await prisma.customerSignInToken.deleteMany({where: {tokenHash}});
    return NextResponse.json({message: "Email sign-in is temporarily unavailable."}, {status: 503});
  }
  return NextResponse.json(success);
}
