"use client";

import {useRouter} from "next/navigation";
import {useState} from "react";

type IncidentOrder = {id: string; shortId: string; status: string};

export default function CancelPendingOrders({orders}: {orders: IncidentOrder[]}) {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [skipped, setSkipped] = useState<string[]>([]);
  const requestedIds = [...new Set(input.toUpperCase().split(/[\s,]+/).filter(Boolean))];
  const pending = orders.filter((order) => requestedIds.includes(order.shortId) && order.status === "PENDING");
  const canCancel = requestedIds.length > 0 && requestedIds.every((id) => {
    const matches = orders.filter((order) => order.shortId === id);
    return matches.length === 1 && matches[0].status === "PENDING";
  });

  async function cancelPendingOrders() {
    if (!canCancel || busy) return;
    if (!window.confirm("Cancel " + pending.length + " pending orders and release their reserved stock?")) return;

    setBusy(true);
    setMessage("");
    setSkipped([]);
    const failures: string[] = [];
    for (const order of pending) {
      try {
        const response = await fetch("/api/admin/orders/" + encodeURIComponent(order.id), {
          method: "PATCH",
          headers: {"Content-Type": "application/json"},
          body: JSON.stringify({action: "cancelPending"})
        });
        if (!response.ok) failures.push(order.shortId);
      } catch {
        failures.push(order.shortId);
      }
    }
    setMessage("Cancelled " + (pending.length - failures.length) + " pending orders.");
    setSkipped(failures);
    setInput(failures.join("\n"));
    setBusy(false);
    router.refresh();
  }

  return (
    <details className="mb-6 border border-outline/60 bg-surface p-4">
      <summary className="cursor-pointer font-semibold text-parchment">Cancel pending orders in bulk</summary>
      <label className="mt-4 block text-sm text-on-surface/75">
        Paste the displayed order IDs, separated by spaces, commas, or new lines.
        <textarea value={input} onChange={(event) => setInput(event.target.value)} disabled={busy}
          className="mt-2 block w-full border border-outline bg-bg p-3 text-parchment" rows={3} maxLength={4000} />
      </label>
      {requestedIds.length > 0 && !canCancel && (
        <p className="mt-2 text-sm text-gold">Every entered ID must match exactly one pending order.</p>
      )}
      <button type="button" onClick={() => void cancelPendingOrders()} disabled={!canCancel || busy}
        className="mt-3 border border-outline px-4 py-2 text-sm text-parchment disabled:opacity-50">
        {busy ? "Cancelling…" : "Cancel " + pending.length + " pending orders"}
      </button>
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
      {skipped.length > 0 && <p className="mt-2 text-sm text-gold">Refresh and review these orders: {skipped.join(", ")}</p>}
    </details>
  );
}
