'use client';
import { type CSSProperties } from 'react';
import Link from 'next/link';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { bridgeApi, type ConfiguredWorkspace, type Widget } from '@ultra-craft/api';
import { useBridgeMutation, bridgeInvalidations } from '@ultra-craft/query';
import { Button, Field, Input, cn, cva } from '@ultra-craft/ui';
import { NativeFields, nativeParams } from '@/components/molecules/native-fields';
import { HostFields, hostPayload } from '@/components/molecules/host-fields';
import { ShortcutFields } from '@/components/molecules/shortcut-fields';
import { SavedImage } from '@/components/molecules/device-preview';
import { ActionSequenceEditor } from './action-sequence-editor';
import { editorCopy as copy } from '@/constants/editor';
import { editorPayloadCopy as operationCopy } from '@/constants/editor-payload';
import { record, records, text, numeric } from '@/utils/records';

const styles = {
  root: cva('min-w-0 space-y-4'),
  section: cva('min-w-0 space-y-4'),
  row: cva('flex flex-wrap items-center gap-2'),
  note: cva('text-sm leading-relaxed text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  figure: cva('space-y-1.5'),
  caption: cva('text-xs text-muted-foreground'),
  image: cva('grid aspect-square w-full max-w-40 place-items-center overflow-hidden rounded-lg border border-border bg-background'),
  sizeGuide: cva('grid aspect-square w-(--widget-preview-scale) place-items-center'),
  fields: cva('grid gap-2 rounded-lg border border-border bg-background p-3 text-sm sm:grid-cols-2'),
  term: cva('mb-0.5 text-xs text-muted-foreground'),
  nativeFields: cva('[&>div]:grid-cols-1 [&>div>p]:col-span-1'),
  sizeControls: cva('grid grid-cols-[minmax(0,1fr)_6rem] items-end gap-3'),
  range: cva('focus-ring min-h-10 w-full cursor-pointer accent-primary disabled:cursor-not-allowed'),
  group: cva('rounded-md border border-border px-3'),
  summary: cva('focus-ring min-h-11 cursor-pointer py-3 text-sm font-medium'),
  groupForm: cva('space-y-4 pb-3'),
};
type Props = { view: ConfiguredWorkspace; widget: Widget; tab: 'content' | 'appearance' | 'action'; disabled?: boolean };
type ShortcutFormValues = { keys: number[] };
type WidgetFormValues = ShortcutFormValues & {
  params: Record<string, unknown>;
  payload: Record<string, unknown>;
  actions: Record<string, unknown>[];
  scale: number;
};

export function getWidgetSettings(view: ConfiguredWorkspace, widget: Widget) {
  const definition = view.widgetCatalog.find((item) => item.type === widget.nativeType);
  const host = view.hostWidgets.widgets.find((item) => item.id === widget.id);
  const scene = view.sceneCards.widgets.find((item) => item.id === widget.id);
  const shortcut = view.pluginShortcuts.widgets.find((item) => item.id === widget.id);
  const group = view.pluginGroups.widgets.find((item) => item.id === widget.id);
  const beszel = view.beszelWidgets.find((item) => item.id === widget.id);
  const isBeszel = Boolean(beszel) || widget.kind === 'beszelTelemetry';
  const editableAppearance = host ? host.editable === true : scene ? scene.editable === true : !isBeszel && widget.iconScale !== undefined;
  const editableAction = host?.editable === true || scene?.editable === true || shortcut?.editable === true;
  return {
    definition, host, scene, shortcut, group, beszel, isBeszel, editableAppearance, editableAction,
    showsAppearance: editableAppearance || isBeszel,
    showsAction: Boolean(host || scene || shortcut || group),
  };
}

export function WidgetSettingsEditor({ view, widget, tab, disabled }: Props) {
  // hooks
  const { definition, host, scene, shortcut, group, beszel, isBeszel, editableAppearance, editableAction, showsAppearance, showsAction } = getWidgetSettings(view, widget);
  const { control, handleSubmit } = useForm<WidgetFormValues>({
    defaultValues: {
      params: widget.params ?? {},
      payload: record(host?.payload),
      actions: records(scene?.actions),
      keys: Array.isArray(shortcut?.keys) ? shortcut.keys.filter((key): key is number => typeof key === 'number') : [],
      scale: widget.iconScale ?? numeric(host?.iconScale ?? scene?.iconScale, 60),
    },
  });
  const scale = useWatch({ control, name: 'scale' });
  const mutation = useBridgeMutation(async ({ params, payload, actions, keys, scale }: WidgetFormValues) => {
    if (tab === 'appearance') {
      if (host) return bridgeApi.workspaceAction('configure-host-widget', { revision: view.revision, id: widget.id, name: widget.name, iconScale: scale, payload: hostPayload(view.hostWidgets.catalog, payload) });
      if (scene) return bridgeApi.workspaceAction('configure-scene-card', { revision: view.revision, id: widget.id, iconScale: scale });
      return bridgeApi.workspaceAction('plugin-scale', { revision: view.revision, id: widget.id, scale });
    }
    if (definition && tab === 'content') return bridgeApi.workspaceAction('configure-native', { revision: view.revision, id: widget.id, params: nativeParams(definition, params) });
    if (host) return bridgeApi.workspaceAction('configure-host-widget', { revision: view.revision, id: widget.id, name: widget.name, iconScale: scale, payload: hostPayload(view.hostWidgets.catalog, payload) });
    if (scene) return bridgeApi.workspaceAction('configure-scene-card', { revision: view.revision, id: widget.id, actions: actions.map(({ searches: _searches, ...action }) => action) });
    return bridgeApi.workspaceAction('plugin-shortcut', { revision: view.revision, id: widget.id, keys });
  }, bridgeInvalidations.workspace);
  const refresh = useBridgeMutation((capabilities?: Record<string, unknown>[]) => bridgeApi.workspaceAction('refresh-scene-actions', { revision: view.revision, capabilities }), bridgeInvalidations.workspace);
  // render vars
  const locked = disabled || mutation.isPending || refresh.isPending;
  const editable = tab === 'appearance' ? editableAppearance : tab === 'content' ? !isBeszel && Boolean(definition?.fields.length) : editableAction;
  const owner = view.project.profiles.find((profile) => profile.widgets.some((entry) => entry.id === widget.id));
  const providerHref = `/providers/beszel?from=configure&profile=${owner?.id ?? ''}&widget=${widget.id}`;
  const readOnlyReason = beszel?.editable === true
    ? tab === 'appearance' ? operationCopy.beszelAppearance : tab === 'action' ? operationCopy.beszelSharing : operationCopy.beszelSelectionScope
    : text(host?.reason ?? scene?.reason ?? shortcut?.reason ?? group?.reason ?? beszel?.reason, copy.unavailable);
  // handlers
  const save = handleSubmit((values) => { if (editable && !locked) mutation.mutate(values); });
  // jsx
  if (tab === 'content' && !editable && !isBeszel && (definition || showsAppearance || showsAction || !widget.editableName)) return null;

  return <div className={cn(styles.section())}>
    {tab === 'appearance' && <figure className={cn(styles.figure())}>
      <div className={cn(styles.image())}>
        <div className={cn(styles.sizeGuide())} style={{ '--widget-preview-scale': `${editableAppearance && scale >= 25 && scale <= 100 ? scale : 100}%` } as CSSProperties}>
          <SavedImage src={`/api/workspace/preview?kind=widget&id=${widget.id}&revision=${view.revision}`} alt={widget.name} />
        </div>
      </div>
      <figcaption className={cn(styles.caption())}>{editableAppearance ? copy.scalePreview : copy.savedImage}</figcaption>
    </figure>}
    {editable ? <form onSubmit={save} className={cn(styles.root())}>
      {tab === 'appearance' && <Controller control={control} name="scale" render={({ field }) => (
        <div className={cn(styles.sizeControls())}>
          <input type="range" min={25} max={100} step={1} value={field.value || 25} aria-label={copy.scaleSlider} disabled={locked} className={cn(styles.range())} onChange={(event) => field.onChange(Number(event.target.value))} />
          <Field label={copy.scale}>{(input) => <Input {...input} {...field} type="number" min={25} max={100} step={1} value={field.value || ''} required disabled={locked} onChange={(event) => field.onChange(Number(event.target.value))} />}</Field>
        </div>
      )} />}
      {tab === 'content' && definition && <div className={cn(styles.nativeFields())}>
        <Controller control={control} name="params" render={({ field }) => (
          <NativeFields definition={definition} value={field.value} onChange={field.onChange} disabled={locked} />
        )} />
      </div>}
      {tab === 'action' && host && <Controller control={control} name="payload" render={({ field }) => (
        <HostFields catalog={view.hostWidgets.catalog} value={field.value} onChange={field.onChange} disabled={locked} />
      )} />}
      {tab === 'action' && shortcut && <Controller control={control} name="keys" render={({ field }) => (
        <ShortcutFields catalog={view.pluginShortcuts.catalog} keys={field.value} onChange={field.onChange} disabled={locked} />
      )} />}
      {tab === 'action' && scene && <>
        <Button variant="secondary" disabled={locked} onClick={() => refresh.mutate(undefined)}>{copy.refreshActions}</Button>
        <Controller control={control} name="actions" render={({ field }) => (
          <ActionSequenceEditor actions={field.value} onChange={field.onChange} catalog={view.sceneCards.actions} profiles={view.project.profiles} disabled={locked} onRefreshCapabilities={(requests) => refresh.mutateAsync(requests)} />
        )} />
      </>}
      <Button type="submit" disabled={locked}>{copy.save}</Button>
    </form> : !(tab === 'action' && group?.editable === true) && <p className={cn(styles.note())}>{readOnlyReason}</p>}
    {tab === 'action' && group && records(group.buttons).map((button) => <GroupShortcut key={text(button.id)} button={button} view={view} widgetId={widget.id} disabled={locked || group.editable !== true} />)}
    {isBeszel && tab === 'content' && <>
      {beszel?.editable === true && <dl className={cn(styles.fields())} aria-label={operationCopy.currentBeszelSelection}>
        <div><dt className={cn(styles.term())}>{copy.beszel}</dt><dd>{text(beszel.systemId)}</dd></div>
        <div><dt className={cn(styles.term())}>{copy.sensors}</dt><dd>{text(beszel.sensor)}</dd></div>
      </dl>}
      <p className={cn(styles.note())}>{operationCopy.beszelSharing}</p>
      <div className={cn(styles.row())}>
        <Button variant="secondary" asChild><Link href={providerHref}>{copy.providers}</Link></Button>
        <Button variant="secondary" asChild><Link href="/settings#metrics-sharing">{operationCopy.metricsSharing}</Link></Button>
      </div>
    </>}
    {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}{refresh.error && <p role="alert" className={cn(styles.error())}>{refresh.error.message}</p>}
    {mutation.isSuccess && <p role="status" className={cn(styles.note())}>{copy.saved}</p>}
  </div>;
}
function GroupShortcut({ button, view, widgetId, disabled }: { button: Record<string, unknown>; view: ConfiguredWorkspace; widgetId: number; disabled?: boolean }) {
  // hooks
  const { control, handleSubmit } = useForm<ShortcutFormValues>({
    defaultValues: { keys: Array.isArray(button.keys) ? button.keys.filter((key): key is number => typeof key === 'number') : [] },
  });
  const mutation = useBridgeMutation(({ keys }: ShortcutFormValues) => bridgeApi.workspaceAction('plugin-shortcut', { revision: view.revision, id: widgetId, buttonId: button.id, keys }), bridgeInvalidations.workspace);
  // render vars
  const locked = disabled || mutation.isPending;
  // handlers
  const save = handleSubmit((values) => { if (!locked) mutation.mutate(values); });
  // jsx
  return <details className={cn(styles.group())}>
    <summary className={cn(styles.summary())}>{text(button.name)}</summary>
    <form className={cn(styles.groupForm())} onSubmit={save}>
      <Controller control={control} name="keys" render={({ field }) => (
        <ShortcutFields catalog={view.pluginShortcuts.catalog} keys={field.value} onChange={field.onChange} disabled={locked} />
      )} />
      <Button type="submit" disabled={locked}>{copy.save}</Button>
      {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
    </form>
  </details>;
}
