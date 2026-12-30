BEGIN;

-- Only storefront checkouts stored under the shared guest account need linking.
CREATE TEMP TABLE guest_checkouts ON COMMIT DROP AS
SELECT "id", "createdAt",
       lower(btrim("addressSnapshot"->>'email')) AS email,
       nullif(btrim(concat_ws(' ', "addressSnapshot"->>'firstName',
                                  "addressSnapshot"->>'lastName')), '') AS name
FROM "Order"
WHERE "userId" = 'guest-order-owner'
  AND NOT "isOffline"
  AND btrim("addressSnapshot"->>'email') ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
  AND lower(btrim("addressSnapshot"->>'email')) NOT LIKE '%.invalid';

-- Match the passwordless customer sign-in flow. Keep existing profiles intact.
INSERT INTO "User" ("id", "email", "name", "passwordHash", "role", "createdAt")
SELECT gen_random_uuid()::text, first_order.email, first_order.name, '', 'CUSTOMER', first_order."createdAt"
FROM (
    SELECT DISTINCT ON (email) email, name, "createdAt"
    FROM guest_checkouts
    ORDER BY email, "createdAt", "id"
) AS first_order
WHERE NOT EXISTS (
    SELECT 1 FROM "User" u WHERE lower(btrim(u.email)) = first_order.email
)
ON CONFLICT ("email") DO NOTHING;

-- Skip ambiguous matches, admins and deleted accounts.
WITH customers AS (
    SELECT lower(btrim(email)) AS email, min("id") AS id
    FROM "User"
    GROUP BY lower(btrim(email))
    HAVING count(*) = 1 AND bool_and("role" = 'CUSTOMER' AND "deletedAt" IS NULL)
)
UPDATE "Order" o
SET "userId" = c.id
FROM guest_checkouts g
JOIN customers c ON c.email = g.email
WHERE o."id" = g."id" AND o."userId" = 'guest-order-owner' AND NOT o."isOffline";

COMMIT;
