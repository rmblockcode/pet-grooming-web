"use client";

import { useLanguage } from "@/i18n/language-provider";

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useLanguage();
  const common = t("common") as {
    language: string;
    english: string;
    spanish: string;
  };

  return (
    <div className="flex items-center gap-2 text-xs md:text-sm">
      <span className="text-[var(--muted)]">{common.language}</span>
      <button
        type="button"
        className={`rounded-full px-3 py-1 ${locale === "en" ? "bg-[var(--brand)] text-[var(--brand-contrast)]" : "card"}`}
        onClick={() => setLocale("en")}
      >
        {common.english}
      </button>
      <button
        type="button"
        className={`rounded-full px-3 py-1 ${locale === "es" ? "bg-[var(--brand)] text-[var(--brand-contrast)]" : "card"}`}
        onClick={() => setLocale("es")}
      >
        {common.spanish}
      </button>
    </div>
  );
}
