"use client";

import Link from "next/link";
import {useLocale, useTranslations} from "next-intl";
import {useEffect, useState} from "react";

export default function NewsletterConfirmationPage() {
  const locale = useLocale();
  const t = useTranslations("footer.newsletter");
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<"invalid" | "failed" | null>(null);

  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("subscribe");
    if (value && /^[a-f0-9]{64}$/.test(value)) {
      setToken(value);
    } else {
      setError("invalid");
    }
  }, []);

  async function confirm() {
    if (!token || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/newsletter/confirm", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({token})
      });
      if (!response.ok) {
        if (response.status === 400) {
          setToken(null);
          setError("invalid");
        } else {
          setError("failed");
        }
        return;
      }
      setToken(null);
      setConfirmed(true);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-[60vh] bg-bg px-gutter py-20 text-on-surface">
      <section className="mx-auto max-w-lg space-y-5 border border-outline bg-surface p-6 sm:p-8">
        <h1 className="font-serif text-3xl text-parchment">{t("confirmTitle")}</h1>
        <p role="status">
          {confirmed ? t("confirmed") : error === "invalid" ? t("invalidLink") :
            error === "failed" ? t("error") : t("confirmDescription")}
        </p>
        {token && (
          <button type="button" disabled={busy} onClick={() => void confirm()}
            className="label-caps border border-parchment bg-parchment px-5 py-3 text-surface-hi disabled:opacity-50">
            {busy ? t("confirming") : t("confirmButton")}
          </button>
        )}
        <Link href={"/" + locale} className="block w-fit text-gold underline">{t("returnToStore")}</Link>
      </section>
    </main>
  );
}
