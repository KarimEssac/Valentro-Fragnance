import {NextResponse} from "next/server";
import type {NextRequest} from "next/server";
import {revalidatePath, revalidateTag} from "next/cache";
import {FragranceNote, Gender, ScentProfile, Sillage} from "@prisma/client";

import {isAdminRequest} from "@/lib/admin-auth";
import {parseUnitCost} from "@/lib/unit-cost";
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
import {STOREFRONT_FRAGRANCES_TAG} from "@/lib/cache-tags";

export const runtime = "nodejs";

const genderValues = new Set(Object.values(Gender));
const scentValues = new Set(Object.values(ScentProfile));
const sillageValues = new Set(Object.values(Sillage));
const seasonValues = new Set(["SPRING", "SUMMER", "FALL", "WINTER", "ALL_YEAR"]);

type IngredientInput = {
  name: string;
  category: string;
};

function text(form: FormData, key: string, label: string, max = 240) {
  const value = form.get(key);
  const result = typeof value === "string" ? value.trim() : "";
  if (!result) throw new Error(`${label} is required`);
  if (result.length > max) throw new Error(`${label} is too long`);
  return result;
}

function optionalText(form: FormData, key: string, fallback: string, max = 2000) {
  const value = form.get(key);
  const result = typeof value === "string" ? value.trim() : "";
  if (result.length > max) throw new Error(`${key} is too long`);
  return result || fallback;
}

function values(form: FormData, key: string, label = key) {
  const seen = new Set<string>();
  const entries = form
    .getAll(key)
    .map((value) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : ""))
    .filter(Boolean);

  if (entries.length > 30) throw new Error(`Too many ${label}`);

  return entries.filter((entry) => {
    if (entry.length > 120) throw new Error(`${label} entry is too long`);
    const normalized = entry.toLocaleLowerCase();
    if (seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  });
}

function finderRuleValues(
  form: FormData,
  key: string,
  label: string,
  allowedVerbs: readonly FinderRuleVerb[]
) {
  const entries = values(form, key, label);
  if (entries.some((entry) => {
    const rule = parseFinderRule(entry);
    return !rule || !allowedVerbs.includes(rule.verb);
  })) {
    throw new Error(`${label} must use a customer verb and a saved ingredient`);
  }
  return entries;
}

function ingredientInputs(form: FormData): IngredientInput[] {
  const raw = form.get("ingredients");
  let parsed: unknown;

  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return values(form, "ingredients", "ingredients").map((name) => ({
        name,
        category: inferIngredientCategory(name)
      }));
    }
  }

  if (!Array.isArray(parsed)) {
    return values(form, "ingredients", "ingredients").map((name) => ({
      name,
      category: inferIngredientCategory(name)
    }));
  }
  if (parsed.length > 30) throw new Error("Too many ingredients");

  const seen = new Set<string>();
  return parsed.flatMap((entry) => {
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

function positiveInt(form: FormData, key: string, label: string) {
  const number = Number(form.get(key));
  if (!Number.isInteger(number) || number < 0) {
    throw new Error(`${label} is invalid`);
  }
  return number;
}

function optionalPositiveInt(form: FormData, key: string, label: string) {
  const value = form.get(key);
  if (value === null || value === "") return null;

  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`${label} is invalid`);
  }
  return number;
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

function variantsFrom(form: FormData, slug: string) {
  const raw = form.get("variants");
  let parsed: unknown;

  try {
    parsed = typeof raw === "string" ? JSON.parse(raw) : null;
  } catch {
    throw new Error("Variants are invalid");
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("At least one size is required");
  }

  const sizes = new Set<number>();

  return parsed.map((variant, index) => {
    if (!variant || typeof variant !== "object") {
      throw new Error("Variant data is invalid");
    }

    const record = variant as Record<string, unknown>;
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
      sizeML,
      price: price.toFixed(2),
      unitCost: parseUnitCost(record.unitCost, sizeML),
      stock,
      sku: skuFrom(slug, sizeML)
    };
  });
}

export async function GET() {
  return NextResponse.json({message: "Use the admin inventory page"});
}

export async function POST(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({message: "Unauthorized"}, {status: 401});
  }

  let form: FormData;

  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({message: "Invalid request"}, {status: 400});
  }

  try {
    const slug = text(form, "slug", "Slug", 80);
    const nameEn = text(form, "nameEn", "English name");
    const nameAr = optionalText(form, "nameAr", nameEn);
    const taglineEn = text(form, "taglineEn", "English tagline", 300);
    const descriptionEn = text(form, "descriptionEn", "English description", 2000);
    const taglineAr = optionalText(form, "taglineAr", taglineEn, 300);
    const descriptionAr = optionalText(form, "descriptionAr", descriptionEn, 2000);
    const gender = text(form, "gender", "Gender") as Gender;
    const scentProfile = text(form, "scentProfile", "Scent profile") as ScentProfile;
    const sillage = text(form, "sillage", "Sillage") as Sillage;
    const displayOrder = optionalPositiveInt(form, "position", "Display order");
    const isPublished = form.get("isPublished");
    if (isPublished !== null && isPublished !== "true" && isPublished !== "false") {
      throw new Error("Display must be true or false");
    }

    if (!genderValues.has(gender)) throw new Error("Gender is invalid");
    if (!scentValues.has(scentProfile)) throw new Error("Scent profile is invalid");
    if (!sillageValues.has(sillage)) throw new Error("Sillage is invalid");

    const variants = variantsFrom(form, slug);
    const referenceFile = form.get("referenceImage");
    const [uploadedImages, referenceImageUrl, signatureCollection] = await Promise.all([
      uploadFragranceImages(
        form.getAll("images").filter((value): value is File => value instanceof File),
        slug
      ),
      uploadFragranceReferenceImage(referenceFile instanceof File ? referenceFile : null, slug),
      prisma.collection.findUnique({
        where: {slug: "signature-line"},
        select: {id: true}
      })
    ]);
    const selectedSeasons = values(form, "seasons").filter((season) =>
      seasonValues.has(season)
    );
    const finalSeasons = selectedSeasons.includes("ALL_YEAR")
      ? ["ALL_YEAR"]
      : selectedSeasons;
    const ingredients = ingredientInputs(form);
    await prisma.$transaction(async (tx) => {
      const maximumPosition = await tx.fragrance.aggregate({
        _max: {position: true}
      });
      const lastPosition = maximumPosition._max.position ?? 0;
      const targetPosition = displayOrder
        ? Math.min(displayOrder, lastPosition + 1)
        : lastPosition + 1;

      if (targetPosition <= lastPosition) {
        await tx.fragrance.updateMany({
          where: {position: {gte: targetPosition}},
          data: {position: {increment: 1}}
        });
      }

      await tx.fragrance.create({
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
          avoidIf: finderRuleValues(form, "avoidIf", "avoid-if rules", avoidanceVerbs),
          bestFor: [],
          seasons: finalSeasons,
          sillage,
          longevity: positiveInt(form, "longevity", "Longevity"),
          position: targetPosition,
          isPublished: isPublished !== "false",
          variants: {
            create: variants
          },
          ingredients: {
            create: ingredients.map((ingredient, index) => ({
              nameEn: ingredient.name,
              nameAr: ingredient.name,
              category: ingredient.category,
              note:
                index === 0
                  ? FragranceNote.TOP
                  : index === ingredients.length - 1
                    ? FragranceNote.BASE
                    : FragranceNote.MIDDLE
            }))
          },
          images: {
            create: uploadedImages.map((url, index) => ({
              url,
              altEn: `${nameEn} fragrance bottle`,
              altAr: `${nameAr} fragrance bottle`,
              position: index + 1,
              isPrimary: index === 0
            }))
          },
          collections: signatureCollection
            ? {
                create: {
                  collection: {
                    connect: {id: signatureCollection.id}
                  }
                }
              }
            : undefined
        },
        select: {id: true}
      });
    });

    revalidatePath("/[locale]/admin", "page");
    revalidatePath("/[locale]/admin/inventory", "page");
    revalidateTag(STOREFRONT_FRAGRANCES_TAG, {expire: 0});
    return NextResponse.json({message: "Product created"}, {status: 201});
  } catch (error) {
    return NextResponse.json(
      {message: error instanceof Error ? error.message : "Unable to create product"},
      {status: 400}
    );
  }
}
