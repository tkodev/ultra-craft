'use client';

import { useState } from 'react';
import Link from 'next/link';
import { bridgeApi, type ConfiguredWorkspace } from '@ultra-craft/api';
import { useBridgeMutation, bridgeInvalidations } from '@ultra-craft/query';
import { Button, Checkbox, Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose, cn, cva } from '@ultra-craft/ui';
import { copy } from '@/constants/application';
import { reviewCopy as review } from '@/constants/review';

const styles = {
  stack: cva('space-y-5'), list: cva('divide-y divide-border rounded-md border border-border'),
  row: cva('space-y-1 p-3 text-sm'), label: cva('flex items-center gap-2 text-sm leading-relaxed'),
  actions: cva('flex flex-wrap justify-end gap-3'),
  note: cva('text-sm leading-relaxed text-muted-foreground'), error: cva('text-sm text-destructive'), section: cva('space-y-3 rounded-md border border-border p-4'), title: cva('font-medium'),
};
type ReviewDialogProps = { selectedProfileId?: number; view: ConfiguredWorkspace; open: boolean; onOpenChange: (open: boolean) => void };
type Operation = 'save-profile' | 'deploy' | 'restore' | 'reset' | 'confirm-baseline' | 'confirm-module-reload';

/** Review complete profile changes and resolve baseline/recovery prerequisites. */
export function ReviewDialog({ view, open, onOpenChange, selectedProfileId }: ReviewDialogProps) {
  // hooks
  const [confirmation, setConfirmation] = useState('');
  const mutation = useBridgeMutation((action: Operation) => {
    const input = { revision: view.revision };
    if (action === 'save-profile') return bridgeApi.workspaceAction(action, input);
    if (action === 'deploy') return bridgeApi.workspaceAction(action, { ...input, authorityConfirmed: true, ...(selectedProfileId === undefined ? {} : { profileId: selectedProfileId }) });
    if (action === 'confirm-baseline') return bridgeApi.workspaceAction(action, { ...input, baselineHash: view.baselineHash, authorityConfirmed: true });
    if (action === 'confirm-module-reload') return bridgeApi.workspaceAction(action, { ...input, confirm: true });
    if (action === 'reset') return bridgeApi.workspaceAction(action, input);
    return bridgeApi.workspaceAction(action, { ...input, authorityConfirmed: true });
  }, bridgeInvalidations.workspace);
  // render vars
  const blocked = view.phase !== 'ready' || view.lastFailure !== null || view.sourceChanged || view.vivoLocal.pending || view.gatewayLocal.pending || view.automation.phase !== 'ready' || view.automation.dirty || !view.authorityConfirmed;
  const selected = view.project.profiles.find((profile) => profile.id === selectedProfileId);
  const canSave = view.phase === 'ready' && !view.sourceChanged && view.automation.phase === 'ready';
  const profiles = [...view.project.profiles, ...view.appliedProject.profiles.filter((p) => !view.project.profiles.some((draft) => draft.id === p.id))];
  const confirmed = (operation: Operation) => confirmation === `${view.revision}:${operation}`;
  // handlers
  const run = (operation: Operation) => mutation.mutate(operation, { onSuccess: () => setConfirmation('') });
  const checkbox = (operation: Operation, label: string, disabled = false) => <label className={cn(styles.label())}><Checkbox checked={confirmed(operation)} disabled={disabled || mutation.isPending} onCheckedChange={(checked) => setConfirmation(checked === true ? `${view.revision}:${operation}` : '')} />{label}</label>;
  // jsx
  return <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) { onOpenChange(next); setConfirmation(''); mutation.reset(); } }}><DialogContent><div className={cn(styles.stack())}>
    <DialogTitle>{copy.reviewTitle}</DialogTitle><DialogDescription>{copy.reviewHelp}</DialogDescription>
    <ul className={cn(styles.list())}>{profiles.map((profile) => { const before = view.appliedProject.profiles.find((p) => p.id === profile.id); const after = view.project.profiles.find((p) => p.id === profile.id); return <li key={profile.id} className={cn(styles.row())}><strong>{profile.name}</strong><p className={cn(styles.note())}>{review.before}: {before ? `${before.name} · ${before.widgets.map((w) => w.name).join(', ')}` : review.added}</p><p>{review.after}: {after ? `${after.name} · ${after.widgets.map((w) => w.name).join(', ')}` : review.removed}</p></li>; })}</ul>
    <p className={cn(styles.note())}>{review.modules}: {view.appliedModules.modules.length} → {view.modules.modules.length}</p>
    {!view.authorityConfirmed && <section className={cn(styles.section())}><h2 className={cn(styles.title())}>{review.baseline}</h2><p className={cn(styles.note())}>{review.baselineHelp}</p>{checkbox('confirm-baseline', review.baselineConfirm)}<Button disabled={!confirmed('confirm-baseline') || mutation.isPending} onClick={() => run('confirm-baseline')}>{review.baseline}</Button></section>}
    {view.sourceChanged && <p role="alert" className={cn(styles.error())}>{review.source}</p>}
    {(view.vivoLocal.pending || view.gatewayLocal.pending || view.gatewayDeployment) && <section className={cn(styles.section())}><p className={cn(styles.note())}>{review.modulesPending}</p><Button asChild variant="secondary"><Link href={`/${selectedProfileId ? `?profile=${selectedProfileId}` : ''}#module-connections`} onClick={() => onOpenChange(false)}>{review.manageConnections}</Link></Button></section>}
    {(view.automation.phase !== 'ready' || view.automation.dirty) && <p className={cn(styles.note())}>{review.automation}</p>}
    {!view.gatewayDeployment && (view.phase !== 'ready' || view.lastFailure !== null) && <section className={cn(styles.section())}><h2 className={cn(styles.title())}>{review.recovery}</h2><p className={cn(styles.note())}>{review.restoreHelp}</p>{checkbox('restore', review.restoreConfirm)}<Button disabled={!confirmed('restore') || mutation.isPending || !view.authorityConfirmed || view.sourceChanged || view.automation.phase !== 'ready'} onClick={() => run('restore')}>{review.restore}</Button></section>}
    {view.moduleReloadRequired && <section className={cn(styles.section())}><h2 className={cn(styles.title())}>{review.reload}</h2><p className={cn(styles.note())}>{review.reloadHelp}</p>{checkbox('confirm-module-reload', review.reloadConfirm)}<Button disabled={!confirmed('confirm-module-reload') || view.dirty || view.phase !== 'ready' || mutation.isPending} onClick={() => run('confirm-module-reload')}>{review.reload}</Button></section>}
    {view.dirty && view.phase === 'ready' && <details className={cn(styles.section())}><summary>{review.reset}</summary><p className={cn(styles.note())}>{review.resetHelp}</p>{checkbox('reset', review.resetConfirm)}<Button variant="secondary" disabled={!confirmed('reset') || mutation.isPending || view.sourceChanged} onClick={() => run('reset')}>{review.reset}</Button></details>}
    {!view.dirty && <p className={cn(styles.note())}>{review.noChangesHelp}</p>}
    {selected && <p className={cn(styles.note())}>{review.applySelected(selected.name)}</p>}
    {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
    {mutation.data?.configured && mutation.data.lastResult && <p role="status" className={cn(styles.note())}>{mutation.data.lastResult}</p>}
    <div className={cn(styles.actions())}>
      <DialogClose asChild><Button variant="ghost" disabled={mutation.isPending}>{copy.cancel}</Button></DialogClose>
      <Button variant="secondary" disabled={!canSave || mutation.isPending} onClick={() => run('save-profile')}>{mutation.isPending && mutation.variables === 'save-profile' ? review.busy : review.save}</Button>
      <Button disabled={blocked || mutation.isPending} onClick={() => run('deploy')}>{mutation.isPending && mutation.variables === 'deploy' ? review.busy : review.saveAndApply}</Button>
    </div>
  </div></DialogContent></Dialog>;
}
