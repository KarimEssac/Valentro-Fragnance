export const maxOfflineSaleTotal = 99_999_999.99;
export const offlineSaleRequestId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function isOfflineSalePrice(value: unknown): value is string {
  return typeof value === "string" && /^(?:\d{1,8}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value);
}

export type OfflineSaleChoice = {
  key: string;
  variantId: string | null;
  collectionId: string | null;
  nameEn: string;
  nameAr: string;
  sizeML: number;
  stock: number;
  unitPrice: string;
  inventory: {id: string; stock: number}[];
};
