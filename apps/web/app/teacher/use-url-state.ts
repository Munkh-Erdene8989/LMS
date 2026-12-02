'use client';

import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/**
 * Filter/tab-ийн төлөвийг URL query-д хадгална (refresh, share, Back ажиллана). Анхдагч утгыг URL-д бичихгүй.
 * Дуудаж буй хуудас `<Suspense>`-д ороосон байх ёстой (`useSearchParams`).
 */
export function useUrlState(): { get: (key: string) => string | null; set: (patch: Record<string, string | null | undefined>) => void } {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const get = useCallback((key: string) => params.get(key), [params]);
  const set = useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === '') next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, router, pathname],
  );
  return { get, set };
}
