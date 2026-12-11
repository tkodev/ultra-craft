'use client';

import { useEffect, useId, useState, type ChangeEvent, type ReactNode, type Ref } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { X } from 'lucide-react';
import type { ConfiguredWorkspace, Profile } from '@ultra-craft/api';
import { Button, CardContent, Checkbox, DialogFooter, Input, cn, cva } from '@ultra-craft/ui';
import { profileOptionsCopy as copy } from '@/constants/profile-options';
import { configurationCopy } from '@/constants/editor';
import { profilesCopy } from '@/constants/profiles';
import { pngBase64 } from '@/utils/records';
import { ResponsiveInspector } from '@/components/molecules/responsive-inspector';

const styles = {
  stack: cva('grid gap-4'),
  check: cva('flex min-h-8 items-center gap-2 text-sm'),
  error: cva('text-sm text-destructive'),
  actions: cva('justify-start'),
};

type ProfilePresentation = { revision: string; iconPng?: string; clearIcon: boolean };
type ProfileOptionsProps = {
  view: ConfiguredWorkspace;
  profile: Profile;
  desktop: boolean;
  open: boolean;
  headingRef: Ref<HTMLHeadingElement>;
  actions: ReactNode;
  disabled?: boolean;
  saving: boolean;
  saveError?: string;
  onSave: (values: ProfilePresentation) => void;
  onDismiss: () => void;
};

export function ProfileOptions({ view, profile, desktop, open, headingRef, actions, disabled: parentDisabled, saving, saveError, onSave, onDismiss }: ProfileOptionsProps) {
  // hooks
  const id = useId();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const form = useForm<ProfilePresentation>({ defaultValues: { revision: view.revision, clearIcon: false } });
  const { reset, formState: { isDirty } } = form;
  const [iconPng, clearIcon] = useWatch({ control: form.control, name: ['iconPng', 'clearIcon'] });

  // render vars
  const editable = view.phase === 'ready' && !view.sourceChanged;
  const busy = saving || reading;
  const disabled = parentDisabled || !editable || busy;

  useEffect(() => {
    if (!isDirty && !busy) reset({ revision: view.revision, clearIcon: false });
  }, [isDirty, busy, reset, view.revision]);

  // handlers
  function dismiss() {
    if (!busy) onDismiss();
  }

  async function pickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setError('');
    form.setValue('iconPng', undefined, { shouldDirty: true });
    if (!file) return;
    setReading(true);
    try {
      form.setValue('iconPng', await pngBase64(file), { shouldDirty: true });
      form.setValue('clearIcon', false, { shouldDirty: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.failed);
    } finally {
      setReading(false);
    }
  }

  const submit = form.handleSubmit((values) => {
    if (disabled || error || (!values.iconPng && !values.clearIcon)) return;
    onSave(values);
  });

  // jsx
  if (!open) return null;
  return (
    <ResponsiveInspector ref={headingRef} {...(desktop ? { mode: 'side' } : { mode: 'dialog', onDismiss: dismiss })}
      title={configurationCopy.optionsTitle(profile.name || profilesCopy.unnamedProfile)}
      actions={<>{actions}{!desktop && <Button variant="ghost" size="icon" aria-label={copy.close} disabled={busy} onClick={dismiss}><X aria-hidden="true" /></Button>}</>}
    >
      <CardContent asChild className={cn(styles.stack())}>
        <form onSubmit={submit}>
          <Input type="file" accept="image/png" aria-label={copy.chooseImage} disabled={disabled} onChange={pickImage} />
          {profile.hasIcon && <div className={cn(styles.check())}>
            <Controller name="clearIcon" control={form.control} render={({ field }) => <Checkbox id={`${id}-image`} ref={field.ref} checked={field.value} disabled={disabled} onBlur={field.onBlur} onCheckedChange={(checked) => { field.onChange(checked === true); form.setValue('iconPng', undefined, { shouldDirty: true }); setError(''); }} />} />
            <label htmlFor={`${id}-image`}>{copy.clear}</label>
          </div>}
          {(error || saveError) && <p role="alert" className={cn(styles.error())}>{error || saveError}</p>}
          <DialogFooter className={cn(styles.actions())}>
            <Button type="submit" disabled={disabled || Boolean(error) || (!iconPng && !clearIcon)}>{saving ? copy.saving : copy.save}</Button>
            <Button variant="secondary" disabled={busy} onClick={dismiss}>{copy.cancel}</Button>
          </DialogFooter>
        </form>
      </CardContent>
    </ResponsiveInspector>
  );
}

export type { ProfileOptionsProps, ProfilePresentation };
