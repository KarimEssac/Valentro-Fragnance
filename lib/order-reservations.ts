import {Prisma} from "@prisma/client";

import {prisma} from "@/lib/prisma";

export const guestOrderOwnerId = "guest-order-owner";
export const transferWindowMs = 20 * 60_000;
export const paymentReviewWindowMs = 3 * 24 * 60 * 60_000;

export class OrderRuleError extends Error {}

type InventoryItem = {
  variantId: string | null;
  collectionId: string | null;
  reservedVariantIds: string[];
  quantity: number;
};

type ReservedOrder = {
  couponId: string | null;
  inventoryReserved: boolean;
  items: InventoryItem[];
};

function inventoryQuantities(items: InventoryItem[]) {
  const variants = new Map<string, number>();
  for (const item of items) {
    if (item.collectionId && !item.reservedVariantIds.length) {
      throw new OrderRuleError("This older collection order needs manual inventory reconciliation.");
    }
    for (const id of item.reservedVariantIds.length ? item.reservedVariantIds : item.variantId ? [item.variantId] : []) {
      variants.set(id, (variants.get(id) ?? 0) + item.quantity);
    }
  }
  return [...variants].sort(([left], [right]) => left.localeCompare(right));
}

export async function reserveOrderStock(
  tx: Prisma.TransactionClient,
  items: InventoryItem[],
  {temporary = false, includeUnpublished = false} = {}
) {
  const quantities = inventoryQuantities(items);
  if (temporary && quantities.reduce((sum, [, quantity]) => sum + quantity, 0) > 6) {
    throw new OrderRuleError("For an order of this size, choose cash on delivery or contact Valentro.");
  }

  for (const [id, quantity] of quantities) {
    if (temporary) {
      const [variant, pending] = await Promise.all([
        tx.fragranceVariant.findUnique({where: {id}, select: {stock: true}}),
        tx.orderItem.aggregate({
          where: {
            reservedVariantIds: {has: id},
            order: {inventoryReserved: true, reservationExpiresAt: {not: null}}
          },
          _sum: {quantity: true}
        })
      ]);
      const held = pending._sum.quantity ?? 0;
      const holdLimit = Math.max(1, Math.ceil(((variant?.stock ?? 0) + held) / 3));
      if (held + quantity > holdLimit) {
        throw new OrderRuleError("Some items are temporarily unavailable for InstaPay. You can choose cash on delivery.");
      }
    }

    const result = await tx.fragranceVariant.updateMany({
      where: {id, stock: {gte: quantity}, ...(includeUnpublished ? {} : {fragrance: {isPublished: true}})},
      data: {stock: {decrement: quantity}}
    });
    if (!result.count) throw new OrderRuleError("Some items are no longer available in the requested quantities.");
  }
}

export async function releaseOrderStock(tx: Prisma.TransactionClient, order: ReservedOrder) {
  if (!order.inventoryReserved) return;
  if (order.couponId) {
    await tx.coupon.updateMany({
      where: {id: order.couponId, usedCount: {gt: 0}},
      data: {usedCount: {decrement: 1}}
    });
  }
  for (const [id, quantity] of inventoryQuantities(order.items)) {
    await tx.fragranceVariant.updateMany({where: {id}, data: {stock: {increment: quantity}}});
  }
}

export async function expireOrderReservations(now = new Date()) {
  const candidates = await prisma.order.findMany({
    where: {reservationExpiresAt: {lte: now}, status: "PENDING", instapayVerifiedAt: null},
    orderBy: {reservationExpiresAt: "asc"},
    select: {id: true},
    take: 50
  });

  for (const {id} of candidates) {
    try {
      await prisma.$transaction(async (tx) => {
        const order = await tx.order.findFirst({
          where: {id, reservationExpiresAt: {lte: now}, status: "PENDING", instapayVerifiedAt: null},
          include: {items: true}
        });
        if (!order) return;
        await releaseOrderStock(tx, order);
        await tx.order.update({where: {id}, data: {
          status: "CANCELLED",
          inventoryReserved: false,
          reservationExpiresAt: null,
          instapayClaimTokenHash: null
        }});
      }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")) {
        console.error("Unable to release expired order reservation", {id});
      }
    }
  }
}

export function startOrderMaintenance() {
  let running = false;
  let cleanupAfter = 0;
  async function run() {
    if (running) return;
    running = true;
    try {
      const now = new Date();
      await expireOrderReservations(now);
      if (now.getTime() >= cleanupAfter) {
        await prisma.requestLimit.deleteMany({where: {expiresAt: {lte: now}}});
        await prisma.customerSignInToken.deleteMany({where: {expiresAt: {lte: now}}});
        await prisma.newsletterConfirmation.deleteMany({where: {expiresAt: {lte: now}}});
        cleanupAfter = now.getTime() + 60 * 60_000;
      }
    } catch {
      console.error("Order maintenance failed; the next scheduled run will retry.");
    } finally {
      running = false;
    }
  }

  const timer = setInterval(() => void run(), 30_000);
  timer.unref();
  void run();
}
