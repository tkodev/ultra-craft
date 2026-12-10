'use client';

import { useId, useState, type ChangeEvent } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { bridgeApi, type ConfiguredWorkspace, type Profile } from '@ultra-craft/api';
import { bridgeInvalidations, useBridgeMutation } from '@ultra-craft/query';
import { Button, Checkbox, Field, Input, cn, cva } from '@ultra-craft/ui';
import { profileOptionsCopy as copy } from '@/constants/profile-options';
import { pngBase64 } from '@/utils/records';

const styles = {
  root: cva('group/options border-t border-border text-sm'),
  summary: cva('focus-ring flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-md text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden'),
  icon: cva('size-4 shrink-0'),
  chevron: cva('ml-auto size-4 transition-transform group-open/options:rotate-180'),
  stack: cva('grid gap-3 pb-1'),
  note: cva('text-sm text-muted-foreground'),
  check: cva('flex min-h-8 items-center gap-2'),
  controls: cva('grid gap-2'),
  error: cva('text-destructive'),
};

type ProfileOptionsProps = { view: ConfiguredWorkspace; profile: Profile };

function ProfileOptions({ view, profile }: ProfileOptionsProps) {
  // hooks
  const id = useId();
  const [showName, setShowName] = useState(profile.showName ?? true);
  const [icon, setIcon] = useState<string>();
  const [clearIcon, setClearIcon] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const mutation = useBridgeMutation(() => bridgeApi.workspaceAction('profile-presentation', {
    revision: view.revision, id: profile.id, showName,
    ...(icon ? { iconPng: icon } : {}), ...(clearIcon ? { clearIcon: true } : {}),
  }), bridgeInvalidations.workspace);

  // render vars
  const editable = view.phase === 'ready' && !view.sourceChanged;
  const disabled = !editable || mutation.isPending || reading;

  // handlers
  async function pickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setError('');
    setIcon(undefined);
    if (!file) return;
    setReading(true);
    try {
      setIcon(await pngBase64(file));
      setClearIcon(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.failed);
    } finally {
      setReading(false);
    }
  }

  // jsx
  return (
    <details className={cn(styles.root())}>
      <summary className={cn(styles.summary())}>
        <SlidersHorizontal className={cn(styles.icon())} aria-hidden="true" />
        {copy.options}
        <ChevronDown className={cn(styles.chevron())} aria-hidden="true" />
      </summary>
      <div className={cn(styles.stack())}>
        <div className={cn(styles.controls())}>
          <div className={cn(styles.check())}>
            <Checkbox id={`${id}-name`} checked={showName} disabled={disabled} onCheckedChange={(checked) => setShowName(checked === true)} />
            <label htmlFor={`${id}-name`}>{copy.showName}</label>
          </div>
          <Field label={copy.image}>
            {(control) => <Input {...control} type="file" accept="image/png" disabled={disabled} onChange={pickImage} />}
          </Field>
          {profile.hasIcon && <div className={cn(styles.check())}>
            <Checkbox id={`${id}-image`} checked={clearIcon} disabled={disabled} onCheckedChange={(checked) => { setClearIcon(checked === true); setIcon(undefined); setError(''); }} />
            <label htmlFor={`${id}-image`}>{copy.clear}</label>
          </div>}
        </div>
        <div><Button variant="secondary" disabled={disabled || Boolean(error)} onClick={() => mutation.mutate()}>{copy.save}</Button></div>
        {(error || mutation.error) && <p role="alert" className={cn(styles.error())}>{error || mutation.error?.message}</p>}
        {mutation.data?.configured && <p role="status" className={cn(styles.note())}>{copy.saved}</p>}
      </div>
    </details>
  );
}

export { ProfileOptions };
export type { ProfileOptionsProps };
