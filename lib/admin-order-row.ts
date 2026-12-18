import type {Prisma} from "@prisma/client";

import {orderContact} from "@/lib/order-contact";

export const adminOrderInclude = {
  user: {select: {name: true, email: true}},
  items: {
    select: {
      fragranceNameEn: true,
      fragranceNameAr: true,
      collectionId: true,
      sizeML: true,
      quantity: true,
      unitPrice: true,
      totalPrice: true
    }
  }
} satisfies Prisma.OrderInclude;

export function adminOrderRow(
  order: Prisma.OrderGetPayload<{include: typeof adminOrderInclude}>,
  locale: string
) {
  const contact = order.isOffline
    ? {name: "Offline sale", email: ""}
    : orderContact(order.addressSnapshot, order.user);
  const items = order.items.map((item) => ({
    fragranceName: locale === "ar" ? item.fragranceNameAr : item.fragranceNameEn,
    collectionId: item.collectionId,
    sizeML: item.sizeML,
    quantity: item.quantity,
    unitPrice: item.unitPrice.toString(),
    totalPrice: item.totalPrice.toString()
  }));

  return {
    id: order.id,
    shortId: "#VAL-" + order.id.slice(-6).toUpperCase(),
    createdAt: order.createdAt.toISOString(),
    isOffline: order.isOffline,
    customerName: contact.name,
    customerEmail: contact.email,
    total: order.total.toString(),
    subtotal: order.subtotal.toString(),
    discountAmount: order.discountAmount.toString(),
    shippingAmount: order.shippingAmount.toString(),
    status: order.status,
    reviewReasons: order.reviewReasons,
    paymentMethod: order.isOffline ? null : order.paymentMethod,
    instapayClaimedAt: order.instapayClaimedAt?.toISOString() ?? null,
    instapayVerifiedAt: order.instapayVerifiedAt?.toISOString() ?? null,
    reservationExpiresAt: order.reservationExpiresAt?.toISOString() ?? null,
    paymentMethodChangedAt: order.paymentMethodChangedAt?.toISOString() ?? null,
    paymentMethodChangeReason: order.paymentMethodChangeReason,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    itemsPreview: items.map((item) => item.fragranceName).join(", "),
    addressSnapshot: order.addressSnapshot,
    notes: order.notes,
    items
  };
}

export type AdminOrderRow = ReturnType<typeof adminOrderRow>;
