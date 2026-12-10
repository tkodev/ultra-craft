'use client';

import Link from 'next/link';
import { X } from 'lucide-react';
import { bridgeApi, type ConfiguredWorkspace, type ProfileSync } from '@ultra-craft/api';
import { useBridgeMutation, bridgeInvalidations } from '@ultra-craft/query';
import { Heading, Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, cn, cva } from '@ultra-craft/ui';
import { copy } from '@/constants/application';
import { reviewCopy as review } from '@/constants/review';

const styles = {
  stack: cva('space-y-4'),
  heading: cva('flex items-center justify-between gap-2'),
  list: cva('divide-y divide-border rounded-md border border-border text-sm'),
  row: cva('px-3 py-2.5 wrap-break-word'),
  actions: cva('flex flex-wrap justify-end gap-2'),
  note: cva('text-sm text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  section: cva('space-y-2'),
  title: cva('text-sm font-medium'),
  entries: cva('list-disc space-y-1 pl-4 text-muted-foreground'),
  deviceChange: cva('font-medium', { variants: { kind: { added: 'text-success', removed: 'text-destructive', renamed: 'text-foreground' } } }),
};

type ReviewDialogProps = {
  selectedProfileId?: number;
  view: ConfiguredWorkspace;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFocusReturn: () => void;
  onDeviceMutation?: () => void;
  library?: { observation?: ProfileSync; loading: boolean; error: Error | null; refresh: () => void };
};
type Operation = 'save-draft' | 'save-profile' | 'deploy' | 'restore';

function profileChanges(view: ConfiguredWorkspace, profileId?: number) {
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
  const observation = library?.observation;
  const mutation = useBridgeMutation((action: Operation) => {
    const input = { revision: view.revision, authorityConfirmed: true as const };
    if (action === 'restore') return bridgeApi.workspaceAction(action, input);
    if (selectedProfileId === undefined) throw Error(review.chooseProfile);
    if (action === 'save-draft') return bridgeApi.workspaceAction(action, { revision: view.revision, profileId: selectedProfileId });
    if (library) {
      if (!observation || observation.revision !== view.revision) throw Error(review.syncStale);
      return bridgeApi.workspaceAction(action, { ...input, revision: observation.revision, profileId: selectedProfileId, scope: 'library', deviceRevision: observation.deviceRevision });
    }
    return bridgeApi.workspaceAction(action, { ...input, profileId: selectedProfileId });
  }, bridgeInvalidations.workspace);
  const selected = view.project.profiles.find((profile) => profile.id === selectedProfileId);
  const draftDefault = view.project.profiles.find((profile) => profile.preferred);
  const appliedDefault = view.appliedProject.profiles.find((profile) => profile.preferred);
  const newDefault = draftDefault && draftDefault.id !== appliedDefault?.id ? draftDefault : undefined;
  const deletedProfiles = view.appliedProject.profiles.filter((profile) => !view.project.profiles.some((draft) => draft.id === profile.id));
  const changes = open ? [
    ...(!library && deletedProfiles.length > 0 ? [review.removedProfiles(deletedProfiles.map(({ name }) => name).join(', '))] : []),
    ...(newDefault ? [review.defaultProfile(newDefault.name)] : []),
    ...(!library ? profileChanges(view, selectedProfileId) : []),
  ] : [];
  const libraryChanges = open && library ? view.project.profiles.flatMap((profile) => {
    const edits = profileChanges(view, profile.id);
    return edits.length > 0 ? [{ profile, edits }] : [];
  }) : [];
  const removedFromDevice = observation?.changes.filter((change) => change.kind === 'removed') ?? [];
  const libraryNeedsApply = removedFromDevice.length > 0 && (!observation?.activeProfileId || removedFromDevice.some((change) => change.id === observation.activeProfileId));
  const syncStale = observation && observation.revision !== view.revision;
  const latest = mutation.data?.configured ? mutation.data : null;
  const needsRecovery = view.phase === 'recovery-required';
  const conflicts = library ? view.profileAutomationConflicts?.filter((item) => item.profileId === selectedProfileId) ?? [] : [];
  const busy = mutation.isPending;
  const synced = Boolean(library && latest?.phase === 'ready' && !latest.lastFailure && mutation.variables !== 'restore');
  const syncFailed = Boolean(library && (mutation.error || latest?.lastFailure));
  const blocked = !selected || busy || view.sourceChanged || view.phase !== 'ready'
    || Boolean(library && (!observation || library.loading || syncStale || synced || syncFailed));
  const failure = mutation.error?.message ?? (needsRecovery || library && view.lastFailure !== null ? view.lastResult ?? review.recovery : null);
  const save = library ? review.syncSave : review.save;

  function send(action: Operation) {
    mutation.mutate(action, { onSettled: action === 'save-draft' ? undefined : onDeviceMutation });
  }

  return <Dialog open={open} onOpenChange={(next) => {
    if (busy) return;
    onOpenChange(next);
    mutation.reset();
  }}>
    <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onFocusReturn(); }}>
      <div className={cn(styles.stack())}>
        <div className={cn(styles.heading())}>
          <DialogTitle>{library ? review.syncTitle : copy.reviewTitle}</DialogTitle>
          <DialogClose asChild><Button variant="ghost" size="icon" disabled={busy} aria-label={review.close}><X aria-hidden="true" /></Button></DialogClose>
        </div>
        <DialogDescription>{selected ? (library ? review.syncHelp(selected.name) : review.help(selected.name)) : review.chooseProfile}</DialogDescription>
        {library?.loading && <p role="status" className={cn(styles.note())}>{review.syncReading}</p>}
        {library?.error && !library.loading && <p role="alert" className={cn(styles.error())}>{library.error.message}</p>}
        {syncStale && !synced && <p role="alert" className={cn(styles.error())}>{review.syncStale}</p>}
        {observation && !synced && <section className={cn(styles.section())} aria-label={review.syncDeviceChanges}>
          <Heading as="h3" variant="plain">{review.syncDeviceChanges}</Heading>
          {observation.changes.length > 0
            ? <ul className={cn(styles.list())}>{observation.changes.map((change) => <li key={change.id} className={cn(styles.row(), styles.deviceChange({ kind: change.kind }))}>
              {change.kind === 'added' ? review.syncAdded(change.localName ?? review.unnamedProfile)
                : change.kind === 'removed' ? review.syncRemoved(change.deviceName ?? review.unnamedProfile)
                  : review.syncRenamed(change.deviceName ?? review.unnamedProfile, change.localName ?? review.unnamedProfile)}
            </li>)}</ul>
            : <p className={cn(styles.note())}>{review.syncNamesMatch}</p>}
          <p className={cn(styles.note())}>{review.syncReadLimit}</p>
          {removedFromDevice.length > 0 && <p className={cn(styles.note())}>{review.syncRemovedHelp}</p>}
        </section>}
        {libraryChanges.length > 0 && !synced && <section className={cn(styles.section())} aria-label={review.syncLocalChanges}>
          <Heading as="h3" variant="plain">{review.syncLocalChanges}</Heading>
          <ul className={cn(styles.list())}>{libraryChanges.map(({ profile, edits }) => <li className={cn(styles.row())} key={profile.id}>
            <p className={cn(styles.title())}>{profile.name || review.unnamedProfile}</p>
            <ul className={cn(styles.entries())}>{edits.map((edit) => <li key={edit}>{edit}</li>)}</ul>
          </li>)}</ul>
        </section>}
        {changes.length > 0
          ? <ul className={cn(styles.list())}>{changes.map((change) => <li key={change} className={cn(styles.row())}>{change}</li>)}</ul>
          : !library && selected && <p className={cn(styles.note())}>{review.noChanges}</p>}
        {libraryNeedsApply && !synced && <p className={cn(styles.note())}>{review.syncNeedsApply}</p>}
        {view.sourceChanged && <p role="alert" className={cn(styles.error())}>{review.sourceChanged}</p>}
        {conflicts.length > 0 && <div className={cn(styles.note())}>
          <p>{review.automationConflicts}</p>
          <ul className={cn(styles.list())}>{conflicts.map((item) => <li key={item.ruleId ?? item.reason} className={cn(styles.row())}>{item.name || review.unnamedRule} · {item.reason}</li>)}</ul>
          <Button asChild variant="link"><Link href="/automations" aria-disabled={busy} onClick={(event) => { if (busy) event.preventDefault(); else onOpenChange(false); }}>{review.openAutomations}</Link></Button>
        </div>}
        {failure && <p role="alert" className={cn(styles.error())}>{failure}</p>}
        {latest && !failure && <p role="status" className={cn(styles.note())}>{mutation.variables === 'save-draft' ? review.savedDraft : latest.lastResult}</p>}
        <div className={cn(styles.actions())}>
          {needsRecovery && <Button variant="outline" disabled={busy || view.sourceChanged} onClick={() => send('restore')}>{busy && mutation.variables === 'restore' ? review.busy : review.restore}</Button>}
          {library && !library.loading && !needsRecovery && !synced && (library.error || syncStale || syncFailed) && <Button variant="outline" disabled={busy} onClick={() => { mutation.reset(); library.refresh(); }}>{review.syncRefresh}</Button>}
          <Button variant={library ? "secondary" : "default"} disabled={blocked || Boolean(library && libraryNeedsApply)} onClick={() => send(library ? 'save-profile' : 'save-draft')}>{busy && (mutation.variables === 'save-profile' || mutation.variables === 'save-draft') ? review.busy : save}</Button>
          {library && <Button disabled={blocked || conflicts.length > 0} onClick={() => send('deploy')}>{busy && mutation.variables === 'deploy' ? review.busy : review.syncAndApply}</Button>}
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
