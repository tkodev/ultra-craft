'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState, useSyncExternalStore, type DragEvent, type FormEvent } from 'react';
import {
  AppWindow, ArrowLeft, ArrowRight, AudioLines, Box, CircleGauge, Clock3, CloudSun,
  Cpu, HardDrive, Keyboard, MemoryStick, PanelTop, Plus, Radio, SlidersHorizontal, Timer, Wifi, X,
} from 'lucide-react';
import { bridgeApi, type ConfiguredWorkspace, type Module, type Widget, type WorkspaceAction, type WorkspaceActionInput } from '@ultra-craft/api';
import { useWorkspace, useBridgeMutation, bridgeInvalidations } from '@ultra-craft/query';
import {
  Badge, Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, Field, Input, Tabs, TabsList, TabsTrigger, TabsContent, cn, cva,
} from '@ultra-craft/ui';
import { copy } from '@/constants/application';
import { configurationCopy as configCopy } from '@/constants/editor';
import { DevicePreview, SavedImage } from '@/components/molecules/device-preview';
import { getWidgetSettings, WidgetSettingsEditor } from './widget-settings-editor';
import { AddWidgetEditor } from './add-widget-editor';
import { ModuleEditor } from './module-editor';
import { ModuleManager } from './module-manager';
import { HardwareSettingsScreen } from './hardware-settings-screen';
import { useSelection } from '@/hooks/use-selection';

const styles = {
  root: cva('min-w-0 space-y-5'),
  title: cva('text-page font-medium tracking-tight'),
  subtitle: cva('mt-1.5 text-sm text-muted-foreground'),
  moduleArea: cva('space-y-2'),
  editorTabs: cva('grid min-w-0 gap-4'),
  editorTabList: cva('max-w-full flex-wrap'),
  editorContent: cva('min-w-0 space-y-4'),
  sectionLabel: cva('text-sm font-medium text-foreground'),
  moduleGrid: cva('grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] sm:gap-3'),
  moduleCard: cva('focus-ring flex min-w-0 items-center gap-2.5 rounded-lg border p-2.5 text-left motion-safe:transition-colors sm:gap-3 sm:p-3', {
    variants: {
      selected: {
        true: 'border-control bg-raised text-foreground',
        false: 'border-border bg-surface text-foreground hover:border-control hover:bg-raised',
      },
    },
  }),
  moduleIcon: cva('grid size-9 shrink-0 place-items-center rounded-md border border-border bg-background text-muted-foreground', {
    variants: { selected: { true: 'border-control bg-surface text-foreground', false: '' } },
  }),
  moduleText: cva('min-w-0 space-y-0.5'),
  cardTitle: cva('block truncate text-sm font-medium'),
  moduleMeta: cva('flex min-w-0 items-center gap-1.5 text-xs leading-tight text-muted-foreground'),
  statusDot: cva('size-1.5 shrink-0 rounded-full', {
    variants: { online: { true: 'bg-success', false: 'border border-muted-foreground' } },
  }),
  icon: cva('size-4 shrink-0'),
  workspace: cva('grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(17.5rem,24rem)]'),
  stage: cva('min-w-0 overflow-hidden rounded-xl border border-border bg-surface'),
  header: cva('flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5'),
  heading: cva('text-base font-medium tracking-tight'),
  toolbar: cva('flex flex-wrap items-center gap-2'),
  canvas: cva('bg-background bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-size-[16px_16px] px-3 py-8 sm:px-5 sm:py-12'),
  viewport: cva('mx-auto max-w-6xl rounded-lg border border-control bg-background p-1 sm:p-2'),
  scroll: cva('overflow-x-auto p-0.5'),
  screen: cva('@container grid aspect-[1424/280] min-h-11 grid-flow-col grid-cols-5 grid-rows-1 auto-cols-[20%] gap-1 sm:gap-2'),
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
  inspector: cva('min-w-0 overflow-hidden rounded-xl border border-border bg-surface'),
  inspectorDialog: cva('inset-x-0 top-auto bottom-0 max-h-[calc(100dvh-2rem)] max-w-none translate-y-0 gap-0 rounded-b-none p-0 sm:inset-x-4 sm:top-1/2 sm:bottom-auto sm:max-w-lg sm:-translate-y-1/2 sm:rounded-b-xl sm:p-0'),
  inspectorHead: cva('flex min-w-0 items-center justify-between gap-2 border-b border-border px-4 py-3'),
  inspectorType: cva('mt-0.5 text-xs text-muted-foreground'),
  inspectorTitle: cva('text-base font-medium tracking-tight wrap-break-word'),
  inspectorContent: cva('min-w-0 space-y-4 p-4'),
  inspectorTabs: cva('gap-4 p-4'),
  inspectorTabContent: cva('min-w-0 space-y-4'),
  nameEditor: cva('space-y-3'),
  muted: cva('text-sm leading-relaxed text-muted-foreground'),
  iconButton: cva('shrink-0'),
  alert: cva('space-y-3 rounded-lg border border-border bg-surface p-4 text-sm leading-relaxed'),
  error: cva('text-sm text-destructive'),
  image: cva('h-auto w-full rounded-md'),
  referenceDialog: cva('sm:max-w-4xl'),
};

const moduleIcons = {
  'knob-key': CircleGauge,
  'dot-key': Keyboard,
  'vivo-cube': Box,
  'sense-cube': Radio,
  unsupported: Box,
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
const inspectorBreakpoint = '(min-width: 80rem)';

function subscribeToInspectorBreakpoint(onChange: () => void) {
  const media = window.matchMedia(inspectorBreakpoint);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function hasInspectorSpace() {
  return window.matchMedia(inspectorBreakpoint).matches;
}

export function ConfigureScreen() {
  // hooks
  const workspace = useWorkspace();
  const { params, select, pending: selectionPending } = useSelection();
  const [adding, setAdding] = useState(false);
  const [reference, setReference] = useState(false);
  const [drag, setDrag] = useState<WidgetDrag | null>(null);
  const [mobileWidgetId, setMobileWidgetId] = useState<number | null>(null);
  const desktopInspector = useSyncExternalStore(subscribeToInspectorBreakpoint, hasInspectorSpace, () => false);
  const mutation = useBridgeMutation(({ action, payload }: WorkspaceMutation) => bridgeApi.workspaceAction(action, payload), bridgeInvalidations.workspace);

  // render vars
  const view = workspace.data?.configured ? workspace.data : null;
  const profile = view?.project.profiles.find((item) => String(item.id) === params.get('profile'))
    ?? view?.project.profiles.find((item) => item.preferred) ?? view?.project.profiles[0];
  const module = view?.modules.modules.find((item) => String(item.id) === params.get('module'));
  const mobileWidget = !desktopInspector && profile?.widgets.find((item) => item.id === mobileWidgetId);
  const widget = mobileWidget || profile?.widgets.find((item) => String(item.id) === params.get('widget')) || profile?.widgets[0];
  const layout = view?.layout.find((item) => item.profileId === profile?.id);
  const locked = !view || view.phase !== 'ready' || view.sourceChanged || mutation.isPending || selectionPending;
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
  return (
    <div className={cn(styles.root())}>
      <header>
        <h1 className={cn(styles.title())}>{copy.configure}</h1>
        <p className={cn(styles.subtitle())}>{configCopy.intro}</p>
      </header>

      {workspace.isPending && <p role="status" className={cn(styles.alert())}>{copy.loading}</p>}
      {workspace.error && (
        <div role="alert" className={cn(styles.alert())}>
          <p>{copy.failed}. {workspace.error.message}</p>
          <p>{copy.bridgeOffline}</p>
          <Button variant="secondary" onClick={() => workspace.refetch()}>{copy.retry}</Button>
        </div>
      )}
      {workspace.data && (!view || !profile) && (
        <div className={cn(styles.alert())}>
          <h2 className={cn(styles.heading())}>{copy.empty}</h2>
          <p>{copy.emptyHelp}</p>
          <Button asChild><Link href="/profiles">{copy.manageProfiles}</Link></Button>
        </div>
      )}

      {view && profile && (
        <>
          <ModuleManager view={view} selected={module} disabled={locked} onRemoved={() => select({ module: null })}>
          <nav aria-label={copy.moduleNavigation} className={cn(styles.moduleArea())}>
            <div className={cn(styles.moduleGrid())}>
              <ModuleCard selected={!module} onSelect={() => select({ module: null })} />
              {view.modules.modules.map((item) => (
                <ModuleCard key={item.id} module={item} selected={module?.id === item.id} onSelect={() => select({ module: String(item.id) })} />
              ))}
            </div>
          </nav>
          </ModuleManager>

          {locked && !selectionPending && <p role="status" className={cn(styles.alert())}>{copy.locked}</p>}
          <Tabs value={params.get('panel') === 'settings' ? 'settings' : 'content'} onValueChange={(value) => select({ panel: value === 'settings' ? 'settings' : null })} className={cn(styles.editorTabs())}>
            <TabsList aria-label={configCopy.moduleEditor} className={cn(styles.editorTabList())}>
              <TabsTrigger value="content">{!module ? configCopy.widgets : module.kind === 'vivo-cube' ? configCopy.widgetsAndActions : configCopy.actions}</TabsTrigger>
              <TabsTrigger value="settings">{configCopy.hardwareSettings}</TabsTrigger>
            </TabsList>
            <TabsContent value="content" className={cn(styles.editorContent())}>
              {module ? (
                <ModuleEditor key={`${module.id}-${profile.id}`} view={view} module={module} profileId={profile.id} disabled={locked || view.gatewayLocal.modules.some((item) => item.id === module.id && item.change === 'added')} />
              ) : (
                <div className={cn(styles.workspace())}>
                  <div className={cn(styles.root())}>
                    <section aria-labelledby="corebar-layout-title" className={cn(styles.stage())}>
                      <div className={cn(styles.header())}>
                        <h2 id="corebar-layout-title" className={cn(styles.heading())}>{copy.screen}</h2>
                        <div className={cn(styles.toolbar())}>
                          {layout && !layout.unknownSize && (
                            <Badge variant="secondary">
                              <span className={cn(styles.count())}>{layout.usedSlots}/{layout.capacity}</span> {copy.slots}
                            </Badge>
                          )}
                          <Button variant="secondary" disabled={!canAdd} onClick={() => setAdding(true)}>
                            <Plus aria-hidden="true" />{copy.add}
                          </Button>
                        </div>
                      </div>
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
                        <Button variant="ghost" onClick={() => setReference(true)}>{copy.renderer}</Button>
                      </div>
                      {layout?.unknownSize && <p className={cn(styles.caption(), styles.muted())}>{configCopy.unknownSlots}</p>}
                      {layout && !layout.unknownSize && !layout.canAdd && <p className={cn(styles.caption(), styles.muted())}>{configCopy.full}</p>}
                    </section>

                    {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
                    <DevicePreview />
                  </div>

                  {widget && (desktopInspector || mobileWidget) && (
                    <WidgetInspector
                      key={widget.id}
                      widget={widget}
                      view={view}
                      profileId={profile.id}
                      locked={locked}
                      canMoveEarlier={profile.widgets[0]?.id !== widget.id}
                      canMoveLater={profile.widgets.at(-1)?.id !== widget.id}
                      onMove={move}
                      onDismiss={mobileWidget ? () => setMobileWidgetId(null) : undefined}
                    />
                  )}
                  {desktopInspector && !widget && (
                    <p className={cn(styles.alert(), styles.muted())}>{configCopy.chooseWidget}</p>
                  )}
                </div>
              )}

              {module && <DevicePreview />}
            </TabsContent>
            <TabsContent value="settings" className={cn(styles.editorContent())}>
              <HardwareSettingsScreen key={module?.id ?? 'corebar'} disabled={selectionPending} scope={module ? { kind: 'module', moduleId: module.id } : { kind: 'corebar' }} />
            </TabsContent>
          </Tabs>
          <AddWidgetDialog view={view} profileId={profile.id} open={adding} onOpenChange={setAdding} />
        </>
      )}

      <Dialog open={reference} onOpenChange={setReference}>
        <DialogContent className={cn(styles.referenceDialog())}>
          <DialogHeader>
            <DialogTitle>{copy.rendererTitle}</DialogTitle>
            <DialogDescription>{copy.rendererHelp}</DialogDescription>
          </DialogHeader>
          <Image src="/references/beszel-renderer.png" width={1424} height={280} alt={copy.rendererHelp} className={cn(styles.image())} />
          <DialogFooter><DialogClose asChild><Button variant="secondary">{copy.cancel}</Button></DialogClose></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ModuleCard({ module, selected, onSelect }: { module?: Module; selected: boolean; onSelect: () => void }) {
  // render vars
  const kind = module?.kind as keyof typeof moduleIcons | undefined;
  const Icon = kind ? moduleIcons[kind] ?? Box : PanelTop;
  const name = module?.name ?? copy.corebar;
  const type = kind ? configCopy.moduleKinds[kind] ?? configCopy.moduleKinds.unsupported : configCopy.homescreen;
  const status = module?.online === true ? configCopy.connected : module?.online === false ? configCopy.disconnected : undefined;

  // jsx
  return (
    <button type="button" aria-current={selected ? 'true' : undefined} title={name} className={cn(styles.moduleCard({ selected }))} onClick={onSelect}>
      <span className={cn(styles.moduleIcon({ selected }))}><Icon className={cn(styles.icon())} aria-hidden="true" /></span>
      <span className={cn(styles.moduleText())}>
        <span className={cn(styles.cardTitle())}>{name}</span>
        <span className={cn(styles.moduleMeta())}>
          {status ? <><span className={cn(styles.statusDot({ online: module?.online }))} aria-hidden="true" />{status}</> : module && name === type ? configCopy.savedModule : type}
        </span>
      </span>
    </button>
  );
}

function WidgetGlyph({ item, view, icon: Icon }: { item: Widget; view: ConfiguredWorkspace; icon: typeof Clock3 }) {
  // render vars
  const usesSavedImage = ['beszelTelemetry', 'plugin', 'host', 'pcCtrl', 'pcCtrlGroup'].includes(item.kind);
  const fallback = <Icon className={cn(styles.tileIcon())} aria-hidden="true" />;

  // jsx
  return usesSavedImage ? <SavedImage key={`${item.id}-${view.revision}`} src={`/api/workspace/preview?kind=widget&id=${item.id}&revision=${view.revision}`} alt="" size={96} className={cn(styles.tileSavedImage())} fallback={fallback} /> : fallback;
}

type WidgetInspectorProps = {
  widget: Widget;
  view: ConfiguredWorkspace;
  profileId: number;
  locked: boolean;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  onMove: (direction: -1 | 1) => void;
  onDismiss?: () => void;
};

function WidgetInspector({ widget, view, profileId, locked, canMoveEarlier, canMoveLater, onMove, onDismiss }: WidgetInspectorProps) {
  // render vars
  const { definition, showsAppearance, showsAction } = getWidgetSettings(view, widget);
  const name = widget.name || definition?.name || widget.nativeType;
  const content = (
    <>
      <WidgetNameEditor key={`name-${view.revision}`} widget={widget} view={view} profileId={profileId} locked={locked} />
      <WidgetSettingsEditor key={`content-${view.revision}`} widget={widget} view={view} tab="content" disabled={locked} />
    </>
  );

  // jsx
  const inspector = (
    <>
      <header className={cn(styles.inspectorHead())}>
        <div>
          {onDismiss ? <DialogTitle className={cn(styles.inspectorTitle())}>{name}</DialogTitle> : <h2 className={cn(styles.inspectorTitle())}>{name}</h2>}
          {definition?.name !== name && <p className={cn(styles.inspectorType())}>{definition?.name ?? widget.nativeType}</p>}
        </div>
        <div className={cn(styles.toolbar())}>
          <Button variant="ghost" size="icon" className={cn(styles.iconButton())} aria-label={copy.moveLeft} disabled={locked || !canMoveEarlier} onClick={() => onMove(-1)}><ArrowLeft /></Button>
          <Button variant="ghost" size="icon" className={cn(styles.iconButton())} aria-label={copy.moveRight} disabled={locked || !canMoveLater} onClick={() => onMove(1)}><ArrowRight /></Button>
          {onDismiss && <DialogClose asChild><Button variant="ghost" size="icon" aria-label={configCopy.closeInspector}><X /></Button></DialogClose>}
        </div>
      </header>

      {showsAppearance || showsAction ? (
        <Tabs defaultValue="content" className={cn(styles.inspectorTabs())}>
          <TabsList>
            <TabsTrigger value="content">{copy.content}</TabsTrigger>
            {showsAppearance && <TabsTrigger value="appearance">{copy.appearance}</TabsTrigger>}
            {showsAction && <TabsTrigger value="action">{copy.action}</TabsTrigger>}
          </TabsList>
          <TabsContent value="content" className={cn(styles.inspectorTabContent())}>{content}</TabsContent>
          {showsAppearance && <TabsContent value="appearance" className={cn(styles.inspectorTabContent())}><WidgetSettingsEditor key={`appearance-${view.revision}`} widget={widget} view={view} tab="appearance" disabled={locked} /></TabsContent>}
          {showsAction && <TabsContent value="action" className={cn(styles.inspectorTabContent())}><WidgetSettingsEditor key={`action-${view.revision}`} widget={widget} view={view} tab="action" disabled={locked} /></TabsContent>}
        </Tabs>
      ) : (
        <div className={cn(styles.inspectorContent())}>{content}</div>
      )}
    </>
  );

  return onDismiss ? (
    <Dialog open onOpenChange={(open) => { if (!open) onDismiss(); }}>
      <DialogContent aria-describedby={undefined} className={cn(styles.inspectorDialog())}>{inspector}</DialogContent>
    </Dialog>
  ) : <aside aria-label={name} className={cn(styles.inspector())}>{inspector}</aside>;
}

function WidgetNameEditor({ widget, view, profileId, locked }: { widget: Widget; view: ConfiguredWorkspace; profileId: number; locked: boolean }) {
  // hooks
  const [name, setName] = useState(widget.name);
  const [removing, setRemoving] = useState(false);
  const mutation = useBridgeMutation(({ action, payload }: WorkspaceMutation) => bridgeApi.workspaceAction(action, payload), bridgeInvalidations.workspace);

  // render vars
  const busy = locked || mutation.isPending;

  // handlers
  function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !widget.editableName || name === widget.name) return;
    mutation.mutate({ action: 'widget-name', payload: { revision: view.revision, id: widget.id, name } });
  }

  // jsx
  return (
    <>
      {widget.editableName && (
        <form onSubmit={save} className={cn(styles.nameEditor())}>
          <Field label={copy.displayName}>{(control) => <Input {...control} value={name} onChange={(event) => setName(event.target.value)} disabled={busy} maxLength={120} />}</Field>
          <div className={cn(styles.toolbar())}>
            <Button type="submit" disabled={busy || name === widget.name}>{mutation.isPending ? copy.saving : copy.save}</Button>
            {widget.removable && <Button variant="ghost" disabled={busy} onClick={() => setRemoving(true)}>{copy.remove}</Button>}
          </div>
        </form>
      )}
      {!widget.editableName && widget.removable && <Button variant="ghost" disabled={busy} onClick={() => setRemoving(true)}>{copy.remove}</Button>}
      {!removing && mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
      {mutation.isSuccess && <p role="status" className={cn(styles.muted())}>{copy.savedDraft}</p>}
      <Dialog open={removing} onOpenChange={setRemoving}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{copy.removeTitle}</DialogTitle>
            <DialogDescription>{copy.removeHelp}</DialogDescription>
          </DialogHeader>
          {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
          <DialogFooter>
            <DialogClose asChild><Button variant="secondary">{copy.cancel}</Button></DialogClose>
            <Button variant="destructive" disabled={busy} onClick={() => mutation.mutate({ action: 'remove-widget', payload: { revision: view.revision, profileId, id: widget.id } }, { onSuccess: () => setRemoving(false) })}>{copy.remove}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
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
