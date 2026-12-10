'use client';

import { useId, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ImageIcon, Layers2, Plus } from 'lucide-react';
import Image from 'next/image';
import { bridgeApi, type ConfiguredWorkspace } from '@ultra-craft/api';
import { bridgeQueries, useBridgeMutation, bridgeInvalidations } from '@ultra-craft/query';
import { Badge, Button, Checkbox, Field, Input, cn, cva } from '@ultra-craft/ui';
import { SavedImage } from '@/components/molecules/device-preview';
import { configurationCopy as configCopy, editorCopy as copy } from '@/constants/editor';
import { editorPayloadCopy as operationCopy } from '@/constants/editor-payload';
import { records, record, text, numeric, pngBase64 } from '@/utils/records';
import { ConfirmOperation } from './secondary-controls';

const styles = {
  root: cva('min-w-0 space-y-4'),
  workspace: cva('grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(17.5rem,24rem)]'),
  panel: cva('min-w-0 overflow-hidden rounded-xl border border-border bg-surface'),
  head: cva('flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5'),
  pad: cva('min-w-0 space-y-4 p-4 sm:p-5'),
  heading: cva('text-base font-semibold tracking-tight wrap-break-word'),
  row: cva('flex flex-wrap items-center gap-2'),
  inlineForm: cva('flex flex-wrap items-end gap-3'),
  layers: cva('flex flex-wrap gap-2'),
  layerCard: cva('focus-ring flex min-h-11 min-w-0 items-center gap-2 rounded-md border px-3 py-2 text-left text-sm font-medium wrap-break-word motion-safe:transition-colors', {
    variants: {
      selected: { true: 'border-control bg-raised text-foreground', false: 'border-border bg-background text-muted-foreground hover:text-foreground' },
    },
  }),
  buttons: cva('grid grid-cols-3 gap-2 sm:grid-cols-6'),
  buttonCard: cva('focus-ring flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-md border p-2 text-center text-xs motion-safe:transition-colors disabled:opacity-50', {
    variants: {
      selected: { true: 'border-control bg-raised text-foreground', false: 'border-border bg-background text-muted-foreground hover:text-foreground' },
      unfilled: { true: 'border-dashed', false: '' },
    },
  }),
  thumbnail: cva('size-7'),
  thumbnailImage: cva('size-7 object-contain'),
  icon: cva('size-4 shrink-0 text-muted-foreground'),
  buttonName: cva('block w-full truncate'),
  screenArea: cva('grid place-items-center gap-3 border-y border-border bg-background bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-size-[16px_16px] p-4 sm:p-6'),
  screen: cva('grid aspect-square w-full max-w-60 place-items-center overflow-hidden rounded-md border border-border bg-background'),
  screenImage: cva('h-auto max-w-full object-contain'),
  stateButton: cva('focus-ring min-h-9 rounded-md border px-3 text-sm motion-safe:transition-colors pointer-coarse:min-h-11', {
    variants: { selected: { true: 'border-control bg-raised text-foreground', false: 'border-border bg-background text-muted-foreground hover:text-foreground' } },
  }),
  note: cva('text-sm leading-relaxed text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  check: cva('flex min-h-11 items-center gap-2 text-sm'),
  details: cva('rounded-lg border border-border bg-surface px-4'),
  summary: cva('focus-ring min-h-11 cursor-pointer py-3 text-sm font-medium'),
  detailsBody: cva('space-y-3 pb-4'),
  status: cva('space-y-2 rounded-md border border-border bg-surface p-4'),
  statusTerm: cva('text-sm text-muted-foreground'),
};

type Props = { view: ConfiguredWorkspace; moduleId: number };
type ImageState = 'normal' | 'pressed';
type Selection = { layerId: number; buttonId?: number | 'new' };
type PreparedImages = { normal: string; pressed: string };

function imageKey(layerId: unknown, buttonId: unknown) {
  return `${text(layerId)}:${text(buttonId)}`;
}

function savedImageUrl(moduleId: number, buttonId: unknown, state: ImageState, revision: string) {
  return `/api/workspace/preview?kind=vivo&id=${moduleId}&buttonId=${text(buttonId)}&pressed=${state === 'pressed'}&revision=${revision}`;
}

export function VivoEditor({ view, moduleId }: Props) {
  // hooks
  const inventory = useQuery(bridgeQueries.modulePreparation());
  const [changes, setChanges] = useState<Record<string, unknown>[]>([]);
  const [candidate, setCandidate] = useState<Record<string, unknown> | null>(null);
  const [preparedRevision, setPreparedRevision] = useState('');
  const [preparedImages, setPreparedImages] = useState<Record<string, PreparedImages>>({});
  const [layerName, setLayerName] = useState('');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [imageState, setImageState] = useState<ImageState>('normal');
  const [cleanup, setCleanup] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [displayVerified, setDisplayVerified] = useState(false);
  const scopeId = useId();
  const applyId = useId();
  const verifyId = useId();
  const operation = useBridgeMutation((input: Record<string, unknown>) => bridgeApi.prepareModule({ ...input, revision: view.revision, moduleId }), bridgeInvalidations.workspace);
  const prepareCandidate = useBridgeMutation((input: Record<string, unknown>[]) => {
    const request = { operation: 'vivo', revision: view.revision, moduleId, layerChanges: input };
    if (new TextEncoder().encode(JSON.stringify({ ...request, saveLocal: true, confirmLocal: true })).byteLength > 710_000) throw new Error(operationCopy.vivoBodyTooLarge);
    return bridgeApi.prepareModule(request);
  }, []);
  const deviceStatus = useBridgeMutation(() => bridgeApi.prepareModule({ operation: 'status-vivo', revision: view.revision, moduleId }), []);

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
  const image = button ? preparedImages[imageKey(layerId, button.id)]?.[imageState] : undefined;
  const savedImage = button && savedButtons.some((item) => item.id === button.id);
  const journal = record(view.vivoDeployment);
  const hasJournal = Object.keys(journal).length > 0;
  const busy = operation.isPending || prepareCandidate.isPending || deviceStatus.isPending;
  const stale = changes.length > 0 && preparedRevision !== view.revision;
  const baseReady = view.phase === 'ready' && view.automation.phase === 'ready' && !view.sourceChanged;
  const editable = !stale && !busy && vivo.supported === true && baseReady && !hasJournal && !view.gatewayLocal.modules.some((item) => item.id === moduleId && item.change === 'added');
  const pending = view.vivoLocal.modules.some((item) => item.id === moduleId);
  const addedLocally = view.gatewayLocal.modules.some((item) => item.id === moduleId);
  const canDeploy = view.authorityConfirmed && !view.sourceChanged && view.automation.phase === 'ready' && !view.automation.dirty;
  const canApply = canDeploy && baseReady && !view.gatewayLocal.pending && view.vivoLocal.modules.length === 1;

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

  // jsx
  return (
    <div className={cn(styles.root())}>
      <div className={cn(styles.workspace())}>
        <section aria-label={copy.vivoTitle} className={cn(styles.panel())}>
          <header className={cn(styles.head())}>
            <h2 className={cn(styles.heading())}>{copy.vivoTitle}</h2>
            <Button variant="secondary" disabled={busy || !baseReady || !module || addedLocally} onClick={() => deviceStatus.mutate()}>{copy.readVivo}</Button>
          </header>
          {inventory.error && <div className={cn(styles.pad())}><p role="alert" className={cn(styles.error())}>{inventory.error.message}</p></div>}
          {vivo.supported === false && <p className={cn(styles.pad(), styles.note())}>{text(vivo.reason, copy.unavailable)}</p>}
          {layers.length > 0 && (
            <>
              <div className={cn(styles.pad())}>
                <div role="group" aria-label={copy.layers} className={cn(styles.layers())}>
                  {layers.map((item) => (
                    <button
                      type="button"
                      key={text(item.id)}
                      aria-pressed={item.id === layerId}
                      className={cn(styles.layerCard({ selected: item.id === layerId }))}
                      onClick={() => { setSelection({ layerId: numeric(item.id) }); setImageState('normal'); }}
                    >
                      <Layers2 aria-hidden="true" className={cn(styles.icon())} />
                      {text(item.name)}
                      {item.default === true && <Badge variant="secondary">{configCopy.defaultLayer}</Badge>}
                    </button>
                  ))}
                </div>
              </div>
              <div className={cn(styles.screenArea())}>
                <div className={cn(styles.screen())}>
                  {image ? (
                    <Image unoptimized className={cn(styles.screenImage())} src={`data:image/png;base64,${image}`} width={240} height={240} alt={`${text(button?.name)} · ${copy[imageState]}`} />
                  ) : savedImage ? (
                    <SavedImage src={savedImageUrl(moduleId, button.id, imageState, view.revision)} alt={`${text(button.name)} · ${copy[imageState]}`} />
                  ) : (
                    <ImageIcon aria-hidden="true" className={cn(styles.thumbnail(), styles.icon())} />
                  )}
                </div>
                {(savedImage || image) && (
                  <div className={cn(styles.row())}>
                    {(['normal', 'pressed'] as const).map((state) => (
                      <button key={state} type="button" aria-pressed={imageState === state} className={cn(styles.stateButton({ selected: imageState === state }))} onClick={() => setImageState(state)}>{copy[state]}</button>
                    ))}
                    {image && <Badge variant="secondary">{configCopy.preparedLayer}</Badge>}
                  </div>
                )}
                <p className={cn(styles.note())}>{copy.vivoNote}</p>
              </div>
              <div className={cn(styles.pad())}>
                <div className={cn(styles.buttons())}>
                  {buttons.map((item) => {
                    const preview = preparedImages[imageKey(layerId, item.id)];
                    const name = text(item.name);
                    const hasImage = savedButtons.some((saved) => saved.id === item.id);
                    return (
                      <button
                        key={text(item.id)}
                        type="button"
                        title={name}
                        aria-pressed={item.id === button?.id}
                        className={cn(styles.buttonCard({ selected: item.id === button?.id }))}
                        onClick={() => selectButton(numeric(item.id))}
                      >
                        {preview ? (
                          <Image unoptimized src={`data:image/png;base64,${preview.normal}`} width={28} height={28} alt="" className={cn(styles.thumbnailImage())} />
                        ) : hasImage ? (
                          <SavedImage src={savedImageUrl(moduleId, item.id, 'normal', view.revision)} alt="" size={28} className={cn(styles.thumbnailImage())} fallback={<ImageIcon className={cn(styles.thumbnail())} aria-hidden="true" />} />
                        ) : <ImageIcon className={cn(styles.thumbnail())} aria-hidden="true" />}
                        <span className={cn(styles.buttonName())}>{name}</span>
                      </button>
                    );
                  })}
                  {buttons.length < 6 && (
                    <button type="button" className={cn(styles.buttonCard({ unfilled: true, selected: newButton }))} aria-pressed={newButton} disabled={!editable} onClick={() => selectButton('new')}>
                      <Plus className={cn(styles.icon())} aria-hidden="true" />{copy.addButton}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
          {layers.length < 6 && vivo.supported === true && (
            <div className={cn(styles.pad())}>
              {layers.length === 0 && <p className={cn(styles.note())}>{configCopy.noVivoLayer}</p>}
              <form className={cn(styles.inlineForm())} onSubmit={(event) => { event.preventDefault(); void prepare({ operation: 'add', name: layerName }).then(() => setLayerName('')).catch(() => {}); }}>
                <Field label={copy.layerName}>{(control) => <Input {...control} required maxLength={100} value={layerName} disabled={!editable} onChange={(event) => setLayerName(event.target.value)} />}</Field>
                <Button type="submit" disabled={!editable || !layerName.trim()}>{copy.addLayer}</Button>
              </form>
            </div>
          )}
        </section>

        {layer && (
          <aside aria-label={text(layer.name)} className={cn(styles.panel())}>
            <header className={cn(styles.head())}><h3 className={cn(styles.heading())}>{text(layer.name)}</h3></header>
            <div className={cn(styles.pad())}>
              {(button || newButton) ? (
                <VivoButton key={imageKey(layerId, button?.id ?? 'new')} layerId={layerId} button={button} disabled={!editable} prepare={prepare} cleanup={cleanup} />
              ) : <p className={cn(styles.note())}>{configCopy.noVivoButton}</p>}
              <details className={cn(styles.details())}>
                <summary className={cn(styles.summary())}>{configCopy.layerOptions}</summary>
                <div className={cn(styles.detailsBody())}>
                  <div className={cn(styles.check())}>
                    <Checkbox id={scopeId} checked={cleanup} disabled={!editable} onCheckedChange={(checked) => setCleanup(checked === true)} />
                    <label htmlFor={scopeId}>{copy.cleanup}</label>
                  </div>
                  <div className={cn(styles.row())}>
                    {layer.default !== true && (
                      <>
                        <Button variant="secondary" disabled={!editable} onClick={() => void prepare({ operation: 'default', layerId }).catch(() => {})}>{copy.default}</Button>
                        <Button variant="ghost" disabled={!editable || layers.length === 1} onClick={() => void prepare({ operation: 'remove', layerId, removeBindings: cleanup }).catch(() => {})}>{copy.removeLayer}</Button>
                      </>
                    )}
                    {layerIndex > 0 && <Button variant="ghost" disabled={!editable} onClick={moveLayer}>{copy.up}</Button>}
                  </div>
                </div>
              </details>
            </div>
          </aside>
        )}
      </div>

      {deviceStatus.data?.status === 'device-status' && (
        <div className={cn(styles.status())}>
          {deviceStatus.data.complete !== true && <p className={cn(styles.note())}>{deviceStatus.data.available ? operationCopy.vivoStatusIncomplete : operationCopy.vivoStatusUnavailable}</p>}
          <dl>
            {Object.entries(record(deviceStatus.data.fields)).map(([key, field]) => {
              const reading = record(field);
              const selection = record(reading.value);
              return <div key={key} className={cn(styles.row())}><dt className={cn(styles.statusTerm())}>{key}</dt><dd>{reading.available === true ? key === 'selection' ? `${copy.layers} ${text(selection.layerId)} · ${copy.buttonName} ${text(selection.widgetId)}` : text(reading.value, copy.unknown) : copy.unknown}</dd></div>;
            })}
          </dl>
          <p className={cn(styles.note())}>{text(deviceStatus.data.limits)}</p>
        </div>
      )}

      {stale && <p role="alert" className={cn(styles.error())}>{operationCopy.vivoDraftStale}</p>}
      {(changes.length > 0 || pending) && (
        <div className={cn(styles.row())}>
          {changes.length > 0 && <ConfirmOperation label={copy.saveVivo} explanation={operationCopy.savePreparedVivo} disabled={!editable} onConfirm={async () => { await operation.mutateAsync({ operation: 'vivo', layerChanges: changes, saveLocal: true, confirmLocal: true }); resetCandidate(); }} />}
          {pending && <ConfirmOperation label={copy.discard} explanation={operationCopy.discardVivoScope} disabled={!editable || addedLocally} onConfirm={async () => { await operation.mutateAsync({ operation: 'vivo', saveLocal: true, discardLocal: true, confirmLocal: true }); resetCandidate(); }} />}
          {changes.length > 0 && <Button variant="secondary" disabled={busy} onClick={resetCandidate}>{operationCopy.discardVivoCandidate}</Button>}
          {typeof candidate?.archiveBase64 === 'string' && !stale && <Button variant="secondary" asChild><a href={`data:application/gzip;base64,${candidate.archiveBase64}`} download="config.tgz">{operationCopy.archiveDownload}</a></Button>}
        </div>
      )}

      {pending && !hasJournal && (
        <div className={cn(styles.status())}>
          <p className={cn(styles.note())}>{canApply ? view.vivoLocal.reason : operationCopy.applyVivoUnavailable}</p>
          <div className={cn(styles.check())}>
            <Checkbox id={applyId} checked={confirmed} disabled={!canApply} onCheckedChange={(checked) => setConfirmed(checked === true)} />
            <label htmlFor={applyId}>{copy.confirmVivo}</label>
          </div>
          <Button disabled={!confirmed || !canApply || busy || changes.length > 0} onClick={() => { setConfirmed(false); send('apply-vivo'); }}>{copy.applyVivo}</Button>
        </div>
      )}

      {hasJournal && journal.moduleId === moduleId && (
        <div className={cn(styles.status())}>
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
        </div>
      )}
      {(operation.error || prepareCandidate.error || deviceStatus.error) && <p role="alert" className={cn(styles.error())}>{(operation.error ?? prepareCandidate.error ?? deviceStatus.error)?.message}</p>}
      {operation.data && <p role="status" className={cn(styles.note())}>{text(operation.data.warning ?? operation.data.status)}</p>}
    </div>
  );
}

type VivoButtonProps = {
  layerId: number;
  button?: Record<string, unknown>;
  disabled: boolean;
  prepare: (change: Record<string, unknown>) => Promise<void>;
  cleanup: boolean;
};

function VivoButton({ layerId, button, disabled, prepare, cleanup }: VivoButtonProps) {
  // hooks
  const [name, setName] = useState(text(button?.name));
  const [scale, setScale] = useState(numeric(button?.iconScalePercent, 100));
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');

  // handlers
  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await prepare({
        operation: 'save-button', layerId, ...(button ? { buttonId: button.id } : {}), name,
        iconScalePercent: scale, ...(file ? { iconPng: await pngBase64(file) } : {}),
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy.failed);
    }
  }

  // jsx
  return (
    <form onSubmit={save} className={cn(styles.root())}>
      <Field label={copy.buttonName}>{(control) => <Input {...control} required maxLength={100} disabled={disabled} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
      <Field label={copy.buttonPng}>{(control) => <Input {...control} type="file" accept="image/png" disabled={disabled} required={!button} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />}</Field>
      <Field label={copy.buttonScale}>{(control) => <Input {...control} type="number" min={1} max={100} required disabled={disabled} value={scale || ''} onChange={(event) => setScale(Number(event.target.value))} />}</Field>
      <div className={cn(styles.row())}>
        <Button type="submit" disabled={disabled}>{copy.saveButton}</Button>
        {button && <Button variant="ghost" disabled={disabled} onClick={() => void prepare({ operation: 'remove-button', layerId, buttonId: button.id, removeBindings: cleanup }).catch(() => {})}>{copy.removeButton}</Button>}
      </div>
      {error && <p role="alert" className={cn(styles.error())}>{error}</p>}
    </form>
  );
}
