'use client';

import Link from 'next/link';
import { forwardRef, useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ArrowRight, Monitor, Pencil, Radio } from 'lucide-react';
import { bridgeApi, type DeviceStatus } from '@ultra-craft/api';
import { bridgeInvalidations, useBridgeMutation, useDevice } from '@ultra-craft/query';
import {
  Badge, Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger, Field, Input, Panel, Section, cn, cva, type SectionProps,
  type SectionRef,
} from '@ultra-craft/ui';
import { deviceConnectionStates, devicesCopy as copy } from '@/constants/devices';

const styles = {
  root: cva('grid gap-5'),
  title: cva('text-page font-medium tracking-tight'),
  intro: cva('text-sm text-muted-foreground'),
  pageHeader: cva('flex flex-wrap items-end justify-between gap-3'),
  panel: cva('grid gap-4 p-4'),
  details: cva('grid min-w-0 gap-1'),
  heading: cva('text-section font-medium tracking-tight'),
  identity: cva('flex min-w-0 flex-wrap items-center justify-between gap-3'),
  identityText: cva('flex min-w-0 items-center gap-3'),
  iconTile: cva('grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-raised text-muted-foreground'),
  icon: cva('size-5 shrink-0'),
  addressForm: cva('grid gap-4'),
  summary: cva('grid grid-cols-2 gap-3 border-y border-border py-3 sm:grid-cols-4'),
  value: cva('wrap-break-word text-sm'),
  label: cva('mb-1 text-meta text-muted-foreground'),
  actions: cva('flex flex-wrap items-center gap-2'),
  supporting: cva('text-sm leading-relaxed text-muted-foreground'),
  message: cva('rounded-md border border-border bg-raised p-3 text-sm leading-relaxed'),
  error: cva('text-sm text-destructive'),
  dialogTarget: cva('flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm'),
  address: cva('font-mono'),
};

type DevicesScreenRef = SectionRef;
type DevicesScreenProps = SectionProps;
type DeviceAction = { kind: 'address'; host: string } | { kind: 'check' | 'discover' | 'pair' };
type DeviceActionResult = DeviceStatus | Awaited<ReturnType<typeof bridgeApi.discoverDevice>>;

const checkedAtFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function isIPv4(host: string) {
  const parts = host.split('.');
  return parts.length === 4 && parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255);
}

const DevicesScreen = forwardRef<DevicesScreenRef, DevicesScreenProps>((props, ref) => {
  // props
  const { className, innerClassName, ...rest } = props;

  // hooks
  const headingId = useId();
  const device = useDevice();
  const addressForm = useForm<{ host: string }>({ defaultValues: { host: '' } });
  const address = useWatch({ control: addressForm.control, name: 'host' });
  const [addressOpen, setAddressOpen] = useState(false);
  const [pairTarget, setPairTarget] = useState<string | null>(null);
  const operation = useBridgeMutation<DeviceActionResult, DeviceAction>((action) => {
    switch (action.kind) {
      case 'address': return bridgeApi.setDeviceAddress(action.host);
      case 'check': return bridgeApi.checkDevice();
      case 'discover': return bridgeApi.discoverDevice();
      case 'pair': return bridgeApi.pairDevice();
    }
  }, bridgeInvalidations.device);

  // render vars
  const status = device.data;
  const savedHost = status?.host ?? '';
  const addressChanged = addressOpen && address.trim() !== savedHost;
  const busy = operation.isPending || status?.pairing === true;
  const pendingAction = operation.isPending ? operation.variables?.kind : undefined;
  const canUseDevice = status?.configured && !device.isError && !addressChanged && !busy;
  const canSave = status && !device.isError && addressChanged && !busy;
  const observation = deviceConnectionStates.get(status?.state ?? 'unchecked');
  const checkedAt = status?.checkedAt ? Date.parse(status.checkedAt) : NaN;
  const discovered = operation.data && 'device' in operation.data ? operation.data.device : null;

  // handlers
  const saveAddress = addressForm.handleSubmit(({ host: draft }) => {
    if (!canSave) return;
    const host = draft.trim();
    operation.mutate({ kind: 'address', host }, { onSuccess: () => {
      addressForm.reset({ host });
      setAddressOpen(false);
    } });
  });

  function openAddress(open: boolean) {
    if (pendingAction === 'address') return;
    if (open) operation.reset();
    addressForm.reset({ host: savedHost });
    setAddressOpen(open);
  }

  const startPairing = () => {
    if (!canUseDevice || pairTarget !== savedHost) return;
    operation.mutate({ kind: 'pair' }, { onSuccess: () => setPairTarget(null) });
  };

  // jsx
  return (
    <Section ref={ref} className={className} innerClassName={cn(styles.root(), innerClassName)} aria-labelledby={headingId} {...rest}>
      <header className={cn(styles.pageHeader())}>
        <div className={cn(styles.details())}>
          <h1 id={headingId} className={cn(styles.title())}>{copy.title}</h1>
          <p className={cn(styles.intro())}>{copy.intro}</p>
        </div>
        <Button asChild variant="secondary"><Link href="/profiles">{copy.chooseProfile}<ArrowRight aria-hidden="true" /></Link></Button>
      </header>
      <Panel className={cn(styles.panel())}>
        <div className={cn(styles.identity())}>
          <div className={cn(styles.identityText())}>
            <div className={cn(styles.iconTile())}><Monitor aria-hidden="true" className={cn(styles.icon())} /></div>
            <h2 className={cn(styles.heading())}>{copy.connection}</h2>
          </div>
          {status && <Badge role="status" variant={observation?.variant ?? 'secondary'}>{observation?.label ?? copy.neverChecked}</Badge>}
        </div>
        {device.isPending && <p className={cn(styles.supporting())} role="status">{copy.loading}</p>}
        {device.error && <div className={cn(styles.details())}>
          <p className={cn(styles.error())} role="alert">{device.error.message}</p>
          <div><Button variant="secondary" disabled={device.isFetching || busy} onClick={() => void device.refetch()}>{copy.retry}</Button></div>
        </div>}
        {status && <>
          <dl className={cn(styles.summary())} aria-live="polite">
            <div>
              <dt className={cn(styles.label())}>{copy.pairing}</dt>
              <dd className={cn(styles.value())}>{status.paired ? copy.pairingSaved : copy.noPairing}</dd>
            </div>
            <div>
              <dt className={cn(styles.label())}>{copy.address}</dt>
              <dd className={cn(styles.value(), styles.address())}>{savedHost || copy.noAddress}</dd>
            </div>
            <div>
              <dt className={cn(styles.label())}>{copy.checkedAt}</dt>
              <dd className={cn(styles.value())}>{Number.isFinite(checkedAt) && status.checkedAt
                ? <time dateTime={status.checkedAt}>{checkedAtFormat.format(checkedAt)}</time>
                : copy.neverChecked}</dd>
            </div>
            {status.version && <div><dt className={cn(styles.label())}>{copy.version}</dt><dd className={cn(styles.value())}>{status.version}</dd></div>}
          </dl>
          <div className={cn(styles.actions())}>
            <Button disabled={!canUseDevice} onClick={() => operation.mutate({ kind: 'check' })}>
              <Radio aria-hidden="true" />
              {pendingAction === 'check' ? copy.checking : copy.check}
            </Button>
            <Button variant="secondary" disabled={!canUseDevice} onClick={() => { operation.reset(); setPairTarget(savedHost); }}>
              {status.paired ? copy.pairAgain : copy.pair}
            </Button>
            <Button variant="secondary" disabled={!canUseDevice} onClick={() => operation.mutate({ kind: 'discover' })}>
              {pendingAction === 'discover' ? copy.discovering : copy.discover}
            </Button>
            <Dialog open={addressOpen} onOpenChange={openAddress}>
              <DialogTrigger asChild>
                <Button variant="ghost" disabled={busy || device.isError}><Pencil aria-hidden="true" />{savedHost ? copy.editAddress : copy.addAddress}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{savedHost ? copy.editAddress : copy.addAddress}</DialogTitle>
                  <DialogDescription>{copy.addressHelp}</DialogDescription>
                </DialogHeader>
                <form className={cn(styles.addressForm())} onSubmit={saveAddress} noValidate>
                  <Field label={copy.address} error={addressForm.formState.errors.host?.message}>
                    {(control) => <Input
                      {...control}
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={15}
                      placeholder={copy.addressPlaceholder}
                      disabled={busy || device.isError}
                      {...addressForm.register('host', { validate: (host) => isIPv4(host.trim()) || copy.invalidAddress })}
                    />}
                  </Field>
                  {operation.error && <p className={cn(styles.error())} role="alert">{operation.error.message}</p>}
                  <DialogFooter>
                    <DialogClose asChild><Button variant="secondary" disabled={busy}>{copy.cancel}</Button></DialogClose>
                    <Button type="submit" disabled={!canSave}>{pendingAction === 'address' ? copy.savingAddress : copy.saveAddress}</Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
          {operation.isSuccess && operation.variables?.kind === 'address' && <p className={cn(styles.supporting())} role="status">{copy.addressSaved}</p>}
          {discovered && <p className={cn(styles.message())} role="status">{copy.discovered} · {discovered.name} · {discovered.host}</p>}
          {operation.error && !pairTarget && !addressOpen && <p className={cn(styles.error())} role="alert">{operation.error.message}</p>}
        </>}
      </Panel>
      <Dialog open={pairTarget !== null} onOpenChange={(open) => { if (!open && pendingAction !== 'pair') setPairTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{copy.pairTitle}</DialogTitle>
            <DialogDescription>{copy.pairWarning}</DialogDescription>
          </DialogHeader>
          <p className={cn(styles.dialogTarget())}>{copy.pairTarget}<strong className={cn(styles.address())}>{pairTarget}</strong></p>
          {pendingAction === 'pair' && <p className={cn(styles.supporting())} role="status">{copy.pairWaiting}</p>}
          {operation.error && <p className={cn(styles.error())} role="alert">{operation.error.message}</p>}
          <DialogFooter>
            <DialogClose asChild><Button variant="secondary" disabled={pendingAction === 'pair'}>{copy.cancel}</Button></DialogClose>
            <Button disabled={!canUseDevice || pairTarget !== savedHost} onClick={startPairing}>{copy.pairConfirm}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
});
DevicesScreen.displayName = 'DevicesScreen';

export { DevicesScreen };
export type { DevicesScreenProps, DevicesScreenRef };
