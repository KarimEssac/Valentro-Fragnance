"use client";

import {useEffect, useMemo, useRef, useState} from "react";

import OfflineSaleForm from "@/components/admin/OfflineSaleForm";
import ValentroSelect from "@/components/ui/ValentroSelect";
import type {AdminOrderRow} from "@/lib/admin-order-row";

type AddressSnapshot = {
  email?: string;
  firstName?: string;
  lastName?: string;
  address?: string;
  apartment?: string | null;
  city?: string;
  governorate?: string;
  postalCode?: string | null;
  phone?: string;
  country?: string;
};

type AdminOrdersClientProps = {
  locale: string;
  orders: AdminOrderRow[];
};

const statusOptions = [
  "ALL",
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED"
];

const editableStatuses = statusOptions.filter((option) => option !== "ALL");
const ORDERS_PER_PAGE = 10;
const dateRanges = [
  {days: 1, label: "Today"},
  {days: 7, label: "Last 7 days"},
  {days: 30, label: "Last 30 days"},
  {days: null, label: "All time"}
] as const;
const defaultDays = 30;
const timeZone = "Africa/Cairo";
const cairoDay = new Intl.DateTimeFormat("sv-SE", {timeZone});

function currentDay() {
  return cairoDay.format(new Date());
}

function visiblePages(currentPage: number, totalPages: number): (number | "ellipsis")[] {
  if (totalPages <= 7) {
    return Array.from({length: totalPages}, (_, index) => index + 1);
  }

  const pages: (number | "ellipsis")[] = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) pages.push("ellipsis");
  for (let page = start; page <= end; page += 1) {
    pages.push(page);
  }
  if (end < totalPages - 1) pages.push("ellipsis");

  pages.push(totalPages);
  return pages;
}

function StatusBadge({status, isOffline}: {status: string; isOffline: boolean}) {
  const classes: Record<string, string> = {
    PENDING: "border-gold/60 text-gold",
    CONFIRMED: "border-green-800/40 text-green-800",
    PROCESSING: "border-outline text-on-surface",
    SHIPPED: "border-parchment/30 text-parchment",
    DELIVERED: "border-green-700/40 text-green-700",
    CANCELLED: "border-red-700/40 text-red-700"
  };

  return (
    <span
      className={`label-caps inline-flex items-center border px-3 py-1 text-[10px] ${
        classes[status] ?? "border-outline text-on-surface"
      }`}
    >
      {isOffline && status === "DELIVERED" ? "Completed" : status.toLowerCase().replace("_", " ")}
    </span>
  );
}

function SummaryCard({
  label,
  value,
  tone = "default"
}: {
  label: string;
  value: number;
  tone?: "default" | "gold";
}) {
  return (
    <div className="flex h-28 flex-col justify-between border border-outline/55 bg-surface/70 p-4 transition-colors hover:border-gold/70 sm:h-36 sm:p-6">
      <p
        className={`label-caps text-[10px] sm:text-xs ${
          tone === "gold" ? "text-gold" : "text-on-surface/70"
        }`}
      >
        {label}
      </p>
      <p className="font-serif text-2xl leading-tight text-parchment sm:text-4xl">
        {value}
      </p>
    </div>
  );
}

function addressFromSnapshot(value: unknown): AddressSnapshot {
  if (!value || typeof value !== "object") return {};

  return value as AddressSnapshot;
}

export default function AdminOrdersClient({
  locale,
  orders
}: AdminOrdersClientProps) {
  const [orderRows, setOrderRows] = useState(orders);
  const [days, setDays] = useState<number | null>(defaultDays);
  const [today, setToday] = useState(currentDay);
  const detailsRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    orders[0]?.id ?? null
  );
  const [message, setMessage] = useState("");
  const [isUpdatingOrder, setIsUpdatingOrder] = useState(false);
  const [conversion, setConversion] = useState<{orderId: string; reason: string} | null>(null);
  const [recordingOfflineSale, setRecordingOfflineSale] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setToday(currentDay()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        timeZone,
        month: "short",
        day: "numeric",
        year: "numeric"
      }),
    [locale]
  );
  const currencyFormatter = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "EGP",
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
      }),
    [locale]
  );

  const periodOrders = useMemo(() => {
    if (days === null) return orderRows;

    // Count Cairo calendar days, including today, even across daylight saving changes.
    const start = new Date(today + "T00:00:00Z");
    start.setUTCDate(start.getUTCDate() - (days - 1));
    const firstDay = start.toISOString().slice(0, 10);
    return orderRows.filter((order) => {
      const day = cairoDay.format(new Date(order.createdAt));
      return day >= firstDay && day <= today;
    });
  }, [days, orderRows, today]);

  const filteredOrders = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return periodOrders.filter((order) => {
      const matchesStatus = status === "ALL" || order.status === status;
      const haystack = [
        order.id,
        order.shortId,
        order.customerName,
        order.customerEmail,
        order.status,
        order.paymentMethod,
        order.itemsPreview
      ]
        .join(" ")
        .toLowerCase();
      const matchesQuery = !normalizedQuery || haystack.includes(normalizedQuery);

      return matchesStatus && matchesQuery;
    });
  }, [periodOrders, query, status]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safePage - 1) * ORDERS_PER_PAGE;
  const paginatedOrders = useMemo(
    () => filteredOrders.slice(pageStartIndex, pageStartIndex + ORDERS_PER_PAGE),
    [filteredOrders, pageStartIndex]
  );
  const selectedOrder = paginatedOrders.find((order) => order.id === selectedOrderId) ??
    paginatedOrders[0] ?? null;
  const paginationItems = useMemo(
    () => visiblePages(safePage, totalPages),
    [safePage, totalPages]
  );

  const currentSummary = useMemo(
    () => ({
      total: periodOrders.length,
      pending: periodOrders.filter((order) => order.status === "PENDING").length,
      processing: periodOrders.filter((order) =>
        ["CONFIRMED", "PROCESSING"].includes(order.status)
      ).length,
      shipped: periodOrders.filter((order) => order.status === "SHIPPED").length,
      delivered: periodOrders.filter((order) => order.status === "DELIVERED").length
    }),
    [periodOrders]
  );

  function showDetails(orderId: string) {
    setSelectedOrderId(orderId);
    // Scroll after rendering so repeated clicks on the same order work too.
    window.requestAnimationFrame(() => {
      const details = detailsRef.current;
      if (!details || window.matchMedia("(min-width: 1280px)").matches) return;
      details.focus({preventScroll: true});
      details.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        block: "start",
        inline: "nearest"
      });
    });
  }

  function onOfflineSaleSaved(order: AdminOrderRow) {
    setToday(currentDay());
    setOrderRows((current) => [order, ...current.filter((row) => row.id !== order.id)]);
    setSelectedOrderId(order.id);
    setQuery("");
    setStatus("ALL");
    setCurrentPage(1);
    setRecordingOfflineSale(false);
    setMessage("Offline sale recorded.");
  }

  async function updateOrderStatus(order: AdminOrderRow, nextStatus: string) {
    const isDeletion = nextStatus === "DELETE";
    const wasShipped = order.status === "SHIPPED" || order.status === "DELIVERED";

    if (isDeletion || nextStatus === "CANCELLED") {
      if (order.isOffline) {
        if (!window.confirm("Cancel this sale and return its items to stock? Confirm the items are available to restock.")) return;
      } else {
        const action = isDeletion ? "Permanently delete this order and all its items?" : "Cancel this order?";
        const restock = order.status === "CANCELLED"
          ? ""
          : "\n\nThis restores the purchased quantities and releases any coupon use.";
        const returned = wasShipped ? "\n\nConfirm that all shipped items have been returned and can be restocked." : "";
        if (!window.confirm(action + restock + returned)) return;
      }
    }

    await updateOrder(order.id, isDeletion
      ? {action: "delete", stockReturned: wasShipped}
      : {status: nextStatus, stockReturned: wasShipped}
    );
  }

  async function updateOrder(
    orderId: string,
    payload: {status?: string; action?: string; reason?: string; stockReturned?: boolean}
  ) {
    setIsUpdatingOrder(true);
    setMessage("");

    try {
      const response = await fetch(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(payload)
      });
      const result = (await response.json()) as {
        message?: string;
        order?: Partial<AdminOrderRow>;
      };

      if (!response.ok) {
        throw new Error(result.message ?? "Unable to update order status");
      }

      if (payload.action === "delete") {
        setOrderRows((current) => current.filter((order) => order.id !== orderId));
        setSelectedOrderId((current) => current === orderId ? null : current);
        setConversion(null);
        setMessage("Order deleted.");
        return;
      }

      setOrderRows((current) =>
        current.map((order) =>
          order.id === orderId
            ? {...order, ...result.order}
            : order
        )
      );
      setMessage("Order updated.");
      if (payload.action === "convertToCash") setConversion(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update order");
    } finally {
      setIsUpdatingOrder(false);
    }
  }

  function renderDetails(order: AdminOrderRow) {
    const address = addressFromSnapshot(order.addressSnapshot);
    const conversionReason = conversion?.orderId === order.id ? conversion.reason : "";

    return (
      <aside
        id="order-details"
        ref={detailsRef}
        tabIndex={-1}
        aria-label={`Order details ${order.shortId}`}
        className="scroll-mt-20 border border-outline/60 bg-surface/70 p-5 focus-visible:outline-gold lg:scroll-mt-4 xl:sticky xl:top-8"
      >
        <div className="border-b border-outline/60 pb-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="label-caps mb-2 text-gold">{order.isOffline ? "Offline sale" : "Order Details"}</p>
              <h2 className="font-serif text-3xl leading-tight">{order.shortId}</h2>
            </div>
            <StatusBadge status={order.status} isOffline={order.isOffline} />
          </div>
          <p className="mt-3 text-sm text-on-surface/70">
            {dateFormatter.format(new Date(order.createdAt))}
          </p>
        </div>

        {!order.isOffline && (
          <div className="border-b border-outline/60 py-5">
            <p className="label-caps mb-3 text-gold">Payment</p>
            <p className="text-sm text-parchment">{order.paymentMethod === "INSTAPAY" ? "InstaPay" : "Cash on delivery"}</p>
            {Boolean(order.reviewReasons?.length) && (
              <ul aria-label="Order review" className="mt-2 space-y-1 text-xs text-gold">
                {order.reviewReasons?.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            )}
            {order.paymentMethod === "INSTAPAY" ? (
              <>
                <p className="mt-2 text-sm text-on-surface/75">
                  {order.instapayVerifiedAt ? "Transfer verified by admin" : order.instapayClaimedAt ? "Customer claims transfer sent — verify in InstaPay" : "Awaiting customer transfer claim"}
                </p>
                <p className="mt-2 break-all font-mono text-xs text-on-surface/65">Transfer note: {order.id}</p>
                {order.instapayClaimedAt && !order.instapayVerifiedAt && order.reservationExpiresAt && order.status !== "CANCELLED" && (
                  <p className="mt-2 text-xs text-gold">
                    Verify by {new Intl.DateTimeFormat(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone
                    }).format(new Date(order.reservationExpiresAt))} Cairo time.
                  </p>
                )}
                {!order.instapayVerifiedAt && order.status !== "CANCELLED" ? (
                  <div className="mt-4 space-y-3">
                    <button type="button" disabled={isUpdatingOrder} onClick={() => {
                      if (window.confirm("Have you independently found this transfer in InstaPay?")) updateOrder(order.id, {action: "verifyInstapay"});
                    }} className="label-caps min-h-10 w-full border border-gold px-3 text-gold disabled:opacity-50">Mark transfer verified</button>
                    <p className="text-xs leading-5 text-on-surface/65">After contacting the customer, you can switch this unverified order to cash on delivery.</p>
                    <input value={conversionReason} onChange={(event) => setConversion({orderId: order.id, reason: event.target.value})} maxLength={300} placeholder="Reason for changing payment method" aria-label="Reason for changing payment method" className="min-h-10 w-full border border-outline bg-surface-hi px-3 text-[16px] text-parchment lg:text-sm" />
                    <button type="button" disabled={isUpdatingOrder || conversionReason.trim().length < 5} onClick={() => updateOrder(order.id, {action: "convertToCash", reason: conversionReason})} className="label-caps min-h-10 w-full border border-outline px-3 disabled:opacity-50">Switch to cash on delivery</button>
                  </div>
                ) : null}
              </>
            ) : null}
            {order.paymentMethodChangedAt ? (
              <p className="mt-3 text-xs leading-5 text-on-surface/65">Changed from InstaPay on {dateFormatter.format(new Date(order.paymentMethodChangedAt))}. Reason: {order.paymentMethodChangeReason}</p>
            ) : null}
          </div>
        )}

        {order.isOffline ? (
          order.status !== "CANCELLED" && (
            <div className="border-b border-outline/60 py-5">
              <button type="button" disabled={isUpdatingOrder} onClick={() => void updateOrderStatus(order, "CANCELLED")}
                className="label-caps min-h-10 border border-outline px-3 text-parchment hover:border-gold disabled:opacity-50">
                Cancel sale
              </button>
            </div>
          )
        ) : (
          <>
            <div className="border-b border-outline/60 py-5">
              <label className="block">
                <span className="label-caps mb-2 block text-on-surface/70">
                  Move Status
                </span>
                <ValentroSelect
                  value={order.status}
                  disabled={isUpdatingOrder}
                  onChange={(event) => updateOrderStatus(order, event.target.value)}
                  className="min-h-11 bg-surface-hi max-lg:!text-[16px]"
                >
                  {editableStatuses.map((option) => (
                    <option
                      key={option}
                      value={option}
                      disabled={order.status === "CANCELLED" && option !== "CANCELLED"}
                    >
                      {option.toLowerCase().replace("_", " ")}
                    </option>
                  ))}
                  <option value="DELETE">Delete</option>
                </ValentroSelect>
              </label>
            </div>

            <div className="border-b border-outline/60 py-5">
              <p className="label-caps mb-3 text-gold">Customer</p>
              <p className="font-semibold text-parchment">{order.customerName}</p>
              <p className="mt-1 break-all text-sm text-on-surface/70">
                {order.customerEmail}
              </p>
              <p className="mt-3 text-sm text-on-surface/75">
                {[address.firstName, address.lastName].filter(Boolean).join(" ")}
              </p>
              <p className="mt-1 text-sm text-on-surface/75">{address.phone}</p>
            </div>

            <div className="border-b border-outline/60 py-5">
              <p className="label-caps mb-3 text-gold">Delivery Address</p>
              <div className="space-y-1 text-sm leading-6 text-on-surface/75">
                <p>{address.address}</p>
                {address.apartment ? <p>{address.apartment}</p> : null}
                <p>
                  {[address.city, address.governorate, address.postalCode]
                    .filter(Boolean)
                    .join(", ")}
                </p>
                <p>{address.country ?? "Egypt"}</p>
              </div>
            </div>
          </>
        )}

        <div className="border-b border-outline/60 py-5">
          <p className="label-caps mb-3 text-gold">Items</p>
          <div className="space-y-4">
            {order.items.map((item, index) => (
              <div
                key={`${item.fragranceName}-${item.sizeML}-${index}`}
                className="grid grid-cols-[1fr_auto] gap-4 text-sm"
              >
                <div>
                  <p className="font-semibold text-parchment">
                    {item.fragranceName}
                  </p>
                  <p className="mt-1 text-on-surface/65">
                    {item.collectionId ? "Collection" : `${item.sizeML}ml`} × {item.quantity} ·{" "}
                    {currencyFormatter.format(Number(item.unitPrice))}
                  </p>
                </div>
                <p className="font-semibold">
                  {currencyFormatter.format(Number(item.totalPrice))}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3 py-5 text-sm text-on-surface/75">
          <div className="flex justify-between gap-4">
            <span>{order.isOffline ? "Catalog total" : "Subtotal"}</span>
            <span>{currencyFormatter.format(Number(order.subtotal))}</span>
          </div>
          {(!order.isOffline || Number(order.discountAmount) !== 0) && (
            <div className="flex justify-between gap-4">
              <span>{order.isOffline ? "Price adjustment" : "Discount"}</span>
              <span>{currencyFormatter.format(Number(order.discountAmount) * (order.isOffline ? -1 : 1))}</span>
            </div>
          )}
          {Number(order.shippingAmount) > 0 ? (
            <div className="flex justify-between gap-4">
              <span>Shipping</span>
              <span>{currencyFormatter.format(Number(order.shippingAmount))}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-4 text-parchment">
            <span className="label-caps">Total</span>
            <span className="font-serif text-2xl">
              {currencyFormatter.format(Number(order.total))}
            </span>
          </div>
        </div>

        {order.notes ? (
          <div className="border-t border-outline/60 pt-5">
            <p className="label-caps mb-2 text-gold">Notes</p>
            <p className="text-sm leading-6 text-on-surface/75">{order.notes}</p>
          </div>
        ) : null}
      </aside>
    );
  }

  return (
    <section className="mx-auto w-full max-w-[1680px] px-gutter py-10 text-parchment sm:py-12 lg:px-8 xl:px-10">
      <header className="mb-12 border-b border-outline/70 pb-6">
        <p className="label-caps mb-3 text-gold">Admin Console</p>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-serif text-[clamp(2.4rem,5vw,4rem)] leading-tight">
            Order Management
          </h1>
          {!recordingOfflineSale && (
            <button type="button" onClick={() => setRecordingOfflineSale(true)}
              className="label-caps min-h-11 border border-parchment bg-parchment px-4 text-surface-hi hover:border-gold hover:bg-gold">
              Record offline sale
            </button>
          )}
        </div>
        <div className="mt-6 h-px w-16 bg-gold" />
      </header>

      {recordingOfflineSale && (
        <OfflineSaleForm locale={locale} onCancel={() => setRecordingOfflineSale(false)} onSaved={onOfflineSaleSaved} />
      )}

      <div
        role="group"
        aria-label="Filter orders by date"
        className="mb-5 grid grid-cols-2 gap-px border border-outline/60 bg-outline/60 min-[420px]:grid-cols-4 sm:w-fit"
      >
        {dateRanges.map((range) => (
          <button
            key={range.label}
            type="button"
            aria-pressed={days === range.days}
            onClick={() => {
              setDays(range.days);
              setCurrentPage(1);
            }}
            className={`min-h-11 px-2 text-sm font-medium transition-colors sm:px-5 ${
              days === range.days
                ? "bg-parchment text-surface-hi"
                : "bg-surface text-on-surface hover:text-gold"
            }`}
          >
            {range.label}
          </button>
        ))}
      </div>

      <section
        aria-label="Order status summary"
        className="mb-12 grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3 xl:grid-cols-5"
      >
        <SummaryCard label="Total Orders" value={currentSummary.total} />
        <SummaryCard label="Pending" value={currentSummary.pending} tone="gold" />
        <SummaryCard label="Processing" value={currentSummary.processing} />
        <SummaryCard label="Shipped" value={currentSummary.shipped} />
        <SummaryCard label="Completed" value={currentSummary.delivered} />
      </section>

      <section className="mb-10 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="relative w-full lg:max-w-xl">
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search order ID, customer, email, status, or item"
            className="w-full border-0 border-b border-outline bg-transparent px-0 pb-3 pl-9 text-base text-parchment outline-none placeholder:text-on-surface/50 focus:border-gold focus:ring-0"
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            className="absolute bottom-3 left-0 h-5 w-5 text-gold"
          >
            <path d="m21 21-4.3-4.3" />
            <circle cx="11" cy="11" r="7" />
          </svg>
        </div>

        <ValentroSelect
          wrapperClassName="sm:w-auto sm:min-w-48"
          className="max-lg:!text-[16px]"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setCurrentPage(1);
          }}
          aria-label="Filter orders by status"
        >
          {statusOptions.map((option) => (
            <option key={option} value={option} className="bg-surface text-parchment">
              {option === "ALL" ? "All Statuses" : option === "DELIVERED" ? "Completed" : option.toLowerCase().replace("_", " ")}
            </option>
          ))}
        </ValentroSelect>
      </section>

      {message ? (
        <p role="status" className="mb-6 border border-outline/60 bg-surface px-4 py-3 text-sm text-on-surface">
          {message}
        </p>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_390px]">
        <section className="min-w-0 border-t border-parchment pt-2">
          <div className="space-y-3 md:hidden">
            {paginatedOrders.length > 0 ? (
              paginatedOrders.map((order) => (
                <article
                  key={order.id}
                  className={`border border-outline/50 bg-surface/70 p-4 ${
                    selectedOrder?.id === order.id ? "border-gold" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-serif text-xl leading-tight">
                        {order.shortId}
                      </p>
                      <p className="mt-1 text-xs text-on-surface/65">
                        {dateFormatter.format(new Date(order.createdAt))}
                      </p>
                    </div>
                    <StatusBadge status={order.status} isOffline={order.isOffline} />
                  </div>
                  <p className="mt-2 text-xs text-gold">{order.isOffline ? "Offline sale" : order.paymentMethod === "INSTAPAY" ? order.instapayVerifiedAt ? "InstaPay verified" : order.instapayClaimedAt ? "InstaPay · customer claims paid" : "InstaPay · awaiting transfer" : "Cash on delivery"}</p>

                  {!order.isOffline && <div className="mt-4 min-w-0">
                    <p className="font-semibold text-parchment">
                      {order.customerName}
                    </p>
                    <p className="mt-1 break-all text-xs text-on-surface/65">
                      {order.customerEmail}
                    </p>
                  </div>}

                  <div className="mt-4 grid grid-cols-[1fr_auto] gap-4 text-sm">
                    <div className="min-w-0">
                      <p className="truncate text-on-surface/75">
                        {order.itemsPreview}
                      </p>
                      <p className="mt-1 text-xs text-on-surface/60">
                        {order.itemCount} items
                      </p>
                    </div>
                    <p className="font-serif text-lg">
                      {currencyFormatter.format(Number(order.total))}
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-controls="order-details"
                    onClick={() => showDetails(order.id)}
                    className="label-caps mt-4 min-h-10 w-full border border-outline text-gold transition-colors hover:border-gold hover:text-parchment"
                  >
                    View Details
                  </button>
                </article>
              ))
            ) : (
              <div className="border border-outline/50 bg-surface/70 px-4 py-10 text-center text-sm text-on-surface/70">
                No orders match the current filters.
              </div>
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-outline/70">
                  <th className="label-caps whitespace-nowrap py-4 pr-3 text-on-surface/70 xl:pr-4">Order ID</th>
                  <th className="label-caps whitespace-nowrap px-3 py-4 text-on-surface/70 xl:px-4">Date</th>
                  <th className="label-caps whitespace-nowrap px-3 py-4 text-on-surface/70 xl:px-4">Customer</th>
                  <th className="label-caps whitespace-nowrap px-3 py-4 text-on-surface/70 xl:px-4">Items</th>
                  <th className="label-caps whitespace-nowrap px-3 py-4 text-right text-on-surface/70 xl:px-4">Total</th>
                  <th className="label-caps whitespace-nowrap px-3 py-4 text-on-surface/70 xl:px-4">Status</th>
                  <th className="label-caps sticky right-0 z-10 whitespace-nowrap border-l border-outline/45 bg-surface-hi py-4 pl-4 pr-3 text-right text-on-surface/70 shadow-[-8px_0_16px_-12px_rgba(47,36,27,0.22)]">Action</th>
                </tr>
              </thead>
              <tbody className="text-sm text-parchment">
                {paginatedOrders.length > 0 ? (
                  paginatedOrders.map((order) => {
                    const isSelected = selectedOrder?.id === order.id;

                    return (
                      <tr
                        key={order.id}
                        className={`group border-b border-outline/35 transition-colors hover:bg-surface ${
                          isSelected ? "bg-surface" : ""
                        }`}
                      >
                        <td className="whitespace-nowrap py-4 pr-3 font-serif text-base xl:pr-4 xl:text-lg">{order.shortId}</td>
                        <td className="whitespace-nowrap px-3 py-4 text-on-surface/70 xl:px-4">
                          {dateFormatter.format(new Date(order.createdAt))}
                        </td>
                        <td className="max-w-[220px] px-3 py-4 xl:px-4">
                          <p className="truncate">{order.customerName}</p>
                          {order.customerEmail && <p className="mt-1 truncate text-xs text-on-surface/60">
                            {order.customerEmail}
                          </p>}
                        </td>
                        <td className="max-w-[220px] px-3 py-4 text-on-surface/75 xl:px-4">
                          <p className="truncate">{order.itemsPreview}</p>
                          <p className="mt-1 text-xs">{order.itemCount} items</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-4 text-right font-serif text-base xl:px-4 xl:text-lg">
                          {currencyFormatter.format(Number(order.total))}
                        </td>
                        <td className="px-3 py-4 xl:px-4">
                          <StatusBadge status={order.status} isOffline={order.isOffline} />
                          {!order.isOffline && <p className="mt-2 whitespace-nowrap text-xs text-gold">{order.paymentMethod === "INSTAPAY" ? order.instapayVerifiedAt ? "InstaPay verified" : order.instapayClaimedAt ? "InstaPay · claims paid" : "InstaPay · awaiting" : "Cash on delivery"}</p>}
                        </td>
                        <td
                          className={`sticky right-0 z-10 whitespace-nowrap border-l border-outline/35 py-4 pl-4 pr-3 text-right shadow-[-8px_0_16px_-12px_rgba(47,36,27,0.22)] transition-colors ${
                            isSelected ? "bg-surface" : "bg-surface-hi group-hover:bg-surface"
                          }`}
                        >
                          <button
                            type="button"
                            aria-controls="order-details"
                            onClick={() => showDetails(order.id)}
                            className="label-caps text-gold transition-colors hover:text-parchment"
                          >
                            Details
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-on-surface/70">
                      No orders match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex flex-col gap-4 text-on-surface/70 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <p className="label-caps">
                {filteredOrders.length === 0
                  ? `Showing 0 of ${periodOrders.length} orders`
                  : `Showing ${pageStartIndex + 1}–${pageStartIndex + paginatedOrders.length} of ${filteredOrders.length} orders${
                      filteredOrders.length !== periodOrders.length ? ` (${periodOrders.length} total)` : ""
                    }`}
              </p>
              {(query || status !== "ALL" || days !== defaultDays) && (
                <button
                  type="button"
                  onClick={() => {
                    setDays(defaultDays);
                    setQuery("");
                    setStatus("ALL");
                    setCurrentPage(1);
                  }}
                  className="label-caps text-gold transition-colors hover:text-parchment"
                >
                  Reset Filters
                </button>
              )}
            </div>

            {totalPages > 1 ? (
              <nav aria-label="Orders pagination" className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCurrentPage(safePage - 1)}
                  disabled={safePage === 1}
                  className="label-caps min-h-9 border border-outline px-3 text-parchment transition-colors hover:border-gold hover:text-gold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>
                {paginationItems.map((item, index) =>
                  item === "ellipsis" ? (
                    <span
                      key={`ellipsis-${index}`}
                      aria-hidden="true"
                      className="px-1 text-sm text-on-surface/50"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      aria-current={item === safePage ? "page" : undefined}
                      onClick={() => setCurrentPage(item)}
                      className={`label-caps min-h-9 min-w-9 border px-2.5 transition-colors ${
                        item === safePage
                          ? "border-gold bg-parchment text-surface-hi"
                          : "border-outline text-parchment hover:border-gold hover:text-gold"
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => setCurrentPage(safePage + 1)}
                  disabled={safePage === totalPages}
                  className="label-caps min-h-9 border border-outline px-3 text-parchment transition-colors hover:border-gold hover:text-gold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </nav>
            ) : null}
          </div>
        </section>

        {selectedOrder ? (
          renderDetails(selectedOrder)
        ) : (
          <aside className="border border-outline/60 bg-surface/70 p-5 text-sm text-on-surface/70">
            No order details to display.
          </aside>
        )}
      </div>
    </section>
  );
}
