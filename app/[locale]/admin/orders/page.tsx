import AdminOrdersClient from "@/components/admin/AdminOrdersClient";
import {adminOrderInclude, adminOrderRow} from "@/lib/admin-order-row";
import {prisma} from "@/lib/prisma";

type AdminOrdersPageProps = {
  params: Promise<{locale: string}>;
};

export default async function AdminOrdersPage({params}: AdminOrdersPageProps) {
  const {locale} = await params;
  const orders = await prisma.order.findMany({
    orderBy: {createdAt: "desc"},
    include: adminOrderInclude
  });

  return <AdminOrdersClient locale={locale} orders={orders.map((order) => adminOrderRow(order, locale))} />;
}
