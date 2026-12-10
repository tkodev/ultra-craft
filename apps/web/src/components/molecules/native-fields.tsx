'use client';

import { Field, Input, Select, cn, cva } from '@ultra-craft/ui';
import type { ConfiguredWorkspace } from '@ultra-craft/api';
import { editorCopy as copy } from '@/constants/editor';
import { text } from '@/utils/records';

const styles = { root: cva('grid gap-4 sm:grid-cols-2'), note: cva('text-sm leading-relaxed text-muted-foreground sm:col-span-2') };
type NativeDefinition = ConfiguredWorkspace['widgetCatalog'][number];
type NativeFieldsProps = { definition: NativeDefinition; value: Record<string, unknown>; onChange: (value: Record<string, unknown>) => void; disabled?: boolean };

export function NativeFields({ definition, value, onChange, disabled }: NativeFieldsProps) {
  // render vars
  const presetIndex = definition.presets?.findIndex((preset) => preset.offset === value.offset && preset.timeZone === value.timeZone) ?? -1;
  // jsx
  return <div className={cn(styles.root())}>
    {definition.type === 'WORLD_TIME' && definition.presets?.length && <><Field label={copy.preset}>{(control) => <Select {...control} disabled={disabled} value={presetIndex} onChange={(event) => { const preset = definition.presets?.[Number(event.target.value)]; if (preset) onChange({ ...value, offset: preset.offset, timeZone: preset.timeZone }); }}><option value={-1}>{copy.custom}</option>{definition.presets?.map((preset, index) => <option key={index} value={index}>{text(preset.timeZone)} ({text(preset.offset)})</option>)}</Select>}</Field><p className={cn(styles.note())}>{copy.worldNote}</p></>}
    {definition.type === 'WEATHER' && <p className={cn(styles.note())}>{copy.weatherNote}</p>}
    {definition.fields.map((field) => <Field key={field.key} label={field.label}>{(control) => field.options ? <Select {...control} disabled={disabled} value={text(value[field.key] ?? field.default ?? field.options[0]?.value)} required={field.required === true} onChange={(event) => onChange({ ...value, [field.key]: event.target.value })}>{field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select> : <Input {...control} disabled={disabled} maxLength={100} value={text(value[field.key] ?? field.default)} required={field.required === true} onChange={(event) => onChange({ ...value, [field.key]: event.target.value })} />}</Field>)}
  </div>;
}

/** Materialize server-defined defaults before submitting an untouched form. */
export function nativeParams(definition: NativeDefinition, values: Record<string, unknown>) {
  return Object.fromEntries(definition.fields.map((field) => [field.key, values[field.key] ?? field.default ?? field.options?.[0]?.value ?? '']));
}
