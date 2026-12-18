import {NextResponse, type NextRequest} from "next/server";

import {isAdminRequest} from "@/lib/admin-auth";
import {csrfCookieName, validateCsrfToken} from "@/lib/csrf";
import {prisma} from "@/lib/prisma";

export async function DELETE(request: NextRequest, {params}: {params: Promise<{id: string}>}) {
  if (!(await isAdminRequest(request))) {
    return NextResponse.json({message: "Unauthorized"}, {status: 401});
  }
  if (!validateCsrfToken(request.headers.get("x-csrf-token"), request.cookies.get(csrfCookieName)?.value)) {
    return NextResponse.json({message: "Refresh the page and try again."}, {status: 403});
  }

  const {id} = await params;
  try {
    const removed = await prisma.restockRequest.deleteMany({where: {id, notifiedAt: null}});
    return NextResponse.json({
      message: removed.count ? "Restock request deleted." : "This request is already off the waitlist."
    });
  } catch {
    return NextResponse.json({message: "Unable to delete this restock request. Try again."}, {status: 500});
  }
}
