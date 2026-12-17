import {Prisma} from "@prisma/client";
import {revalidateTag} from "next/cache";
import {NextResponse, type NextRequest} from "next/server";

import {isAdminRequest} from "@/lib/admin-auth";
import {isReservedAdminEmail} from "@/lib/auth";
import {STOREFRONT_FRAGRANCES_TAG, STOREFRONT_TESTIMONIALS_TAG} from "@/lib/cache-tags";
import {csrfCookieName, validateCsrfToken} from "@/lib/csrf";
import {guestOrderOwnerId} from "@/lib/order-reservations";
import {prisma} from "@/lib/prisma";

export async function DELETE(request: NextRequest, {params}: {params: Promise<{id: string}>}) {
  if (!(await isAdminRequest(request))) return NextResponse.json({message: "Unauthorized"}, {status: 401});
  if (!validateCsrfToken(request.headers.get("x-csrf-token"), request.cookies.get(csrfCookieName)?.value)) {
    return NextResponse.json({message: "Refresh the page and try again."}, {status: 403});
  }

  const {id} = await params;
  try {
    const removed = await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: {id},
        select: {email: true, role: true, deletedAt: true}
      });
      if (!user || user.deletedAt) return true;
      if (id === guestOrderOwnerId || user.role !== "CUSTOMER" || isReservedAdminEmail(user.email.toLowerCase())) return false;

      await tx.customerSignInToken.deleteMany({where: {email: user.email}});
      await tx.address.deleteMany({where: {userId: id}});
      await tx.review.deleteMany({where: {userId: id}});
      await tx.restockRequest.updateMany({where: {userId: id}, data: {userId: null}});

      const orders = await tx.order.findMany({
        where: {userId: id},
        select: {id: true, addressSnapshot: true}
      });
      for (const order of orders) {
        const address = order.addressSnapshot;
        const snapshot = address && typeof address === "object" && !Array.isArray(address) ? address : {};
        if (typeof snapshot.email !== "string" || !snapshot.email) {
          await tx.order.update({where: {id: order.id}, data: {addressSnapshot: {...snapshot, email: user.email}}});
        }
      }

      if (!orders.length) {
        await tx.user.delete({where: {id}});
        return true;
      }
      await tx.user.update({
        where: {id},
        data: {
          deletedAt: new Date(), email: "deleted-" + id + "@accounts.invalid",
          passwordHash: "", name: null, phone: null, appliedCoupons: {set: []}
        }
      });
      return true;
    }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});

    if (!removed) return NextResponse.json({message: "This account is protected."}, {status: 403});
    revalidateTag(STOREFRONT_FRAGRANCES_TAG, {expire: 0});
    revalidateTag(STOREFRONT_TESTIMONIALS_TAG, {expire: 0});
    console.info("Customer account removed by an administrator", {accountId: id});
    return NextResponse.json({message: "Account deleted. Order records were retained."});
  } catch {
    return NextResponse.json({message: "Unable to delete this account. Refresh the page and try again."}, {status: 409});
  }
}
