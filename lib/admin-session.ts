import "server-only";

import {cookies} from "next/headers";
import {decode} from "next-auth/jwt";

import {prisma} from "@/lib/prisma";

type SessionIdentity = {
  id: string;
  role: string;
};

export async function getSessionIdentity(): Promise<SessionIdentity | null> {
  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret) return null;

  const cookieStore = await cookies();
  const token =
    cookieStore.get("__Secure-next-auth.session-token")?.value ??
    cookieStore.get("next-auth.session-token")?.value;

  if (!token) return null;

  try {
    const payload = await decode({token, secret});
    if (payload?.role !== "ADMIN" || typeof payload.id !== "string") return null;
    return await prisma.user.findFirst({
      where: {id: payload.id, role: "ADMIN", deletedAt: null},
      select: {id: true, role: true}
    });
  } catch {
    return null;
  }
}
