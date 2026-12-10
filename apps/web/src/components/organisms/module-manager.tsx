'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { bridgeApi, type ConfiguredWorkspace, type Module, type Profile } from '@ultra-craft/api';
import { bridgeInvalidations, bridgeQueries, useBridgeMutation } from '@ultra-craft/query';
import { Badge, Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, cn, cva } from '@ultra-craft/ui';
import { copy as appCopy } from '@/constants/application';
import { configurationCopy } from '@/constants/editor';
import { moduleCopy as copy } from '@/constants/modules';
import { ModulePreview } from '@/components/molecules/module-preview';
import { AddTile, SelectionTile, TilePicker } from '@/components/molecules/tile-picker';
import { ModuleDiscovery } from './module-discovery';
import { ModuleOptions } from './module-options';

const styles = {
  heading: cva('text-sm font-medium'),
  note: cva('text-sm leading-relaxed text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  online: cva('text-success'),
  connection: cva('mt-0.5 block'),
};

type Props = {
  view: ConfiguredWorkspace;
  profile: Profile;
  modules: Module[];
  selected?: Module;
  disabled: boolean;
  onSelect: (moduleId: number | null) => void;
  children: (picker: ReactNode, options: ReactNode) => ReactNode;
};

export function ModuleManager({ view, profile, modules, selected, disabled, onSelect, children }: Props) {
  // hooks
  const [adding, setAdding] = useState(false);
  const statusId = useId();
  const addedModule = useRef<number | undefined>(undefined);
  const [removing, setRemoving] = useState<Module | null>(null);
  const corebarButton = useRef<HTMLButtonElement>(null);
  const connectButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const removedModule = useRef(false);
  const connections = useQuery({ ...bridgeQueries.modules(view.revision), enabled: modules.length > 0 && view.phase === 'ready' });
  const reorder = useBridgeMutation((ids: number[]) => bridgeApi.workspaceAction('reorder-modules', { revision: view.revision, profileId: profile.id, ids }), bridgeInvalidations.workspace);

  // render vars
  const busy = disabled || reorder.isPending;
  const index = modules.findIndex((item) => item.id === selected?.id);
  const checked = connections.isSuccess ? connections.data : undefined;
  const error = reorder.error?.message ?? checked?.error ?? connections.error?.message;

  // handlers
  function move(direction: -1 | 1) {
    const neighbor = modules[index + direction];
    if (!selected || !neighbor) return;
    const ids = modules.map((item) => item.id === selected.id ? neighbor.id : item.id === neighbor.id ? selected.id : item.id);
    reorder.mutate(ids);
  }

  // jsx
  const picker = (
    <TilePicker id="module-connections" headingId="module-connections-title" label={copy.title} navigationLabel={appCopy.moduleNavigation}
      footer={error && <p role="alert" className={cn(styles.error())}>{error}</p>}
    >
      <SelectionTile ref={corebarButton} label={appCopy.corebar} aria-label={appCopy.corebar} aria-current={!selected ? 'true' : undefined}
        selected={!selected} wide preview={<ModulePreview widgets={profile.widgets} />} detail={configurationCopy.widgets} onClick={() => onSelect(null)} />
      {modules.map((module) => {
        const online = checked?.modules.find((item) => item.id === module.id)?.online ?? module.online;
        const status = online === true ? copy.online : online === false ? copy.offline : connections.isFetching && !checked ? copy.checking : copy.unknown;
        const mode = module.connection?.mode;
        const connection = module.kind !== 'vivo-cube' ? copy.qLink : mode === 'automatic' ? copy.hotspot
          : mode === 'custom' ? copy.importedWifi : copy.unknownWifi;
        const active = selected?.id === module.id;
        const description = `${statusId}-${module.id}`;
        return <SelectionTile key={module.id} data-module-id={module.id} label={module.name} aria-label={module.name} aria-describedby={`${description} ${description}-connection`} aria-current={active ? 'true' : undefined}
          title={module.name} selected={active} preview={<ModulePreview module={module} profileId={profile.id} />}
          detail={<>
            <span id={description} className={online === true ? cn(styles.online()) : undefined}>{status}</span>
            <span className={cn(styles.connection())}><Badge id={`${description}-connection`} size="compact" variant="secondary" title={connection}>{connection}</Badge></span>
          </>} onClick={() => onSelect(module.id)} />;
      })}
      <AddTile ref={connectButton} disabled={busy} onClick={() => { addedModule.current = undefined; setAdding(true); }}>{copy.add}</AddTile>
    </TilePicker>
  );

  return <>
    {children(picker, selected && <ModuleOptions key={selected.id} view={view} module={selected} disabled={busy} removeButtonRef={removeButton}
      canMoveEarlier={index > 0} canMoveLater={index >= 0 && index < modules.length - 1} onMove={move}
      onRemove={() => { removedModule.current = false; setRemoving(selected); }} />)}
    {adding && <ModuleDiscovery view={view} profile={profile} modules={modules} disabled={busy}
      onClose={() => setAdding(false)}
      onFocusReturn={() => {
        const added = addedModule.current === undefined ? null : connectButton.current?.closest('nav')?.querySelector<HTMLButtonElement>(`[data-module-id="${addedModule.current}"]`);
        (added ?? connectButton.current)?.focus();
      }}
      onAdded={(id) => { addedModule.current = id; setAdding(false); if (id !== undefined) onSelect(id); }} />}
    {removing && <RemoveModuleDialog module={removing} profile={profile} onClose={() => setRemoving(null)} onFocusReturn={() => (removedModule.current ? corebarButton.current : removeButton.current ?? connectButton.current)?.focus()} onRemoved={() => { removedModule.current = true; setRemoving(null); onSelect(null); }} />}
  </>;
}

function RemoveModuleDialog({ module, profile, onClose, onFocusReturn, onRemoved }: { module: Module; profile: Profile; onClose: () => void; onFocusReturn: () => void; onRemoved: () => void }) {
  // hooks
  const query = useQuery({ ...bridgeQueries.workspace(), staleTime: 0, refetchOnMount: 'always' });
  const remove = useBridgeMutation((revision: string) => bridgeApi.workspaceAction('remove-module', { revision, profileId: profile.id, moduleId: module.id, confirm: true }), bridgeInvalidations.workspace);

  // render vars
  const view = query.data?.configured ? query.data : null;
  const profileReview = view?.profileModuleRemoval?.find((item) => item.profileId === profile.id && item.moduleId === module.id);
  const legacyEligibility = view?.profileModules === undefined && view?.profileModuleRemoval === undefined
    ? view?.moduleRemoval.find((item) => item.moduleId === module.id) : undefined;
  const eligibility = profileReview ?? legacyEligibility;
  const removedWidgets = view?.project.profiles.find((item) => item.id === profile.id)?.widgets.filter((widget) => profileReview?.removedWidgetIds.includes(widget.id)) ?? [];
  const reason = query.error ? copy.removalReadFailed
    : !view ? copy.removalUnavailable
    : view.phase !== 'ready' ? copy.removalRecovery
    : view.sourceChanged ? copy.removalSourceChanged
    : !eligibility ? copy.removalUnavailable
    : !eligibility.allowed ? eligibility.reason ?? copy.dependencies
    : null;
  const busy = query.isFetching || query.isPending || remove.isPending;

  // jsx
  return <Dialog open onOpenChange={(open) => { if (!open && !remove.isPending) onClose(); }}><DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onFocusReturn(); }}>
    <DialogTitle>{copy.removeTitle(module.name)}</DialogTitle>
    <DialogDescription>{copy.removeHelp(profile.name)}</DialogDescription>
    {query.isFetching || query.isPending
      ? <p role="status" className={cn(styles.note())}>{copy.checkingRemoval}</p>
      : reason ? <p role="alert" className={cn(styles.note())}>{reason}</p> : removedWidgets.length > 0 && <div>
        <p className={cn(styles.heading())}>{copy.removalWidgets}</p>
        <ul className={cn(styles.note())}>{removedWidgets.map((widget) => <li key={widget.id}>{widget.name}</li>)}</ul>
      </div>}
    {remove.error && <p role="alert" className={cn(styles.error())}>{remove.error.message}</p>}
    <DialogFooter>
      <DialogClose asChild><Button variant="ghost" disabled={remove.isPending}>{copy.cancel}</Button></DialogClose>
      <Button variant="secondary" disabled={busy} onClick={() => { void query.refetch(); }}><RefreshCw aria-hidden="true" />{copy.refreshRemoval}</Button>
      <Button variant="destructive" disabled={busy || Boolean(reason)} onClick={() => { if (view && !busy && !reason) remove.mutate(view.revision, { onSuccess: onRemoved }); }}>{remove.isPending ? copy.removing : copy.remove}</Button>
    </DialogFooter>
  </DialogContent></Dialog>;
}
