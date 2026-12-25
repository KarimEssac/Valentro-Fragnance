// Omitted fields from older editors preserve the saved cost. An empty field clears it.
export function parseUnitCost(value: unknown, sizeML: number) {
  if (value === undefined) return undefined;
  if (value === null || (typeof value === "string" && !value.trim())) return null;

  if (typeof value === "number" || typeof value === "string") {
    const amount = String(value).trim();
    if (/^(?:\d{1,8}(?:\.\d{1,2})?|\.\d{1,2})$/.test(amount)) return amount;
  }

  throw new Error(`${sizeML}ML unit cost must be between 0 and 99,999,999.99 EGP with up to two decimal places.`);
}
