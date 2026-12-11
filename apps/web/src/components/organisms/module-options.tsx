'use client';

import { useState, type Ref } from 'react';
import { ArrowLeft, ArrowRight, Trash2 } from 'lucide-react';
import { bridgeApi, type ConfiguredWorkspace, type Module } from '@ultra-craft/api';
import { bridgeInvalidations, useBridgeMutation } from '@ultra-craft/query';
import { Button, CardContent, Field, Input, cn, cva } from '@ultra-craft/ui';
import { ResponsiveInspector } from '@/components/molecules/responsive-inspector';
import { editorCopy as editor } from '@/constants/editor';
import { moduleCopy as copy } from '@/constants/modules';

const styles = {
  body: cva('grid gap-4'),
  nameForm: cva('grid min-w-0 gap-3'),
  apply: cva('justify-self-start'),
  note: cva('text-sm leading-relaxed text-muted-foreground'),
  error: cva('text-sm text-destructive'),
};

type ModuleOptionsProps = {
  view: ConfiguredWorkspace;
  module: Module;
  disabled: boolean;
  removeButtonRef: Ref<HTMLButtonElement>;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
};

export function ModuleOptions({ view, module, disabled, removeButtonRef, canMoveEarlier, canMoveLater, onMove, onRemove }: ModuleOptionsProps) {
  // hooks
  const [name, setName] = useState(module.name);
  const rename = useBridgeMutation(() => bridgeApi.workspaceAction('rename-module', {
    revision: view.revision, moduleId: module.id, name,
  }), bridgeInvalidations.workspace);

  // render vars
  const locked = disabled || rename.isPending;

  // jsx
  return <ResponsiveInspector mode="side" title={module.name} actions={<>
    <Button variant="ghost" size="icon" aria-label={copy.earlier} title={copy.globalOrder} disabled={locked || !canMoveEarlier} onClick={() => onMove(-1)}><ArrowLeft aria-hidden="true" /></Button>
    <Button variant="ghost" size="icon" aria-label={copy.later} title={copy.globalOrder} disabled={locked || !canMoveLater} onClick={() => onMove(1)}><ArrowRight aria-hidden="true" /></Button>
    <Button ref={removeButtonRef} variant="ghost" size="icon" aria-label={copy.remove} disabled={locked} onClick={onRemove}><Trash2 aria-hidden="true" /></Button>
  </>
  }>
    <CardContent className={cn(styles.body())}>
      <form className={cn(styles.nameForm())} onSubmit={(event) => { event.preventDefault(); if (!locked && name !== module.name) rename.mutate(); }}>
        <Field label={editor.moduleName}>{(control) => <Input {...control} value={name} maxLength={100} required disabled={locked} onChange={(event) => setName(event.target.value)} />}</Field>
        <Button type="submit" variant="secondary" className={cn(styles.apply())} disabled={locked || name === module.name}>{editor.renameModule}</Button>
      </form>
      {rename.error && <p role="alert" className={cn(styles.error())}>{rename.error.message}</p>}
      {rename.isSuccess && <p role="status" className={cn(styles.note())}>{editor.saved}</p>}
    </CardContent>
  </ResponsiveInspector>;
}
