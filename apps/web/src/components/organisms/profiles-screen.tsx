'use client';

import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import {
  bridgeApi,
  type Configuration,
  type ConfigurationActivation,
  type Profile,
} from '@ultra-craft/api';
import {
  bridgeInvalidations,
  useBridgeMutation,
  useConfiguration,
  useWorkspace,
} from '@ultra-craft/query';
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Panel,
  Section,
  cn,
  cva,
} from '@ultra-craft/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { forwardRef, useRef, useState, type ComponentPropsWithoutRef, type FormEvent } from 'react';
import { AppWindow, ArrowUpRight, Clock3, Download, Grid2X2, Layers2, Pencil, Plus, Timer, Trash2, Upload } from 'lucide-react';
import { SavedImage } from '../molecules/device-preview';
import { ProfileOptions } from './profile-options';
import { profilesCopy as copy } from '../../constants/profiles';
import { profileOptionsCopy } from '@/constants/profile-options';

const styles = {
  root: cva('min-w-0'),
  inner: cva('grid gap-5'),
  pageTitle: cva('text-page font-medium tracking-tight'),
  sectionTitle: cva('text-section font-medium tracking-tight'),
  summary: cva('text-sm text-muted-foreground'),
  header: cva('flex flex-wrap items-end justify-between gap-4'),
  heading: cva('grid gap-1'),
  actionGroup: cva('flex flex-wrap items-center gap-2'),
  active: cva('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3'),
  identity: cva('flex min-w-0 items-center gap-3'),
  identityText: cva('grid min-w-0 gap-0.5'),
  iconTile: cva('grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-raised text-muted-foreground'),
  icon: cva('size-4 shrink-0'),
  panel: cva('grid gap-3 p-4'),
  library: cva('grid gap-3'),
  grid: cva('grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3'),
  previewCard: cva('grid gap-3 p-3'),
  profileHeading: cva('flex min-w-0 items-center gap-2'),
  profileImage: cva('grid size-8 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-background text-muted-foreground'),
  profileName: cva('min-w-0 wrap-break-word font-medium'),
  list: cva('grid gap-3'),
  row: cva('flex flex-wrap items-center justify-between gap-2'),
  previewLink: cva('focus-ring group/preview grid gap-2 rounded-lg border border-border bg-background p-2 transition-colors hover:border-control'),
  previewCaption: cva('flex min-w-0 flex-wrap items-center justify-between gap-1 px-1 text-meta text-muted-foreground'),
  previewAction: cva('flex items-center gap-1 text-foreground group-hover/preview:underline'),
  slots: cva('flex min-w-0 gap-1.5'),
  slot: cva('flex aspect-square min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-md border text-muted-foreground', {
    variants: {
      used: {
        true: 'border-border bg-raised',
        false: 'border-dashed border-border',
      },
      wide: { true: 'aspect-auto flex-2' },
    },
  }),
  slotVisual: cva('grid size-5 shrink-0 place-items-center overflow-hidden'),
  slotText: cva('w-full truncate px-1 text-center text-meta'),
  status: cva('text-sm text-success empty:sr-only'),
  announcement: cva('sr-only'),
  error: cva('text-sm text-destructive'),
  stacked: cva('grid items-start gap-4'),
  control: cva('w-full'),
  confirmation: cva('flex min-h-11 items-center gap-3 text-sm'),
  review: cva('grid gap-2 rounded-lg border border-border bg-background p-3'),
  reviewTitle: cva('text-sm font-medium'),
  reviewList: cva('grid gap-1 text-sm text-muted-foreground'),
};

const configurationFileLimit = 20 * 1024 * 1024;
const nameLimit = 100;

type ProfileChange =
  | { action: 'create'; name: string; revision: string }
  | { action: 'rename'; id: number; name: string; revision: string }
  | { action: 'default' | 'delete-profile'; id: number; revision: string };

type ProfileEditor =
  | { kind: 'create'; revision: string }
  | { kind: 'rename'; revision: string; profile: Profile };

type SavedConfiguration = Configuration['records'][number];

type ScreenDialog =
  | ProfileEditor
  | { kind: 'delete'; revision: string; profile: Profile }
  | { kind: 'import' }
  | { kind: 'export' }
  | { kind: 'history'; record: SavedConfiguration; revision: string; workspaceRevision: string | null };

type ProfilesScreenRef = HTMLElement;
type ProfilesScreenProps = ComponentPropsWithoutRef<'section'>;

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

const ProfilesScreen = forwardRef<ProfilesScreenRef, ProfilesScreenProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // hooks
  const router = useRouter();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const workspaceQuery = useWorkspace();
  const configurationQuery = useConfiguration();
  const profileMutation = useBridgeMutation(
    ({ action, ...input }: ProfileChange) => bridgeApi.workspaceAction(action, input),
    bridgeInvalidations.workspace,
  );
  const activationMutation = useBridgeMutation(
    (input: ConfigurationActivation) => bridgeApi.activateConfiguration(input),
    bridgeInvalidations.configuration,
  );
  const previewMutation = useMutation({ mutationFn: bridgeApi.previewConfiguration });
  const exportMutation = useMutation({ mutationFn: () => bridgeApi.exportWorkspace() });
  const [dialog, setDialog] = useState<ScreenDialog | null>(null);
  const nameForm = useForm<{ name: string }>({ defaultValues: { name: '' } });
  const [file, setFile] = useState<File | null>(null);
  const [fieldError, setFieldError] = useState('');
  const [status, setStatus] = useState('');
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);

  // render vars
  const workspace = workspaceQuery.data?.configured ? workspaceQuery.data : undefined;
  const configuration = configurationQuery.data;
  const active = configuration?.records.find((record) => record.id === configuration.active);
  const previous = configuration?.records.filter((record) => record.id !== configuration.active) ?? [];
  const preview = previewMutation.data;
  const editor = dialog?.kind === 'create' || dialog?.kind === 'rename' ? dialog : null;
  const renamedProfile = editor?.kind === 'rename' ? editor.profile : null;
  const editingAllowed = workspace?.phase === 'ready' && !workspace.sourceChanged;
  const busy = profileMutation.isPending || activationMutation.isPending || previewMutation.isPending || exportMutation.isPending;
  const operationError = profileMutation.error ?? activationMutation.error ?? previewMutation.error ?? exportMutation.error;
  const queryError = workspaceQuery.error ?? configurationQuery.error;
  const importIdleLabel = preview ? copy.activate : copy.review;
  const importBusyLabel = preview ? copy.activating : copy.reviewing;

  // handlers
  function clearFeedback() {
    setStatus('');
    setFieldError('');
    profileMutation.reset();
    activationMutation.reset();
    previewMutation.reset();
    exportMutation.reset();
  }

  function openDialog(next: ScreenDialog) {
    clearFeedback();
    setDeleteConfirmed(false);
    nameForm.reset({ name: next.kind === 'rename' ? next.profile.name : '' });
    setFile(null);
    setDialog(next);
  }

  function closeDialog() {
    setDialog(null);
  }

  function saveProfile(input: ProfileChange) {
    setStatus('');
    profileMutation.mutate(input, {
      onSuccess: () => {
        closeDialog();
        setStatus(copy.saved);
      },
    });
  }

  const submitProfileName = nameForm.handleSubmit(({ name }) => {
    if (!editor || busy) return;
    const revision = editor.revision;
    saveProfile(editor.kind === 'create'
      ? { action: 'create', revision, name: name.trim() }
      : { action: 'rename', revision, id: editor.profile.id, name: name.trim() });
  });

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
        router.replace('/profiles', { scroll: false });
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
    const configurationName = nameForm.getValues('name').trim();
    activateConfiguration({
      token: preview.token,
      name: configurationName,
      revision: preview.revision,
      workspaceRevision: preview.workspaceRevision,
      confirm: true,
    });
  }

  function restorePageFocus() {
    window.requestAnimationFrame(() => {
      if (document.activeElement === document.body) titleRef.current?.focus();
    });
  }

  // jsx
  return (
    <Section ref={ref} aria-labelledby="profiles-title" className={cn(styles.root(), className)} innerClassName={cn(styles.inner())} {...rest}>
      <header className={cn(styles.header())}>
        <div className={cn(styles.heading())}>
          <h1 ref={titleRef} id="profiles-title" tabIndex={-1} className={cn(styles.pageTitle())}>{copy.title}</h1>
          <p className={cn(styles.summary())}>{copy.introduction}</p>
        </div>
        {workspace && (
          <div className={cn(styles.actionGroup())}>
            <Button variant="secondary" disabled={busy} onClick={() => openDialog({ kind: 'import' })}><Upload aria-hidden="true" />{copy.import}</Button>
            <Button variant="secondary" disabled={busy} onClick={() => openDialog({ kind: 'export' })}><Download aria-hidden="true" />{copy.export}</Button>
            <Button disabled={busy || !editingAllowed} onClick={() => openDialog({ kind: 'create', revision: workspace.revision })}><Plus aria-hidden="true" />{copy.newProfile}</Button>
          </div>
        )}
      </header>

      <p role="status" className={cn(styles.status())}>{status}</p>
      {!dialog && operationError && <p role="alert" className={cn(styles.error())}>{message(operationError)}</p>}
      {queryError && (
        <Panel className={cn(styles.panel())}>
          <p role="alert" className={cn(styles.error())}>{copy.failed} {message(queryError)}</p>
          <div className={cn(styles.actionGroup())}>
            <Button variant="secondary" onClick={() => {
              void workspaceQuery.refetch();
              void configurationQuery.refetch();
            }}>{copy.retry}</Button>
          </div>
        </Panel>
      )}
      {workspaceQuery.isPending && <p role="status" className={cn(styles.summary())}>{copy.loading}</p>}
      {workspaceQuery.data?.configured === false && (
        <Panel className={cn(styles.panel())}>
          <h2 className={cn(styles.sectionTitle())}>{copy.emptyTitle}</h2>
          <p className={cn(styles.summary())}>{copy.emptyHelp}</p>
          <div className={cn(styles.actionGroup())}>
            <Button disabled={busy} onClick={() => openDialog({ kind: 'import' })}>{copy.import}</Button>
          </div>
        </Panel>
      )}

      {workspace && (
        <>
          <Panel className={cn(styles.active(), styles.row())}>
            <div className={cn(styles.identity())}>
              <div className={cn(styles.iconTile())}><Layers2 aria-hidden="true" className={cn(styles.icon())} /></div>
              <div className={cn(styles.identityText())}>
                <span className={cn(styles.summary())}>{copy.active}</span>
                <strong className={cn(styles.profileName())}>{active?.label || copy.unnamedConfiguration}</strong>
              </div>
            </div>
            {workspace.dirty && <Badge variant="warning">{copy.dirty}</Badge>}
          </Panel>

          <section aria-labelledby="profile-library" className={cn(styles.library())}>
            <h2 id="profile-library" className={cn(styles.sectionTitle())}>{copy.library}</h2>
            {!editingAllowed && <p className={cn(styles.summary())}>{copy.locked}</p>}
            {!workspace.project.profiles.length && <p className={cn(styles.summary())}>{copy.emptyProfiles}</p>}
            <ul className={cn(styles.grid())}>
              {workspace.project.profiles.map((profile) => {
                const profileName = profile.name || copy.unnamedProfile;
                const layout = workspace.layout.find((item) => item.profileId === profile.id);
                return (
                  <li key={profile.id}>
                    <Panel className={cn(styles.previewCard())}>
                      <div className={cn(styles.row())}>
                        <div className={cn(styles.profileHeading())}>
                          <div aria-hidden="true" className={cn(styles.profileImage())}>
                            {profile.hasIcon
                              ? <SavedImage key={workspace.revision} src={`/api/workspace/preview?kind=profile&id=${profile.id}&revision=${workspace.revision}`} alt="" size={32} />
                              : <Grid2X2 className={cn(styles.icon())} />}
                          </div>
                          <h3 className={cn(styles.profileName())}>{profileName}</h3>
                        </div>
                        {profile.preferred && <Badge variant="success">{copy.default}</Badge>}
                      </div>
                      <Link className={cn(styles.previewLink())} href={{ pathname: '/', query: { profile: profile.id } }} aria-label={copy.editProfile(profileName)}>
                        <div aria-hidden="true" className={cn(styles.slots())}>
                          {profile.widgets.map((widget) => {
                            const definition = workspace.widgetCatalog.find((item) => item.type === widget.nativeType);
                            const Icon = widget.nativeType === 'TIME' ? Clock3 : widget.nativeType === 'TIMER' ? Timer : AppWindow;
                            return (
                              <div key={widget.id} className={cn(styles.slot({ used: true, wide: definition?.slots === 2 }))}>
                                <div className={cn(styles.slotVisual())}>
                                  {['beszelTelemetry', 'host', 'plugin'].includes(widget.kind)
                                    ? <SavedImage key={workspace.revision} src={`/api/workspace/preview?kind=widget&id=${widget.id}&revision=${workspace.revision}`} alt="" size={24} />
                                    : <Icon className={cn(styles.icon())} />}
                                </div>
                                <span className={cn(styles.slotText())}>{widget.name || definition?.name || widget.nativeType}</span>
                              </div>
                            );
                          })}
                          {layout && !layout.unknownSize && Array.from({ length: Math.max(0, layout.capacity - layout.usedSlots) }, (_, slot) => (
                            <span key={slot} className={cn(styles.slot({ used: false }))}><Plus className={cn(styles.icon())} /></span>
                          ))}
                        </div>
                        <div className={cn(styles.previewCaption())}>
                          <span>{layout && !layout.unknownSize ? copy.slotCount(layout.usedSlots, layout.capacity) : copy.unknownSlots}</span>
                          <span className={cn(styles.previewAction())}>{copy.edit}<ArrowUpRight className={cn(styles.icon())} aria-hidden="true" /></span>
                        </div>
                      </Link>
                      <div className={cn(styles.actionGroup())}>
                        <Button
                          variant="ghost"
                          disabled={busy || !editingAllowed}
                          aria-label={copy.renameProfile(profileName)}
                          onClick={() => openDialog({ kind: 'rename', revision: workspace.revision, profile })}
                        ><Pencil aria-hidden="true" />{copy.rename}</Button>
                        <Button
                          variant="ghost"
                          disabled={busy || !editingAllowed || !workspace.profileDeletion.find((item) => item.id === profile.id)?.allowed}
                          title={workspace.profileDeletion.find((item) => item.id === profile.id)?.reason || undefined}
                          aria-label={profileOptionsCopy.removeTitle(profileName)}
                          onClick={() => openDialog({ kind: 'delete', revision: workspace.revision, profile })}
                        ><Trash2 aria-hidden="true" />{profileOptionsCopy.remove}</Button>
                        {!profile.preferred && (
                          <Button
                            variant="ghost"
                            disabled={busy || !editingAllowed}
                            aria-label={copy.setDefault(profileName)}
                            onClick={() => saveProfile({ action: 'default', revision: workspace.revision, id: profile.id })}
                          >{copy.makeDefault}</Button>
                        )}
                      </div>
                      <ProfileOptions key={`${profile.id}:${workspace.revision}`} view={workspace} profile={profile} />
                    </Panel>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      {configuration && previous.length > 0 && (
        <section aria-labelledby="configuration-history" className={cn(styles.library())}>
          <h2 id="configuration-history" className={cn(styles.sectionTitle())}>{copy.history}</h2>
          <ul className={cn(styles.list())}>
            {previous.map((record) => (
              <li key={record.id}>
                <Panel className={cn(styles.active(), styles.row())}>
                  <div className={cn(styles.identity())}>
                    <Clock3 aria-hidden="true" className={cn(styles.icon())} />
                    <span className={cn(styles.profileName())}>{record.label}</span>
                  </div>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    aria-label={copy.returnTo(record.label)}
                    onClick={() => openDialog({ kind: 'history', record, revision: configuration.revision, workspaceRevision: configuration.workspaceRevision })}
                  >{copy.historyAction}</Button>
                </Panel>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        {dialog && (
          <DialogContent onCloseAutoFocus={restorePageFocus}>
            <DialogHeader>
              <DialogTitle>
                {editor && (renamedProfile ? copy.renameProfile(renamedProfile.name || copy.unnamedProfile) : copy.newProfile)}
                {dialog.kind === 'delete' && profileOptionsCopy.removeTitle(dialog.profile.name || copy.unnamedProfile)}
                {dialog.kind === 'export' && copy.export}
                {dialog.kind === 'import' && copy.import}
                {dialog.kind === 'history' && copy.returnTo(dialog.record.label)}
              </DialogTitle>
              <DialogDescription>
                {editor && (renamedProfile ? copy.renameHelp : copy.newHelp)}
                {dialog.kind === 'delete' && profileOptionsCopy.removeHelp}
                {dialog.kind === 'export' && copy.exportHelp}
                {dialog.kind === 'import' && copy.importHelp}
                {dialog.kind === 'history' && copy.changeConfiguration}
              </DialogDescription>
            </DialogHeader>
            {operationError && <p role="alert" className={cn(styles.error())}>{message(operationError)}</p>}
            {editor && (
              <form className={cn(styles.stacked())} onSubmit={submitProfileName} noValidate>
                <Field label={copy.profileName} error={nameForm.formState.errors.name?.message}>
                  {(control) => (
                    <Input {...control} className={cn(styles.control())} maxLength={nameLimit} required disabled={busy} {...nameForm.register('name', { validate: (value) => Boolean(value.trim()) || copy.nameRequired, maxLength: nameLimit })} />
                  )}
                </Field>
                <DialogFooter>
                  <DialogClose asChild><Button variant="secondary">{copy.cancel}</Button></DialogClose>
                  <Button type="submit" disabled={busy}>{busy ? copy.saving : renamedProfile ? copy.saveName : copy.create}</Button>
                </DialogFooter>
              </form>
            )}
            {dialog.kind === 'delete' && (
              <>
                <label className={cn(styles.confirmation())}>
                  <Checkbox checked={deleteConfirmed} disabled={busy} onCheckedChange={(checked) => setDeleteConfirmed(checked === true)} />
                  {profileOptionsCopy.removeConfirm}
                </label>
                <DialogFooter>
                  <DialogClose asChild><Button variant="secondary" disabled={busy}>{copy.cancel}</Button></DialogClose>
                  <Button variant="destructive" disabled={busy || !editingAllowed || !deleteConfirmed || !workspace?.profileDeletion.find((item) => item.id === dialog.profile.id)?.allowed} onClick={() => saveProfile({ action: 'delete-profile', revision: dialog.revision, id: dialog.profile.id })}>
                    {busy ? copy.saving : profileOptionsCopy.remove}
                  </Button>
                </DialogFooter>
              </>
            )}
            {dialog.kind === 'export' && (
              <>
                {workspace?.dirty && <p className={cn(styles.summary())}>{copy.exportDirty}</p>}
                <DialogFooter>
                  <DialogClose asChild><Button variant="secondary">{copy.cancel}</Button></DialogClose>
                  <Button disabled={busy} onClick={beginExport}>{busy ? copy.downloading : copy.download}</Button>
                </DialogFooter>
              </>
            )}
            {dialog.kind === 'import' && (
              <form className={cn(styles.stacked())} onSubmit={submitImport} noValidate>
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
                      <h3 className={cn(styles.reviewTitle())}>{copy.importReview}</h3>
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
    </Section>
  );
});
ProfilesScreen.displayName = 'ProfilesScreen';

export { ProfilesScreen };
export type { ProfilesScreenProps, ProfilesScreenRef };
