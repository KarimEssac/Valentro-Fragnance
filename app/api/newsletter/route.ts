import {randomBytes} from "node:crypto";
import {NextResponse} from "next/server";

import {newsletterConfirmationDurationMs, validateNewsletterEmail} from "@/lib/newsletter-subscription";
import {prisma} from "@/lib/prisma";
import {privateKey, requestIp, takeRequestSlot} from "@/lib/request-limits";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as {email?: unknown; locale?: unknown} | null;
    const validation = validateNewsletterEmail(body?.email);

    if ("error" in validation) {
      return NextResponse.json({code: validation.error}, {status: 400});
    }
    if (!(await takeRequestSlot("newsletter", requestIp(request.headers), 12, 60))) {
      return NextResponse.json({code: "rate_limited"}, {status: 429});
    }

    const {email, mailbox} = validation;
    const accepted = {message: "Check your inbox for a confirmation link."};
    const existing = await prisma.newsletterSubscriber.findUnique({where: {email}, select: {id: true}});
    if (existing || !(await takeRequestSlot("newsletter-address", mailbox, 2, 60))) {
      return NextResponse.json(accepted, {status: 202});
    }

    const sender = process.env.NEWSLETTER_FROM_EMAIL;
    const apiKey = process.env.RESEND_API_KEY;
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXTAUTH_URL;
    if (!sender || !apiKey || !siteUrl) {
      return NextResponse.json({code: "unavailable"}, {status: 503});
    }

    const arabic = body?.locale === "ar";
    const link = new URL(arabic ? "/ar/newsletter/confirm" : "/en/newsletter/confirm", siteUrl);
    const token = randomBytes(32).toString("hex");
    const tokenHash = privateKey("newsletter:" + token);
    link.hash = "subscribe=" + token;

    await prisma.newsletterConfirmation.create({
      data: {email, tokenHash, expiresAt: new Date(Date.now() + newsletterConfirmationDurationMs)}
    });

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {Authorization: "Bearer " + apiKey, "Content-Type": "application/json"},
      body: JSON.stringify({
        from: sender,
        to: [email],
        subject: arabic ? "أكّد اشتراكك في نشرة فالنترو" : "Confirm your Valentro newsletter subscription",
        text: arabic
          ? "أكّد اشتراكك في نشرة فالنترو عبر هذا الرابط:\n" + link.href + "\n\nتنتهي صلاحية الرابط خلال 24 ساعة. يمكنك تجاهل هذه الرسالة إذا لم تطلب الاشتراك."
          : "Confirm your Valentro newsletter subscription using this link:\n" + link.href + "\n\nThe link expires in 24 hours. If you didn't request it, you can ignore this email."
      }),
      signal: AbortSignal.timeout(8_000)
    }).catch(() => null);
    if (!response?.ok) {
      if (response && response.status < 500) {
        await prisma.newsletterConfirmation.deleteMany({where: {tokenHash}});
      }
      return NextResponse.json({code: "unavailable"}, {status: 503});
    }

    return NextResponse.json(accepted, {status: 202});
  } catch {
    return NextResponse.json({code: "unavailable"}, {status: 503});
  }
}
