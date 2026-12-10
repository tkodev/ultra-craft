'use client';

import { useState } from 'react';
import { bridgeApi, type ConfiguredWorkspace } from '@ultra-craft/api';
import { bridgeInvalidations, useBridgeMutation } from '@ultra-craft/query';
import { Button, cn, cva } from '@ultra-craft/ui';
import { editorCopy as copy } from '@/constants/editor';
import { editorPayloadCopy as operationCopy } from '@/constants/editor-payload';
import { record, records, text } from '@/utils/records';
import { CheckField, ConfirmOperation } from './secondary-controls';

const styles = {
  root: cva('space-y-4 border-t border-border pt-5'),
  embedded: cva('space-y-4'),
  row: cva('flex flex-wrap gap-3'),
  note: cva('text-sm text-muted-foreground'),
  warning: cva('text-sm text-warning'),
  error: cva('text-sm text-destructive'),
  summary: cva('focus-ring min-h-11 cursor-pointer py-3 font-medium'),
};

export function ModuleDiscovery({ view, embedded = false }: { view: ConfiguredWorkspace; embedded?: boolean }) {
  // hooks
  const [selected, setSelected] = useState<string[]>([]);
  const [scanRevision, setScanRevision] = useState('');
  const scan = useBridgeMutation((operation: 'discover-wired' | 'stop-discovery') => bridgeApi.prepareModule({ operation, revision: view.revision }), []);
  const add = useBridgeMutation((identities: string[]) => bridgeApi.prepareModule({
    operation: 'add-discovered-wired', revision: scanRevision, identities, confirmLocal: true,
  }), bridgeInvalidations.workspace);
  const reset = useBridgeMutation(() => bridgeApi.workspaceAction('reset', { revision: view.revision }), bridgeInvalidations.workspace);

  // render vars
  const modules = records(scan.data?.modules);
  const stale = Boolean(scanRevision && scanRevision !== view.revision);
  const busy = scan.isPending || add.isPending || reset.isPending || view.phase !== 'ready' || view.automation.phase !== 'ready' || view.sourceChanged;

  // handlers
  function discover(operation: 'discover-wired' | 'stop-discovery') {
    setSelected([]);
    scan.mutate(operation, {
      onSuccess: (result) => setScanRevision(result.complete === true && operation === 'discover-wired' ? view.revision : ''),
    });
  }

  async function addSelected() {
    if (stale || !selected.length) return;
    await add.mutateAsync(selected);
    setSelected([]);
    setScanRevision('');
    scan.reset();
  }

  // jsx
  const content = (
    <>
      <p className={cn(styles.note())}>{copy.scanNote}</p>
      <div className={cn(styles.row())}>
        <Button variant="secondary" disabled={busy} onClick={() => discover('discover-wired')}>{copy.scan}</Button>
        <Button variant="secondary" disabled={busy || !scan.data || scan.data.stopped === true} onClick={() => discover('stop-discovery')}>{operationCopy.stopDiscovery}</Button>
      </div>
      {scan.data && scan.data.stopped !== true && !modules.length && <p className={cn(styles.note())}>{operationCopy.emptyDiscovery}</p>}
      {stale && <p className={cn(styles.warning())}>{operationCopy.scanAgain}</p>}
      {modules.map((module) => {
        const identity = text(module.identity);
        const supported = ['dot-key', 'knob-key', 'vivo-cube', 'sense-cube', 'pc-boot-card'].includes(text(module.kind));
        const available = scan.data?.complete === true && supported && module.configured === false && module.identityMatches === true;
        const state = module.configured === true ? operationCopy.configured
          : module.identityMatches !== true ? operationCopy.identityMismatch
          : supported ? operationCopy.candidate : operationCopy.unsupportedModule;
        return (
          <CheckField key={identity} label={`${text(module.kind)} · ${identity} · ${state}`} disabled={busy || stale || !available}
            checked={selected.includes(identity)}
            onCheckedChange={(checked) => setSelected(checked === true ? [...selected, identity] : selected.filter((value) => value !== identity))} />
        );
      })}
      {selected.length > 0 && <div className={cn(styles.row())}>
        <ConfirmOperation label={copy.addModules} explanation={operationCopy.confirmModules} disabled={busy || stale} onConfirm={addSelected} />
      </div>}
      {view.gatewayLocal.pending && <>
        <p role="status" className={cn(styles.note())}>{view.gatewayLocal.reason}</p>
        <div className={cn(styles.row())}><ConfirmOperation label={operationCopy.resetModules} explanation={operationCopy.resetModulesScope} variant="destructive" disabled={busy} onConfirm={() => reset.mutateAsync()} /></div>
      </>}
      {Boolean(scan.data?.warning) && <p role="status" className={cn(styles.note())}>{text(scan.data?.warning)}</p>}
      {Boolean(record(add.data?.gatewayLocal).reason) && !view.gatewayLocal.pending && <p role="status" className={cn(styles.note())}>{text(record(add.data?.gatewayLocal).reason)}</p>}
      {(scan.error || add.error || reset.error) && <p role="alert" className={cn(styles.error())}>{(scan.error ?? add.error ?? reset.error)?.message}</p>}
    </>
  );
  return embedded ? <div className={cn(styles.embedded())}>{content}</div> : <details className={cn(styles.root())}><summary className={cn(styles.summary())}>{copy.scan}</summary>{content}</details>;
}
