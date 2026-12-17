"use client";

import {signIn} from "next-auth/react";
import {useLocale} from "next-intl";
import {useSearchParams} from "next/navigation";
import {useEffect, useState} from "react";
import type {FormEvent} from "react";

const fieldClass = "mt-2 h-11 w-full border-0 border-b border-outline bg-surface-hi px-3 text-sm text-parchment outline-none focus:border-gold";

export default function LoginClient({defaultCallbackUrl}: {defaultCallbackUrl?: string}) {
  const locale = useLocale();
  const searchParams = useSearchParams();
  const callbackPath = searchParams.get("callbackUrl") ?? defaultCallbackUrl ?? `/${locale}`;
  const callbackUrl = /^\/(?![\/\\])/.test(callbackPath) && !callbackPath.includes("\\") ? callbackPath : `/${locale}`;
  const [staffMode, setStaffMode] = useState(callbackUrl.startsWith(`/${locale}/admin`));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [status, setStatus] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const linkToken = new URLSearchParams(window.location.hash.slice(1)).get("sign-in");
    if (linkToken && /^[a-f0-9]{64}$/.test(linkToken)) {
      setToken(linkToken);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setStatus("");
    try {
      if (staffMode || token) {
        const result = await signIn("credentials", {
          ...(token ? {token} : {email, password}),
          redirect: false,
          callbackUrl
        });
        if (result?.ok && !result.error && result.url) {
          window.location.assign(result.url);
          return;
        }
        if (token) setToken("");
        setStatus(token ? "This sign-in link has expired or was already used. Request a new link." : "Unable to sign in.");
        return;
      }

      const response = await fetch("/api/auth/email-link", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({email, locale, callbackUrl})
      });
      const data = await response.json() as {message?: string};
      setStatus(data.message ?? "Unable to request a sign-in link.");
    } catch {
      setStatus("Unable to sign in right now. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-7 space-y-5">
      {!token && (
        <label className="block">
          <span className="label-caps text-on-surface/75">Email Address</span>
          <input required type="email" autoComplete="email" maxLength={254} value={email}
            onChange={(event) => setEmail(event.target.value)} className={fieldClass} />
        </label>
      )}
      {!token && staffMode && (
        <label className="block">
          <span className="label-caps text-on-surface/75">Password</span>
          <input required type="password" autoComplete="current-password" maxLength={80} value={password}
            onChange={(event) => setPassword(event.target.value)} className={fieldClass} />
        </label>
      )}
      {status && <p role="status" className="border border-outline bg-bg px-4 py-3 text-sm text-on-surface">{status}</p>}
      <button type="submit" disabled={isSubmitting}
        className="label-caps flex min-h-12 w-full items-center justify-center border border-parchment bg-parchment px-8 text-surface-hi hover:bg-gold disabled:opacity-60">
        {isSubmitting ? "Please wait…" : token || staffMode ? "Sign In" : "Email Me a Sign-in Link"}
      </button>
      {!token && (
        <button type="button" disabled={isSubmitting} onClick={() => {setStaffMode(!staffMode); setStatus("");}}
          className="text-sm text-on-surface/75 underline">
          {staffMode ? "Customer sign-in" : "Staff sign-in"}
        </button>
      )}
    </form>
  );
}
