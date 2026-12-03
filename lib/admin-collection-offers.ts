import {Prisma} from "@prisma/client";

import {prisma} from "@/lib/prisma";

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function text(data: Record<string, unknown>, key: string, fallback: string, max: number, label = key) {
  const value = typeof data[key] === "string" ? data[key].trim() : "";
  if (value.length > max) throw new Error(`${label} is too long`);
  return value || fallback;
}

function getDisplayOrder(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new Error("Display order is invalid");
  return number;
}

function getOfferPrice(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error("Bundle price is invalid");
  return new Prisma.Decimal(number.toFixed(2));
}

function getProductIds(raw: unknown) {
  if (!Array.isArray(raw)) throw new Error("Products are required");
  const ids = raw.map((value) => (typeof value === "string" ? value.trim() : "")).filter(Boolean);
  return Array.from(new Set(ids));
}

export function parseCollectionOfferForm(form: FormData, {editing = false} = {}) {
  const rawPayload = form.get("payload");
  const payload: unknown = typeof rawPayload === "string" ? JSON.parse(rawPayload) : null;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid request");
  const data = payload as Record<string, unknown>;

  const nameEn = text(data, "nameEn", "", 240, "Collection name");
  if (!nameEn) throw new Error("Collection name is required");
  const slug = slugify(text(data, "slug", nameEn, 80));
  if (!slug) throw new Error("Slug is required");

  const descriptionEn = text(data, "descriptionEn", "", 2000);
  const code = text(data, "code", editing ? "" : slugify(nameEn), 80)
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .toUpperCase();
  const productIds = getProductIds(data.productIds);
  if (!editing && productIds.length < 2) {
    throw new Error("Select at least two products for a collection offer");
  }

  return {
    details: {
      slug,
      code: editing ? code || null : code,
      nameEn,
      nameAr: text(data, "nameAr", nameEn, 2000),
      descriptionEn,
      descriptionAr: text(data, "descriptionAr", descriptionEn, 2000),
      offerPrice: getOfferPrice(data.offerPrice),
      isPublished: Boolean(data.isPublished)
    },
    displayOrder: getDisplayOrder(data.position),
    productIds,
    imageFiles: form
      .getAll("image")
      .filter((value): value is File => value instanceof File && value.size > 0)
  };
}

export async function getCollectionOfferProducts(productIds: string[]) {
  const products = await prisma.fragrance.findMany({
    where: {id: {in: productIds}},
    select: {
      id: true,
      images: {
        orderBy: [{isPrimary: "desc"}, {position: "asc"}],
        take: 1,
        select: {url: true}
      }
    }
  });

  if (products.length !== productIds.length) {
    throw new Error("One or more selected products could not be found");
  }

  return products;
}
