"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useLanguage } from "@/i18n/language-provider";

type HomeContent = {
  promo: string;
  navHow: string;
  navServices: string;
  navForGroomers: string;
  navLogin: string;
  navMenu: string;
  navClose: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaPrimary: string;
  ctaSecondary: string;
  highlights: string[];
  stats: Array<{ value: string; label: string }>;
  howTitle: string;
  howSteps: Array<{ title: string; description: string }>;
  serviceTitle: string;
  services: Array<{ title: string; description: string; imageAlt: string }>;
  testimonialsTitle: string;
  carouselPrev: string;
  carouselNext: string;
  testimonials: Array<{ quote: string; author: string; meta: string }>;
  finalCtaTitle: string;
  finalCtaSubtitle: string;
  finalCtaButton: string;
  clientTitle: string;
  clientDescription: string;
  clientAction: string;
  groomerTitle: string;
  groomerDescription: string;
  groomerAction: string;
  adminTitle: string;
  adminDescription: string;
  adminAction: string;
};

const serviceImages = ["/service-bath.svg", "/service-trim.svg", "/service-mobile.svg"];

export default function Home() {
  const { t } = useLanguage();
  const home = t("home") as HomeContent;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [testimonialIndex, setTestimonialIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setTestimonialIndex((prev) => (prev + 1) % home.testimonials.length);
    }, 4200);
    return () => clearInterval(interval);
  }, [home.testimonials.length]);

  const activeTestimonial = home.testimonials[testimonialIndex];

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-10 px-6 pb-14 md:px-10">
      <div className="landing-promo mt-4 rounded-full px-5 py-2 text-center text-xs font-semibold md:text-sm">
        {home.promo}
      </div>

      <header className="landing-nav sticky top-2 z-20 rounded-2xl px-4 py-3 backdrop-blur md:px-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-lg font-semibold">PetGrooming RD</p>
          <nav className="hidden items-center gap-6 text-sm md:flex">
            <a href="#how">{home.navHow}</a>
            <a href="#services">{home.navServices}</a>
            <a href="#groomers">{home.navForGroomers}</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link className="landing-button-primary hidden text-sm md:inline-block" href="/login">
              {home.navLogin}
            </Link>
            <button
              type="button"
              className="landing-button-secondary text-xs md:hidden"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? home.navClose : home.navMenu}
            </button>
          </div>
        </div>
        <div className={`mobile-drawer ${mobileOpen ? "mobile-drawer-open" : ""}`}>
          <a href="#how" onClick={() => setMobileOpen(false)}>
            {home.navHow}
          </a>
          <a href="#services" onClick={() => setMobileOpen(false)}>
            {home.navServices}
          </a>
          <a href="#groomers" onClick={() => setMobileOpen(false)}>
            {home.navForGroomers}
          </a>
          <Link className="landing-button-primary mt-2 text-center text-sm" href="/login" onClick={() => setMobileOpen(false)}>
            {home.navLogin}
          </Link>
        </div>
      </header>

      <section className="landing-hero animate-rise grid gap-8 rounded-3xl p-6 md:grid-cols-[1.1fr_0.9fr] md:p-10">
        <div>
          <span className="badge">{home.badge}</span>
          <h1 className="mt-5 text-4xl font-semibold leading-tight md:text-6xl">{home.title}</h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-[var(--muted)] md:text-base">{home.subtitle}</p>

          <div className="mt-6 flex flex-wrap gap-3 text-sm font-semibold">
            <Link className="landing-button-primary" href="/register">
              {home.ctaPrimary}
            </Link>
            <Link className="landing-button-secondary" href="/groomer/application">
              {home.ctaSecondary}
            </Link>
          </div>

          <ul className="mt-6 grid gap-2 text-sm text-[var(--muted)]">
            {home.highlights.map((item) => (
              <li className="animate-stagger flex items-start gap-2" key={item}>
                <span aria-hidden className="mt-0.5 text-[var(--brand)]">
                  ●
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="landing-hero-art relative overflow-hidden rounded-2xl p-5">
          <Image
            src="/hero-grooming.svg"
            alt="Pet grooming booking illustration"
            width={700}
            height={560}
            className="h-full w-full object-cover"
            priority
          />
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {home.stats.map((stat) => (
          <article className="card animate-rise p-5" key={stat.label}>
            <p className="text-3xl font-semibold text-[var(--brand)]">{stat.value}</p>
            <p className="mt-1 text-sm text-[var(--muted)]">{stat.label}</p>
          </article>
        ))}
      </section>

      <section id="how">
        <h2 className="text-3xl font-semibold md:text-4xl">{home.howTitle}</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {home.howSteps.map((step) => (
            <article className="card animate-rise p-5" key={step.title}>
              <h3 className="text-xl font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{step.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="services">
        <h2 className="text-3xl font-semibold md:text-4xl">{home.serviceTitle}</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {home.services.map((service, index) => (
            <article className="card animate-rise overflow-hidden" key={service.title}>
              <Image
                src={serviceImages[index]}
                alt={service.imageAlt}
                width={560}
                height={360}
                className="h-44 w-full object-cover"
              />
              <div className="p-5">
                <h3 className="text-xl font-semibold">{service.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{service.description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-3xl font-semibold md:text-4xl">{home.testimonialsTitle}</h2>
        <article className="landing-carousel card mt-5 p-6">
          <p className="text-base leading-relaxed text-[var(--foreground)] md:text-lg">&ldquo;{activeTestimonial.quote}&rdquo;</p>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">{activeTestimonial.author}</p>
              <p className="text-xs text-[var(--muted)]">{activeTestimonial.meta}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="landing-button-secondary text-xs"
                onClick={() =>
                  setTestimonialIndex(
                    (prev) => (prev - 1 + home.testimonials.length) % home.testimonials.length,
                  )
                }
              >
                {home.carouselPrev}
              </button>
              <button
                type="button"
                className="landing-button-secondary text-xs"
                onClick={() => setTestimonialIndex((prev) => (prev + 1) % home.testimonials.length)}
              >
                {home.carouselNext}
              </button>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2">
            {home.testimonials.map((_, index) => (
              <button
                key={`dot-${index}`}
                type="button"
                aria-label={`testimonial-${index + 1}`}
                onClick={() => setTestimonialIndex(index)}
                className={`carousel-dot ${index === testimonialIndex ? "carousel-dot-active" : ""}`}
              />
            ))}
          </div>
        </article>
      </section>

      <section id="groomers" className="card grid gap-4 p-5 md:grid-cols-3">
        <div>
          <h2 className="text-2xl font-semibold">{home.clientTitle}</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">{home.clientDescription}</p>
          <Link className="mt-3 inline-block text-sm font-semibold underline" href="/client/dashboard">
            {home.clientAction}
          </Link>
        </div>
        <div>
          <h2 className="text-2xl font-semibold">{home.groomerTitle}</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">{home.groomerDescription}</p>
          <Link className="mt-3 inline-block text-sm font-semibold underline" href="/groomer/dashboard">
            {home.groomerAction}
          </Link>
        </div>
        <div>
          <h2 className="text-2xl font-semibold">{home.adminTitle}</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">{home.adminDescription}</p>
          <Link className="mt-3 inline-block text-sm font-semibold underline" href="/admin/dashboard">
            {home.adminAction}
          </Link>
        </div>
      </section>

      <section className="landing-cta card rounded-3xl p-7 text-center">
        <h3 className="text-3xl font-semibold">{home.finalCtaTitle}</h3>
        <p className="mt-2 text-sm text-[var(--muted)] md:text-base">{home.finalCtaSubtitle}</p>
        <Link className="landing-button-primary mt-5 inline-block" href="/register">
          {home.finalCtaButton}
        </Link>
      </section>
    </main>
  );
}
