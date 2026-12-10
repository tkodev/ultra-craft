'use client';

import { useSyncExternalStore } from 'react';

const breakpoint = '(min-width: 80rem)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(breakpoint);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function matches() {
  return window.matchMedia(breakpoint).matches;
}

/** Match the workspace's two-column inspector breakpoint. */
export function useInspectorSpace() {
  return useSyncExternalStore(subscribe, matches, () => false);
}
