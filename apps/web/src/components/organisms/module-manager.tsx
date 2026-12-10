'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Cable, Plus, RefreshCw, Trash2, Wifi } from 'lucide-react';
import { bridgeApi, type ConfiguredWorkspace, type Module, type Profile } from '@ultra-craft/api';
import { bridgeInvalidations, bridgeQueries, useBridgeMutation } from '@ultra-craft/query';
import { Heading, Badge, Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, cn, cva } from '@ultra-craft/ui';
import { copy as appCopy } from '@/constants/application';
import { configurationCopy } from '@/constants/editor';
import { moduleCopy as copy } from '@/constants/modules';
import { ModulePreview } from '@/components/molecules/module-preview';
import { ModuleDiscovery } from './module-discovery';

const styles = {
  root: cva('min-w-0 overflow-hidden rounded-xl border border-border bg-surface'),
  header: cva('px-4 pb-3 sm:px-5'),
  canvas: cva('border-t border-border bg-background bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-size-[16px_16px] p-3 sm:p-4'),
  layout: cva('grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6'),
  tile: cva('focus-ring flex min-h-24 min-w-0 flex-col justify-between gap-1 rounded-lg border px-2.5 py-2 text-left motion-safe:transition-colors sm:min-h-28 sm:px-3', {
    variants: {
      selected: {
        true: 'border-primary bg-raised text-foreground ring-1 ring-inset ring-primary',
        false: 'border-border bg-surface text-foreground hover:border-control hover:bg-raised',
      },
      corebar: { true: 'col-span-2', false: '' },
    },
  }),
  addTile: cva('focus-ring grid min-h-24 min-w-0 content-center justify-items-center gap-2 rounded-lg border border-dashed border-control/75 px-2 py-2 text-center text-sm font-medium text-muted-foreground enabled:hover:border-control enabled:hover:bg-surface enabled:hover:text-foreground disabled:opacity-50 sm:min-h-28'),
  tileName: cva('block w-full truncate text-sm font-medium'),
  tileDetail: cva('block min-h-4 w-full truncate text-xs text-muted-foreground'),
  footer: cva('border-t border-border px-4 py-2 sm:px-5'),
  heading: cva('text-sm font-medium'),
  actions: cva('flex flex-wrap items-center gap-2'),
  note: cva('text-sm leading-relaxed text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  icon: cva('size-4 shrink-0'),
  panel: cva('space-y-3 rounded-lg border border-border bg-surface p-4'),
};

type Props = {
  view: ConfiguredWorkspace;
  profile: Profile;
  modules: Module[];
  selected?: Module;
  disabled: boolean;
  onSelect: (moduleId: number | null) => void;
  children: (moduleActions: ReactNode) => ReactNode;
};

export function ModuleManager({ view, profile, modules, selected, disabled, onSelect, children }: Props) {
  // hooks
  const [adding, setAdding] = useState(false);
  const [checkedRevision, setCheckedRevision] = useState('');
  const [removing, setRemoving] = useState<Module | null>(null);
  const corebarButton = useRef<HTMLButtonElement>(null);
  const connectButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const removedModule = useRef(false);
  const connections = useQuery({ ...bridgeQueries.modules(), enabled: false });
  const reorder = useBridgeMutation((ids: number[]) => bridgeApi.workspaceAction('reorder-modules', { revision: view.revision, profileId: profile.id, ids }), bridgeInvalidations.workspace);
  const include = useBridgeMutation((moduleId: number) => bridgeApi.workspaceAction('include-module', { revision: view.revision, profileId: profile.id, moduleId, confirm: true }), bridgeInvalidations.workspace);

  // render vars
  const busy = disabled || reorder.isPending || include.isPending;
  const index = modules.findIndex((item) => item.id === selected?.id);
  const excluded = view.modules.modules.filter((item) => !modules.some((module) => module.id === item.id));
  const checked = checkedRevision === view.revision ? connections.data?.modules : undefined;
  const observed = checked?.find((item) => item.id === selected?.id);
  const isVivo = selected?.kind === 'vivo-cube';
  const connectionMode = selected?.connection?.mode;
  const ConnectionIcon = isVivo ? Wifi : Cable;
  const connectionLabel = !isVivo ? copy.qLink : connectionMode === 'automatic' ? copy.hotspot
    : connectionMode === 'custom' ? copy.importedWifi : copy.unknownWifi;
  const status = observed?.online === true ? copy.online : observed?.online === false ? copy.offline : copy.unknown;

  // handlers
  function move(direction: -1 | 1) {
    const neighbor = modules[index + direction];
    if (!selected || !neighbor) return;
    const ids = modules.map((item) => item.id === selected.id ? neighbor.id : item.id === neighbor.id ? selected.id : item.id);
    reorder.mutate(ids);
  }

  function addSavedModule(moduleId: number) {
    include.mutate(moduleId, { onSuccess: () => { setAdding(false); onSelect(moduleId); } });
  }

  function checkConnections() {
    const revision = view.revision;
    void connections.refetch().then((result) => { if (result.isSuccess) setCheckedRevision(revision); });
  }

  // jsx
  return <>
    <section id="module-connections" aria-labelledby="module-connections-title" className={cn(styles.root())}>
      <Heading id="module-connections-title" className={cn(styles.header())} actions={<Button variant="ghost" disabled={connections.isFetching || disabled} onClick={checkConnections}>
          <RefreshCw aria-hidden="true" className={cn(styles.icon())} />{copy.refresh}
        </Button>}>{copy.title}</Heading>
      <nav aria-label={appCopy.moduleNavigation} className={cn(styles.canvas())}>
        <div className={cn(styles.layout())}>
          <button ref={corebarButton} type="button" aria-label={appCopy.corebar} aria-current={!selected ? 'true' : undefined} className={cn(styles.tile({ corebar: true, selected: !selected }))} onClick={() => onSelect(null)}>
            <ModulePreview widgets={profile.widgets} />
            <span className={cn(styles.tileName())}>{appCopy.corebar}</span>
            <span className={cn(styles.tileDetail())}>{configurationCopy.widgets}</span>
          </button>
          {modules.map((module) => {
            const kind = configurationCopy.moduleKinds[module.kind as keyof typeof configurationCopy.moduleKinds] ?? configurationCopy.moduleKinds.unsupported;
            const online = checked?.find((item) => item.id === module.id)?.online ?? module.online;
            const detail = online === true ? copy.online : online === false ? copy.offline : kind === module.name ? '' : kind;
            return <button key={module.id} type="button" aria-label={module.name} aria-current={selected?.id === module.id ? 'true' : undefined} title={module.name} className={cn(styles.tile({ selected: selected?.id === module.id }))} onClick={() => onSelect(module.id)}>
              <ModulePreview module={module} profileId={profile.id} />
              <span className={cn(styles.tileName())}>{module.name}</span>
              <span className={cn(styles.tileDetail())}>{detail}</span>
            </button>;
          })}
          <button ref={connectButton} type="button" aria-haspopup="dialog" disabled={busy} className={cn(styles.addTile())} onClick={() => { include.reset(); setAdding(true); }}>
            <Plus aria-hidden="true" className={cn(styles.icon())} />{copy.add}
          </button>
        </div>
      </nav>
      {checked && <p role="status" className={cn(styles.footer(), styles.note())}>{copy.checked(checked.filter((item) => item.online === true).length, checked.length)}</p>}
      {(connections.error || reorder.error) && <p role="alert" className={cn(styles.footer(), styles.error())}>{(connections.error ?? reorder.error)?.message}</p>}
    </section>
    {children(selected && <div className={cn(styles.actions())}>
      <Badge variant="secondary"><ConnectionIcon aria-hidden="true" />{connectionLabel}</Badge>
      {observed && <Badge variant={observed.online === true ? 'success' : 'secondary'}>{status}</Badge>}
      <Button variant="ghost" size="icon" aria-label={copy.earlier} disabled={busy || index <= 0} onClick={() => move(-1)}><ArrowLeft aria-hidden="true" /></Button>
      <Button variant="ghost" size="icon" aria-label={copy.later} disabled={busy || index < 0 || index >= modules.length - 1} onClick={() => move(1)}><ArrowRight aria-hidden="true" /></Button>
      <Button ref={removeButton} variant="ghost" disabled={busy} onClick={() => { removedModule.current = false; setRemoving(selected); }}><Trash2 aria-hidden="true" className={cn(styles.icon())} />{copy.remove}</Button>
    </div>)}
    <Dialog open={adding} onOpenChange={(open) => { if (!include.isPending) setAdding(open); }}>
      <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); connectButton.current?.focus(); }}>
        <DialogTitle>{copy.add}</DialogTitle>
        <DialogDescription>{copy.addHelp}</DialogDescription>
        {excluded.length > 0 && <section className={cn(styles.panel())} aria-label={copy.savedModules}>
          <Heading as="h3" variant="plain">{copy.savedModules}</Heading>
          <div className={cn(styles.actions())}>{excluded.map((item) => <Button key={item.id} variant="secondary" disabled={busy} onClick={() => addSavedModule(item.id)}>{copy.include(item.name)}</Button>)}</div>
        </section>}
        {include.error && <p role="alert" className={cn(styles.error())}>{include.error.message}</p>}
        <ModuleDiscovery view={view} profileId={profile.id} embedded disabled={include.isPending} />
        <DialogFooter><DialogClose asChild><Button variant="ghost" disabled={include.isPending}>{copy.cancel}</Button></DialogClose></DialogFooter>
      </DialogContent>
    </Dialog>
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
