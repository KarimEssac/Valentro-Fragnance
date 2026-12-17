ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE TABLE "CustomerSignInToken" (
    "tokenHash" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "CustomerSignInToken_expiresAt_idx" ON "CustomerSignInToken"("expiresAt");

CREATE TABLE "RequestLimit" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "count" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "RequestLimit_expiresAt_idx" ON "RequestLimit"("expiresAt");

ALTER TABLE "Order"
    ADD COLUMN "inventoryReserved" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "reservationExpiresAt" TIMESTAMP(3),
    ADD COLUMN "checkoutKey" TEXT,
    ADD COLUMN "reviewReasons" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE UNIQUE INDEX "Order_checkoutKey_key" ON "Order"("checkoutKey");
CREATE INDEX "Order_reservationExpiresAt_idx" ON "Order"("reservationExpiresAt");

INSERT INTO "User" ("id", "email", "passwordHash")
VALUES ('guest-order-owner', 'guest-orders@accounts.invalid', '');
