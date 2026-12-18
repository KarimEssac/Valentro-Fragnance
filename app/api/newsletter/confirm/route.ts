import {NextResponse} from "next/server";

import {prisma} from "@/lib/prisma";
import {privateKey, requestIp, takeRequestSlot} from "@/lib/request-limits";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as {token?: unknown} | null;
  const token = body?.token;
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    return NextResponse.json({code: "invalid_link"}, {status: 400});
  }

  if (!(await takeRequestSlot("newsletter-confirmation", requestIp(request.headers), 40, 10))) {
    return NextResponse.json({code: "rate_limited"}, {status: 429});
  }

  const tokenHash = privateKey("newsletter:" + token);
  const confirmed = await prisma.$transaction(async (tx) => {
    const link = await tx.newsletterConfirmation.findUnique({
      where: {tokenHash},
      select: {email: true}
    });
    if (!link) return false;

    const consumed = await tx.newsletterConfirmation.deleteMany({
      where: {tokenHash, expiresAt: {gt: new Date()}}
    });
    if (consumed.count === 0) return false;

    await tx.newsletterSubscriber.upsert({
      where: {email: link.email},
      update: {},
      create: {email: link.email}
    });
    return true;
  });

  if (!confirmed) return NextResponse.json({code: "invalid_link"}, {status: 400});
  return NextResponse.json({confirmed: true});
}
