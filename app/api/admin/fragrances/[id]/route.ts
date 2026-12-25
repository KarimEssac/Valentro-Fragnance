import {after, NextResponse} from "next/server";
import type {NextRequest} from "next/server";
import {revalidatePath, revalidateTag} from "next/cache";
import {FragranceNote, Gender, ScentProfile, Sillage} from "@prisma/client";

import {isAdminRequest} from "@/lib/admin-auth";
import {parseUnitCost} from "@/lib/unit-cost";
import {deleteCloudinaryImageByUrl} from "@/lib/cloudinary";
import {
  avoidanceVerbs,
  parseFinderRule,
  type FinderRuleVerb
} from "@/lib/finder-rules";
import {uploadFragranceImages, uploadFragranceReferenceImage} from "@/lib/fragrance-images";
import {
  inferIngredientCategory,
  normalizeIngredientCategory
} from "@/lib/ingredient-categories";
import {prisma} from "@/lib/prisma";
import {
  sendRestockNotifications
} from "@/lib/restock-notifications";
import {STOREFRONT_FRAGRANCES_TAG, STOREFRONT_TESTIMONIALS_TAG} from "@/lib/cache-tags";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

const genderValues = new Set(Object.values(Gender));
const scentValues = new Set(Object.values(ScentProfile));
const sillageValues = new Set(Object.values(Sillage));
const seasonValues = new Set(["SPRING", "SUMMER", "FALL", "WINTER", "ALL_YEAR"]);

type VariantInput = {
  id?: string;
  sizeML: number;
  price: string;
  unitCost?: string | null;
  stock: number;
};

type ImageInput = {
  id: string;
  altEn: string;
  altAr: string;
  position: number;
  isPrimary: boolean;
  delete: boolean;
};

type IngredientInput = {
  name: string;
  category: string;
};

function stringValue(data: Record<string, unknown>, key: string, label: string, max = 240) {
  const value = typeof data[key] === "string" ? data[key].trim() : "";
  if (!value) throw new Error(`${label} is required`);
  if (value.length > max) throw new Error(`${label} is too long`);
  return value;
}

function optionalString(
  data: Record<string, unknown>,
  key: string,
  fallback: string,
  max = 2000
) {
  const value = typeof data[key] === "string" ? data[key].trim() : "";
  if (value.length > max) throw new Error(`${key} is too long`);
  return value || fallback;
}

function stringArray(data: Record<string, unknown>, key: string, label = key) {
  const value = data[key];
  if (!Array.isArray(value)) return [];
  if (value.length > 30) throw new Error(`Too many ${label}`);

  const seen = new Set<string>();
  return value
    .map((item) => (typeof item === "string" ? item.trim().replace(/\s+/g, " ") : ""))
    .filter(Boolean)
    .filter((item) => {
      if (item.length > 120) throw new Error(`${label} entry is too long`);
      const normalized = item.toLocaleLowerCase();
      if (seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
}

function finderRuleArray(
  data: Record<string, unknown>,
  key: string,
  label: string,
  allowedVerbs: readonly FinderRuleVerb[]
) {
  const entries = stringArray(data, key, label);
  if (entries.some((entry) => {
    const rule = parseFinderRule(entry);
    return !rule || !allowedVerbs.includes(rule.verb);
  })) {
    throw new Error(`${label} must use a customer verb and a saved ingredient`);
  }
  return entries;
}

function ingredientInputs(data: Record<string, unknown>): IngredientInput[] {
  const value = data.ingredients;
  if (!Array.isArray(value)) return [];
  if (value.length > 30) throw new Error("Too many ingredients");

  const seen = new Set<string>();
  return value.flatMap((entry) => {
    if (typeof entry === "string") {
      const name = entry.trim().replace(/\s+/g, " ");
      if (!name || name.length > 120) throw new Error("Ingredient name is invalid");
      const key = name.toLocaleLowerCase();
      if (seen.has(key)) return [];
      seen.add(key);
      return [{name, category: inferIngredientCategory(name)}];
    }
    if (!entry || typeof entry !== "object") {
      throw new Error("Ingredient data is invalid");
    }

    const record = entry as Record<string, unknown>;
    const name = typeof record.name === "string" ? record.name.trim().replace(/\s+/g, " ") : "";
    const category = normalizeIngredientCategory(record.category);
    if (!name || name.length > 120) throw new Error("Ingredient name is invalid");
    if (!category) throw new Error(`Choose a category for ${name}`);

    const key = name.toLocaleLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{name, category}];
  });
}

function intValue(data: Record<string, unknown>, key: string, label: string, min = 0) {
  const value = Number(data[key]);
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`${label} is invalid`);
  }
  return value;
}

function optionalIntValue(
  data: Record<string, unknown>,
  key: string,
  label: string,
  min = 1
) {
  const raw = data[key];
  if (raw === null || raw === undefined || raw === "") return null;

  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`${label} is invalid`);
  }
  return value;
}

function skuFrom(slug: string, sizeML: number) {
  const prefix = slug
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .split("-")
    .filter(Boolean)
    .map((part) => part.slice(0, 3).toUpperCase())
    .join("-")
    .slice(0, 18);
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `VAL-${prefix || "FRG"}-${sizeML}-${suffix}`;
}

function variantInputs(data: Record<string, unknown>): VariantInput[] {
  const variants = data.variants;
  if (!Array.isArray(variants) || variants.length === 0) {
    throw new Error("At least one size is required");
  }

  const sizes = new Set<number>();

  return variants.map((variant, index) => {
    if (!variant || typeof variant !== "object") {
      throw new Error("Variant data is invalid");
    }

    const record = variant as Record<string, unknown>;
    const id = typeof record.id === "string" && record.id ? record.id : undefined;
    const sizeML = Number(record.sizeML);
    const price = Number(record.price);
    const stock = Number(record.stock);

    if (!Number.isInteger(sizeML) || sizeML <= 0) {
      throw new Error(`Size ${index + 1} is invalid`);
    }
    if (sizes.has(sizeML)) {
      throw new Error(`${sizeML}ML is already added`);
    }
    if (!Number.isFinite(price) || price <= 0) {
      throw new Error(`${sizeML}ML price is invalid`);
    }
    if (!Number.isInteger(stock) || stock < 0) {
      throw new Error(`${sizeML}ML stock is invalid`);
    }

    sizes.add(sizeML);

    return {
      id,
      sizeML,
      price: price.toFixed(2),
      unitCost: parseUnitCost(record.unitCost, sizeML),
      stock
    };
  });
}

function imageInputs(data: Record<string, unknown>): ImageInput[] {
  const images = data.images;
  if (!Array.isArray(images)) return [];

  return images.map((image, index) => {
    if (!image || typeof image !== "object") {
      throw new Error("Image data is invalid");
    }

    const record = image as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : "";
    if (!id) throw new Error("Image data is invalid");

    return {
      id,
      altEn:
        typeof record.altEn === "string" && record.altEn.trim()
          ? record.altEn.trim().slice(0, 240)
          : "Fragrance image",
      altAr:
        typeof record.altAr === "string" && record.altAr.trim()
          ? record.altAr.trim().slice(0, 240)
          : typeof record.altEn === "string" && record.altEn.trim()
            ? record.altEn.trim().slice(0, 240)
            : "Fragrance image",
      position: Number.isInteger(Number(record.position)) ? Number(record.position) : index + 1,
      isPrimary: record.isPrimary === true,
      delete: record.delete === true
    };
  });
}

async function requestData(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const payload = form.get("payload");
    let data: Record<string, unknown>;

    try {
      data = typeof payload === "string" ? (JSON.parse(payload) as Record<string, unknown>) : {};
    } catch {
      throw new Error("Product data is invalid");
    }

    return {
      data,
      files: form.getAll("images").filter((value): value is File => value instanceof File),
      referenceFile: form.get("referenceImage") instanceof File
        ? form.get("referenceImage") as File
        : null
    };
  }

  return {
    data: (await request.json()) as Record<string, unknown>,
    files: [],
    referenceFile: null
  };
}

// A cost-only edit must never write an old stock count back over a concurrent sale.
export async function PATCH(request: NextRequest, context: RouteContext) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({message: "Unauthorized"}, {status: 401});
  }

  const {id} = await context.params;
  const body = await request.json().catch(() => null);
  const changes: unknown = body?.costs;
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
    return NextResponse.json({message: "Invalid costs"}, {status: 400});
  }

  const entries = Object.entries(changes);
  const variants = await prisma.fragranceVariant.findMany({
    where: {fragranceId: id},
    select: {id: true, sizeML: true}
  });
  const sizes = new Map(variants.map((variant) => [variant.id, variant.sizeML]));
  if (!entries.length || entries.some(([variantId]) => !sizes.has(variantId))) {
    return NextResponse.json({message: "Refresh the product sizes and try again."}, {status: 409});
  }

  try {
    await prisma.$transaction(entries.map(([variantId, value]) =>
      prisma.fragranceVariant.update({
        where: {id: variantId, fragranceId: id},
        data: {unitCost: parseUnitCost(value, sizes.get(variantId)!)},
        select: {id: true}
      })
    ));
  } catch {
    return NextResponse.json({message: "Unable to save costs. Check the amounts and sizes."}, {status: 400});
  }

  revalidatePath("/[locale]/admin", "page");
  revalidatePath("/[locale]/admin/inventory", "page");
  return NextResponse.json({message: "Costs saved."});
}

export async function PUT(request: NextRequest, context: RouteContext) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({message: "Unauthorized"}, {status: 401});
  }

  const {id} = await context.params;
  let data: Record<string, unknown>;
  let files: File[];
  let referenceFile: File | null;

  try {
    const parsed = await requestData(request);
    data = parsed.data;
    files = parsed.files;
    referenceFile = parsed.referenceFile;
  } catch (error) {
    return NextResponse.json(
      {message: error instanceof Error ? error.message : "Invalid request"},
      {status: 400}
    );
  }

  try {
    const slug = stringValue(data, "slug", "Slug", 80);
    const nameEn = stringValue(data, "nameEn", "English name");
    const nameAr = optionalString(data, "nameAr", nameEn, 240);
    const taglineEn = stringValue(data, "taglineEn", "English tagline", 300);
    const descriptionEn = stringValue(data, "descriptionEn", "English description", 2000);
    const taglineAr = optionalString(data, "taglineAr", taglineEn, 300);
    const descriptionAr = optionalString(data, "descriptionAr", descriptionEn, 2000);
    const gender = stringValue(data, "gender", "Gender") as Gender;
    const scentProfile = stringValue(data, "scentProfile", "Scent profile") as ScentProfile;
    const sillage = stringValue(data, "sillage", "Sillage") as Sillage;
    const position = optionalIntValue(data, "position", "Display order", 1);
    const isPublished = data.isPublished;
    if (isPublished !== undefined && typeof isPublished !== "boolean") {
      throw new Error("Display must be true or false");
    }
    const variants = variantInputs(data);
    const imageEdits = imageInputs(data);
    const selectedSeasons = stringArray(data, "seasons").filter((season) =>
      seasonValues.has(season)
    );
    const ingredients = ingredientInputs(data);
    const increasedVariantIds = new Set<string>();

    if (!genderValues.has(gender)) throw new Error("Gender is invalid");
    if (!scentValues.has(scentProfile)) throw new Error("Scent profile is invalid");
    if (!sillageValues.has(sillage)) throw new Error("Sillage is invalid");

    const [uploadedImages, uploadedReferenceUrl] = await Promise.all([
      uploadFragranceImages(files, slug),
      uploadFragranceReferenceImage(referenceFile, slug)
    ]);

    const deletedImageUrls: string[] = [];

    const saved = await prisma.$transaction(async (tx) => {
      const existing = await tx.fragrance.findUnique({
        where: {id},
        select: {
          id: true,
          position: true,
          isPublished: true,
          referenceImageUrl: true,
          variants: {
            select: {id: true, stock: true}
          },
          images: {
            select: {id: true, url: true}
          }
        }
      });

      if (!existing) throw new Error("Fragrance was not found");

      const referenceImageUrl = uploadedReferenceUrl ?? (
        data.removeReferenceImage === true ? null : existing.referenceImageUrl
      );
      if (existing.referenceImageUrl && existing.referenceImageUrl !== referenceImageUrl) {
        deletedImageUrls.push(existing.referenceImageUrl);
      }

      const existingVariantIds = new Set(existing.variants.map((variant) => variant.id));
      const existingVariantStock = new Map(
        existing.variants.map((variant) => [variant.id, variant.stock])
      );
      const keptVariantIds = variants
        .map((variant) => variant.id)
        .filter((variantId): variantId is string => Boolean(variantId));
      const existingImageIds = new Set(existing.images.map((image) => image.id));

      await tx.fragrance.update({
        where: {id},
        data: {
          slug,
          nameEn,
          nameAr,
          taglineEn,
          taglineAr,
          descriptionEn,
          descriptionAr,
          referenceImageUrl,
          gender,
          scentProfile,
          avoidIf: finderRuleArray(data, "avoidIf", "avoid-if rules", avoidanceVerbs),
          bestFor: [],
          seasons: selectedSeasons.includes("ALL_YEAR") ? ["ALL_YEAR"] : selectedSeasons,
          sillage,
          isPublished,
          longevity: intValue(data, "longevity", "Longevity", 1),
          ingredients: {
            deleteMany: {},
            create: ingredients.map((ingredient, index, list) => ({
              nameEn: ingredient.name,
              nameAr: ingredient.name,
              category: ingredient.category,
              note:
                index === 0
                  ? FragranceNote.TOP
                  : index === list.length - 1
                    ? FragranceNote.BASE
                    : FragranceNote.MIDDLE
            }))
          }
        }
      });

      for (const variant of variants) {
        if (variant.id && existingVariantIds.has(variant.id)) {
          const previousStock = existingVariantStock.get(variant.id) ?? 0;
          if (
            (isPublished ?? existing.isPublished) &&
            variant.stock > 0 &&
            (variant.stock > previousStock || !existing.isPublished)
          ) {
            increasedVariantIds.add(variant.id);
          }

          await tx.fragranceVariant.update({
            where: {id: variant.id},
            data: {
              sizeML: variant.sizeML,
              price: variant.price,
              unitCost: variant.unitCost,
              stock: variant.stock
            }
          });
        } else {
          await tx.fragranceVariant.create({
            data: {
              fragranceId: id,
              sizeML: variant.sizeML,
              price: variant.price,
              unitCost: variant.unitCost,
              stock: variant.stock,
              sku: skuFrom(slug, variant.sizeML)
            }
          });
        }
      }

      const deleteIds = [...existingVariantIds].filter(
        (variantId) => !keptVariantIds.includes(variantId)
      );

      if (deleteIds.length > 0) {
        await tx.fragranceVariant.deleteMany({
          where: {
            id: {in: deleteIds}
          }
        });
      }

      const imageDeleteIds = imageEdits
        .filter((image) => image.delete && existingImageIds.has(image.id))
        .map((image) => image.id);

      if (imageDeleteIds.length > 0) {
        deletedImageUrls.push(
          ...existing.images
            .filter((image) => imageDeleteIds.includes(image.id))
            .map((image) => image.url)
        );
        await tx.fragranceImage.deleteMany({
          where: {
            fragranceId: id,
            id: {in: imageDeleteIds}
          }
        });
      }

      const keptImageEdits = imageEdits.filter(
        (image) => !image.delete && existingImageIds.has(image.id)
      );

      for (const image of keptImageEdits) {
        await tx.fragranceImage.update({
          where: {id: image.id},
          data: {
            altEn: image.altEn,
            altAr: image.altAr,
            position: image.position,
            isPrimary: false
          }
        });
      }

      const createdImageIds: string[] = [];
      for (const [index, url] of uploadedImages.entries()) {
        const created = await tx.fragranceImage.create({
          data: {
            fragranceId: id,
            url,
            altEn: `${nameEn} fragrance bottle`,
            altAr: `${nameAr} fragrance bottle`,
            position: keptImageEdits.length + index + 1,
            isPrimary: false
          },
          select: {id: true}
        });
        createdImageIds.push(created.id);
      }

      const requestedPrimary = keptImageEdits.find((image) => image.isPrimary)?.id;
      let primaryImageId = requestedPrimary;

      if (!primaryImageId) {
        const firstImage = await tx.fragranceImage.findFirst({
          where: {fragranceId: id},
          orderBy: [{position: "asc"}, {id: "asc"}],
          select: {id: true}
        });
        primaryImageId = firstImage?.id ?? createdImageIds[0];
      }

      await tx.fragranceImage.updateMany({
        where: {fragranceId: id},
        data: {isPrimary: false}
      });

      if (primaryImageId) {
        await tx.fragranceImage.update({
          where: {id: primaryImageId},
          data: {isPrimary: true}
        });
      }

      const maximumPosition = await tx.fragrance.aggregate({
        _max: {position: true}
      });
      const lastPosition = Math.max(maximumPosition._max.position ?? 1, 1);
      const currentPosition = Math.max(existing.position, 1);
      const targetPosition = position
        ? Math.min(position, lastPosition)
        : lastPosition;

      if (targetPosition < currentPosition) {
        await tx.fragrance.updateMany({
          where: {
            id: {not: id},
            position: {gte: targetPosition, lt: currentPosition}
          },
          data: {position: {increment: 1}}
        });
      } else if (targetPosition > currentPosition) {
        await tx.fragrance.updateMany({
          where: {
            id: {not: id},
            position: {gt: currentPosition, lte: targetPosition}
          },
          data: {position: {decrement: 1}}
        });
      }

      await tx.fragrance.update({
        where: {id},
        data: {position: targetPosition}
      });

      return tx.fragrance.findUnique({
        where: {id},
        select: {id: true}
      });
    });

    const restockedVariantIds = [...increasedVariantIds];
    if (deletedImageUrls.length > 0 || restockedVariantIds.length > 0) {
      after(async () => {
        await Promise.allSettled(
          deletedImageUrls.map((url) => deleteCloudinaryImageByUrl(url))
        );

        if (restockedVariantIds.length > 0) {
          try {
            await sendRestockNotifications(restockedVariantIds);
          } catch (notificationError) {
            console.error(
              "Unable to process restock notifications:",
              notificationError
            );
          }
        }
      });
    }

    revalidatePath("/[locale]/admin", "page");
    revalidatePath("/[locale]/admin/inventory", "page");
    revalidateTag(STOREFRONT_FRAGRANCES_TAG, {expire: 0});
    revalidateTag(STOREFRONT_TESTIMONIALS_TAG, {expire: 0});
    return NextResponse.json({
      message:
        restockedVariantIds.length > 0
          ? "Product updated. Restock notifications are being processed."
          : "Product updated.",
      id: saved?.id
    });
  } catch (error) {
    return NextResponse.json(
      {message: error instanceof Error ? error.message : "Unable to update product"},
      {status: 400}
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    if (!(await isAdminRequest(request))) {
      return NextResponse.json({message: "Unauthorized"}, {status: 401});
    }

    const {id} = await context.params;
    if (!id) {
      return NextResponse.json({message: "Product ID is required"}, {status: 400});
    }

    const fragrance = await prisma.fragrance.findUnique({
      where: {id},
      select: {
        id: true,
        position: true,
        referenceImageUrl: true,
        images: {select: {url: true}},
        variants: {select: {id: true}},
        reviews: {select: {id: true}}
      }
    });

    if (!fragrance) {
      return NextResponse.json({message: "Product not found"}, {status: 404});
    }

    const variantIds = fragrance.variants.map((v) => v.id);
    const reviewIds = fragrance.reviews.map((r) => r.id);
    const imageUrls = [
      ...(fragrance.referenceImageUrl ? [fragrance.referenceImageUrl] : []),
      ...fragrance.images.map((img) => img.url)
    ];

    await prisma.$transaction(async (tx) => {
      // 1. Preserve order items history by unlinking variant foreign keys before deletion
      if (variantIds.length > 0) {
        await tx.orderItem.updateMany({
          where: {variantId: {in: variantIds}},
          data: {variantId: null}
        });
      }

      // 2. Remove testimonials referencing this fragrance or its reviews
      if (reviewIds.length > 0) {
        await tx.testimonial.deleteMany({
          where: {reviewId: {in: reviewIds}}
        });
        await tx.review.deleteMany({
          where: {id: {in: reviewIds}}
        });
      }
      await tx.testimonial.deleteMany({
        where: {fragranceId: id}
      });

      // 3. Remove restock requests and variants
      if (variantIds.length > 0) {
        await tx.restockRequest.deleteMany({
          where: {variantId: {in: variantIds}}
        });
        await tx.fragranceVariant.deleteMany({
          where: {id: {in: variantIds}}
        });
      }

      // 4. Remove ingredients, images, and collection connections
      await tx.fragranceIngredient.deleteMany({
        where: {fragranceId: id}
      });
      await tx.fragranceImage.deleteMany({
        where: {fragranceId: id}
      });
      await tx.fragranceCollection.deleteMany({
        where: {fragranceId: id}
      });

      // 5. Delete the fragrance itself
      await tx.fragrance.delete({where: {id}});

      // 6. Compact display positions for remaining fragrances
      await tx.fragrance.updateMany({
        where: {position: {gt: fragrance.position}},
        data: {position: {decrement: 1}}
      });
    });

    if (imageUrls.length > 0) {
      after(async () => {
        await Promise.allSettled(
          imageUrls.map((url) => deleteCloudinaryImageByUrl(url))
        );
      });
    }

    revalidatePath("/[locale]/admin", "page");
    revalidatePath("/[locale]/admin/inventory", "page");
    revalidateTag(STOREFRONT_FRAGRANCES_TAG, {expire: 0});
    revalidateTag(STOREFRONT_TESTIMONIALS_TAG, {expire: 0});
    return NextResponse.json({message: "Product deleted"});
  } catch (error) {
    console.error("Failed to delete admin fragrance:", error);
    return NextResponse.json(
      {message: error instanceof Error ? error.message : "Unable to delete product"},
      {status: 400}
    );
  }
}
