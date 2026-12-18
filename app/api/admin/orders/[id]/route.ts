import {after, NextResponse} from "next/server";
import type {NextRequest} from "next/server";
import {revalidateTag} from "next/cache";
import {OrderStatus, PaymentMethod, Prisma} from "@prisma/client";

import {isAdminRequest} from "@/lib/admin-auth";
import {STOREFRONT_FRAGRANCES_TAG} from "@/lib/cache-tags";
import {sendOrderPlacedEmails, sendOrderShippedEmail} from "@/lib/order-email";
import {OrderRuleError, releaseOrderStock, reserveOrderStock} from "@/lib/order-reservations";
import {prisma} from "@/lib/prisma";

type AdminOrderRouteProps = {params: Promise<{id: string}>};
const validStatuses = new Set<string>(Object.values(OrderStatus));

export async function PATCH(request: NextRequest, {params}: AdminOrderRouteProps) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({message: "Unauthorized"}, {status: 401});
  }
  const {id} = await params;
  const body = await request.json().catch(() => null) as
    | {status?: unknown; action?: unknown; reason?: unknown; stockReturned?: unknown}
    | null;
  const action = typeof body?.action === "string" ? body.action : "status";
  const status = typeof body?.status === "string" ? body.status : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  const deleting = action === "delete";
  const cancelling = action === "status" && status === OrderStatus.CANCELLED;

  if (action === "status" && !validStatuses.has(status)) {
    return NextResponse.json({message: "Invalid order status"}, {status: 400});
  }
  if (!["status", "verifyInstapay", "convertToCash", "delete"].includes(action)) {
    return NextResponse.json({message: "Invalid order action"}, {status: 400});
  }
  if (action === "convertToCash" && (reason.length < 5 || reason.length > 300)) {
    return NextResponse.json({message: "Enter a short reason after contacting the customer"}, {status: 400});
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const previous = await tx.order.findUnique({where: {id}, include: {items: true}});
      if (!previous) {
        if (deleting) return {order: null, changedStock: false, confirmedCashRequest: false, previousStatus: null};
        throw new OrderRuleError("Order not found");
      }

      const wasCancelled = previous.status === OrderStatus.CANCELLED;
      if (wasCancelled && !deleting && !cancelling) {
        throw new OrderRuleError("Cancelled orders cannot be changed");
      }

      let changedStock = false;
      let confirmedCashRequest = false;
      const clearedHold = {inventoryReserved: false, reservationExpiresAt: null, instapayClaimTokenHash: null};
      if (deleting || cancelling) {
        if (!wasCancelled && previous.inventoryReserved) {
          const shipped = previous.status === OrderStatus.SHIPPED || previous.status === OrderStatus.DELIVERED;
          if (shipped && body?.stockReturned !== true) {
            throw new OrderRuleError("Confirm the items are back in stock before cancelling or deleting this order");
          }
          await releaseOrderStock(tx, previous);
          changedStock = true;
        }
        if (deleting) {
          await tx.order.delete({where: {id}});
          return {order: null, changedStock, confirmedCashRequest: false, previousStatus: previous.status};
        }
        if (!wasCancelled) {
          await tx.order.update({where: {id}, data: {...clearedHold, status: OrderStatus.CANCELLED}});
        }
      } else if (action === "verifyInstapay") {
        if (previous.paymentMethod !== PaymentMethod.INSTAPAY) throw new OrderRuleError("This is not an InstaPay order");
        if (!previous.instapayVerifiedAt) {
          const now = new Date();
          if (previous.reservationExpiresAt && previous.reservationExpiresAt <= now) {
            throw new OrderRuleError("The stock hold expired. Reconcile the transfer before promising availability.");
          }
          await tx.order.update({where: {id}, data: {
            instapayVerifiedAt: now,
            reservationExpiresAt: null,
            status: OrderStatus.CONFIRMED
          }});
        }
      } else if (action === "convertToCash") {
        if (previous.paymentMethod !== PaymentMethod.INSTAPAY || previous.instapayVerifiedAt) {
          throw new OrderRuleError("Only unverified InstaPay orders can be converted");
        }
        if (previous.status === OrderStatus.SHIPPED || previous.status === OrderStatus.DELIVERED) {
          throw new OrderRuleError("Shipped orders cannot be converted");
        }
        if (previous.reservationExpiresAt && previous.reservationExpiresAt <= new Date()) {
          throw new OrderRuleError("This reservation has expired. Ask the customer to place a new order.");
        }
        await tx.order.update({where: {id}, data: {
          reservationExpiresAt: null,
          instapayClaimTokenHash: null,
          paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
          status: OrderStatus.PENDING,
          paymentMethodChangedAt: new Date(),
          paymentMethodChangeReason: reason
        }});
      } else {
        if (previous.paymentMethod === PaymentMethod.INSTAPAY && !previous.instapayVerifiedAt && status !== OrderStatus.PENDING) {
          throw new OrderRuleError("Verify the InstaPay transfer before progressing this order");
        }
        if (!previous.inventoryReserved && status !== OrderStatus.PENDING) {
          if (status !== OrderStatus.CONFIRMED) throw new OrderRuleError("Confirm this order before preparing or shipping it.");
          await reserveOrderStock(tx, previous.items);
          if (previous.couponId) {
            const coupon = await tx.coupon.findUnique({where: {id: previous.couponId}, select: {maxUses: true}});
            if (!coupon) throw new OrderRuleError("The order coupon is no longer available.");
            const claimed = await tx.coupon.updateMany({
              where: {id: previous.couponId, ...(coupon.maxUses === null ? {} : {usedCount: {lt: coupon.maxUses}})},
              data: {usedCount: {increment: 1}}
            });
            if (!claimed.count) throw new OrderRuleError("The order coupon has reached its usage limit.");
          }
          changedStock = true;
        }
        confirmedCashRequest = previous.status === OrderStatus.PENDING &&
          previous.paymentMethod === PaymentMethod.CASH_ON_DELIVERY &&
          status === OrderStatus.CONFIRMED && (changedStock || previous.checkoutKey !== null);
        await tx.order.update({
          where: {id},
          data: {status: status as OrderStatus, ...(changedStock ? {inventoryReserved: true} : {})}
        });
      }

      const order = await tx.order.findUniqueOrThrow({
        where: {id},
        select: {
          id: true, status: true, paymentMethod: true, instapayClaimedAt: true, instapayVerifiedAt: true,
          reservationExpiresAt: true,
          paymentMethodChangedAt: true, paymentMethodChangeReason: true
        }
      });
      return {order, changedStock, confirmedCashRequest, previousStatus: previous.status};
    }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});

    if (result.changedStock) revalidateTag(STOREFRONT_FRAGRANCES_TAG, {expire: 0});

    const {order} = result;
    if (!order) return NextResponse.json({message: "Order deleted"});
    if (result.confirmedCashRequest) {
      after(async () => {
        try { await sendOrderPlacedEmails(order.id, null, {customer: true, admin: false}); }
        catch { console.error("Confirmed order email failed", {orderId: order.id}); }
      });
    }
    if (order.status === OrderStatus.SHIPPED && result.previousStatus !== OrderStatus.SHIPPED) {
      after(async () => {
        try { await sendOrderShippedEmail(order.id); }
        catch { console.error("Shipping email failed", {orderId: order.id}); }
      });
    }
    return NextResponse.json({message: "Order updated", order});
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({message: "The order or inventory changed during this update. Please try again."}, {status: 409});
    }
    return NextResponse.json({
      message: error instanceof OrderRuleError ? error.message : "Unable to update this order. Check its status and try again."
    }, {status: 409});
  }
}
