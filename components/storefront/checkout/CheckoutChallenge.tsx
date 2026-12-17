"use client";

import Script from "next/script";
import {useEffect, useRef, useState} from "react";

type Turnstile = {
  render(container: HTMLDivElement, options: {
    sitekey: string;
    action: string;
    language: string;
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
  }): string;
  remove(widget: string): void;
  reset(widget: string): void;
};

export default function CheckoutChallenge({siteKey, locale, attempt, onToken}: {
  siteKey: string;
  locale: string;
  attempt: number;
  onToken: (token: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const turnstile = () => (window as Window & {turnstile?: Turnstile}).turnstile;

  useEffect(() => {
    const api = turnstile();
    if (!ready || !api || !container.current) return;
    const id = api.render(container.current, {
      sitekey: siteKey,
      action: "checkout",
      language: locale === "ar" ? "ar" : "en",
      callback: (token) => {
        setUnavailable(false);
        onToken(token);
      },
      "expired-callback": () => onToken(""),
      "error-callback": () => {
        onToken("");
        setUnavailable(true);
      }
    });
    widget.current = id;
    return () => {
      api.remove(id);
      widget.current = null;
    };
  }, [siteKey, locale, onToken, ready]);

  useEffect(() => {
    if (attempt > 0 && widget.current !== null) turnstile()?.reset(widget.current);
  }, [attempt]);

  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)} onError={() => setUnavailable(true)} />
      <div ref={container} />
      {unavailable && <p role="status" className="text-sm">The checkout security check is unavailable. Reload the page and try again.</p>}
    </>
  );
}
