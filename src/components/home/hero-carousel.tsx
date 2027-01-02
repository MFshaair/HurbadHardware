'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useReducedMotion } from 'framer-motion';
import { Link } from '@/lib/i18n/navigation';
import { Button } from '@/components/ui/button';
import type { BannerDTO } from '@/features/catalog/dto';
import { cn } from '@/lib/utils';

const INTERVAL_MS = 6000;

/** Autoplaying hero banner; pauses on hover/focus and stops entirely under prefers-reduced-motion (10 §2). */
export function HeroCarousel({ banners }: { banners: BannerDTO[] }) {
  const t = useTranslations('home');
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (banners.length < 2 || paused || reduced === true) return;
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % banners.length);
    }, INTERVAL_MS);
    return () => {
      clearInterval(id);
    };
  }, [banners.length, paused, reduced]);

  const banner = banners.at(index);
  if (banner === undefined) return null;

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label={t('heroLabel')}
      onMouseEnter={() => {
        setPaused(true);
      }}
      onMouseLeave={() => {
        setPaused(false);
      }}
      onFocusCapture={() => {
        setPaused(true);
      }}
      onBlurCapture={() => {
        setPaused(false);
      }}
      className="relative overflow-hidden rounded-lg bg-soft dark:bg-night-3"
    >
      <div
        role="group"
        aria-roledescription="slide"
        aria-label={t('slideLabel', { index: index + 1, total: banners.length })}
      >
        <div className="relative aspect-[4/5] w-full sm:aspect-video">
          <Image
            src={(banner.mobileImage ?? banner.image).url}
            alt={banner.image.alt}
            fill
            priority={index === 0}
            sizes="(max-width:640px) 100vw, 100vw"
            className="object-cover sm:hidden"
          />
          {/* Task 20 (M6): this pair must not both carry that eager-load prop — Next preloads both
              unconditionally regardless of which the sm:hidden/sm:block CSS pair actually shows,
              doubling LCP preload bytes. The mobile variant above keeps it — most of this
              market's traffic is mobile (02-architecture.md's target audience). */}
          <Image
            src={banner.image.url}
            alt={banner.image.alt}
            fill
            sizes="100vw"
            className="hidden object-cover sm:block"
          />
          <div className="absolute inset-0 flex flex-col justify-end gap-2 bg-gradient-to-t from-ink/70 to-transparent p-6 dark:from-night/80">
            <h2 className="font-display text-2xl font-semibold text-on-dark md:text-4xl">{banner.title}</h2>
            {banner.subtitle === null ? null : <p className="max-w-lg text-on-dark-2">{banner.subtitle}</p>}
            {banner.ctaHref === null || banner.ctaLabel === null ? null : (
              <Button asChild className="mt-2 w-fit">
                <Link href={banner.ctaHref}>{banner.ctaLabel}</Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {banners.length < 2 ? null : (
        <>
          <button
            type="button"
            aria-label={t('previousSlide')}
            onClick={() => {
              setIndex((i) => (i - 1 + banners.length) % banners.length);
            }}
            className="absolute start-2 top-1/2 -translate-y-1/2 rounded-full bg-card/80 p-2 text-ink"
          >
            <ChevronLeftIcon className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={t('nextSlide')}
            onClick={() => {
              setIndex((i) => (i + 1) % banners.length);
            }}
            className="absolute end-2 top-1/2 -translate-y-1/2 rounded-full bg-card/80 p-2 text-ink"
          >
            <ChevronRightIcon className="size-5" aria-hidden />
          </button>
          <ul className="absolute inset-x-0 bottom-2 flex justify-center gap-2">
            {banners.map((b, i) => (
              <li key={b.id}>
                <button
                  type="button"
                  aria-label={t('goToSlide', { index: i + 1 })}
                  aria-current={i === index}
                  onClick={() => {
                    setIndex(i);
                  }}
                  // A 24x24 CSS px hit target (WCAG 2.2 AA 2.5.8) around the small visual dot.
                  className="flex size-6 items-center justify-center"
                >
                  <span
                    aria-hidden
                    className={cn('size-2.5 rounded-full', i === index ? 'bg-primary' : 'bg-card/70')}
                  />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
