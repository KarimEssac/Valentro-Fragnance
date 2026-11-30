"use client";

import {useTranslations} from "next-intl";
import {useId, useState} from "react";

export default function ProductPackagingPreview({gender}: {gender: "HIM" | "HER" | "UNISEX"}) {
  const t = useTranslations("productPackaging");
  const playerId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const mediaPath = gender === "HER" ? "/packaging/women" : "/packaging/men";

  return (
    <div className="mb-6 border border-outline/70">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={playerId}
        onClick={() => setIsOpen((open) => !open)}
        className="group focus-gold flex min-h-12 w-full items-center gap-4 px-3 py-2 text-start transition-colors hover:bg-surface-hi sm:px-4"
      >
        <span className="flex-1 font-serif text-base text-parchment">
          {t("title")}
        </span>
        <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-outline text-xs text-gold group-hover:border-gold">
          {isOpen ? "−" : "▶"}
        </span>
      </button>

      <div id={playerId} hidden={!isOpen} className="border-t border-outline/70 px-4 pb-4 pt-5">
        {isOpen ? (
          <>
            <video
              src={`${mediaPath}.mp4`}
              poster={`${mediaPath}.jpg`}
              width={540}
              height={960}
              aria-label={t("title")}
              className="mx-auto block h-auto w-full max-w-[min(16rem,30svh)] bg-parchment"
              autoPlay
              muted
              playsInline
              controls
            />
            <p className="mx-auto mt-3 max-w-xs text-center text-xs leading-5 text-on-surface/75">
              {t("exampleNote")}
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
