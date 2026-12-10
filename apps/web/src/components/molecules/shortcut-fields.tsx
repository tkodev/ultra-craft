'use client';
import { Field, Select, cn, cva } from '@ultra-craft/ui';
import { editorCopy as copy } from '@/constants/editor';
import { text } from '@/utils/records';
const styles = { root: cva('grid gap-4 sm:grid-cols-3'), note: cva('text-sm text-muted-foreground sm:col-span-3') };
type ShortcutFieldsProps = { catalog: Record<string, unknown>[]; keys: number[]; onChange: (keys: number[]) => void; disabled?: boolean };
export function ShortcutFields({ catalog, keys, onChange, disabled }: ShortcutFieldsProps) {
  // jsx
  return <div className={cn(styles.root())}><p className={cn(styles.note())}>{copy.shortcutsNote}</p>{Array.from({ length: 6 }, (_, index) => <Field key={index} label={`${copy.key} ${index + 1}`}>{(control) => <Select {...control} disabled={disabled} value={keys[index] ?? ''} onChange={(event) => { const values: (number | null)[] = Array.from({ length: 6 }, (_, slot) => slot === index ? (event.target.value === '' ? null : Number(event.target.value)) : keys[slot] ?? null); onChange(values.filter((value): value is number => value !== null)); }}><option value="">{copy.none}</option>{catalog.map((key) => <option key={text(key.value)} value={text(key.value)}>{text(key.label)}</option>)}</Select>}</Field>)}</div>;
}
