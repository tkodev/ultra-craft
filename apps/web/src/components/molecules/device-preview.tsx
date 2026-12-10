'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { Camera } from 'lucide-react';
import { useMutation } from '@tanstack/react-query';
import { Button, cn, cva } from '@ultra-craft/ui';
import { editorCopy as copy } from '@/constants/editor';

const styles = {
  root: cva('overflow-hidden rounded-lg border border-border bg-surface'),
  toolbar: cva('flex flex-wrap items-center justify-between gap-3 p-3 sm:px-4'),
  heading: cva('flex items-center gap-2 text-sm font-medium'),
  icon: cva('size-4 text-muted-foreground'),
  image: cva('h-auto w-full bg-background'),
  capture: cva('border-t border-border'),
  note: cva('text-xs leading-relaxed text-muted-foreground'),
  error: cva('px-4 pb-3 text-sm text-destructive'),
  timestamp: cva('p-3 text-xs text-muted-foreground sm:px-4'),
  titleGroup: cva('space-y-1'),
  saved: cva('max-h-full max-w-full object-contain'),
};

export function DevicePreview() {
  // hooks
  const [snapshot, setSnapshot] = useState<{ blob: Blob; capturedAt: string | null } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const capture = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/device/screen', { method: 'POST' });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(typeof error?.error === 'string' ? error.error : copy.captureUnavailable);
      }
      return { blob: await response.blob(), capturedAt: response.headers.get('x-captured-at') };
    },
    retry: false,
    onSuccess: setSnapshot,
  });

  useEffect(() => {
    if (!snapshot) return;
    const objectUrl = URL.createObjectURL(snapshot.blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [snapshot]);

  // render vars
  const capturedAt = Date.parse(snapshot?.capturedAt ?? '');
  const timestamp = Number.isFinite(capturedAt)
    ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: 'numeric', second: 'numeric' }).format(capturedAt)
    : null;

  // jsx
  return (
    <section aria-label={copy.screenTitle} className={cn(styles.root())}>
      <div className={cn(styles.toolbar())}>
        <div className={cn(styles.titleGroup())}>
          <h2 className={cn(styles.heading())}><Camera aria-hidden="true" className={cn(styles.icon())} />{copy.screenTitle}</h2>
          <p className={cn(styles.note())}>{copy.captureNote}</p>
        </div>
        <Button variant="secondary" disabled={capture.isPending} onClick={() => capture.mutate()}>
          {capture.isPending ? copy.capturing : copy.capture}
        </Button>
      </div>
      {capture.error && <p role="alert" className={cn(styles.error())}>{capture.error.message}</p>}
      {url && (
        <figure className={cn(styles.capture())}>
          <Image unoptimized src={url} width={1424} height={280} alt={copy.captureImage} className={cn(styles.image())} />
          {timestamp && <figcaption className={cn(styles.timestamp())}>{copy.captured} {timestamp}</figcaption>}
        </figure>
      )}
    </section>
  );
}

type SavedImageProps = { src: string; alt: string; size?: number; className?: string; fallback?: ReactNode };

export function SavedImage({ src, alt, size = 240, className, fallback }: SavedImageProps) {
  // hooks
  const [failedSource, setFailedSource] = useState<string | null>(null);

  // jsx
  return failedSource === src ? fallback ?? <span className={cn(styles.note())}>{copy.noImage}</span> : (
    <Image unoptimized src={src} alt={alt} width={size} height={size} draggable={false} className={cn(styles.saved(), className)} onError={() => setFailedSource(src)} />
  );
}
