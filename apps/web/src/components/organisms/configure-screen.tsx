'use client';

import Link from 'next/link';
import { useRef, useState, type DragEvent } from 'react';
import {
  AppWindow, AudioLines, Clock3, CloudSun,
  Cpu, HardDrive, Keyboard, MemoryStick, Plus, Radio, SlidersHorizontal, Timer, Wifi,
} from 'lucide-react';
import { bridgeApi, type ConfiguredWorkspace, type Profile, type Widget, type WorkspaceAction, type WorkspaceActionInput } from '@ultra-craft/api';
import { useBridgeMutation, bridgeInvalidations } from '@ultra-craft/query';
import {
  Heading,
  Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, cn, cva,
} from '@ultra-craft/ui';
import { copy } from '@/constants/application';
import { configurationCopy as configCopy } from '@/constants/editor';
import { SavedImage } from '@/components/molecules/device-preview';
import { InspectorRow, ResponsiveInspector } from '@/components/molecules/responsive-inspector';
import { useInspectorSpace } from '@/hooks/use-inspector-space';
import { WidgetSettingsEditor } from './widget-settings-editor';
import { AddWidgetEditor } from './add-widget-editor';
import { ModuleEditor } from './module-editor';
import { ModuleManager } from './module-manager';
import { useSelection } from '@/hooks/use-selection';

const styles = {
  root: cva('min-w-0 space-y-5'),
  icon: cva('size-4 shrink-0'),
  stage: cva('min-w-0 overflow-hidden rounded-xl border border-border bg-surface'),
  canvas: cva('bg-background bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-size-[16px_16px] p-2 sm:p-3'),
  viewport: cva('max-w-6xl rounded-lg border border-control bg-background p-1'),
  scroll: cva('overflow-x-auto p-0.5'),
  screen: cva('@container grid h-(--workspace-tile-size) grid-flow-col grid-cols-5 grid-rows-1 auto-cols-[20%] gap-1 sm:gap-2'),
  tile: cva('focus-ring relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border px-1 py-0.5 text-center outline-offset-[-2px] motion-safe:transition-colors @min-[28rem]:gap-1 @min-[28rem]:p-2', {
    variants: {
      selected: { true: 'border-primary bg-raised text-foreground', false: 'border-border bg-surface text-muted-foreground hover:border-control hover:text-foreground' },
      wide: { true: 'col-span-2', false: '' },
      dragging: { true: 'opacity-50', false: '' },
      destination: { true: 'border-success', false: '' },
    },
  }),
  tileLabel: cva('w-full truncate text-xs font-medium text-foreground @min-[34rem]:text-sm'),
  tileIcon: cva('size-4 shrink-0 @min-[28rem]:size-6'),
  tileSavedImage: cva('size-4 shrink-0 @min-[28rem]:size-8 @min-[44rem]:size-12'),
  clock: cva('font-mono text-sm leading-none tracking-tight text-foreground @min-[28rem]:text-3xl @min-[44rem]:text-4xl'),
  emptySlot: cva('focus-ring flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-control/65 text-muted-foreground motion-safe:transition-colors enabled:hover:border-control enabled:hover:bg-surface enabled:hover:text-foreground disabled:opacity-50'),
  slotLabel: cva('hidden text-xs @min-[34rem]:block'),
  caption: cva('flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 sm:px-5'),
  captionMeta: cva('flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground'),
  count: cva('font-mono tabular-nums'),
  inspectorContent: cva('min-w-0 space-y-4 p-4'),
  muted: cva('text-sm leading-relaxed text-muted-foreground'),
  alert: cva('space-y-3 rounded-lg border border-border bg-surface p-4 text-sm leading-relaxed'),
  error: cva('text-sm text-destructive'),
};

const widgetIcons = new Map([
  ['WORLD_TIME', Clock3],
  ['TIMER', Timer],
  ['WEATHER', CloudSun],
  ['SOUNDSCAPE', AudioLines],
  ['APPS', AppWindow],
  ['PC_CONTROL', Keyboard],
  ['HOT_KEY_GROUP', Keyboard],
  ['PC_BOOT', Cpu],
  ['CPU', Cpu],
  ['MEMORY', MemoryStick],
  ['STORAGE', HardDrive],
  ['NETWORK', Wifi],
]);

type WorkspaceMutation = { action: WorkspaceAction; payload: WorkspaceActionInput<WorkspaceAction> };
type WidgetDrag = { source: number; target: number | null };
type ConfigureScreenProps = {
  view: ConfiguredWorkspace;
  profile: Profile;
  disabled: boolean;
};

export function ConfigureScreen({ view, profile, disabled }: ConfigureScreenProps) {
  // hooks
  const { params, select, pending: selectionPending } = useSelection();
  const [adding, setAdding] = useState(false);
  const [drag, setDrag] = useState<WidgetDrag | null>(null);
  const [mobileWidgetId, setMobileWidgetId] = useState<number | null>(null);
  const layoutHeading = useRef<HTMLHeadingElement>(null);
  const desktopInspector = useInspectorSpace();
  const mutation = useBridgeMutation(({ action, payload }: WorkspaceMutation) => bridgeApi.workspaceAction(action, payload), bridgeInvalidations.workspace);

  // render vars
  const profileModuleIds = new Set(view.profileModules?.find((item) => item.profileId === profile.id)?.moduleIds);
  const modules = view.modules.modules.filter((module) => !view.profileModules || profileModuleIds.has(module.id));
  const profileView = view.profileModules ? {
    ...view,
    widgetCatalog: view.widgetCatalog.map((entry) => ({
      ...entry,
      fields: entry.fields.map((field) => field.key === 'uid' && field.options
        ? { ...field, options: field.options.filter((option) => profileModuleIds.has(Number(option.value))) }
        : field),
    })),
  } : view;
  const module = modules.find((item) => String(item.id) === params.get('module'));
  const mobileWidget = !desktopInspector && profile?.widgets.find((item) => item.id === mobileWidgetId);
  const widget = mobileWidget || profile?.widgets.find((item) => String(item.id) === params.get('widget')) || profile?.widgets[0];
  const layout = view?.layout.find((item) => item.profileId === profile?.id);
  const locked = disabled || view.phase !== 'ready' || view.sourceChanged || mutation.isPending || selectionPending;
  const canAdd = !locked && layout?.canAdd === true;
  const emptySlots = layout && !layout.unknownSize ? Math.max(0, layout.capacity - layout.usedSlots) : 0;

  // handlers
  function reorder(source: number, destination: number) {
    if (!profile || !view || locked || source === destination) return;
    const ids = profile.widgets.map((item) => item.id);
    const from = ids.indexOf(source);
    const to = ids.indexOf(destination);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, source);
    mutation.mutate({ action: 'reorder', payload: { revision: view.revision, profileId: profile.id, ids } });
  }

  function move(direction: -1 | 1) {
    if (!profile || !widget) return;
    const index = profile.widgets.findIndex((item) => item.id === widget.id);
    const destination = profile.widgets[index + direction];
    if (destination) reorder(widget.id, destination.id);
  }

  function selectWidget(id: number) {
    select({ widget: String(id) });
    if (!desktopInspector) setMobileWidgetId(id);
  }

  function startDrag(event: DragEvent<HTMLButtonElement>, id: number) {
    if (locked) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(id));
    setDrag({ source: id, target: null });
  }

  function hoverWidget(event: DragEvent<HTMLButtonElement>, id: number) {
    if (!drag || locked || id === drag.source) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (id !== drag.target) setDrag({ source: drag.source, target: id });
  }

  function dropWidget(event: DragEvent<HTMLButtonElement>, id: number) {
    if (!drag) return;
    event.preventDefault();
    reorder(drag.source, id);
    select({ widget: String(drag.source) });
    setDrag(null);
  }

  // jsx
  const corebarOptions = <ResponsiveInspector mode="side" title={copy.corebar}>
    <div className={cn(styles.inspectorContent())}>
      <Button asChild variant="secondary"><Link href="/devices#hardware-settings">{configCopy.hardwareSettings}</Link></Button>
    </div>
  </ResponsiveInspector>;
  const widgetOptions = widget && (desktopInspector || mobileWidget) ? <WidgetSettingsEditor
    key={widget.id}
    widget={widget}
    view={profileView}
    profileId={profile.id}
    disabled={locked}
    canMoveEarlier={profile.widgets[0]?.id !== widget.id}
    canMoveLater={profile.widgets.at(-1)?.id !== widget.id}
    onMove={move}
    onRemoved={() => {
      setMobileWidgetId(null);
      requestAnimationFrame(() => layoutHeading.current?.focus());
    }}
    onDismiss={mobileWidget ? () => setMobileWidgetId(null) : undefined}
  /> : desktopInspector && <p className={cn(styles.alert(), styles.muted())}>{configCopy.chooseWidget}</p>;

  return (
    <div className={cn(styles.root())}>
      <ModuleManager key={profile.id} view={view} profile={profile} modules={modules} selected={module} disabled={locked} onSelect={(id) => select({ module: id === null ? null : String(id) })}>
        {(modulePicker, moduleOptions) => <>
          <InspectorRow options={moduleOptions ?? corebarOptions}>
            {modulePicker}
          </InspectorRow>
          {locked && !selectionPending && <p role="status" className={cn(styles.alert())}>{copy.locked}</p>}
          {module ? (
            <ModuleEditor key={`${module.id}-${profile.id}`} view={view} module={module} profileId={profile.id} disabled={locked} />
          ) : <>
              <InspectorRow options={widgetOptions}>
                <section aria-labelledby="corebar-layout-title" className={cn(styles.stage())}>
                  <Heading ref={layoutHeading} id="corebar-layout-title" tabIndex={-1} variant="card">{configCopy.customize}</Heading>
                  <div className={cn(styles.canvas())}>
                    <div className={cn(styles.viewport())}>
                      <div className={cn(styles.scroll())}>
                        <div className={cn(styles.screen())}>
                          {profile.widgets.map((item) => {
                            const definition = view.widgetCatalog.find((entry) => entry.type === item.nativeType);
                            const name = item.name || definition?.name || item.nativeType;
                            const Icon = widgetIcons.get(item.nativeType)
                              ?? (item.nativeType.startsWith('SENSE_CUBE') ? Radio : SlidersHorizontal);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                draggable={!locked && profile.widgets.length > 1}
                                aria-label={name}
                                aria-haspopup={desktopInspector ? undefined : 'dialog'}
                                aria-pressed={widget?.id === item.id}
                                title={name}
                                className={cn(styles.tile({
                                  selected: widget?.id === item.id,
                                  wide: (definition?.slots ?? (item.nativeType === 'TIME' ? 2 : 1)) === 2,
                                  dragging: drag?.source === item.id,
                                  destination: drag?.target === item.id,
                                }))}
                                onClick={() => selectWidget(item.id)}
                                onDragStart={(event) => startDrag(event, item.id)}
                                onDragOver={(event) => hoverWidget(event, item.id)}
                                onDrop={(event) => dropWidget(event, item.id)}
                                onDragEnd={() => setDrag(null)}
                              >
                                {item.nativeType === 'TIME' ? (
                                  <span className={cn(styles.clock())} aria-hidden="true">--:--</span>
                                ) : (
                                  <WidgetGlyph item={item} view={view} icon={Icon} />
                                )}
                                <span className={cn(styles.tileLabel())}>{name}</span>
                              </button>
                            );
                          })}

                          {Array.from({ length: emptySlots }, (_, index) => (
                            <button
                              key={index}
                              type="button"
                              disabled={!canAdd}
                              aria-label={`${copy.add} · ${copy.emptySlot} ${(layout?.usedSlots ?? 0) + index + 1}`}
                              className={cn(styles.emptySlot())}
                              onClick={() => setAdding(true)}
                            >
                              <Plus aria-hidden="true" className={cn(styles.icon())} />
                              <span className={cn(styles.slotLabel())}>{copy.emptySlot}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className={cn(styles.caption())}>
                    <p className={cn(styles.captionMeta())}>
                      <span>{configCopy.layoutPreview}</span>
                      <span aria-hidden="true">·</span>
                      <span className={cn(styles.count())}>{configCopy.pixelDimensions}</span>
                    </p>
                  </div>
                  {layout?.unknownSize && <p className={cn(styles.caption(), styles.muted())}>{configCopy.unknownSlots}</p>}
                  {layout && !layout.unknownSize && !layout.canAdd && <p className={cn(styles.caption(), styles.muted())}>{configCopy.full}</p>}
                </section>
              </InspectorRow>
              {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
          </>}
        </>}
      </ModuleManager>
      <AddWidgetDialog view={profileView} profileId={profile.id} open={adding} onOpenChange={setAdding} />
    </div>
  );
}

function WidgetGlyph({ item, view, icon: Icon }: { item: Widget; view: ConfiguredWorkspace; icon: typeof Clock3 }) {
  // render vars
  const usesSavedImage = ['plugin', 'host', 'pcCtrl', 'pcCtrlGroup'].includes(item.kind);
  const fallback = <Icon className={cn(styles.tileIcon())} aria-hidden="true" />;

  // jsx
  return usesSavedImage ? <SavedImage key={`${item.id}-${view.revision}`} src={`/api/workspace/preview?kind=widget&id=${item.id}&revision=${view.revision}`} alt="" size={96} className={cn(styles.tileSavedImage())} fallback={fallback} /> : fallback;
}

function AddWidgetDialog({ view, profileId, open, onOpenChange }: { view: ConfiguredWorkspace; profileId: number; open: boolean; onOpenChange: (open: boolean) => void }) {
  // jsx
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{copy.addTitle}</DialogTitle>
          <DialogDescription>{copy.addHelp}</DialogDescription>
        </DialogHeader>
        <AddWidgetEditor key={`${profileId}-${view.revision}`} view={view} profileId={profileId} onSaved={() => onOpenChange(false)} />
        <DialogFooter><DialogClose asChild><Button variant="secondary">{copy.cancel}</Button></DialogClose></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
