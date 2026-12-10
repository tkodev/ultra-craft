'use client';

import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { bridgeApi, type ConfiguredWorkspace, type ProfileSync } from '@ultra-craft/api';
import { useBridgeMutation, bridgeInvalidations } from '@ultra-craft/query';
import { Button, Checkbox, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Heading, cn, cva } from '@ultra-craft/ui';
import { reviewCopy as review } from '@/constants/review';

const styles = {
  dialog: cva('grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden'),
  body: cva('grid min-h-0 content-start gap-4 overflow-y-auto wrap-break-word'),
  warning: cva('grid gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3'),
  warningTitle: cva('flex items-center gap-2 text-destructive'),
  icon: cva('size-4 shrink-0'),
  note: cva('text-sm text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  details: cva('rounded-md border border-border px-3'),
  summary: cva('focus-ring cursor-pointer rounded-sm py-2.5 text-sm font-medium'),
  detailBody: cva('grid gap-3 border-t border-border py-3 text-sm'),
  section: cva('space-y-1.5'),
  entries: cva('list-disc space-y-1 pl-4 text-sm'),
  switch: cva('flex min-h-11 items-center gap-3 rounded-md border border-border px-3 py-2 text-sm'),
};

type ReviewDialogProps = {
  selectedProfileId: number;
  view: ConfiguredWorkspace;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFocusReturn: () => void;
  onDeviceMutation?: () => void;
  library: { observation?: ProfileSync; loading: boolean; error: Error | null; refresh: () => void };
};
type Operation = 'save-profile' | 'deploy' | 'restore';

function profileChanges(view: ConfiguredWorkspace, profileId: number) {
  const next = view.project.profiles.find((profile) => profile.id === profileId);
  if (!next) return [];
  const summary = view.profileChanges?.find((profile) => profile.profileId === profileId);
  const previous = view.appliedProject.profiles.find((profile) => profile.id === profileId);
  const added = next.widgets.filter((item) => !previous?.widgets.some((widget) => widget.id === item.id));
  const removed = previous?.widgets.filter((item) => !next.widgets.some((widget) => widget.id === item.id)) ?? [];
  const updated = next.widgets.filter((item) => {
    const prior = previous?.widgets.find((widget) => widget.id === item.id);
    return prior && JSON.stringify(prior) !== JSON.stringify(item);
  });
  const beforeIds = view.appliedProfileModules
    ? view.appliedProfileModules.find((item) => item.profileId === profileId)?.moduleIds ?? []
    : view.appliedModules.modules.map((module) => module.id);
  const afterIds = view.profileModules
    ? view.profileModules.find((item) => item.profileId === profileId)?.moduleIds ?? []
    : view.modules.modules.map((module) => module.id);
  const addedModules = view.modules.modules.filter((item) => afterIds.includes(item.id) && !beforeIds.includes(item.id));
  const removedModules = view.appliedModules.modules.filter((item) => beforeIds.includes(item.id) && !afterIds.includes(item.id));
  const updatedModules = view.modules.modules.filter((item) => {
    if (summary?.bindingsChanged === false || !beforeIds.includes(item.id) || !afterIds.includes(item.id)) return false;
    const prior = view.appliedModules.modules.find((module) => module.id === item.id);
    return JSON.stringify(prior?.profiles.find((profile) => profile.profileId === profileId)) !== JSON.stringify(item.profiles.find((profile) => profile.profileId === profileId))
      || JSON.stringify(view.appliedModuleActions.filter((action) => action.moduleId === item.id && action.profileId === profileId)) !== JSON.stringify(view.moduleActions.filter((action) => action.moduleId === item.id && action.profileId === profileId));
  });
  const summarize = (items: { name: string }[]) => items.map(({ name }) => name).join(', ');
  return [
    !previous ? review.addedProfile : previous.name !== next.name ? review.renamedProfile(previous.name, next.name) : null,
    previous && (previous.showName !== next.showName || previous.hasIcon !== next.hasIcon) ? review.profileAppearance : null,
    added.length ? review.addedWidgets(summarize(added)) : null,
    removed.length ? review.removedWidgets(summarize(removed)) : null,
    updated.length ? review.updatedWidgets(summarize(updated)) : null,
    addedModules.length ? review.addedModules(summarize(addedModules)) : null,
    removedModules.length ? review.removedModules(summarize(removedModules)) : null,
    updatedModules.length ? review.updatedModules(summarize(updatedModules)) : null,
    summary?.widgetsChanged && !added.length && !removed.length && !updated.length ? review.layoutChanged : null,
    (summary?.modulesChanged || summary?.bindingsChanged) && !addedModules.length && !removedModules.length && !updatedModules.length ? review.moduleSetupChanged : null,
  ].filter((change): change is string => change !== null);
}

export function ReviewDialog({ view, open, onOpenChange, selectedProfileId, onFocusReturn, onDeviceMutation, library }: ReviewDialogProps) {
  const switchId = useId();
  const [switchProfile, setSwitchProfile] = useState(false);
  const { observation, loading, error, refresh } = library;
  const mutation = useBridgeMutation((action: Operation) => {
    const input = { revision: view.revision, authorityConfirmed: true as const };
    if (action === 'restore') return bridgeApi.workspaceAction(action, input);
    if (!observation || observation.revision !== view.revision) throw Error(review.syncStale);
    return bridgeApi.workspaceAction(action, { ...input, profileId: selectedProfileId, scope: 'library', deviceRevision: observation.deviceRevision });
  }, bridgeInvalidations.workspace);

  const selected = view.project.profiles.find((profile) => profile.id === selectedProfileId);
  const selectedName = selected?.name || review.unnamedProfile;
  const latest = mutation.data?.configured ? mutation.data : null;
  const needsRecovery = view.phase === 'recovery-required';
  const busy = mutation.isPending;
  const restored = mutation.variables === 'restore' && Boolean(latest);
  const synced = Boolean(latest?.phase === 'ready' && !latest.lastFailure && !restored);
  const failure = mutation.error?.message
    ?? (latest?.lastFailure ? latest.lastResult ?? review.recovery : null)
    ?? (needsRecovery ? view.lastResult ?? review.recovery : null);
  const stale = Boolean(observation && observation.revision !== view.revision);
  const mustRefresh = Boolean(error || stale || failure || restored);
  const canReview = Boolean(selected && observation && !loading && !mustRefresh && !synced && !view.sourceChanged);
  const conflicts = view.profileAutomationConflicts?.filter((item) => item.profileId === selectedProfileId) ?? [];
  const switchBlocked = conflicts.length > 0;
  const removed = observation?.changes.filter((change) => change.kind === 'removed') ?? [];
  const mustSwitch = removed.length > 0 && (!observation?.activeProfileId || removed.some((change) => change.id === observation.activeProfileId));
  const activate = mustSwitch || (switchProfile && !switchBlocked);
  const otherChanges = observation?.changes.filter((change) => change.kind !== 'removed') ?? [];
  const draftDefault = view.project.profiles.find((profile) => profile.preferred);
  const appliedDefault = view.appliedProject.profiles.find((profile) => profile.preferred);
  const newDefault = draftDefault && draftDefault.id !== appliedDefault?.id ? draftDefault : null;
  const localChanges = canReview ? view.project.profiles.flatMap((profile) => {
    const edits = profileChanges(view, profile.id);
    return edits.length ? [{ id: profile.id, name: profile.name || review.unnamedProfile, edits }] : [];
  }) : [];

  function send(action: Operation) {
    mutation.mutate(action, { onSettled: onDeviceMutation });
  }

  function checkAgain() {
    mutation.reset();
    setSwitchProfile(false);
    refresh();
  }

  return <Dialog open={open} onOpenChange={(next) => {
    if (busy) return;
    onOpenChange(next);
  }}>
    <DialogContent className={cn(styles.dialog())} onCloseAutoFocus={(event) => { event.preventDefault(); onFocusReturn(); }}>
      <DialogHeader>
        <DialogTitle>{review.syncTitle}</DialogTitle>
        <DialogDescription>{review.syncHelp(view.project.profiles.length)}</DialogDescription>
      </DialogHeader>

      <div className={cn(styles.body())}>
        {loading && <p role="status" className={cn(styles.note())}>{review.syncReading}</p>}
        {!loading && error && !synced && <p role="alert" className={cn(styles.error())}>{error.message}</p>}
        {stale && !loading && !synced && !failure && !restored && !error && <p role="alert" className={cn(styles.error())}>{review.syncStale}</p>}
        {view.sourceChanged && !synced && <p role="alert" className={cn(styles.error())}>{review.sourceChanged}</p>}
        {failure && <p role="alert" className={cn(styles.error())}>{failure}</p>}
        {(synced || restored) && !failure && <p role="status" className={cn(styles.note())}>{latest?.lastResult}</p>}
        {canReview && <>
          {removed.length > 0 && <section className={cn(styles.warning())}>
            <Heading as="h3" variant="plain" className={cn(styles.warningTitle())}>
              <TriangleAlert className={cn(styles.icon())} aria-hidden="true" />{review.syncRemovals}
            </Heading>
            <ul className={cn(styles.entries())}>
              {removed.map(({ id, deviceName }) => <li key={id}>{deviceName || review.unnamedProfile}</li>)}
            </ul>
            <p className={cn(styles.note())}>{review.syncRemovedHelp}</p>
          </section>}
          <details className={cn(styles.details())}>
            <summary className={cn(styles.summary())}>{review.syncDetails}</summary>
            <div className={cn(styles.detailBody())}>
              <section className={cn(styles.section())}>
                <Heading as="h3" variant="plain">{review.syncDeviceChanges}</Heading>
                {otherChanges.length > 0 ? <ul className={cn(styles.entries())}>
                  {otherChanges.map(({ id, kind, localName, deviceName }) => <li key={id}>
                    {kind === 'added' ? review.syncAdded(localName || review.unnamedProfile)
                      : review.syncRenamed(deviceName || review.unnamedProfile, localName || review.unnamedProfile)}
                  </li>)}
                </ul> : <p className={cn(styles.note())}>{removed.length ? review.syncOnlyRemovals : review.syncNamesMatch}</p>}
                <p className={cn(styles.note())}>{review.syncReadLimit}</p>
              </section>
              {(localChanges.length > 0 || newDefault) && <section className={cn(styles.section())}>
                <Heading as="h3" variant="plain">{review.syncLocalChanges}</Heading>
                {newDefault && <p>{review.defaultProfile(newDefault.name || review.unnamedProfile)}</p>}
                {localChanges.map(({ id, name, edits }) => <section className={cn(styles.section())} key={id}>
                  <Heading as="h4" variant="plain">{name}</Heading>
                  <ul className={cn(styles.entries())}>{edits.map((edit) => <li key={edit}>{edit}</li>)}</ul>
                </section>)}
              </section>}
            </div>
          </details>
          {mustSwitch ? <p className={cn(styles.note())}>{review.syncNeedsSwitch(selectedName)}</p>
            : <label htmlFor={switchId} className={cn(styles.switch())}>
              <Checkbox id={switchId} checked={switchProfile && !switchBlocked} disabled={busy || switchBlocked}
                onCheckedChange={(checked) => setSwitchProfile(checked === true)} />
              <span>{review.syncSwitch(selectedName)}</span>
            </label>}
          {switchBlocked && <section className={cn(styles.section())}>
            <p className={cn(styles.note())}>{review.automationConflicts}</p>
            <ul className={cn(styles.entries())}>
              {conflicts.map((item) => <li key={item.ruleId ?? item.reason}>{item.name || review.unnamedRule} · {item.reason}</li>)}
            </ul>
            <Button asChild variant="link"><Link href="/automations" aria-disabled={busy} onClick={(event) => { if (busy) event.preventDefault(); else onOpenChange(false); }}>{review.openAutomations}</Link></Button>
          </section>}
        </>}
      </div>

      <DialogFooter>
        <DialogClose asChild><Button variant={synced ? 'default' : 'ghost'} disabled={busy}>{synced ? review.done : review.cancel}</Button></DialogClose>
        {needsRecovery && <Button disabled={busy || view.sourceChanged} onClick={() => send('restore')}>{busy ? review.busy : review.restore}</Button>}
        {!loading && !needsRecovery && !synced && mustRefresh && <Button disabled={busy} onClick={checkAgain}>{review.syncRefresh}</Button>}
        {canReview && <Button disabled={busy || view.phase !== 'ready' || (activate && switchBlocked)} onClick={() => send(activate ? 'deploy' : 'save-profile')}>
          {busy ? review.busy : activate ? review.syncAndApply : review.syncSave}
        </Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
