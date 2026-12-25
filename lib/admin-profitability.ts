import "server-only";

import {Prisma} from "@prisma/client";

import {prisma} from "@/lib/prisma";

export type Profitability = {
  sales: Prisma.Decimal;
  cogs: Prisma.Decimal;
  sold: Prisma.Decimal;
  covered: Prisma.Decimal;
  inventoryCost: Prisma.Decimal | null;
  knownSizes: number;
  totalSizes: number;
};

export async function getProfitability(since: Date | null) {
  // Use today's costs against the original bottle IDs, even for historical sales.
  // A set is a single sale and needs a cost for every bottle in its reservation.
  const [summary] = await prisma.$queryRaw<Profitability[]>`
    WITH lines AS (
      SELECT o.id, o.total - o."shippingAmount" AS net,
             i.quantity, COALESCE(i."discountedTotal", i."totalPrice") AS amount,
             costs.unit_cost
      FROM "Order" o
      JOIN "OrderItem" i ON i."orderId" = o.id
      CROSS JOIN LATERAL (
        SELECT CASE WHEN COUNT(v."unitCost") = COUNT(*) THEN SUM(v."unitCost") END AS unit_cost
        FROM unnest(CASE WHEN i."variantId" IS NOT NULL THEN ARRAY[i."variantId"]
                         ELSE i."reservedVariantIds" END) AS bottle(id)
        LEFT JOIN "FragranceVariant" v ON v.id = bottle.id
      ) costs
      WHERE o.status IN ('CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED')
        ${since ? Prisma.sql`AND o."createdAt" >= ${since}` : Prisma.empty}
    ), per_order AS (
      SELECT id, net, SUM(quantity) AS sold,
             SUM(quantity) FILTER (WHERE unit_cost IS NOT NULL) AS covered,
             SUM(unit_cost * quantity) AS cogs,
             SUM(amount) AS amount,
             SUM(amount) FILTER (WHERE unit_cost IS NOT NULL) AS covered_amount
      FROM lines
      GROUP BY id, net
    ), sales_totals AS (
      -- Allocate order-wide discounts and offline price adjustments proportionally.
      -- For a zero-priced basket with a manual final price, weight by quantity.
      SELECT COALESCE(SUM(ROUND(CASE WHEN amount > 0 THEN net * covered_amount / amount
                                     ELSE net * covered / NULLIF(sold, 0) END, 2)), 0) AS sales,
             COALESCE(SUM(cogs), 0) AS cogs,
             COALESCE(SUM(sold), 0) AS sold,
             COALESCE(SUM(covered), 0) AS covered
      FROM per_order
    ), inventory AS (
      SELECT SUM(stock * "unitCost") AS "inventoryCost",
             COUNT("unitCost")::integer AS "knownSizes",
             COUNT(*)::integer AS "totalSizes"
      FROM "FragranceVariant"
    )
    SELECT * FROM sales_totals CROSS JOIN inventory
  `;

  return summary;
}
