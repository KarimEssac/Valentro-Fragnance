import {compare} from "bcryptjs";
import type {NextAuthOptions} from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

import {normalizeEmail} from "@/lib/email-address";
import {prisma} from "@/lib/prisma";
import {privateKey, requestIp, takeRequestSlot} from "@/lib/request-limits";

export function isReservedAdminEmail(email: string) {
  return [process.env.ADMIN_EMAIL, process.env.NEXT_PUBLIC_ADMIN_EMAIL]
    .some((value) => value?.trim().toLowerCase() === email);
}

const identitySelect = {id: true, email: true, name: true, role: true} as const;

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: {label: "Email", type: "email"},
        password: {label: "Password", type: "password"},
        token: {label: "Sign-in token", type: "text"}
      },
      async authorize(credentials, request) {
        try {
          const headers = new Headers(request.headers);
          const ip = requestIp(headers);
          const token = credentials?.token;
          if (typeof token === "string" && /^[a-f0-9]{64}$/.test(token)) {
            if (!(await takeRequestSlot("sign-in-link", ip, 40, 15))) return null;
            const tokenHash = privateKey(`customer-sign-in:${token}`);
            return await prisma.$transaction(async (tx) => {
              const link = await tx.customerSignInToken.findUnique({where: {tokenHash}});
              if (!link || link.expiresAt <= new Date() || isReservedAdminEmail(link.email)) return null;
              const consumed = await tx.customerSignInToken.deleteMany({
                where: {tokenHash, expiresAt: {gt: new Date()}}
              });
              if (!consumed.count) return null;

              const user = await tx.user.upsert({
                where: {email: link.email},
                update: {},
                create: {email: link.email, passwordHash: ""},
                select: {...identitySelect, deletedAt: true}
              });
              return user.role === "CUSTOMER" && !user.deletedAt ? user : null;
            });
          }

          const email = normalizeEmail(credentials?.email);
          const password = credentials?.password;
          if (!email || !password || password.length > 80) return null;
          if (!(await takeRequestSlot("staff-sign-in", ip, 12, 15))) return null;

          const admin = await prisma.user.findUnique({
            where: {email},
            select: {...identitySelect, passwordHash: true, deletedAt: true}
          });
          if (admin?.role !== "ADMIN" || admin.deletedAt || !(await compare(password, admin.passwordHash))) return null;

          const {id, name, role} = admin;
          return {id, email, name, role};
        } catch {
          console.error("Sign-in authorization failed");
          return null;
        }
      }
    })
  ],
  pages: {signIn: "/login"},
  session: {strategy: "jwt", maxAge: 60 * 60 * 24 * 30},
  callbacks: {
    async jwt({token, user}) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.verifiedIdentity = true;
      }
      return token;
    },
    async session({session, token}) {
      if (!session.user || !token.id || (!token.verifiedIdentity && token.role !== "ADMIN")) {
        return {expires: session.expires};
      }
      const user = await prisma.user.findFirst({
        where: {id: token.id, deletedAt: null, role: token.role},
        select: identitySelect
      });
      return user ? {...session, user} : {expires: session.expires};
    }
  }
};
