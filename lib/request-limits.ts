import "server-only";

import {createHmac} from "node:crypto";
import {isIP} from "node:net";

import {prisma} from "@/lib/prisma";

export function requestIp(headers: Headers) {
  const forwarded = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return forwarded && isIP(forwarded) ? forwarded : "unknown";
}

export function privateKey(value: string) {
  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret && process.env.NODE_ENV === "production") throw new Error("Session secret is required");
  return createHmac("sha256", secret ?? "valentro-development-secret").update(value).digest("hex");
}

export async function takeRequestSlot(scope: string, identifier: string, maximum: number, minutes: number) {
  const windowMs = minutes * 60_000;
  const windowStart = Math.floor(Date.now() / windowMs) * windowMs;
  const key = privateKey(JSON.stringify([scope, identifier, windowStart]));
  const expiresAt = new Date(windowStart + windowMs);
  const [slot] = await prisma.$queryRaw<{count: number}[]>`
    INSERT INTO "RequestLimit" ("key", "count", "expiresAt") VALUES (${key}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE SET "count" = "RequestLimit"."count" + 1
    WHERE "RequestLimit"."count" < ${maximum}
    RETURNING "count"
  `;
  return Boolean(slot);
}
