BEGIN;

CREATE TABLE "NewsletterConfirmation" (
    "tokenHash" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL
);

CREATE INDEX "NewsletterConfirmation_expiresAt_idx" ON "NewsletterConfirmation"("expiresAt");

DELETE FROM "NewsletterSubscriber"
WHERE "email" IN ('<script>alert(1)</script>@x.com', 'test@example.com');

UPDATE "Order"
SET "reservationExpiresAt" = GREATEST(
    "reservationExpiresAt",
    "instapayClaimedAt" + INTERVAL '72 hours'
)
WHERE "paymentMethod" = 'INSTAPAY'
  AND "status" = 'PENDING'
  AND "instapayClaimedAt" IS NOT NULL
  AND "instapayVerifiedAt" IS NULL
  AND "reservationExpiresAt" > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC');

COMMIT;
