'use client';

import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Clock3, Download, Pencil, Upload } from 'lucide-react';
import { forwardRef, useRef, useState, type ComponentPropsWithoutRef, type FormEvent } from 'react';
import { bridgeApi, type Configuration, type ConfigurationActivation } from '@ultra-craft/api';
import { bridgeInvalidations, useBridgeMutation, useConfiguration } from '@ultra-craft/query';
import {
  Heading,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Card, CardContent, CardHeader,
  cn,
  cva,
} from '@ultra-craft/ui';
import { configurationSettingsCopy as copy } from '@/constants/settings';

const styles = {
  root: cva('min-w-0 scroll-mt-4'),
  cardContent: cva('grid gap-3'),
  summary: cva('text-sm text-muted-foreground'),
  name: cva('min-w-0 wrap-break-word'),
  actions: cva('flex flex-wrap items-center gap-2'),
  current: cva('grid gap-2'),
  history: cva('grid gap-2'),
  list: cva('grid divide-y divide-border'),
  row: cva('flex flex-wrap items-center justify-between gap-2 py-2'),
  identity: cva('flex min-w-0 items-center gap-2 text-sm'),
  icon: cva('size-4 shrink-0 text-muted-foreground'),
  status: cva('text-sm text-success empty:sr-only'),
  error: cva('text-sm text-destructive'),
  form: cva('grid items-start gap-4'),
  control: cva('w-full'),
  announcement: cva('sr-only'),
  review: cva('grid gap-2 rounded-lg border border-border bg-background p-3'),
  reviewList: cva('grid gap-1 text-sm text-muted-foreground'),
};

const configurationFileLimit = 20 * 1024 * 1024;
const nameLimit = 100;

type SavedConfiguration = Configuration['records'][number];
type ConfigurationDialog =
  | { kind: 'import' }
  | { kind: 'export' }
  | { kind: 'rename'; record: SavedConfiguration; revision: string }
  | { kind: 'history'; record: SavedConfiguration; revision: string; workspaceRevision: string | null };

type ConfigurationManagementRef = HTMLElement;
type ConfigurationManagementProps = ComponentPropsWithoutRef<'section'>;

function message(error: unknown) {
  return error instanceof Error ? error.message : copy.operationFailed;
}

function downloadConfiguration(bytes: ArrayBuffer) {
  const fileUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = fileUrl;
  link.download = 'Ultra-Craft.umpf';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
}

const ConfigurationManagement = forwardRef<ConfigurationManagementRef, ConfigurationManagementProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // hooks
  const renameTrigger = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const configurationQuery = useConfiguration();
  const renameMutation = useBridgeMutation(bridgeApi.renameConfiguration, bridgeInvalidations.configuration);
  const activationMutation = useBridgeMutation(bridgeApi.activateConfiguration, bridgeInvalidations.configuration);
  const previewMutation = useMutation({ mutationFn: bridgeApi.previewConfiguration });
  const exportMutation = useMutation({ mutationFn: () => bridgeApi.exportWorkspace() });
  const [dialog, setDialog] = useState<ConfigurationDialog | null>(null);
  const nameForm = useForm<{ name: string }>({ defaultValues: { name: '' } });
  const [file, setFile] = useState<File | null>(null);
  const [fieldError, setFieldError] = useState('');
  const [status, setStatus] = useState('');

  // render vars
  const configuration = configurationQuery.data;
  const active = configuration?.records.find((record) => record.id === configuration.active);
  const previous = configuration?.records.filter((record) => record.id !== configuration.active) ?? [];
  const preview = previewMutation.data;
  const busy = renameMutation.isPending || activationMutation.isPending || previewMutation.isPending || exportMutation.isPending;
  const operationError = renameMutation.error ?? activationMutation.error ?? previewMutation.error ?? exportMutation.error;
  const importIdleLabel = preview ? copy.activate : copy.review;
  const importBusyLabel = preview ? copy.activating : copy.reviewing;

  // handlers
  function openDialog(next: ConfigurationDialog) {
    setStatus('');
    setFieldError('');
    setFile(null);
    nameForm.reset({ name: next.kind === 'rename' ? next.record.label : '' });
    renameMutation.reset();
    activationMutation.reset();
    previewMutation.reset();
    exportMutation.reset();
    setDialog(next);
  }

  function closeDialog() {
    setDialog(null);
  }

  function beginExport() {
    exportMutation.mutate(undefined, {
      onSuccess: (bytes) => {
        downloadConfiguration(bytes);
        closeDialog();
        setStatus(copy.downloadStarted);
      },
    });
  }

  function chooseFile(next: File | null) {
    setFile(next);
    setFieldError('');
    nameForm.reset({ name: next?.name.replace(/\.umpf$/i, '').slice(0, nameLimit) ?? '' });
    previewMutation.reset();
    activationMutation.reset();
  }

  function activateConfiguration(input: ConfigurationActivation) {
    activationMutation.mutate(input, {
      onSuccess: () => {
        closeDialog();
        setStatus(copy.configurationSelected);
      },
    });
  }

  async function submitImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!file || !file.size || file.size > configurationFileLimit || !/\.umpf$/i.test(file.name)) {
      setFieldError(copy.fileHelp);
      return;
    }
    setFieldError('');
    if (!preview) {
      previewMutation.mutate(file);
      return;
    }
    if (!await nameForm.trigger('name', { shouldFocus: true })) return;
    activateConfiguration({
      token: preview.token,
      name: nameForm.getValues('name').trim(),
      revision: preview.revision,
      workspaceRevision: preview.workspaceRevision,
      confirm: true,
    });
  }

  const submitRename = nameForm.handleSubmit(({ name }) => {
    if (dialog?.kind !== 'rename' || busy) return;
    renameMutation.mutate({ id: dialog.record.id, revision: dialog.revision, name: name.trim() }, {
      onSuccess: () => { setDialog(null); setStatus(copy.renamed); },
    });
  });

  function restoreSectionFocus(event: Event) {
    if (dialog?.kind === 'rename') {
      event.preventDefault();
      window.requestAnimationFrame(() => renameTrigger.current?.focus());
      return;
    }
    window.requestAnimationFrame(() => {
      if (document.activeElement === document.body) titleRef.current?.focus();
    });
  }

  // jsx
  return (
    <section ref={ref} id="workspace-configuration" aria-labelledby="workspace-configuration-title" className={cn(styles.root(), className)} {...rest}>
      <Card>
        <CardHeader as="h2" ref={titleRef} id="workspace-configuration-title" tabIndex={-1}>{copy.title}</CardHeader>
        <CardContent className={cn(styles.cardContent())}>
          <p role="status" className={cn(styles.status())}>{status}</p>
          {configurationQuery.isPending && <p role="status" className={cn(styles.summary())}>{copy.loading}</p>}
          {configurationQuery.error && <>
            <p role="alert" className={cn(styles.error())}>{copy.failed} {message(configurationQuery.error)}</p>
            <div className={cn(styles.actions())}>
              <Button variant="secondary" onClick={() => { void configurationQuery.refetch(); }}>{copy.retry}</Button>
            </div>
          </>}
          {!dialog && operationError && <p role="alert" className={cn(styles.error())}>{message(operationError)}</p>}
          <section aria-labelledby="current-workspace-title" className={cn(styles.current())}>
            <Heading as="h3" variant="section" topBorder={false} id="current-workspace-title">{copy.currentWorkspace}</Heading>
            {configuration?.configured && <p className={cn(styles.summary(), styles.name())}>{active?.label || copy.unnamedConfiguration}</p>}
            <div className={cn(styles.actions())}>
              <Button ref={renameTrigger} variant="secondary" disabled={busy || !active || !configuration?.configured} onClick={() => { if (active && configuration) openDialog({ kind: 'rename', record: active, revision: configuration.revision }); }}><Pencil aria-hidden="true" />{copy.rename}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => openDialog({ kind: 'import' })}><Upload aria-hidden="true" />{copy.import}</Button>
              <Button variant="secondary" disabled={busy || !configuration?.configured} onClick={() => openDialog({ kind: 'export' })}><Download aria-hidden="true" />{copy.export}</Button>
            </div>
          </section>
          {configuration && previous.length > 0 && (
            <section aria-labelledby="configuration-history" className={cn(styles.history())}>
              <Heading as="h3" variant="section" topBorder={false} id="configuration-history">{copy.history}</Heading>
              <ul className={cn(styles.list())}>
                {previous.map((record) => (
                  <li key={record.id} className={cn(styles.row())}>
                    <span className={cn(styles.identity())}>
                      <Clock3 aria-hidden="true" className={cn(styles.icon())} />
                      <span className={cn(styles.name())}>{record.label}</span>
                    </span>
                    <Button
                      variant="ghost"
                      disabled={busy}
                      aria-label={copy.returnTo(record.label)}
                      onClick={() => openDialog({ kind: 'history', record, revision: configuration.revision, workspaceRevision: configuration.workspaceRevision })}
                    >{copy.historyAction}</Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open && !busy) closeDialog(); }}>
        {dialog && (
          <DialogContent onCloseAutoFocus={restoreSectionFocus}>
            <DialogHeader>
              <DialogTitle>
                {dialog.kind === 'rename' && copy.rename}
                {dialog.kind === 'export' && copy.export}
                {dialog.kind === 'import' && copy.import}
                {dialog.kind === 'history' && copy.returnTo(dialog.record.label)}
              </DialogTitle>
              <DialogDescription>
                {dialog.kind === 'rename' && copy.renameHelp}
                {dialog.kind === 'export' && copy.exportHelp}
                {dialog.kind === 'import' && copy.importHelp}
                {dialog.kind === 'history' && copy.changeConfiguration}
              </DialogDescription>
            </DialogHeader>
            {operationError && <p role="alert" className={cn(styles.error())}>{message(operationError)}</p>}
            {dialog.kind === 'rename' && (
              <form className={cn(styles.form())} onSubmit={submitRename} noValidate>
                <Field label={copy.workspaceName} error={nameForm.formState.errors.name?.message}>
                  {(control) => <Input {...control} maxLength={nameLimit} required disabled={busy} {...nameForm.register('name', { validate: (value) => Boolean(value.trim()) || copy.nameRequired, maxLength: nameLimit })} />}
                </Field>
                <DialogFooter>
                  <DialogClose asChild><Button variant="secondary" disabled={busy}>{copy.cancel}</Button></DialogClose>
                  <Button type="submit" disabled={busy}>{busy ? copy.renaming : copy.saveName}</Button>
                </DialogFooter>
              </form>
            )}
            {dialog.kind === 'export' && (
              <>
                {configuration?.dirty && <p className={cn(styles.summary())}>{copy.exportDirty}</p>}
                <DialogFooter>
                  <DialogClose asChild><Button variant="secondary">{copy.cancel}</Button></DialogClose>
                  <Button disabled={busy} onClick={beginExport}>{busy ? copy.downloading : copy.download}</Button>
                </DialogFooter>
              </>
            )}
            {dialog.kind === 'import' && (
              <form className={cn(styles.form())} onSubmit={submitImport} noValidate>
                <Field label={copy.file} description={copy.fileHelp} error={preview ? undefined : fieldError}>
                  {(control) => (
                    <Input {...control} type="file" accept=".umpf" required disabled={busy} className={cn(styles.control())} onChange={(event) => chooseFile(event.target.files?.[0] ?? null)} />
                  )}
                </Field>
                <p role="status" className={cn(styles.announcement())}>{preview ? copy.reviewReady : ''}</p>
                {preview && (
                  <>
                    <Field label={copy.configurationName} error={nameForm.formState.errors.name?.message}>
                      {(control) => (
                        <Input {...control} className={cn(styles.control())} maxLength={nameLimit} required disabled={busy} {...nameForm.register('name', { validate: (value) => Boolean(value.trim()) || copy.nameRequired, maxLength: nameLimit })} />
                      )}
                    </Field>
                    <section aria-label={copy.importReview} className={cn(styles.review())}>
                      <Heading as="h3" variant="plain">{copy.importReview}</Heading>
                      <p className={cn(styles.summary())}>{copy.associated[preview.association]}</p>
                      <ul className={cn(styles.reviewList())}>
                        {preview.profiles.map((profile, index) => (
                          <li key={index}>{copy.importedProfile(profile.name || copy.unnamedProfile, profile.widgets)}</li>
                        ))}
                      </ul>
                      <p className={cn(styles.summary())}>{copy.importedContents(preview.moduleCount, preview.attachmentCount)}</p>
                      <p className={cn(styles.summary())}>{copy.changeConfiguration}</p>
                    </section>
                  </>
                )}
                <DialogFooter>
                  <DialogClose asChild><Button variant="secondary">{copy.cancel}</Button></DialogClose>
                  {preview && activationMutation.isError && (
                    <Button variant="secondary" disabled={busy} onClick={() => {
                      if (!file) return;
                      activationMutation.reset();
                      previewMutation.mutate(file);
                    }}>{copy.review}</Button>
                  )}
                  <Button type="submit" disabled={busy}>
                    {busy ? importBusyLabel : importIdleLabel}
                  </Button>
                </DialogFooter>
              </form>
            )}
            {dialog.kind === 'history' && (
              <DialogFooter>
                <DialogClose asChild><Button variant="secondary">{copy.cancel}</Button></DialogClose>
                <Button disabled={busy} onClick={() => activateConfiguration({
                  id: dialog.record.id,
                  revision: dialog.revision,
                  workspaceRevision: dialog.workspaceRevision,
                  confirm: true,
                })}>{busy ? copy.activating : copy.historyAction}</Button>
              </DialogFooter>
            )}
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
});
ConfigurationManagement.displayName = 'ConfigurationManagement';

export { ConfigurationManagement };
export type { ConfigurationManagementProps, ConfigurationManagementRef };
