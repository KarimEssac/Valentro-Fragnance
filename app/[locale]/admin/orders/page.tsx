import AdminOrdersClient from "@/components/admin/AdminOrdersClient";
import CancelPendingOrders from "@/components/admin/CancelPendingOrders";
import type {AdminOrderRow} from "@/components/admin/AdminOrdersClient";
import {orderContact} from "@/lib/order-contact";
import {prisma} from "@/lib/prisma";

type AdminOrdersPageProps = {
  params: Promise<{
    locale: string;
  }>;
};

function shortOrderId(id: string) {
  return `#VAL-${id.slice(-6).toUpperCase()}`;
}

export default async function AdminOrdersPage({params}: AdminOrdersPageProps) {
  const {locale} = await params;

  const orders = await prisma.order.findMany({
    orderBy: {createdAt: "desc"},
    include: {
      user: {
        select: {
          name: true,
          email: true
        }
      },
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
    }
  });

  const rows: AdminOrderRow[] = orders.map((order) => {
    const itemCount = order.items.reduce(
      (totalItems, item) => totalItems + item.quantity,
      0
    );
    const itemsPreview = order.items
      .map((item) =>
        locale === "ar" ? item.fragranceNameAr : item.fragranceNameEn
      )
      .join(", ");

    const contact = orderContact(order.addressSnapshot, order.user);
    return {
      id: order.id,
      shortId: shortOrderId(order.id),
      createdAt: order.createdAt.toISOString(),
      customerName: contact.name,
      customerEmail: contact.email,
      total: order.total.toString(),
      subtotal: order.subtotal.toString(),
      discountAmount: order.discountAmount.toString(),
      shippingAmount: order.shippingAmount.toString(),
      status: order.status,
      reviewReasons: order.reviewReasons,
      paymentMethod: order.paymentMethod,
      instapayClaimedAt: order.instapayClaimedAt?.toISOString() ?? null,
      instapayVerifiedAt: order.instapayVerifiedAt?.toISOString() ?? null,
      paymentMethodChangedAt: order.paymentMethodChangedAt?.toISOString() ?? null,
      paymentMethodChangeReason: order.paymentMethodChangeReason,
      itemCount,
      itemsPreview,
      addressSnapshot: order.addressSnapshot,
      notes: order.notes,
      items: order.items.map((item) => ({
        fragranceName:
          locale === "ar" ? item.fragranceNameAr : item.fragranceNameEn,
        collectionId: item.collectionId,
        sizeML: item.sizeML,
        quantity: item.quantity,
        unitPrice: item.unitPrice.toString(),
        totalPrice: item.totalPrice.toString()
      }))
    };
  });

  return (
    <>
      <CancelPendingOrders orders={rows.map(({id, shortId, status}) => ({id, shortId, status}))} />
      <AdminOrdersClient locale={locale} orders={rows} />
    </>
  );
}
