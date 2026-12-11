'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ArrowLeft, ArrowRight, ImageIcon, Layers2, Plus, Trash2, X } from 'lucide-react';
import Image from 'next/image';
import { bridgeApi, type ConfiguredWorkspace } from '@ultra-craft/api';
import { bridgeQueries, useBridgeMutation, bridgeInvalidations } from '@ultra-craft/query';
import { Badge, Button, Card, CardContent, CardHeader, Checkbox, DialogClose, Field, Input, Tabs, TabsContent, TabsList, TabsTrigger, cn, cva } from '@ultra-craft/ui';
import { SavedImage } from '@/components/molecules/device-preview';
import { InspectorRow, ResponsiveInspector } from '@/components/molecules/responsive-inspector';
import { useInspectorSpace } from '@/hooks/use-inspector-space';
import { configurationCopy as configCopy, editorCopy as copy } from '@/constants/editor';
import { copy as appCopy } from '@/constants/application';
import { editorPayloadCopy as operationCopy } from '@/constants/editor-payload';
import { records, record, text, numeric, pngBase64 } from '@/utils/records';
import { ConfirmOperation } from './secondary-controls';

const styles = {
  root: cva('min-w-0 space-y-4'),
  content: cva('space-y-4'),
  row: cva('flex flex-wrap items-center gap-2'),
  layers: cva('flex min-w-0 flex-wrap gap-2'),
  canvas: cva('bg-background bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-size-[16px_16px] p-3 sm:p-4'),
  layerCard: cva('focus-ring flex min-h-11 min-w-0 items-center gap-2 rounded-md border px-3 py-2 text-left text-sm font-medium wrap-break-word motion-safe:transition-colors', {
    variants: {
      selected: { true: 'border-primary bg-raised text-foreground ring-1 ring-inset ring-primary', false: 'border-border bg-surface text-muted-foreground hover:border-control hover:text-foreground' },
    },
  }),
  buttons: cva('grid auto-rows-(--workspace-tile-size) grid-cols-3 gap-2 sm:grid-cols-6'),
  buttonCard: cva('focus-ring flex min-w-0 flex-col items-center justify-center gap-1 rounded-md border p-2 text-center text-xs motion-safe:transition-colors disabled:opacity-50', {
    variants: {
      selected: { true: 'border-control bg-raised text-foreground', false: 'border-border bg-background text-muted-foreground hover:text-foreground' },
      unfilled: { true: 'border-dashed', false: '' },
    },
  }),
  thumbnail: cva('size-7'),
  thumbnailImage: cva('size-7 object-contain'),
  icon: cva('size-4 shrink-0 text-muted-foreground'),
  buttonName: cva('block w-full truncate'),
  preview: cva('space-y-2'),
  screen: cva('grid aspect-square w-full max-w-40 place-items-center overflow-hidden rounded-lg border border-border bg-background'),
  screenImage: cva('h-auto max-w-full object-contain'),
  stateButton: cva('focus-ring min-h-9 rounded-md border px-3 text-sm motion-safe:transition-colors pointer-coarse:min-h-11', {
    variants: { selected: { true: 'border-control bg-raised text-foreground', false: 'border-border bg-background text-muted-foreground hover:text-foreground' } },
  }),
  note: cva('text-sm leading-relaxed text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  check: cva('flex min-h-11 items-center gap-2 text-sm'),
  details: cva('rounded-lg border border-border bg-surface px-4'),
  summary: cva('focus-ring min-h-11 cursor-pointer py-3 text-sm font-medium'),
  detailsBody: cva('space-y-3 border-t border-border py-4'),
  tabs: cva('min-w-0 gap-4'),
  appearance: cva('min-w-0 space-y-4 data-[state=inactive]:hidden'),
  sizeControls: cva('grid grid-cols-[minmax(0,1fr)_6rem] items-end gap-3'),
  range: cva('focus-ring min-h-10 w-full cursor-pointer accent-primary disabled:cursor-not-allowed'),
  status: cva('space-y-2'),
  statusTerm: cva('text-sm text-muted-foreground'),
};

type Props = { view: ConfiguredWorkspace; moduleId: number; profileId: number; disabled?: boolean };
type ImageState = 'normal' | 'pressed';
type Selection = { layerId: number; buttonId?: number | 'new' };
type PreparedImages = { normal: string; pressed: string };

function imageKey(layerId: unknown, buttonId: unknown) {
  return `${text(layerId)}:${text(buttonId)}`;
}

function savedImageUrl(moduleId: number, profileId: number, buttonId: unknown, state: ImageState, revision: string) {
  return `/api/workspace/preview?kind=vivo&id=${moduleId}&profileId=${profileId}&buttonId=${text(buttonId)}&pressed=${state === 'pressed'}&revision=${revision}`;
}

export function VivoEditor({ view, moduleId, profileId, disabled }: Props) {
  // hooks
  const inventory = useQuery(bridgeQueries.modulePreparation(profileId));
  const [changes, setChanges] = useState<Record<string, unknown>[]>([]);
  const [candidate, setCandidate] = useState<Record<string, unknown> | null>(null);
  const [preparedRevision, setPreparedRevision] = useState('');
  const [preparedImages, setPreparedImages] = useState<Record<string, PreparedImages>>({});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  const desktopInspector = useInspectorSpace();
  const buttonPicker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [imageState, setImageState] = useState<ImageState>('normal');
  const [displayVerified, setDisplayVerified] = useState(false);
  const verifyId = useId();
  const operation = useBridgeMutation((input: Record<string, unknown>) => bridgeApi.prepareModule({ ...input, revision: view.revision, moduleId, profileId }), bridgeInvalidations.workspace);
  const prepareCandidate = useBridgeMutation((input: Record<string, unknown>[]) => {
    const request = { operation: 'vivo', revision: view.revision, moduleId, profileId, layerChanges: input };
    if (new TextEncoder().encode(JSON.stringify({ ...request, saveLocal: true, confirmLocal: true })).byteLength > 710_000) throw new Error(operationCopy.vivoBodyTooLarge);
    return bridgeApi.prepareModule(request);
  }, []);
  const deviceStatus = useBridgeMutation(() => bridgeApi.prepareModule({ operation: 'status-vivo', revision: view.revision, moduleId, profileId }), []);

  // render vars
  const module = records(inventory.data?.modules).find((item) => item.id === moduleId);
  const vivo = record(module?.vivo);
  const savedLayers = records(vivo.layers);
  const layers = candidate ? records(candidate.layers) : savedLayers;
  const layer = layers.find((item) => item.id === selection?.layerId) ?? layers.find((item) => item.default === true) ?? layers[0];
  const layerId = numeric(layer?.id);
  const layerIndex = layers.indexOf(layer);
  const buttons = records(layer?.widgets);
  const savedButtons = records(savedLayers.find((item) => item.id === layerId)?.widgets);
  const newButton = selection?.layerId === layerId && selection?.buttonId === 'new';
  const button = newButton ? undefined : buttons.find((item) => item.id === selection?.buttonId) ?? buttons[0];
  const buttonIndex = button ? buttons.indexOf(button) : -1;
  const optionsTitle = newButton ? copy.addButton : text(button?.name, text(layer?.name));
  const image = button ? preparedImages[imageKey(layerId, button.id)]?.[imageState] : undefined;
  const savedImage = button && savedButtons.some((item) => item.id === button.id);
  const journal = record(view.vivoDeployment);
  const hasJournal = Object.keys(journal).length > 0;
  const busy = operation.isPending || prepareCandidate.isPending || deviceStatus.isPending;
  const stale = changes.length > 0 && preparedRevision !== view.revision;
  const baseReady = view.phase === 'ready' && !view.sourceChanged;
  const editable = !disabled && !stale && !busy && vivo.supported === true && baseReady && !hasJournal;
  const pending = view.vivoLocal.modules.some((item) => item.id === moduleId && (item.profileId === undefined || item.profileId === profileId));
  const addedLocally = view.gatewayLocal.modules.some((item) => item.id === moduleId);
  const canDeploy = view.authorityConfirmed && !view.sourceChanged && view.automation.phase === 'ready' && !view.automation.dirty;

  // handlers
  async function prepare(change: Record<string, unknown>) {
    const next = [...changes, change];
    const result = await prepareCandidate.mutateAsync(next);
    const nextLayers = records(result.layers);
    if (change.operation === 'add') {
      const added = nextLayers.find((item) => !layers.some((layer) => layer.id === item.id));
      if (added) setSelection({ layerId: numeric(added.id) });
    }
    if (change.operation === 'save-button') {
      const preview = record(result.buttonPreview);
      const newButtons = records(nextLayers.find((item) => item.id === change.layerId)?.widgets);
      const id = numeric(change.buttonId) || numeric(newButtons.find((item) => !buttons.some((button) => button.id === item.id))?.id);
      if (id && typeof preview.normal === 'string' && typeof preview.pressed === 'string') {
        const images = { normal: preview.normal, pressed: preview.pressed };
        setPreparedImages((previous) => ({ ...previous, [imageKey(change.layerId, id)]: images }));
        setSelection({ layerId, buttonId: id });
        setImageState('normal');
      }
    }
    setCandidate(result);
    setChanges(next);
    setPreparedRevision(view.revision);
  }

  function selectButton(buttonId?: Selection['buttonId']) {
    setSelection({ layerId, buttonId });
    setImageState('normal');
  }

  function send(name: string, extra: Record<string, unknown> = {}) {
    operation.mutate({ operation: name, confirm: true, ...extra });
  }

  function resetCandidate() {
    setChanges([]);
    setCandidate(null);
    setPreparedRevision('');
    setPreparedImages({});
    prepareCandidate.reset();
  }

  function moveLayer() {
    const ids = layers.map((item) => item.id);
    [ids[layerIndex - 1], ids[layerIndex]] = [ids[layerIndex], ids[layerIndex - 1]];
    void prepare({ operation: 'reorder', ids }).catch(() => {});
  }

  function addLayer() {
    const next = [1, 2, 3, 4, 5, 6].find((number) => !layers.some((item) => item.name === copy.numberedLayer(number)));
    if (next !== undefined) void prepare({ operation: 'add', name: copy.numberedLayer(next) }).catch(() => {});
  }

  function moveButton(direction: -1 | 1) {
    if (!button) return;
    const ids = buttons.map((item) => item.id);
    const neighbor = buttonIndex + direction;
    [ids[neighbor], ids[buttonIndex]] = [ids[buttonIndex], ids[neighbor]];
    void prepare({ operation: 'reorder-buttons', layerId, ids }).then(() => setSelection({ layerId, buttonId: numeric(button.id) })).catch(() => {});
  }

  function openButton(buttonId: NonNullable<Selection['buttonId']>, element: HTMLButtonElement) {
    trigger.current = element;
    selectButton(buttonId);
    if (!desktopInspector) setMobileEditorOpen(true);
  }

  function restoreButtonFocus(event: Event) {
    event.preventDefault();
    const target = trigger.current;
    if (target?.isConnected && !target.disabled) target.focus();
    else (buttonPicker.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ?? buttonPicker.current)?.focus();
  }

  // jsx
  const savePrepared = changes.length > 0 && <ConfirmOperation label={copy.saveVivo} explanation={operationCopy.savePreparedVivo} disabled={!editable}
    onConfirm={async () => { await operation.mutateAsync({ operation: 'vivo', layerChanges: changes, saveLocal: true, confirmLocal: true }); resetCandidate(); }} />;
  const saveInDialog = Boolean(layer && !desktopInspector && mobileEditorOpen);
  const buttonPreview = <figure className={cn(styles.preview())}>
    <div className={cn(styles.screen())}>
      {image ? (
        <Image unoptimized className={cn(styles.screenImage())} src={`data:image/png;base64,${image}`} width={240} height={240} alt={`${text(button?.name)} · ${copy[imageState]}`} />
      ) : savedImage ? (
        <SavedImage src={savedImageUrl(moduleId, profileId, button.id, imageState, view.revision)} alt={`${text(button.name)} · ${copy[imageState]}`} />
      ) : (
        <ImageIcon aria-hidden="true" className={cn(styles.thumbnail(), styles.icon())} />
      )}
    </div>
    {(savedImage || image) && <>
      <div className={cn(styles.row())}>
        {(['normal', 'pressed'] as const).map((state) => (
          <button key={state} type="button" aria-pressed={imageState === state} className={cn(styles.stateButton({ selected: imageState === state }))} onClick={() => setImageState(state)}>{copy[state]}</button>
        ))}
        {image && <Badge variant="secondary">{configCopy.preparedLayer}</Badge>}
      </div>
      {!image && <figcaption className={cn(styles.note())}>{copy.vivoNote}</figcaption>}
    </>}
  </figure>;
  const options = layer && (desktopInspector || mobileEditorOpen) && <ResponsiveInspector
    {...(desktopInspector ? { mode: 'side' } : { mode: 'dialog', onDismiss: () => setMobileEditorOpen(false), onCloseAutoFocus: restoreButtonFocus })}
    title={optionsTitle}
    actions={<>
      {button && <>
        <Button variant="ghost" size="icon" aria-label={appCopy.moveLeft} disabled={!editable || buttonIndex <= 0} onClick={() => moveButton(-1)}><ArrowLeft aria-hidden="true" /></Button>
        <Button variant="ghost" size="icon" aria-label={appCopy.moveRight} disabled={!editable || buttonIndex >= buttons.length - 1} onClick={() => moveButton(1)}><ArrowRight aria-hidden="true" /></Button>
        <ConfirmOperation variant="destructive" icon={<Trash2 aria-hidden="true" />} label={copy.removeButton} explanation={copy.removeVivoButtonHelp}
          disabled={!editable} onConfirm={async () => { await prepare({ operation: 'remove-button', layerId, buttonId: button.id }); setMobileEditorOpen(false); }} />
      </>}
      {!desktopInspector && <DialogClose asChild><Button variant="ghost" size="icon" aria-label={configCopy.closeVivoInspector}><X aria-hidden="true" /></Button></DialogClose>}
    </>}
  >
    <CardContent className={cn(styles.content())}>
      {(button || newButton) ? (
        <VivoButton key={imageKey(layerId, button?.id ?? 'new')} layerId={layerId} button={button} preview={buttonPreview} disabled={!editable} prepare={prepare} />
      ) : <p className={cn(styles.note())}>{configCopy.noVivoButton}</p>}
      {saveInDialog && savePrepared}
    </CardContent>
  </ResponsiveInspector>;

  return (
    <div className={cn(styles.root())}>
      <InspectorRow options={options}>
        <Card asChild><section aria-label={copy.vivoTitle}>
          <CardHeader actions={
            <Button variant="secondary" disabled={disabled || busy || !baseReady || !module || addedLocally} onClick={() => deviceStatus.mutate()}>{copy.readVivo}</Button>
          }>{configCopy.customize}</CardHeader>
          {(inventory.error || vivo.supported === false) && <CardContent className={cn(styles.content())}>
            {inventory.error && <p role="alert" className={cn(styles.error())}>{inventory.error.message}</p>}
            {vivo.supported === false && <p className={cn(styles.note())}>{text(vivo.reason, copy.unavailable)}</p>}
          </CardContent>}
          {layer && (
            <CardContent inset={false} className={cn(styles.canvas())}>
              <div ref={buttonPicker} tabIndex={-1} role="group" aria-label={copy.vivoButtons} className={cn(styles.buttons())}>
                {buttons.map((item) => {
                  const preview = preparedImages[imageKey(layerId, item.id)];
                  const name = text(item.name);
                  const hasImage = savedButtons.some((saved) => saved.id === item.id);
                  return (
                    <button key={text(item.id)} type="button" title={name} aria-pressed={item.id === button?.id}
                      aria-haspopup={desktopInspector ? undefined : 'dialog'}
                      className={cn(styles.buttonCard({ selected: item.id === button?.id }))}
                      onClick={(event) => openButton(numeric(item.id), event.currentTarget)}
                    >
                      {preview ? (
                        <Image unoptimized src={`data:image/png;base64,${preview.normal}`} width={28} height={28} alt="" className={cn(styles.thumbnailImage())} />
                      ) : hasImage ? (
                        <SavedImage src={savedImageUrl(moduleId, profileId, item.id, 'normal', view.revision)} alt="" size={28} className={cn(styles.thumbnailImage())} fallback={<ImageIcon className={cn(styles.thumbnail())} aria-hidden="true" />} />
                      ) : <ImageIcon className={cn(styles.thumbnail())} aria-hidden="true" />}
                      <span className={cn(styles.buttonName())}>{name}</span>
                    </button>
                  );
                })}
                {buttons.length < 6 && (
                  <button type="button" className={cn(styles.buttonCard({ unfilled: true, selected: newButton }))} aria-pressed={newButton}
                    aria-haspopup={desktopInspector ? undefined : 'dialog'} disabled={!editable} onClick={(event) => openButton('new', event.currentTarget)}>
                    <Plus className={cn(styles.icon())} aria-hidden="true" />{copy.addButton}
                  </button>
                )}
              </div>
            </CardContent>
          )}
          {(layer || vivo.supported === true) && (
            <CardContent className={cn(styles.content())}>
              <div role="group" aria-label={copy.layers} className={cn(styles.layers())}>
                {layers.map((item) => (
                  <button type="button" key={text(item.id)} aria-pressed={item.id === layerId}
                    className={cn(styles.layerCard({ selected: item.id === layerId }))}
                    onClick={() => { setSelection({ layerId: numeric(item.id) }); setImageState('normal'); }}
                  >
                    <Layers2 aria-hidden="true" className={cn(styles.icon())} />
                    {text(item.name)}
                    {item.default === true && <Badge variant="secondary">{configCopy.defaultLayer}</Badge>}
                  </button>
                ))}
                {layers.length < 6 && vivo.supported === true && (
                  <Button variant="secondary" disabled={!editable} onClick={addLayer}><Plus aria-hidden="true" />{copy.addLayer}</Button>
                )}
              </div>
              {!layer && <p className={cn(styles.note())}>{configCopy.noVivoLayer}</p>}
              {layer && (layer.default !== true || layerIndex > 0) && <details className={cn(styles.details())}>
                <summary className={cn(styles.summary())}>{configCopy.layerOptions}</summary>
                <div className={cn(styles.detailsBody(), styles.row())}>
                  {layer.default !== true && <>
                    <Button variant="secondary" disabled={!editable} onClick={() => void prepare({ operation: 'default', layerId }).catch(() => {})}>{copy.default}</Button>
                    <Button variant="ghost" disabled={!editable || layers.length === 1} onClick={() => void prepare({ operation: 'remove', layerId }).catch(() => {})}>{copy.removeLayer}</Button>
                  </>}
                  {layerIndex > 0 && <Button variant="ghost" disabled={!editable} onClick={moveLayer}>{copy.up}</Button>}
                </div>
              </details>}
            </CardContent>
          )}
        </section></Card>
      </InspectorRow>

      {deviceStatus.data?.status === 'device-status' && (
        <Card><CardContent className={cn(styles.status())}>
          {deviceStatus.data.complete !== true && <p className={cn(styles.note())}>{deviceStatus.data.available ? operationCopy.vivoStatusIncomplete : operationCopy.vivoStatusUnavailable}</p>}
          <dl>
            {Object.entries(record(deviceStatus.data.fields)).map(([key, field]) => {
              const reading = record(field);
              const selection = record(reading.value);
              return <div key={key} className={cn(styles.row())}><dt className={cn(styles.statusTerm())}>{key}</dt><dd>{reading.available === true ? key === 'selection' ? `${copy.layers} ${text(selection.layerId)} · ${copy.buttonName} ${text(selection.widgetId)}` : text(reading.value, copy.unknown) : copy.unknown}</dd></div>;
            })}
          </dl>
          <p className={cn(styles.note())}>{text(deviceStatus.data.limits)}</p>
        </CardContent></Card>
      )}

      {stale && <p role="alert" className={cn(styles.error())}>{operationCopy.vivoDraftStale}</p>}
      {(changes.length > 0 || pending) && (
        <div className={cn(styles.row())}>
          {!saveInDialog && savePrepared}
          {pending && <ConfirmOperation label={copy.discard} explanation={operationCopy.discardVivoScope} disabled={!editable || addedLocally} onConfirm={async () => { await operation.mutateAsync({ operation: 'vivo', saveLocal: true, discardLocal: true, confirmLocal: true }); resetCandidate(); }} />}
          {changes.length > 0 && <Button variant="secondary" disabled={busy} onClick={resetCandidate}>{operationCopy.discardVivoCandidate}</Button>}
          {typeof candidate?.archiveBase64 === 'string' && !stale && <Button variant="secondary" asChild><a href={`data:application/gzip;base64,${candidate.archiveBase64}`} download="config.tgz">{operationCopy.archiveDownload}</a></Button>}
        </div>
      )}

      {hasJournal && journal.moduleId === moduleId && (journal.profileId === undefined || journal.profileId === profileId) && (
        <Card><CardContent className={cn(styles.status())}>
          <p>{text(journal.reason)}</p>
          {journal.canRecheck === true && <Button variant="secondary" disabled={busy || !canDeploy} onClick={() => send('recheck-vivo')}>{copy.recheck}</Button>}
          {journal.phase === 'verification-required' && (
            <>
              <div className={cn(styles.check())}>
                <Checkbox id={verifyId} checked={displayVerified} disabled={!canDeploy} onCheckedChange={(checked) => setDisplayVerified(checked === true)} />
                <label htmlFor={verifyId}>{copy.confirmDisplay}</label>
              </div>
              <Button disabled={!displayVerified || busy || !canDeploy} onClick={() => { setDisplayVerified(false); send('verify-vivo', { displayVerified: true }); }}>{copy.verify}</Button>
            </>
          )}
          <ConfirmOperation label={copy.restoreVivo} explanation={operationCopy.restoreVivoScope} disabled={busy || !canDeploy || !['verification-required', 'recovery-required'].includes(text(journal.phase))} onConfirm={() => operation.mutateAsync({ operation: 'restore-vivo', confirm: true })} />
        </CardContent></Card>
      )}
      {(operation.error || prepareCandidate.error || deviceStatus.error) && <p role="alert" className={cn(styles.error())}>{(operation.error ?? prepareCandidate.error ?? deviceStatus.error)?.message}</p>}
      {operation.data && <p role="status" className={cn(styles.note())}>{text(operation.data.warning ?? operation.data.status)}</p>}
    </div>
  );
}

type VivoButtonProps = {
  layerId: number;
  button?: Record<string, unknown>;
  preview: ReactNode;
  disabled: boolean;
  prepare: (change: Record<string, unknown>) => Promise<void>;
};

function VivoButton({ layerId, button, preview, disabled, prepare }: VivoButtonProps) {
  // hooks
  const { register, control, handleSubmit, reset, formState: { isDirty, isSubmitting } } = useForm({ defaultValues: {
    name: text(button?.name), scale: numeric(button?.iconScalePercent, 100),
  } });
  const [name, scale] = useWatch({ control, name: ['name', 'scale'] });
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  // render vars
  const busy = disabled || isSubmitting;
  const canSave = Boolean(name.trim()) && Number.isInteger(scale) && scale >= 1 && scale <= 100
    && (isDirty || Boolean(file)) && (Boolean(button) || Boolean(file));

  // handlers
  const save = handleSubmit(async ({ name, scale }) => {
    if (busy || !canSave) return;
    setError('');
    try {
      await prepare({
        operation: 'save-button', layerId, ...(button ? { buttonId: button.id } : {}), name: name.trim(),
        iconScalePercent: scale, ...(file ? { iconPng: await pngBase64(file) } : {}),
      });
      reset({ name: name.trim(), scale });
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.failed);
    }
  });

  // jsx
  return (
    <form onSubmit={save} className={cn(styles.root())}>
      <Tabs defaultValue="content" className={cn(styles.tabs())}>
        <TabsList>
          <TabsTrigger value="content">{appCopy.content}</TabsTrigger>
          <TabsTrigger value="appearance">{appCopy.appearance}</TabsTrigger>
        </TabsList>
        <TabsContent value="content">
          <Field label={copy.buttonName}>{(input) => <Input {...input} {...register('name')} required maxLength={100} disabled={busy} />}</Field>
        </TabsContent>
        <TabsContent value="appearance" forceMount className={cn(styles.appearance())}>
          {preview}
          <Field label={copy.buttonPng}>{(input) => <Input {...input} ref={fileInput} type="file" accept="image/png" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />}</Field>
          <Controller control={control} name="scale" render={({ field }) => <div className={cn(styles.sizeControls())}>
            <input type="range" min={1} max={100} step={1} value={field.value || 1} aria-label={copy.scaleSlider} disabled={busy} className={cn(styles.range())} onChange={(event) => field.onChange(Number(event.target.value))} />
            <Field label={copy.buttonScale}>{(input) => <Input {...input} {...field} type="number" min={1} max={100} step={1} value={field.value || ''} disabled={busy} onChange={(event) => field.onChange(Number(event.target.value))} />}</Field>
          </div>} />
        </TabsContent>
      </Tabs>
      <Button type="submit" disabled={busy || !canSave}>{copy.saveButton}</Button>
      {error && <p role="alert" className={cn(styles.error())}>{error}</p>}
    </form>
  );
}
