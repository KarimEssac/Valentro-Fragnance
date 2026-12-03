import {NextResponse} from "next/server";
import type {NextRequest} from "next/server";
import {revalidateTag} from "next/cache";
import {Prisma} from "@prisma/client";

import {isAdminRequest} from "@/lib/admin-auth";
import {getCollectionOfferProducts, parseCollectionOfferForm} from "@/lib/admin-collection-offers";
import {uploadCollectionImages} from "@/lib/fragrance-images";
import {prisma} from "@/lib/prisma";
import {STOREFRONT_COLLECTIONS_TAG, STOREFRONT_FRAGRANCES_TAG} from "@/lib/cache-tags";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function PUT(request: NextRequest, context: RouteContext) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({message: "Unauthorized"}, {status: 401});
  }

  const {id} = await context.params;
  const where = {id, isOffer: true};

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({message: "Invalid request"}, {status: 400});
  }

  try {
    const {details, displayOrder, productIds, imageFiles} = parseCollectionOfferForm(form, {
      editing: true
    });
    const [existing] = await Promise.all([
      prisma.collection.findUnique({where, select: {id: true}}),
      getCollectionOfferProducts(productIds)
    ]);
    if (!existing) {
      return NextResponse.json({message: "Collection offer was not found"}, {status: 404});
    }

    const [coverImage] = await uploadCollectionImages(imageFiles.slice(0, 1), details.slug);

    const updated = await prisma.$transaction(async (tx) => {
      const collection = await tx.collection.findUnique({
        where,
        select: {position: true, fragrances: {select: {fragranceId: true}}}
      });
      if (!collection) return false;

      const existingProductIds = new Set(collection.fragrances.map(({fragranceId}) => fragranceId));
      const addedProductIds = productIds.filter((fragranceId) => !existingProductIds.has(fragranceId));
      if (productIds.length < 2 && (addedProductIds.length > 0 || productIds.length !== existingProductIds.size)) {
        throw new Error("Select at least two products for a collection offer");
      }

      const currentPosition = collection.position;
      let position = currentPosition;
      if (displayOrder !== null && displayOrder !== currentPosition) {
        const maximum = await tx.collection.aggregate({
          where: {isOffer: true},
          _max: {position: true}
        });
        position = Math.min(displayOrder, Math.max(1, maximum._max.position ?? 1));

        if (position !== currentPosition) {
          const movingEarlier = position < currentPosition;
          await tx.collection.updateMany({
            where: {
              id: {not: id},
              isOffer: true,
              position: movingEarlier
                ? {gte: position, lt: currentPosition}
                : {gt: currentPosition, lte: position}
            },
            data: {position: {increment: movingEarlier ? 1 : -1}}
          });
        }
      }

      await tx.collection.update({
        where,
        data: {
          ...details,
          position,
          ...(coverImage ? {coverImage} : {}),
          fragrances: {
            deleteMany: {fragranceId: {notIn: productIds}},
            create: addedProductIds.map((fragranceId) => ({fragrance: {connect: {id: fragranceId}}}))
          }
        },
        select: {id: true}
      });
      return true;
    }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});

    if (!updated) {
      return NextResponse.json({message: "Collection offer was not found"}, {status: 404});
    }

    revalidateTag(STOREFRONT_COLLECTIONS_TAG, {expire: 0});
    revalidateTag(STOREFRONT_FRAGRANCES_TAG, {expire: 0});
    return NextResponse.json({message: "Collection offer updated"});
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return NextResponse.json({message: "That slug or reference code is already in use"}, {status: 409});
      }
      if (error.code === "P2034") {
        return NextResponse.json({message: "Collections changed while saving. Try again."}, {status: 409});
      }
    }
    return NextResponse.json(
      {message: error instanceof Error ? error.message : "Unable to update collection offer"},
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
      return NextResponse.json({message: "Collection offer was not found"}, {status: 404});
    }

    const deleted = await prisma.$transaction(async (tx) => {
      const where = {id, isOffer: true};
      const collection = await tx.collection.findUnique({where, select: {position: true}});
      if (!collection) return false;

      await tx.collection.delete({where});
      await tx.collection.updateMany({
        where: {
          isOffer: true,
          position: {gt: collection.position}
        },
        data: {position: {decrement: 1}}
      });
      return true;
    }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});

    if (!deleted) {
      return NextResponse.json({message: "Collection offer was not found"}, {status: 404});
    }

    revalidateTag(STOREFRONT_COLLECTIONS_TAG, {expire: 0});
    return NextResponse.json({message: "Collection offer deleted"});
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({message: "Collections changed while deleting. Try again."}, {status: 409});
    }
    console.error("Failed to delete collection offer:", error);
    return NextResponse.json({message: "Unable to delete collection offer"}, {status: 400});
  }
}
