import "server-only";

import {getToken} from "next-auth/jwt";
import type {NextRequest} from "next/server";

import {prisma} from "@/lib/prisma";

export async function isAdminRequest(request: NextRequest) {
  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET
  });

  if (token?.role !== "ADMIN" || !token.id) return false;
  return Boolean(await prisma.user.findFirst({
    where: {id: token.id, role: "ADMIN", deletedAt: null},
    select: {id: true}
  }));
}

