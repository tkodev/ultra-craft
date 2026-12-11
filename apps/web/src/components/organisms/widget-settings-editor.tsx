'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ArrowLeft, ArrowRight, Trash2, X } from 'lucide-react';
import { bridgeApi, type ConfiguredWorkspace, type Widget } from '@ultra-craft/api';
import { useBridgeMutation, bridgeInvalidations } from '@ultra-craft/query';
import {
  Button, CardContent, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Field, Input, Tabs, TabsContent, TabsList, TabsTrigger, cn, cva,
} from '@ultra-craft/ui';
import { ResponsiveInspector } from '@/components/molecules/responsive-inspector';
import { NativeFields, nativeParams } from '@/components/molecules/native-fields';
import { HostFields, hostPayload } from '@/components/molecules/host-fields';
import { ShortcutFields } from '@/components/molecules/shortcut-fields';
import { SavedImage } from '@/components/molecules/device-preview';
import { ActionSequenceEditor } from './action-sequence-editor';
import { copy as appCopy } from '@/constants/application';
import { configurationCopy as configCopy, editorCopy as copy } from '@/constants/editor';
import { record, records, text, numeric } from '@/utils/records';

const styles = {
  form: cva('space-y-4'),
  section: cva('min-w-0 space-y-4'),
  note: cva('text-sm leading-relaxed text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  figure: cva('space-y-1.5'),
  caption: cva('text-xs text-muted-foreground'),
  image: cva('grid aspect-square w-full max-w-40 place-items-center overflow-hidden rounded-lg border border-border bg-background'),
  sizeGuide: cva('grid aspect-square w-(--widget-preview-scale) place-items-center'),
  nativeFields: cva('[&>div]:grid-cols-1 [&>div>p]:col-span-1'),
  sizeControls: cva('grid grid-cols-[minmax(0,1fr)_6rem] items-end gap-3'),
  range: cva('focus-ring min-h-10 w-full cursor-pointer accent-primary disabled:cursor-not-allowed'),
  group: cva('rounded-md border border-border px-3'),
  summary: cva('focus-ring min-h-11 cursor-pointer py-3 text-sm font-medium'),
  groupFields: cva('pb-3'),
  tabs: cva('min-w-0 gap-4'),
  iconButton: cva('shrink-0'),
};

type WidgetSettingsEditorProps = {
  widget: Widget;
  view: ConfiguredWorkspace;
  profileId: number;
  disabled: boolean;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  onMove: (direction: -1 | 1) => void;
  onRemoved: () => void;
  onDismiss?: () => void;
};

type WidgetFormValues = {
  revision: string;
  name: string;
  params: Record<string, unknown>;
  payload: Record<string, unknown>;
  actions: Record<string, unknown>[];
  keys: number[];
  groupKeys: number[][];
  scale: number;
};

function shortcutKeys(value: unknown) {
  return Array.isArray(value) ? value.filter((key): key is number => typeof key === 'number') : [];
}

function getWidgetSettings(view: ConfiguredWorkspace, widget: Widget) {
  const definition = view.widgetCatalog.find((item) => item.type === widget.nativeType);
  const host = view.hostWidgets.widgets.find((item) => item.id === widget.id);
  const scene = view.sceneCards.widgets.find((item) => item.id === widget.id);
  const shortcut = view.pluginShortcuts.widgets.find((item) => item.id === widget.id);
  const group = view.pluginGroups.widgets.find((item) => item.id === widget.id);
  const groupButtons = records(group?.buttons);
  const editableAppearance = host ? host.editable === true : scene ? scene.editable === true : widget.iconScale !== undefined;

  const defaults: WidgetFormValues = {
    revision: view.revision,
    name: widget.name,
    params: widget.params ?? {},
    payload: record(host?.payload),
    actions: records(scene?.actions),
    keys: shortcutKeys(shortcut?.keys),
    groupKeys: groupButtons.map((button) => shortcutKeys(button.keys)),
    scale: widget.iconScale ?? numeric(host?.iconScale ?? scene?.iconScale, 60),
  };

  return { definition, host, scene, shortcut, group, groupButtons, editableAppearance, defaults };
}

export function WidgetSettingsEditor({ view, widget, profileId, disabled, canMoveEarlier, canMoveLater, onMove, onRemoved, onDismiss }: WidgetSettingsEditorProps) {
  // hooks
  const { definition, host, scene, shortcut, group, groupButtons, editableAppearance, defaults } = getWidgetSettings(view, widget);
  const { control, register, handleSubmit, reset, getValues, formState: { dirtyFields, isDirty } } = useForm({ defaultValues: defaults });
  const scale = useWatch({ control, name: 'scale' });
  const [removing, setRemoving] = useState(false);
  const trash = useRef<HTMLButtonElement>(null);
  const update = useBridgeMutation((values: WidgetFormValues) => {
    const target = { revision: values.revision, id: widget.id };
    const name = widget.editableName && dirtyFields.name ? values.name : undefined;
    const iconScale = editableAppearance && dirtyFields.scale ? values.scale : undefined;
    if (host?.editable === true) return bridgeApi.workspaceAction('configure-host-widget', {
      ...target, name, iconScale,
      payload: dirtyFields.payload ? hostPayload(view.hostWidgets.catalog, values.payload) : undefined,
    });
    if (scene?.editable === true) return bridgeApi.workspaceAction('configure-scene-card', {
      ...target, name, iconScale,
      actions: dirtyFields.actions ? values.actions.map(({ searches: _searches, ...action }) => action) : undefined,
    });
    if (definition && dirtyFields.params) return bridgeApi.workspaceAction('configure-native', {
      ...target, name, params: nativeParams(definition, values.params),
    });

    const shortcuts = group?.editable === true
      ? groupButtons.flatMap((button, index) => dirtyFields.groupKeys?.[index] ? [{ buttonId: text(button.id), keys: values.groupKeys[index] }] : [])
      : shortcut?.editable === true && dirtyFields.keys ? [{ keys: values.keys }] : [];
    if (iconScale !== undefined || shortcuts.length > 0) return bridgeApi.workspaceAction('configure-plugin-widget', { ...target, name, scale: iconScale, shortcuts });
    return bridgeApi.workspaceAction('widget-name', { ...target, name: values.name });
  }, bridgeInvalidations.workspace);
  const remove = useBridgeMutation(() => bridgeApi.workspaceAction('remove-widget', {
    revision: view.revision, profileId, id: widget.id,
  }), bridgeInvalidations.workspace);
  const refresh = useBridgeMutation((capabilities?: Record<string, unknown>[]) => bridgeApi.workspaceAction('refresh-scene-actions', {
    revision: view.revision, capabilities,
  }), bridgeInvalidations.workspace);
  useEffect(() => {
    if (!isDirty && !update.isPending && defaults.revision !== getValues('revision')) reset(defaults);
  }, [defaults, getValues, isDirty, reset, update.isPending]);

  // render vars
  const busy = disabled || update.isPending || remove.isPending || refresh.isPending;
  const title = widget.name || definition?.name || widget.nativeType;
  const showsAction = Boolean(host || scene || shortcut || group);
  const editableAction = host?.editable === true || scene?.editable === true || shortcut?.editable === true || group?.editable === true;
  const editableContent = widget.editableName || Boolean(definition?.fields.length);
  const reason = text(host?.reason ?? scene?.reason ?? shortcut?.reason ?? group?.reason, copy.unavailable);

  // handlers
  const submit = handleSubmit((values) => {
    if (!busy && isDirty) update.mutate(values, {
      onSuccess: (result) => {
        const saved = result.configured ? result.project.profiles.flatMap((profile) => profile.widgets).find((item) => item.id === widget.id) : undefined;
        reset(saved && result.configured ? getWidgetSettings(result, saved).defaults : values);
      },
    });
  });

  async function confirmRemoval() {
    try {
      await remove.mutateAsync();
      setRemoving(false);
      onRemoved();
    } catch {
      // The dialog displays the mutation error and keeps the confirmation available.
    }
  }

  // jsx
  const content = editableContent ? <>
    {widget.editableName && <Field label={appCopy.displayName}>{(input) => <Input {...input} {...register('name')} required disabled={busy} maxLength={100} />}</Field>}
    {Boolean(definition?.fields.length) && definition && <div className={cn(styles.nativeFields())}>
      <Controller control={control} name="params" render={({ field }) => (
        <NativeFields definition={definition} value={field.value} onChange={field.onChange} disabled={busy} />
      )} />
    </div>}
  </> : <p className={cn(styles.note())}>{reason}</p>;

  return <ResponsiveInspector {...(onDismiss ? { mode: 'dialog', onDismiss } : { mode: 'side' })} title={title}
    actions={<>
      <Button variant="ghost" size="icon" className={cn(styles.iconButton())} aria-label={appCopy.moveLeft} disabled={busy || !canMoveEarlier} onClick={() => onMove(-1)}><ArrowLeft aria-hidden="true" /></Button>
      <Button variant="ghost" size="icon" className={cn(styles.iconButton())} aria-label={appCopy.moveRight} disabled={busy || !canMoveLater} onClick={() => onMove(1)}><ArrowRight aria-hidden="true" /></Button>
      {widget.removable && <Button ref={trash} variant="ghost" size="icon" aria-label={appCopy.remove} disabled={busy} onClick={() => setRemoving(true)}><Trash2 aria-hidden="true" /></Button>}
      {onDismiss && <DialogClose asChild><Button variant="ghost" size="icon" aria-label={configCopy.closeInspector}><X aria-hidden="true" /></Button></DialogClose>}
    </>}
  >
    <CardContent asChild className={cn(styles.form())}><form onSubmit={submit}>
      {editableAppearance || showsAction ? <Tabs defaultValue="content" className={cn(styles.tabs())}>
        <TabsList>
          <TabsTrigger value="content">{appCopy.content}</TabsTrigger>
          {editableAppearance && <TabsTrigger value="appearance">{appCopy.appearance}</TabsTrigger>}
          {showsAction && <TabsTrigger value="action">{appCopy.action}</TabsTrigger>}
        </TabsList>
        <TabsContent value="content" className={cn(styles.section())}>{content}</TabsContent>
        {editableAppearance && <TabsContent value="appearance" className={cn(styles.section())}>
          <figure className={cn(styles.figure())}>
            <div className={cn(styles.image())}>
              <div className={cn(styles.sizeGuide())} style={{ '--widget-preview-scale': `${scale >= 25 && scale <= 100 ? scale : 100}%` } as CSSProperties}>
                <SavedImage src={`/api/workspace/preview?kind=widget&id=${widget.id}&revision=${view.revision}`} alt={title} />
              </div>
            </div>
            <figcaption className={cn(styles.caption())}>{copy.scalePreview}</figcaption>
          </figure>
          <Controller control={control} name="scale" render={({ field }) => (
            <div className={cn(styles.sizeControls())}>
              <input type="range" min={25} max={100} step={1} value={field.value || 25} aria-label={copy.scaleSlider} disabled={busy} className={cn(styles.range())} onChange={(event) => field.onChange(Number(event.target.value))} />
              <Field label={copy.scale}>{(input) => <Input {...input} {...field} type="number" min={25} max={100} step={1} value={field.value || ''} required disabled={busy} onChange={(event) => field.onChange(Number(event.target.value))} />}</Field>
            </div>
          )} />
        </TabsContent>}
        {showsAction && <TabsContent value="action" className={cn(styles.section())}>
          {!editableAction && <p className={cn(styles.note())}>{reason}</p>}
          {host?.editable === true && <Controller control={control} name="payload" render={({ field }) => (
            <HostFields catalog={view.hostWidgets.catalog} value={field.value} onChange={field.onChange} disabled={busy} />
          )} />}
          {scene?.editable === true && <>
            <Button variant="secondary" disabled={busy} onClick={() => refresh.mutate(undefined)}>{copy.refreshActions}</Button>
            <Controller control={control} name="actions" render={({ field }) => (
              <ActionSequenceEditor actions={field.value} onChange={field.onChange} catalog={view.sceneCards.actions} profiles={view.project.profiles} disabled={busy} onRefreshCapabilities={(requests) => refresh.mutateAsync(requests)} />
            )} />
          </>}
          {shortcut?.editable === true && <Controller control={control} name="keys" render={({ field }) => (
            <ShortcutFields catalog={view.pluginShortcuts.catalog} keys={field.value} onChange={field.onChange} disabled={busy} />
          )} />}
          {groupButtons.map((button, index) => <details key={text(button.id)} className={cn(styles.group())}>
            <summary className={cn(styles.summary())}>{text(button.name)}</summary>
            <div className={cn(styles.groupFields())}>
              <Controller control={control} name={`groupKeys.${index}`} render={({ field }) => (
                <ShortcutFields catalog={view.pluginShortcuts.catalog} keys={field.value} onChange={field.onChange} disabled={busy || group?.editable !== true} />
              )} />
            </div>
          </details>)}
        </TabsContent>}
      </Tabs> : <div className={cn(styles.section())}>{content}</div>}
      {(editableContent || editableAppearance || editableAction) && <Button type="submit" disabled={busy || !isDirty}>{update.isPending ? appCopy.saving : copy.save}</Button>}
      {update.error && <p role="alert" className={cn(styles.error())}>{update.error.message}</p>}
      {refresh.error && <p role="alert" className={cn(styles.error())}>{refresh.error.message}</p>}
      {update.isSuccess && !isDirty && <p role="status" className={cn(styles.note())}>{copy.saved}</p>}
    </form></CardContent>
    {removing && <Dialog open onOpenChange={(open) => { if (!open && !remove.isPending) setRemoving(false); }}>
      <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); if (!remove.isSuccess) trash.current?.focus(); }}>
        <DialogHeader>
          <DialogTitle>{appCopy.removeTitle}</DialogTitle>
          <DialogDescription>{appCopy.removeHelp}</DialogDescription>
        </DialogHeader>
        {remove.error && <p role="alert" className={cn(styles.error())}>{remove.error.message}</p>}
        <DialogFooter>
          <DialogClose asChild><Button variant="secondary" disabled={remove.isPending}>{appCopy.cancel}</Button></DialogClose>
          <Button variant="destructive" disabled={busy} onClick={() => void confirmRemoval()}>{appCopy.remove}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </ResponsiveInspector>;
}
