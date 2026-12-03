import {NextResponse} from "next/server";
import type {NextRequest} from "next/server";
import {revalidateTag} from "next/cache";
import {Prisma} from "@prisma/client";

import {isAdminRequest} from "@/lib/admin-auth";
import {getCollectionOfferProducts, parseCollectionOfferForm} from "@/lib/admin-collection-offers";
import {uploadCollectionImages} from "@/lib/fragrance-images";
import {prisma} from "@/lib/prisma";
import {STOREFRONT_COLLECTIONS_TAG} from "@/lib/cache-tags";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({message: "Unauthorized"}, {status: 401});
  }

  const collections = await prisma.collection.findMany({
    where: {isOffer: true},
    orderBy: [{position: "asc"}, {createdAt: "desc"}],
    include: {
      fragrances: {
        include: {
          fragrance: {
            select: {
              id: true,
              nameEn: true,
              variants: {
                orderBy: {price: "asc"},
                select: {price: true}
              },
              images: {
                orderBy: [{isPrimary: "desc"}, {position: "asc"}],
                take: 1,
                select: {url: true}
              }
            }
          }
        }
      }
    }
  });

  return NextResponse.json({
    collections: collections.map((collection) => ({
      id: collection.id,
      slug: collection.slug,
      code: collection.code,
      nameEn: collection.nameEn,
      descriptionEn: collection.descriptionEn,
      coverImage: collection.coverImage,
      offerPrice: collection.offerPrice?.toString() ?? null,
      isPublished: collection.isPublished,
      position: collection.position,
      products: collection.fragrances.map(({fragrance}) => ({
        id: fragrance.id,
        nameEn: fragrance.nameEn,
        image: fragrance.images[0]?.url ?? null,
        price: fragrance.variants[0]?.price.toString() ?? null
      }))
    }))
  });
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
    const {details, displayOrder, productIds, imageFiles} = parseCollectionOfferForm(form);
    const selectedProducts = await getCollectionOfferProducts(productIds);
    const uploadedImages = await uploadCollectionImages(imageFiles, details.slug);
    const coverImage = uploadedImages[0] ?? selectedProducts[0]?.images[0]?.url;
    if (!coverImage) throw new Error("Add a collection image or choose products with images");

    await prisma.$transaction(async (tx) => {
      const maximumPosition = await tx.collection.aggregate({
        where: {isOffer: true},
        _max: {position: true}
      });
      const lastPosition = maximumPosition._max.position ?? 0;
      const targetPosition = displayOrder
        ? Math.min(displayOrder, lastPosition + 1)
        : lastPosition + 1;

      if (targetPosition <= lastPosition) {
        await tx.collection.updateMany({
          where: {
            isOffer: true,
            position: {gte: targetPosition}
          },
          data: {position: {increment: 1}}
        });
      }

      await tx.collection.create({
        data: {
          ...details,
          coverImage,
          isOffer: true,
          position: targetPosition,
          fragrances: {
            create: productIds.map((fragranceId) => ({
              fragrance: {connect: {id: fragranceId}}
            }))
          }
        },
        select: {id: true}
      });
    }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});

    revalidateTag(STOREFRONT_COLLECTIONS_TAG, {expire: 0});
    return NextResponse.json({message: "Collection offer created"}, {status: 201});
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({message: "Collections changed while saving. Try again."}, {status: 409});
    }
    return NextResponse.json(
      {message: error instanceof Error ? error.message : "Unable to create collection offer"},
      {status: 400}
    );
  }
}
