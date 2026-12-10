'use client';

import { forwardRef, useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ChevronDown, Monitor, Pencil, Radio } from 'lucide-react';
import { bridgeApi, type DeviceStatus } from '@ultra-craft/api';
import { bridgeInvalidations, useBridgeMutation, useDevice, useWorkspace } from '@ultra-craft/query';
import {
  Heading,
  Badge, Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger, Field, Input, Panel, Section, cn, cva, type SectionProps,
  type SectionRef,
} from '@ultra-craft/ui';
import { deviceConnectionStates, devicesCopy as copy } from '@/constants/devices';
import { HardwareSettingsScreen } from './hardware-settings-screen';
import { ModuleIdentitySettings } from './module-editor';
import { DevicePreview } from '@/components/molecules/device-preview';

const styles = {
  root: cva('grid gap-5'),
  group: cva('grid gap-3'),
  inventory: cva('group/inventory rounded-md border border-border px-3'),
  inventorySummary: cva('focus-ring flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-sm font-medium [&::-webkit-details-marker]:hidden'),
  chevron: cva('size-4 shrink-0 text-muted-foreground transition-transform group-open/inventory:rotate-180'),
  panel: cva('grid gap-4 p-4'),
  details: cva('grid min-w-0 gap-1'),
  identityText: cva('flex min-w-0 items-center gap-3'),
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
  const workspace = useWorkspace();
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
  const view = workspace.data?.configured ? workspace.data : null;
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
      <Heading as="h1" variant="page" id={headingId} description={copy.intro}>{copy.title}</Heading>
      <Panel className={cn(styles.panel())}>
        <Heading variant="card" inset={false} titleClassName={cn(styles.identityText())} badge={status && <Badge role="status" variant={observation?.variant ?? 'secondary'}>{observation?.label ?? copy.neverChecked}</Badge>}>
          <Monitor aria-hidden="true" className={cn(styles.icon())} />{copy.connection}
        </Heading>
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
      <HardwareSettingsScreen id="hardware-settings" disabled={busy || addressChanged} />
      {view && view.modules.modules.length > 0 && <details className={cn(styles.inventory())}>
        <summary className={cn(styles.inventorySummary())}>{copy.moduleInventory}<ChevronDown aria-hidden="true" className={cn(styles.chevron())} /></summary>
        <div className={cn(styles.group())}>{view.modules.modules.map((module) => <div key={module.id} className={cn(styles.group())}>
          <Heading as="h3" variant="plain" size="item">{module.name}</Heading>
          <ModuleIdentitySettings view={view} module={module} disabled={busy || addressChanged || view.phase !== 'ready' || view.sourceChanged} />
        </div>)}</div>
      </details>}
      <DevicePreview />
    </Section>
  );
});
DevicesScreen.displayName = 'DevicesScreen';

export { DevicesScreen };
export type { DevicesScreenProps, DevicesScreenRef };
