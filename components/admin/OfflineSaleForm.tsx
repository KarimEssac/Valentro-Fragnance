"use client";

import {useEffect, useRef, useState} from "react";
import type {FormEvent} from "react";

import ValentroSelect from "@/components/ui/ValentroSelect";
import type {AdminOrderRow} from "@/lib/admin-order-row";
import {isOfflineSalePrice, type OfflineSaleChoice} from "@/lib/offline-sale";

type SaleLine = {choice: OfflineSaleChoice; quantity: number};

type Props = {
  locale: string;
  onCancel: () => void;
  onSaved: (order: AdminOrderRow) => void;
};

export default function OfflineSaleForm({locale, onCancel, onSaved}: Props) {
  const [choices, setChoices] = useState<OfflineSaleChoice[]>([]);
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [selectedKey, setSelectedKey] = useState("");
  const [quantityInput, setQuantityInput] = useState("1");
  const [priceOverride, setPriceOverride] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [catalogRevision, setCatalogRevision] = useState(0);
  const requestId = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/admin/orders/offline", {signal: controller.signal});
        if (!response.ok) throw new Error("Unable to load products for this sale.");
        const data = await response.json() as {choices: OfflineSaleChoice[]};
        setChoices(data.choices);
      } catch {
        if (!controller.signal.aborted) setError("Unable to load products for this sale.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [catalogRevision]);

  const currency = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EGP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
  const byKey = new Map(choices.map((choice) => [choice.key, choice]));
  const selected = byKey.get(selectedKey);
  const saleLines = lines.map((line) => ({...line, choice: byKey.get(line.choice.key) ?? line.choice}));
  const stockByVariant = new Map(choices.flatMap((choice) =>
    choice.inventory.map((variant) => [variant.id, variant.stock] as const)
  ));
  const unitsByVariant = new Map<string, number>();
  for (const {choice, quantity} of saleLines) {
    for (const variant of choice.inventory) {
      unitsByVariant.set(variant.id, (unitsByVariant.get(variant.id) ?? 0) + quantity);
    }
  }

  function remaining(choice: OfflineSaleChoice) {
    if (!byKey.has(choice.key)) return 0;
    return Math.max(0, Math.min(choice.stock, ...choice.inventory.map(({id}) =>
      (stockByVariant.get(id) ?? 0) - (unitsByVariant.get(id) ?? 0)
    )));
  }

  function itemName(choice: OfflineSaleChoice) {
    const name = locale === "ar" ? choice.nameAr : choice.nameEn;
    return name + (choice.collectionId ? " · Collection" : " · " + choice.sizeML + "ml");
  }

  function addItem() {
    if (!selected || !canAdd) return;
    setLines((current) => current.some((line) => line.choice.key === selected.key)
      ? current.map((line) => line.choice.key === selected.key
          ? {choice: selected, quantity: line.quantity + quantity}
          : line)
      : [...current, {choice: selected, quantity}]);
    setQuantityInput("1");
    setError("");
  }

  function changeQuantity(key: string, change: number) {
    setLines((current) => current.map((line) => line.choice.key === key
      ? {...line, quantity: line.quantity + change}
      : line));
    setError("");
  }

  function refreshCatalog() {
    setLoading(true);
    setCatalogRevision((revision) => revision + 1);
  }

  const quantity = Number(quantityInput);
  const canAdd = !!selected && Number.isInteger(quantity) && quantity >= 1 && quantity <= remaining(selected);
  const catalogCents = saleLines.reduce(
    (sum, {choice, quantity: lineQuantity}) => sum + Math.round(Number(choice.unitPrice) * 100) * lineQuantity,
    0
  );
  const catalogTotal = (catalogCents / 100).toFixed(2);
  const finalPrice = priceOverride ?? catalogTotal;
  const hasStock = saleLines.every(({choice}) => byKey.has(choice.key)) &&
    [...unitsByVariant].every(([id, units]) => units <= (stockByVariant.get(id) ?? 0));
  const canSave = !loading && !saving && hasStock && saleLines.length > 0 && isOfflineSalePrice(finalPrice);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError("");
    requestId.current ??= window.crypto.randomUUID();

    try {
      const csrf = await fetch("/api/orders/csrf", {cache: "no-store"});
      const {token} = await csrf.json() as {token?: string};
      if (!csrf.ok || !token) throw new Error("Unable to verify this request. Please try again.");

      const response = await fetch("/api/admin/orders/offline", {
        method: "POST",
        headers: {"Content-Type": "application/json", "X-CSRF-Token": token},
        body: JSON.stringify({
          items: saleLines.map(({choice, quantity: lineQuantity}) => ({
            variantId: choice.variantId,
            collectionId: choice.collectionId,
            quantity: lineQuantity
          })),
          finalPrice,
          requestId: requestId.current,
          locale
        })
      });
      const result = await response.json() as {order?: AdminOrderRow; message?: string};
      if (!response.ok || !result.order) {
        if (response.status === 409) refreshCatalog();
        throw new Error(result.message ?? "Unable to record this sale. Please try again.");
      }
      onSaved(result.order);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to record this sale.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="mb-10 space-y-5 border border-outline/60 bg-surface p-4 sm:p-6" aria-labelledby="offline-sale-heading">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="offline-sale-heading" className="font-serif text-2xl">Record offline sale</h2>
          <p className="mt-1 text-sm text-on-surface/70">Choose the items sold and enter the amount received.</p>
        </div>
        <button type="button" disabled={saving} onClick={onCancel}
          className="label-caps min-h-9 border border-outline px-3 hover:border-gold disabled:opacity-50">
          Close
        </button>
      </div>

      <fieldset disabled={saving} className="space-y-5 disabled:opacity-60">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_auto] sm:items-end">
          <label className="min-w-0">
            <span className="label-caps mb-2 block text-on-surface/70">Product or collection</span>
            <ValentroSelect value={selectedKey} disabled={loading} onChange={(event) => {
              setSelectedKey(event.target.value);
              setQuantityInput("1");
            }}>
              <option value="">{loading ? "Loading products…" : "Choose an item"}</option>
              {[...choices].sort((left, right) => itemName(left).localeCompare(itemName(right), locale)).map((choice) => (
                <option key={choice.key} value={choice.key}>
                  {itemName(choice)} · {currency.format(Number(choice.unitPrice))}
                </option>
              ))}
            </ValentroSelect>
          </label>
          <label>
            <span className="label-caps mb-2 block text-on-surface/70">Quantity</span>
            <input type="number" inputMode="numeric" min={1} step={1} value={quantityInput}
              onChange={(event) => setQuantityInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (!loading) addItem();
                }
              }}
              className="h-10 w-full border border-outline bg-bg px-3 text-parchment" />
          </label>
          <button type="button" disabled={!canAdd || loading} onClick={addItem}
            className="label-caps h-10 border border-parchment px-4 text-parchment hover:border-gold disabled:opacity-50">
            Add item
          </button>
        </div>
        {selected && <p className="text-xs text-on-surface/70">{remaining(selected)} available to add</p>}

        {saleLines.length > 0 && (
          <ul className="divide-y divide-outline/50 border-y border-outline/50">
            {saleLines.map(({choice, quantity: lineQuantity}) => (
              <li key={choice.key} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1 basis-44 font-semibold">{itemName(choice)}</span>
                <div className="flex items-center gap-3">
                  <div className="flex items-center border border-outline">
                    <button type="button" aria-label={"Decrease quantity of " + itemName(choice)}
                      disabled={lineQuantity <= 1} onClick={() => changeQuantity(choice.key, -1)}
                      className="h-8 w-8 hover:text-gold disabled:opacity-50">−</button>
                    <span className="min-w-9 px-1 text-center">{lineQuantity}</span>
                    <button type="button" aria-label={"Increase quantity of " + itemName(choice)}
                      disabled={loading || remaining(choice) < 1} onClick={() => changeQuantity(choice.key, 1)}
                      className="h-8 w-8 hover:text-gold disabled:opacity-50">+</button>
                  </div>
                  <span className="min-w-20 text-right tabular-nums">{currency.format(Number(choice.unitPrice) * lineQuantity)}</span>
                  <button type="button" onClick={() => setLines((current) => current.filter((line) => line.choice.key !== choice.key))}
                    aria-label={"Remove " + itemName(choice)} className="text-xs text-on-surface/70 underline hover:text-parchment">
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="label-caps text-on-surface/70">Catalog total</p>
            <p className="font-serif text-2xl tabular-nums">{currency.format(Number(catalogTotal))}</p>
          </div>
          <label className="w-full sm:w-48">
            <span className="label-caps mb-2 block text-on-surface/70">Final price (EGP)</span>
            <input inputMode="decimal" value={finalPrice}
              onChange={(event) => setPriceOverride(event.target.value)} maxLength={11}
              className="h-10 w-full border border-outline bg-bg px-3 text-parchment" />
          </label>
          {priceOverride !== null && (
            <button type="button" onClick={() => setPriceOverride(null)} className="text-sm text-gold underline">
              Use catalog total
            </button>
          )}
          <button type="submit" disabled={!canSave}
            className="label-caps min-h-10 bg-parchment px-5 text-surface-hi hover:bg-gold disabled:opacity-50">
            {saving ? "Recording…" : "Record sale"}
          </button>
        </div>
      </fieldset>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {error && !loading && choices.length === 0 && (
        <button type="button" onClick={() => {setError(""); refreshCatalog();}} className="text-sm text-gold underline">
          Reload products
        </button>
      )}
      {!loading && !error && choices.length === 0 && <p className="text-sm text-on-surface/65">No products with stock are available.</p>}
      {!hasStock && !loading && <p className="text-sm text-gold">Adjust the quantities or remove unavailable items.</p>}
    </form>
  );
}
