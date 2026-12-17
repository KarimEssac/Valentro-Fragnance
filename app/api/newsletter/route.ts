import {NextResponse} from "next/server";

import {normalizeEmail} from "@/lib/email-address";
import {prisma} from "@/lib/prisma";
import {requestIp, takeRequestSlot} from "@/lib/request-limits";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as {email?: unknown} | null;
    const email = normalizeEmail(body?.email);

    if (!email) {
      return NextResponse.json({message: "Enter a valid email address"}, {status: 400});
    }
    if (!(await takeRequestSlot("newsletter", requestIp(request.headers), 12, 60))) {
      return NextResponse.json({message: "Too many requests. Please try again later."}, {status: 429});
    }

    await prisma.newsletterSubscriber.upsert({
      where: {email},
      update: {},
      create: {email}
    });

    return NextResponse.json({message: "Subscribed"}, {status: 201});
  } catch {
    return NextResponse.json({message: "Unable to subscribe"}, {status: 500});
  }
}
