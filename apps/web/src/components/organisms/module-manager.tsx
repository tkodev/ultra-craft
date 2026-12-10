'use client';

import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Cable, Plus, RefreshCw, Trash2, Wifi } from 'lucide-react';
import { bridgeApi, type ConfiguredWorkspace, type Module } from '@ultra-craft/api';
import { bridgeInvalidations, bridgeQueries, useBridgeMutation } from '@ultra-craft/query';
import { Badge, Button, Checkbox, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, cn, cva } from '@ultra-craft/ui';
import { moduleCopy as copy } from '@/constants/modules';
import { record, text } from '@/utils/records';
import { ModuleDiscovery } from './module-discovery';
import { ConfirmOperation } from './secondary-controls';

const styles = {
  root: cva('min-w-0 space-y-3'),
  header: cva('flex flex-wrap items-center justify-between gap-3'),
  heading: cva('text-sm font-medium'),
  actions: cva('flex flex-wrap items-center gap-2'),
  note: cva('text-sm leading-relaxed text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  icon: cva('size-4 shrink-0'),
  panel: cva('space-y-3 rounded-lg border border-border bg-surface p-4'),
  connection: cva('grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)]'),
  check: cva('flex min-h-11 items-start gap-3 text-sm leading-relaxed'),
  list: cva('space-y-1 text-sm'),
};

type Props = { view: ConfiguredWorkspace; selected?: Module; disabled: boolean; onRemoved: () => void; children: ReactNode };

export function ModuleManager({ view, selected, disabled, onRemoved, children }: Props) {
  // hooks
  const [adding, setAdding] = useState(false);
  const [checkedRevision, setCheckedRevision] = useState('');
  const [removing, setRemoving] = useState<Module | null>(null);
  const connections = useQuery({ ...bridgeQueries.modules(), enabled: false });
  const reorder = useBridgeMutation((ids: number[]) => bridgeApi.workspaceAction('reorder-modules', { revision: view.revision, ids }), bridgeInvalidations.workspace);

  // render vars
  const busy = disabled || reorder.isPending;
  const index = view.modules.modules.findIndex((item) => item.id === selected?.id);
  const observed = checkedRevision === view.revision ? connections.data?.modules.find((item) => item.id === selected?.id) : undefined;
  const connection = record(selected?.connection);
  const status = observed?.online === true ? copy.online : observed?.online === false ? copy.offline : copy.unknown;

  // handlers
  function move(direction: -1 | 1) {
    const ids = view.modules.modules.map((item) => item.id);
    if (index < 0 || index + direction < 0 || index + direction >= ids.length) return;
    [ids[index], ids[index + direction]] = [ids[index + direction]!, ids[index]!];
    reorder.mutate(ids);
  }

  // jsx
  return <section id="module-connections" aria-label={copy.title} className={cn(styles.root())}>
    <div className={cn(styles.header())}>
      <h2 className={cn(styles.heading())}>{copy.title}</h2>
      <div className={cn(styles.actions())}>
        <Button variant="ghost" disabled={connections.isFetching || disabled} onClick={() => { const revision = view.revision; void connections.refetch().then((result) => { if (result.isSuccess) setCheckedRevision(revision); }); }}><RefreshCw className={cn(styles.icon())} />{copy.refresh}</Button>
        <Button variant="secondary" disabled={busy} onClick={() => setAdding(true)}><Plus className={cn(styles.icon())} />{copy.add}</Button>
      </div>
    </div>
    {children}
    {checkedRevision === view.revision && connections.data && <p role="status" className={cn(styles.note())}>{copy.checked(connections.data.modules.filter((item) => item.online === true).length, connections.data.modules.length)}</p>}
    <p className={cn(styles.note())}>{copy.scope}</p>
    {selected && <>
      {view.gatewayLocal.modules.some((item) => item.id === selected.id && item.change === 'added') && <p className={cn(styles.note())}>{copy.connectFirst}</p>}
      <div className={cn(styles.header())}>
        <div className={cn(styles.actions())}><strong className={cn(styles.heading())}>{selected.name}</strong><Badge variant={observed?.online === true ? 'success' : 'secondary'}>{status}</Badge></div>
        <div className={cn(styles.actions())}>
          <Button variant="ghost" size="icon" aria-label={copy.earlier} disabled={busy || index <= 0} onClick={() => move(-1)}><ArrowLeft /></Button>
          <Button variant="ghost" size="icon" aria-label={copy.later} disabled={busy || index < 0 || index >= view.modules.modules.length - 1} onClick={() => move(1)}><ArrowRight /></Button>
          <Button variant="ghost" disabled={busy} onClick={() => setRemoving(selected)}><Trash2 className={cn(styles.icon())} />{copy.remove}</Button>
        </div>
      </div>
      <details className={cn(styles.panel())} open={selected.kind === 'vivo-cube'}>
        <summary>{copy.connection}</summary>
        <div className={cn(styles.connection())}>
          {selected.kind === 'vivo-cube' ? <Wifi className={cn(styles.icon())} aria-hidden="true" /> : <Cable className={cn(styles.icon())} aria-hidden="true" />}
          <div>
            <p className={cn(styles.heading())}>{selected.kind !== 'vivo-cube' ? copy.wired : connection.mode === 'custom' ? copy.custom : connection.mode === 'automatic' ? copy.automatic : copy.unknown}</p>
            <p className={cn(styles.note())}>{selected.kind !== 'vivo-cube' ? copy.wiredHelp : connection.mode === 'custom' ? copy.customHelp : connection.mode === 'automatic' ? copy.automaticHelp : copy.unknownHelp}</p>
            {connection.mode === 'custom' && typeof connection.ssid === 'string' && <p className={cn(styles.note())}>{connection.ssid}</p>}
            {selected.kind === 'vivo-cube' && <p className={cn(styles.note())}>{copy.multiple}</p>}
            {selected.displayResourcesUnverified && <p className={cn(styles.note())}>{copy.displayUnverified}</p>}
          </div>
        </div>
      </details>
    </>}
    {(connections.error || reorder.error) && <p role="alert" className={cn(styles.error())}>{(connections.error ?? reorder.error)?.message}</p>}
    <GatewayChanges view={view} />
    <Dialog open={adding} onOpenChange={setAdding}><DialogContent><DialogTitle>{copy.add}</DialogTitle><DialogDescription>{copy.addHelp}</DialogDescription><ModuleDiscovery view={view} embedded /><DialogFooter><DialogClose asChild><Button variant="ghost">{copy.cancel}</Button></DialogClose></DialogFooter></DialogContent></Dialog>
    {removing && <RemoveModuleDialog module={removing} onClose={() => setRemoving(null)} onRemoved={() => { setRemoving(null); onRemoved(); }} />}
  </section>;
}

function RemoveModuleDialog({ module, onClose, onRemoved }: { module: Module; onClose: () => void; onRemoved: () => void }) {
  // hooks
  const query = useQuery({ ...bridgeQueries.workspace(), staleTime: 0, refetchOnMount: 'always' });
  const remove = useBridgeMutation((revision: string) => bridgeApi.workspaceAction('remove-module', { revision, moduleId: module.id, confirm: true }), bridgeInvalidations.workspace);

  // render vars
  const view = query.data?.configured ? query.data : null;
  const eligibility = view?.moduleRemoval.find((item) => item.moduleId === module.id);
  const reason = query.error ? copy.removalReadFailed
    : !view ? copy.removalUnavailable
    : view.phase !== 'ready' || view.automation.phase !== 'ready' ? copy.removalRecovery
    : view.sourceChanged ? copy.removalSourceChanged
    : !eligibility ? copy.removalUnavailable
    : !eligibility.allowed ? eligibility.reason ?? copy.dependencies
    : null;
  const busy = query.isFetching || query.isPending || remove.isPending;

  // jsx
  return <Dialog open onOpenChange={(open) => { if (!open && !remove.isPending) onClose(); }}><DialogContent>
    <DialogTitle>{copy.removeTitle(module.name)}</DialogTitle>
    <DialogDescription>{copy.removeHelp}</DialogDescription>
    {query.isFetching || query.isPending
      ? <p role="status" className={cn(styles.note())}>{copy.checkingRemoval}</p>
      : reason && <p role="alert" className={cn(styles.note())}>{reason}</p>}
    {remove.error && <p role="alert" className={cn(styles.error())}>{remove.error.message}</p>}
    <DialogFooter>
      <DialogClose asChild><Button variant="ghost" disabled={remove.isPending}>{copy.cancel}</Button></DialogClose>
      <Button variant="secondary" disabled={busy} onClick={() => { void query.refetch(); }}><RefreshCw aria-hidden="true" />{copy.refreshRemoval}</Button>
      <Button variant="destructive" disabled={busy || Boolean(reason)} onClick={() => { if (view && !busy && !reason) remove.mutate(view.revision, { onSuccess: onRemoved }); }}>{remove.isPending ? copy.removing : copy.remove}</Button>
    </DialogFooter>
  </DialogContent></Dialog>;
}

function GatewayChanges({ view }: { view: ConfiguredWorkspace }) {
  // hooks
  const [confirmed, setConfirmed] = useState('');
  const operation = useBridgeMutation((name: string) => bridgeApi.prepareModule({ operation: name, revision: view.revision, confirm: true, authorityConfirmed: true, ...(name === 'apply-gateway' ? {} : { verificationId: record(view.gatewayDeployment).verificationId }), ...(name === 'verify-gateway' ? { modulesVerified: true } : {}) }), bridgeInvalidations.workspace);

  // render vars
  const journal = record(view.gatewayDeployment);
  const active = Boolean(journal.phase);
  const confirmationKey = `${view.revision}:${text(journal.verificationId, 'apply')}`;
  const checked = confirmed === confirmationKey;
  const busy = operation.isPending || (!active && view.sourceChanged) || view.automation.phase !== 'ready' || !view.authorityConfirmed;

  // jsx
  if (!view.gatewayLocal.pending && !active) return null;
  return <section className={cn(styles.panel())} aria-label={copy.pending}>
    <h3 className={cn(styles.heading())}>{active ? copy.verification : copy.pending}</h3>
    <p className={cn(styles.note())}>{active ? text(journal.reason, copy.verifyHelp) : view.gatewayLocal.reason}</p>
    {view.gatewayLocal.modules.length > 0 && <ul className={cn(styles.list())}>{view.gatewayLocal.modules.map((item) => <li key={text(item.id)}>{text(item.name)} · {text(item.change, 'changed')}</li>)}</ul>}
    {!view.authorityConfirmed && <p className={cn(styles.note())}>{copy.noBaseline}</p>}
    <p className={cn(styles.note())}>{active ? copy.verifyHelp : copy.applyHelp}</p>
    <label className={cn(styles.check())}><Checkbox checked={checked} disabled={busy} onCheckedChange={(value) => setConfirmed(value === true ? confirmationKey : '')} />{active ? copy.verifyConfirm : copy.applyConfirm}</label>
    <div className={cn(styles.actions())}>
      {active ? <>
        <Button disabled={busy || !checked || journal.phase !== 'verification-required' || journal.inventoryMatched !== true} onClick={() => operation.mutate('verify-gateway', { onSuccess: () => setConfirmed('') })}>{copy.verify}</Button>
        <Button variant="secondary" disabled={busy || journal.canRecheck !== true} onClick={() => operation.mutate('recheck-gateway')}>{copy.recheck}</Button>
        <ConfirmOperation label={copy.restore} explanation={copy.restoreHelp} disabled={busy} onConfirm={() => operation.mutateAsync('restore-gateway')} />
      </> : <Button disabled={busy || !checked || view.phase !== 'ready' || view.gatewayLocal.deploymentAvailable !== true} onClick={() => operation.mutate('apply-gateway', { onSuccess: () => setConfirmed('') })}>{copy.apply}</Button>}
    </div>
    {operation.error && <p role="alert" className={cn(styles.error())}>{operation.error.message}</p>}
    {operation.data && <p role="status" className={cn(styles.note())}>{text(operation.data.status)}</p>}
  </section>;
}
