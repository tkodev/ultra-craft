'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTransition } from 'react';
import type { Profile } from '@ultra-craft/api';

/** Resolve the profile named in the URL, then the default or first profile. */
export function getSelectedProfile(profiles: readonly Profile[], id: string | null) {
  return profiles.find((profile) => String(profile.id) === id) ?? profiles.find((profile) => profile.preferred) ?? profiles[0];
}

/** Keep editor context shareable without changing the active hardware profile. */
export function useSelection() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const select = (values: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(values)) {
      if (value === null) next.delete(key); else next.set(key, value);
    }
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  return { params, select, pending };
}
