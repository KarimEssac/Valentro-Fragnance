import type {NextRequest} from "next/server";
import {after, NextResponse} from "next/server";
import {revalidateTag} from "next/cache";
import {Prisma, PaymentMethod} from "@prisma/client";
import {getServerSession} from "next-auth";
import type {Session} from "next-auth";
import {createHash} from "crypto";

import {authOptions, isReservedAdminEmail} from "@/lib/auth";
import {STOREFRONT_FRAGRANCES_TAG} from "@/lib/cache-tags";
import {calculateCartPricing} from "@/lib/cart-pricing";
import {selectBestCheckoutDiscount} from "@/lib/checkout-discounts";
import {
  automaticCouponSelect,
  automaticCouponWhere,
  couponCodeWhere,
  normalizeCouponCode,
  rankAutomaticCouponDiscounts
} from "@/lib/coupon-discounts";
import {validateCsrfToken, csrfCookieName} from "@/lib/csrf";
import {normalizeEmail} from "@/lib/email-address";
import {guestOrderOwnerId, OrderRuleError, reserveOrderStock, transferWindowMs} from "@/lib/order-reservations";
import {privateKey, requestIp, takeRequestSlot} from "@/lib/request-limits";
import {verifyCheckoutChallenge} from "@/lib/turnstile";
import {sendOrderPlacedEmails} from "@/lib/order-email";
import {prisma} from "@/lib/prisma";
import {governorateShippingRates} from "@/lib/shipping-rates";

type OrderItemInput = {
  variantId?: unknown;
  collectionId?: unknown;
  quantity: unknown;
};

type CheckoutPayload = {
  csrfToken?: unknown;
  requestId?: unknown;
  challengeToken?: unknown;
  email?: unknown;
  firstName?: unknown;
  lastName?: unknown;
  address?: unknown;
  apartment?: unknown;
  city?: unknown;
  governorate?: unknown;
  postalCode?: unknown;
  phone?: unknown;
  notes?: unknown;
  paymentMethod?: unknown;
  billingAddress?: unknown;
  couponCode?: unknown;
  items?: unknown;
};

const deniedSpecialCharacters = /[<>{}[\]$;'"`|\\]/;
const namePattern = /^[\p{L}\s-]+$/u;
const addressPattern = /^[\p{L}\p{N}\s.,/-]+$/u;
const phonePattern = /^\+?[0-9\s-]{8,18}$/;
const postalPattern = /^[0-9-]{3,12}$/;

function asString(value: unknown) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function validateText(
  value: unknown,
  label: string,
  options: {
    max: number;
    min?: number;
    pattern?: RegExp;
    required?: boolean;
  }
) {
  const text = asString(value);

  if (!text) {
    if (options.required === false) return "";
    throw new Error(`${label} is required`);
  }

  if (text.length < (options.min ?? 1) || text.length > options.max) {
    throw new Error(`${label} has an invalid length`);
  }

  if (deniedSpecialCharacters.test(text)) {
    throw new Error(`${label} contains unsupported characters`);
  }

  if (options.pattern && !options.pattern.test(text)) {
    throw new Error(`${label} contains unsupported characters`);
  }

  return text;
}

function validateCheckoutPayload(payload: CheckoutPayload) {
  const email = normalizeEmail(payload.email);
  if (!email) throw new Error("Enter a valid email address");
  const firstName = validateText(payload.firstName, "First name", {
    max: 40,
    min: 2,
    pattern: namePattern
  });
  const lastName = validateText(payload.lastName, "Last name", {
    max: 40,
    min: 2,
    pattern: namePattern
  });
  const address = validateText(payload.address, "Address", {
    max: 120,
    min: 5,
    pattern: addressPattern
  });
  const apartment = validateText(payload.apartment, "Apartment", {
    max: 80,
    pattern: addressPattern,
    required: false
  });
  const city = validateText(payload.city, "City", {
    max: 50,
    min: 2,
    pattern: namePattern
  });
  const governorate = validateText(payload.governorate, "Governorate", {
    max: 40,
    min: 2,
    pattern: namePattern
  });
  const postalCode = validateText(payload.postalCode, "Postal code", {
    max: 12,
    pattern: postalPattern,
    required: false
  });
  const phone = validateText(payload.phone, "Phone", {
    max: 18,
    min: 8,
    pattern: phonePattern
  });
  const notes = validateText(payload.notes, "Additional instructions", {
    max: 300,
    pattern: addressPattern,
    required: false
  });
  const rawCouponCode = asString(payload.couponCode);
  const couponCode = normalizeCouponCode(rawCouponCode);

  if (rawCouponCode && couponCode.length < 4) {
    throw new Error("Coupon code is invalid");
  }

  const shippingAmount = governorateShippingRates.get(governorate);
  if (shippingAmount === undefined) {
    throw new Error("Governorate is not supported");
  }

  if (payload.paymentMethod !== "CASH_ON_DELIVERY" && payload.paymentMethod !== "INSTAPAY") {
    throw new Error("Selected payment method is not available yet");
  }

  if (payload.billingAddress !== "same") {
    throw new Error("Different billing address is not available yet");
  }

  if (!Array.isArray(payload.items) || payload.items.length < 1) {
    throw new Error("Your cart is empty");
  }

  if (payload.items.length > 20) {
    throw new Error("Too many cart items");
  }

  const items = payload.items.map((item) => {
    if (typeof item !== "object" || item === null) throw new Error("Cart item is invalid");
    const orderItem = item as OrderItemInput;
    const quantity = Number(orderItem.quantity);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      throw new Error("Cart item quantity is invalid");
    }

    const collectionId = typeof orderItem.collectionId === "string"
      ? orderItem.collectionId.trim()
      : "";

    if (collectionId) {
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(collectionId)) {
        throw new Error("Cart item is invalid");
      }

      return {kind: "collection" as const, collectionId, quantity};
    }

    const variantId = validateText(orderItem.variantId, "Cart item", {
      max: 64,
      min: 8,
      pattern: /^[A-Za-z0-9_-]+$/
    });

    return {kind: "fragrance" as const, variantId, quantity};
  });

  return {
    email,
    firstName,
    lastName,
    address,
    apartment,
    city,
    governorate,
    shippingAmount,
    postalCode,
    phone,
    notes,
    couponCode,
    paymentMethod: payload.paymentMethod as PaymentMethod,
    items
  };
}

const orderSelect = {id: true, total: true, reservationExpiresAt: true, status: true} as const;

function orderResponse(
  order: {id: string; total: Prisma.Decimal; reservationExpiresAt: Date | null; status: string},
  claimToken: string | null
) {
  const response = NextResponse.json({
    message: "Order received",
    orderId: order.id,
    total: order.total.toString(),
    cancelled: order.status === "CANCELLED",
    reservationExpiresAt: order.reservationExpiresAt?.toISOString() ?? null,
    claimToken: order.status === "CANCELLED" ? null : claimToken
  });
  response.cookies.set("valentro-order-" + order.id, privateKey("order-access:" + order.id), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 7 * 24 * 60 * 60, path: "/"
  });
  return response;
}

export async function POST(request: NextRequest) {
  let payload: CheckoutPayload;

  try {
    payload = (await request.json()) as CheckoutPayload;
    if (!payload || typeof payload !== "object") throw new Error("Invalid checkout request");
  } catch {
    return NextResponse.json({message: "Invalid checkout request"}, {status: 400});
  }

  if (
    !validateCsrfToken(
      asString(payload.csrfToken),
      request.cookies.get(csrfCookieName)?.value
    )
  ) {
    return NextResponse.json({message: "Invalid checkout token"}, {status: 403});
  }

  let checkout;

  try {
    checkout = validateCheckoutPayload(payload);
  } catch (error) {
    return NextResponse.json(
      {message: error instanceof Error ? error.message : "Invalid checkout details"},
      {status: 400}
    );
  }

  const requestId = payload.requestId;
  if (typeof requestId !== "string" || !/^[a-f0-9-]{36}$/.test(requestId)) {
    return NextResponse.json({message: "Refresh checkout before submitting your order."}, {status: 400});
  }

  const session = (await getServerSession(authOptions)) as Session | null;
  const sessionUserId = session?.user?.id;
  const checkoutKey = privateKey(JSON.stringify(["checkout", requestId, sessionUserId, checkout]));
  const isInstapay = checkout.paymentMethod === PaymentMethod.INSTAPAY;
  const claimToken = isInstapay ? privateKey("instapay-claim:" + checkoutKey) : null;

  try {
    const previous = await prisma.order.findUnique({where: {checkoutKey}, select: orderSelect});
    if (previous) return orderResponse(previous, claimToken);

    const ip = requestIp(request.headers);
    const phoneDigits = checkout.phone.replace(/\D/g, "");
    const phoneKey = phoneDigits.replace(/^(?:0020|20)(?=1\d{9}$)/, "0");
    if (!(await takeRequestSlot("checkout-ip", ip, 30, 10))) {
      return NextResponse.json({message: "Too many checkout requests. Please try again shortly."}, {status: 429});
    }
    if (!(await verifyCheckoutChallenge(payload.challengeToken))) {
      return NextResponse.json({message: "Could not verify checkout. Please try the security check again."}, {status: 403});
    }
    if (!(await takeRequestSlot("checkout-email", checkout.email, 4, 60)) ||
        !(await takeRequestSlot("checkout-phone", phoneKey, 4, 60)) ||
        !(await takeRequestSlot("checkout-session", asString(payload.csrfToken), 6, 60)) ||
        (sessionUserId && !(await takeRequestSlot("checkout-account", sessionUserId, 6, 60))) ||
        (isInstapay && !(await takeRequestSlot("instapay-phone", phoneKey, 2, 60)))) {
      return NextResponse.json({message: "Too many recent orders. Please try again later or contact Valentro."}, {status: 429});
    }

    const reviewReasons: string[] = [];
    const addressKey = [checkout.governorate, checkout.city, checkout.address, checkout.apartment]
      .join(" ").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (!(await takeRequestSlot("checkout-address", addressKey, 2, 60))) {
      reviewReasons.push("Several recent requests use this delivery address.");
    }
    if (checkout.items.reduce((sum, item) => sum + item.quantity, 0) > 8) {
      reviewReasons.push("Confirm the quantities with the customer before reserving stock.");
    }
    if (isInstapay && reviewReasons.length) {
      return NextResponse.json({message: "Choose cash on delivery or contact Valentro to confirm this order."}, {status: 409});
    }

    const createOrder = () => prisma.$transaction(async (tx) => {
      const sessionUser = sessionUserId
        ? await tx.user.findUnique({
            where: {id: sessionUserId, deletedAt: null},
            select: {id: true}
          })
        : null;
      // Only a verified session can redeem an account's offers.
      const customerId = sessionUser?.id ?? null;

      const pricingTime = new Date();
      const pricing = await calculateCartPricing(
        tx,
        checkout.items,
        {
          now: pricingTime,
          requireAll: true
        }
      );
      const subtotal = Number(pricing.originalSubtotal);
      let couponDiscount:
        | ReturnType<typeof rankAutomaticCouponDiscounts>[number]
        | undefined;
      let explicitCouponId: string | null = null;

      if (checkout.couponCode) {
        const explicitCoupon = await tx.coupon.findFirst({
          where: couponCodeWhere(checkout.couponCode, customerId, pricingTime),
          select: automaticCouponSelect
        });
        couponDiscount = explicitCoupon
          ? rankAutomaticCouponDiscounts([explicitCoupon], subtotal)[0]
          : undefined;

        if (!couponDiscount) {
          throw new Error("This coupon is invalid or unavailable for this order");
        }
        explicitCouponId = couponDiscount.coupon.id;
      }

      const automaticCoupons = customerId ? await tx.coupon.findMany({
        where: automaticCouponWhere(customerId, pricingTime),
        select: automaticCouponSelect
      }) : [];
      let accountDiscounts = rankAutomaticCouponDiscounts(
        automaticCoupons,
        subtotal
      ).filter((candidate) => candidate.coupon.id !== explicitCouponId);
      let selectedDiscount = selectBestCheckoutDiscount({
        productDiscountAmount: Number(pricing.productDiscountAmount),
        couponDiscount,
        accountDiscounts
      });

      while (selectedDiscount && selectedDiscount.source !== "PRODUCT") {
        const eligibilityWhere =
          selectedDiscount.source === "COUPON"
            ? couponCodeWhere(checkout.couponCode, customerId, pricingTime)
            : automaticCouponWhere(customerId ?? guestOrderOwnerId, pricingTime);
        const reservation = await tx.coupon.updateMany({
          where: {
            id: selectedDiscount.coupon.id,
            ...eligibilityWhere,
            ...(selectedDiscount.coupon.maxUses === null
              ? {}
              : {usedCount: {lt: selectedDiscount.coupon.maxUses}})
          },
          data: {usedCount: {increment: 1}}
        });

        if (reservation.count === 1) break;

        if (selectedDiscount.source === "COUPON") {
          couponDiscount = undefined;
        } else {
          const unavailableCouponId = selectedDiscount.coupon.id;
          accountDiscounts = accountDiscounts.filter(
            (candidate) => candidate.coupon.id !== unavailableCouponId
          );
        }

        selectedDiscount = selectBestCheckoutDiscount({
          productDiscountAmount: Number(pricing.productDiscountAmount),
          couponDiscount,
          accountDiscounts
        });
      }

      const orderItems = [];

      for (const line of pricing.lines) {
        const quantity = line.quantity;

        if (line.stock < quantity) {
          throw new Error(`${line.fragranceNameEn} is low on stock`);
        }

        orderItems.push({
          variantId: line.kind === "fragrance" ? line.variantId : null,
          collectionId: line.collectionId,
          fragranceNameEn: line.fragranceNameEn,
          fragranceNameAr: line.fragranceNameAr,
          sizeML: line.sizeML,
          quantity,
          reservedVariantIds: line.inventoryVariantIds,
          unitPrice: new Prisma.Decimal(line.originalPrice),
          totalPrice: new Prisma.Decimal(line.originalLineTotal),
          discountedTotal: selectedDiscount?.source === "PRODUCT" ? new Prisma.Decimal(line.lineTotal) : null
        });
      }

      await reserveOrderStock(tx, orderItems, {temporary: isInstapay});

      const discountAmount = selectedDiscount?.discountAmount ?? 0;
      const total = Math.max(0, subtotal - discountAmount) + checkout.shippingAmount;
      const appliedCouponId =
        selectedDiscount && selectedDiscount.source !== "PRODUCT"
          ? selectedDiscount.coupon.id
          : null;

      // A guest's checkout email identifies purchases, never a signed-in session.
      let orderUserId = customerId ?? guestOrderOwnerId;
      if (!customerId && !isReservedAdminEmail(checkout.email)) {
        const buyer = await tx.user.upsert({
          where: {email: checkout.email},
          update: {},
          create: {
            email: checkout.email,
            name: `${checkout.firstName} ${checkout.lastName}`,
            passwordHash: ""
          },
          select: {id: true, role: true, deletedAt: true}
        });
        if (buyer.role === "CUSTOMER" && !buyer.deletedAt) orderUserId = buyer.id;
      }

      return tx.order.create({
        data: {
          userId: orderUserId,
          checkoutKey,
          reviewReasons,
          inventoryReserved: true,
          reservationExpiresAt: isInstapay ? new Date(Date.now() + transferWindowMs) : null,
          paymentMethod: checkout.paymentMethod,
          instapayClaimTokenHash: claimToken
            ? createHash("sha256").update(claimToken).digest("hex")
            : null,
          subtotal: new Prisma.Decimal(subtotal.toFixed(2)),
          discountAmount: new Prisma.Decimal(discountAmount.toFixed(2)),
          shippingAmount: checkout.shippingAmount,
          total: new Prisma.Decimal(total.toFixed(2)),
          couponId: appliedCouponId,
          notes: checkout.notes || null,
          addressSnapshot: {
            email: checkout.email,
            firstName: checkout.firstName,
            lastName: checkout.lastName,
            address: checkout.address,
            apartment: checkout.apartment || null,
            city: checkout.city,
            governorate: checkout.governorate,
            postalCode: checkout.postalCode || null,
            phone: checkout.phone,
            country: "Egypt"
          },
          items: {
            create: orderItems
          }
        },
        select: orderSelect
      });
    }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});

    let order;
    try {
      order = await createOrder();
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || !["P2034", "P2002"].includes(error.code)) throw error;
      const existing = await prisma.order.findUnique({where: {checkoutKey}, select: orderSelect});
      if (existing) return orderResponse(existing, claimToken);
      order = await createOrder();
    }

    revalidateTag(STOREFRONT_FRAGRANCES_TAG, {expire: 0});
    console.info("Checkout received", {orderId: order.id, paymentMethod: checkout.paymentMethod});

    after(async () => {
      try {
        await sendOrderPlacedEmails(order.id, claimToken);
      } catch (error) {
        console.error("Order was received, but email preparation failed", {
          orderId: order.id, type: error instanceof Error ? error.name : "unknown"
        });
      }
    });

    return orderResponse(order, claimToken);
  } catch (error) {
    const expectedError = error instanceof OrderRuleError ||
      (error instanceof Error && (error.message.endsWith(" is low on stock") ||
        ["This coupon is invalid or unavailable for this order", "Some cart items are no longer available"].includes(error.message)));
    if (!expectedError && !(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")) {
      console.error("Checkout could not be completed", {type: error instanceof Error ? error.name : "unknown"});
    }
    return NextResponse.json(
      {message: expectedError && error instanceof Error ? error.message : "Unable to place order. Please try again."},
      {status: 409}
    );
  }
}
