import {NextResponse} from "next/server";

import {validateNewsletterEmail} from "@/lib/newsletter-subscription";
import {prisma} from "@/lib/prisma";
import {requestIp, takeRequestSlot} from "@/lib/request-limits";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as {email?: unknown} | null;
    const validation = validateNewsletterEmail(body?.email);

    if ("error" in validation) {
      return NextResponse.json({code: validation.error}, {status: 400});
    }
    if (!(await takeRequestSlot("newsletter", requestIp(request.headers), 12, 60)) ||
        !(await takeRequestSlot("newsletter-address", validation.mailbox, 2, 60))) {
      return NextResponse.json({code: "rate_limited"}, {status: 429});
    }

    const {email} = validation;
    await prisma.newsletterSubscriber.upsert({
      where: {email},
      update: {},
      create: {email}
    });
    return NextResponse.json({message: "Subscribed"}, {status: 201});
  } catch {
    return NextResponse.json({code: "unavailable"}, {status: 503});
  }
}
