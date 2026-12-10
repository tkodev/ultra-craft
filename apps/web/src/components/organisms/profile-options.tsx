'use client';

import { forwardRef, useId, useState, type ChangeEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { SlidersHorizontal } from 'lucide-react';
import { bridgeApi, type ConfiguredWorkspace, type Profile } from '@ultra-craft/api';
import { bridgeInvalidations, useBridgeMutation } from '@ultra-craft/query';
import { Button, Checkbox, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, Field, Input, cn, cva } from '@ultra-craft/ui';
import { profileOptionsCopy as copy } from '@/constants/profile-options';
import { pngBase64 } from '@/utils/records';

const styles = {
  stack: cva('grid gap-4'),
  check: cva('flex min-h-8 items-center gap-2 text-sm'),
  error: cva('text-sm text-destructive'),
};

type Presentation = { revision: string; showName: boolean; iconPng?: string; clearIcon: boolean };
type ProfileOptionsRef = HTMLButtonElement;
type ProfileOptionsProps = { view: ConfiguredWorkspace; profile: Profile; disabled?: boolean; onSaved: (message: string) => void };

const ProfileOptions = forwardRef<ProfileOptionsRef, ProfileOptionsProps>(({ view, profile, disabled: parentDisabled, onSaved }, ref) => {
  // hooks
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const form = useForm<Presentation>();
  const mutation = useBridgeMutation((values: Presentation) => bridgeApi.workspaceAction('profile-presentation', {
    revision: values.revision, id: profile.id, showName: values.showName,
    ...(values.iconPng ? { iconPng: values.iconPng } : {}), ...(values.clearIcon ? { clearIcon: true } : {}),
  }), bridgeInvalidations.workspace);

  // render vars
  const editable = view.phase === 'ready' && !view.sourceChanged;
  const busy = mutation.isPending || reading;
  const disabled = parentDisabled || !editable || busy;

  // handlers
  function changeOpen(next: boolean) {
    if (busy) return;
    if (next) {
      form.reset({ revision: view.revision, showName: profile.showName ?? true, clearIcon: false });
      setError('');
      mutation.reset();
    }
    setOpen(next);
  }

  async function pickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setError('');
    form.setValue('iconPng', undefined);
    if (!file) return;
    setReading(true);
    try {
      form.setValue('iconPng', await pngBase64(file));
      form.setValue('clearIcon', false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.failed);
    } finally {
      setReading(false);
    }
  }

  const submit = form.handleSubmit((values) => {
    if (disabled || error) return;
    mutation.mutate(values, { onSuccess: () => { setOpen(false); onSaved(copy.saved); } });
  });

  // jsx
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild><Button ref={ref} variant="ghost" disabled={disabled}><SlidersHorizontal aria-hidden="true" />{copy.options}</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.help(profile.name)}</DialogDescription>
        </DialogHeader>
        <form className={cn(styles.stack())} onSubmit={submit}>
          <div className={cn(styles.check())}>
            <Controller name="showName" control={form.control} render={({ field }) => <Checkbox id={`${id}-name`} ref={field.ref} checked={field.value} disabled={disabled} onBlur={field.onBlur} onCheckedChange={(checked) => field.onChange(checked === true)} />} />
            <label htmlFor={`${id}-name`}>{copy.showName}</label>
          </div>
          <Field label={copy.image}>
            {(control) => <Input {...control} type="file" accept="image/png" disabled={disabled} onChange={pickImage} />}
          </Field>
          {profile.hasIcon && <div className={cn(styles.check())}>
            <Controller name="clearIcon" control={form.control} render={({ field }) => <Checkbox id={`${id}-image`} ref={field.ref} checked={field.value} disabled={disabled} onBlur={field.onBlur} onCheckedChange={(checked) => { field.onChange(checked === true); form.setValue('iconPng', undefined); setError(''); }} />} />
            <label htmlFor={`${id}-image`}>{copy.clear}</label>
          </div>}
          {(error || mutation.error) && <p role="alert" className={cn(styles.error())}>{error || mutation.error?.message}</p>}
          <DialogFooter>
            <DialogClose asChild><Button variant="secondary" disabled={busy}>{copy.cancel}</Button></DialogClose>
            <Button type="submit" disabled={disabled || Boolean(error)}>{mutation.isPending ? copy.saving : copy.save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});
ProfileOptions.displayName = 'ProfileOptions';

export { ProfileOptions };
export type { ProfileOptionsProps, ProfileOptionsRef };
