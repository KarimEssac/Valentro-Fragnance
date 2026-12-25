ALTER TABLE "FragranceVariant"
  ADD COLUMN "unitCost" DECIMAL(10,2) CHECK ("unitCost" >= 0);

-- Preserve the actual line amount when product offers win at checkout.
ALTER TABLE "OrderItem" ADD COLUMN "discountedTotal" DECIMAL(10,2);
