'use client';
import { Field, Input, Select, cn, cva } from '@ultra-craft/ui';
import { editorCopy as copy } from '@/constants/editor';
import { records, record, text } from '@/utils/records';
const styles = { root: cva('grid gap-4 sm:grid-cols-2'), note: cva('text-sm leading-relaxed text-muted-foreground sm:col-span-2') };
type HostFieldsProps = { catalog: Record<string, unknown>[]; value: Record<string, unknown>; onChange: (value: Record<string, unknown>) => void; disabled?: boolean };
export function HostFields({ catalog, value, onChange, disabled }: HostFieldsProps) {
  // render vars
  const selected = catalog.find((item) => item.action === value.action) ?? catalog[0];
  const params = record(value.params);
  // jsx
  return <div className={cn(styles.root())}>
    <p className={cn(styles.note())}>{copy.hostNote}</p>
    <Field label={copy.hostAction}>{(control) => <Select {...control} disabled={disabled} value={text(selected?.action)} onChange={(event) => onChange({ action: event.target.value, params: {} })}>{catalog.map((item) => <option key={text(item.action)} value={text(item.action)}>{text(item.label)}</option>)}</Select>}</Field>
    {records(selected?.fields).map((field) => <Field key={text(field.key)} label={text(field.label)}>{(control) => Array.isArray(field.options) ? <Select {...control} disabled={disabled} value={text(params[text(field.key)] ?? field.default ?? records(field.options)[0]?.value)} onChange={(event) => onChange({ action: selected?.action, params: { ...params, [text(field.key)]: typeof records(field.options)[0]?.value === 'number' ? Number(event.target.value) : event.target.value } })}>{records(field.options).map((option) => <option key={text(option.value)} value={text(option.value)}>{text(option.label)}</option>)}</Select> : <Input {...control} disabled={disabled} required value={text(params[text(field.key)])} maxLength={typeof field.maxLength === 'number' ? field.maxLength : 2048} onChange={(event) => onChange({ action: selected?.action, params: { ...params, [text(field.key)]: event.target.value } })} />}</Field>)}
  </div>;
}

/** Apply catalog defaults before a host action is persisted. */
export function hostPayload(catalog: Record<string, unknown>[], value: Record<string, unknown>) {
  const definition = catalog.find((item) => item.action === value.action) ?? catalog[0];
  return { action: definition?.action, params: Object.fromEntries(records(definition?.fields).map((field) => [text(field.key), record(value.params)[text(field.key)] ?? field.default ?? records(field.options)[0]?.value ?? ''])) };
}
