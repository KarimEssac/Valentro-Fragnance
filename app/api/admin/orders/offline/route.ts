import {OrderStatus, Prisma} from "@prisma/client";
import {revalidatePath, revalidateTag} from "next/cache";
import {NextResponse, type NextRequest} from "next/server";

import {isAdminRequest} from "@/lib/admin-auth";
import {adminOrderInclude, adminOrderRow} from "@/lib/admin-order-row";
import {STOREFRONT_FRAGRANCES_TAG} from "@/lib/cache-tags";
import {calculateCartPricing, parseCartPricingItems} from "@/lib/cart-pricing";
import {csrfCookieName, validateCsrfToken} from "@/lib/csrf";
import {isOfflineSalePrice, maxOfflineSaleTotal, offlineSaleRequestId, type OfflineSaleChoice} from "@/lib/offline-sale";
import {guestOrderOwnerId, OrderRuleError, reserveOrderStock} from "@/lib/order-reservations";
import {prisma} from "@/lib/prisma";
import {privateKey} from "@/lib/request-limits";

export async function GET(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({message: "Unauthorized"}, {status: 401});
  }

  const [variants, collections] = await Promise.all([
    prisma.fragranceVariant.findMany({where: {stock: {gt: 0}}, select: {id: true}}),
    prisma.collection.findMany({
      where: {isOffer: true, offerPrice: {not: null}},
      select: {id: true}
    })
  ]);
  const pricing = await calculateCartPricing(prisma, [
    ...variants.map(({id}) => ({kind: "fragrance" as const, variantId: id, quantity: 1})),
    ...collections.map(({id}) => ({kind: "collection" as const, collectionId: id, quantity: 1}))
  ], {includeUnpublished: true});

  const choices: OfflineSaleChoice[] = pricing.lines.filter((line) => line.stock > 0).map((line) => ({
    key: line.variantId,
    variantId: line.kind === "fragrance" ? line.variantId : null,
    collectionId: line.collectionId,
    nameEn: line.fragranceNameEn,
    nameAr: line.fragranceNameAr,
    sizeML: line.sizeML,
    stock: line.stock,
    unitPrice: line.price,
    inventory: line.inventory
  }));

  return NextResponse.json({choices}, {headers: {"Cache-Control": "no-store"}});
}

export async function POST(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({message: "Unauthorized"}, {status: 401});
  }
  if (!validateCsrfToken(request.headers.get("x-csrf-token"), request.cookies.get(csrfCookieName)?.value)) {
    return NextResponse.json({message: "Refresh the page and try again."}, {status: 403});
  }

  const body = await request.json().catch(() => null) as {
    items?: unknown;
    finalPrice?: unknown;
    requestId?: unknown;
    locale?: unknown;
  } | null;
  const requestId = body?.requestId;
  if (typeof requestId !== "string" || !offlineSaleRequestId.test(requestId)) {
    return NextResponse.json({message: "Reopen the sale form and try again."}, {status: 400});
  }

  const locale = body?.locale === "ar" ? "ar" : "en";
  const checkoutKey = privateKey("offline-order:" + requestId);
  const findSavedSale = () => prisma.order.findUnique({
    where: {checkoutKey, isOffline: true},
    include: adminOrderInclude
  });

  try {
    const existing = await findSavedSale();
    if (existing) return NextResponse.json({order: adminOrderRow(existing, locale)});

    let inputs;
    try {
      inputs = parseCartPricingItems(body?.items, {quantityLimit: 2_147_483_647, lineLimit: Infinity});
    } catch {
      return NextResponse.json({message: "Choose items with valid quantities."}, {status: 400});
    }
    const finalPrice = body?.finalPrice;
    if (inputs.length === 0 || !isOfflineSalePrice(finalPrice)) {
      return NextResponse.json({message: "Choose at least one item and enter a valid final price."}, {status: 400});
    }

    const total = new Prisma.Decimal(finalPrice);
    const order = await prisma.$transaction(async (tx) => {
      const pricing = await calculateCartPricing(tx, inputs, {includeUnpublished: true});
      if (pricing.unavailableVariantIds.length > 0) {
        throw new OrderRuleError("Some selected products are no longer available.");
      }
      const subtotal = new Prisma.Decimal(pricing.subtotal);
      if (subtotal.gt(maxOfflineSaleTotal)) {
        throw new OrderRuleError("The catalog total is too large to record in one sale.");
      }

      const items = pricing.lines.map((line) => ({
        variantId: line.kind === "fragrance" ? line.variantId : null,
        collectionId: line.collectionId,
        fragranceNameEn: line.fragranceNameEn,
        fragranceNameAr: line.fragranceNameAr,
        sizeML: line.sizeML,
        quantity: line.quantity,
        reservedVariantIds: line.inventoryVariantIds,
        unitPrice: line.price,
        totalPrice: line.lineTotal
      }));
      await reserveOrderStock(tx, items, {includeUnpublished: true});

      return tx.order.create({
        data: {
          user: {
            connectOrCreate: {
              where: {id: guestOrderOwnerId},
              create: {id: guestOrderOwnerId, email: "guest-orders@accounts.invalid", passwordHash: ""}
            }
          },
          isOffline: true,
          status: OrderStatus.DELIVERED,
          checkoutKey,
          subtotal,
          discountAmount: subtotal.minus(total),
          total,
          addressSnapshot: {},
          items: {create: items}
        },
        include: adminOrderInclude
      });
    }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});

    revalidateTag(STOREFRONT_FRAGRANCES_TAG, {expire: 0});
    revalidatePath("/[locale]/admin", "page");
    revalidatePath("/[locale]/admin/orders", "page");
    revalidatePath("/[locale]/admin/inventory", "page");
    return NextResponse.json({order: adminOrderRow(order, locale)}, {status: 201});
  } catch (error) {
    if (error instanceof OrderRuleError) {
      return NextResponse.json({message: error.message}, {status: 409});
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) {
      const existing = await findSavedSale();
      if (existing) return NextResponse.json({order: adminOrderRow(existing, locale)});
      return NextResponse.json({message: "Inventory changed while saving. Review the items and try again."}, {status: 409});
    }

    console.error("Unable to record offline sale", {type: error instanceof Error ? error.name : "unknown"});
    return NextResponse.json({message: "Unable to record this sale. Try again."}, {status: 500});
  }
}
