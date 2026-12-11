'use client';

import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import {
  bridgeApi,
  type Profile,
  type ProfileSync,
} from '@ultra-craft/api';
import {
  bridgeInvalidations,
  bridgeQueries,
  useBridgeMutation,
  useWorkspace,
} from '@ultra-craft/query';
import {
  Heading,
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
  Card, CardContent, CardHeader,
  Section,
  cn,
  cva,
} from '@ultra-craft/ui';
import Link from 'next/link';
import { forwardRef, useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Monitor, Pencil, Settings2, Star, Trash2 } from 'lucide-react';
import { ProfilePicker } from '@/components/molecules/profile-picker';
import { InspectorRow } from '@/components/molecules/responsive-inspector';
import { ProfileOptions, type ProfilePresentation } from './profile-options';
import { ConfigureScreen } from './configure-screen';
import { ReviewDialog } from './review-dialog';
import { getSelectedProfile, useSelection } from '@/hooks/use-selection';
import { useInspectorSpace } from '@/hooks/use-inspector-space';
import { reviewCopy } from '@/constants/review';
import { profilesCopy as copy } from '../../constants/profiles';
import { profileOptionsCopy } from '@/constants/profile-options';

const styles = {
  root: cva('min-w-0'),
  inner: cva('grid gap-5'),
  summary: cva('text-sm text-muted-foreground'),
  actionGroup: cva('flex flex-wrap items-center gap-2'),
  identity: cva('flex min-w-0 items-center gap-3'),
  icon: cva('size-4 shrink-0'),
  cardContent: cva('grid gap-3'),
  library: cva('grid gap-4'),
  profileName: cva('min-w-0 wrap-break-word font-medium'),
  devicePanel: cva('grid gap-2'),
  deviceList: cva('grid gap-2 sm:grid-cols-2 lg:grid-cols-3'),
  deviceItem: cva('flex min-w-0 items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm'),
  status: cva('text-sm text-success empty:sr-only'),
  error: cva('text-sm text-destructive'),
  stacked: cva('grid items-start gap-4'),
  control: cva('w-full'),
  confirmation: cva('flex min-h-11 items-center gap-3 text-sm'),
};

const nameLimit = 100;
const deviceTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: 'numeric' });

type ProfileChange =
  | { action: 'create'; name: string; revision: string }
  | { action: 'rename'; id: number; name: string; revision: string }
  | { action: 'default' | 'delete-profile'; id: number; revision: string };

type ProfileEditor =
  | { kind: 'create'; revision: string }
  | { kind: 'rename'; revision: string; profile: Profile };

type ScreenDialog = ProfileEditor | { kind: 'delete'; revision: string; profile: Profile };

type ProfilesScreenRef = HTMLElement;
type ProfilesScreenProps = ComponentPropsWithoutRef<'section'>;

function message(error: unknown) {
  return error instanceof Error ? error.message : copy.operationFailed;
}

const ProfilesScreen = forwardRef<ProfilesScreenRef, ProfilesScreenProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // hooks
  const { params, select, pending: selectionPending } = useSelection();
  const [reviewMode, setReviewMode] = useState<'library' | null>(null);
  const [libraryObservation, setLibraryObservation] = useState<ProfileSync>();
  const [showObservation, setShowObservation] = useState(false);
  const [syncIntent, setSyncIntent] = useState<'from' | 'to' | null>(null);
  const syncQuery = useQuery(bridgeQueries.profileSync());
  const syncTrigger = useRef<HTMLButtonElement>(null);
  const optionsTrigger = useRef<HTMLButtonElement>(null);
  const optionsHeading = useRef<HTMLHeadingElement>(null);
  const restoreOptionsFocus = useRef(false);
  const hasInspectorSpace = useInspectorSpace();
  const [optionsProfileId, setOptionsProfileId] = useState<number | null>(null);
  const [optionsVersion, setOptionsVersion] = useState(0);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const pickerRef = useRef<HTMLElement>(null);
  const dialogTrigger = useRef<HTMLButtonElement | null>(null);
  const focusProfileId = useRef<number | null>(null);
  const workspaceQuery = useWorkspace();
  const profileMutation = useBridgeMutation(
    ({ action, ...input }: ProfileChange) => bridgeApi.workspaceAction(action, input),
    bridgeInvalidations.workspace,
  );
  const presentationMutation = useBridgeMutation(({ id, revision, iconPng, clearIcon }: ProfilePresentation & { id: number }) =>
    bridgeApi.workspaceAction('profile-presentation', {
      id, revision, ...(iconPng ? { iconPng } : {}), ...(clearIcon ? { clearIcon: true } : {}),
    }), bridgeInvalidations.workspace);
  const restoreMutation = useBridgeMutation(
    (revision: string) => bridgeApi.workspaceAction('restore', { revision, authorityConfirmed: true }),
    bridgeInvalidations.workspace,
  );
  const [dialog, setDialog] = useState<ScreenDialog | null>(null);
  const nameForm = useForm<{ name: string }>({ defaultValues: { name: '' } });
  const [status, setStatus] = useState('');
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);

  // render vars
  const workspace = workspaceQuery.data?.configured ? workspaceQuery.data : undefined;
  const profiles = workspace?.project.profiles ?? [];
  const observed = showObservation ? syncQuery.data : undefined;
  const observationTime = observed ? Date.parse(observed.checkedAt) : NaN;
  const deviceOnly = observed?.profiles.filter((item) => !profiles.some((profile) => item.id === `profile_${profile.id}`)) ?? [];
  const selected = getSelectedProfile(profiles, params.get('profile'));
  const selectedId = selected?.id;
  const optionsOpen = hasInspectorSpace || optionsProfileId === selectedId;
  const removal = workspace?.profileDeletion.find((item) => item.id === selected?.id);
  const editor = dialog?.kind === 'create' || dialog?.kind === 'rename' ? dialog : null;
  const renamedProfile = editor?.kind === 'rename' ? editor.profile : null;
  const editingAllowed = workspace?.phase === 'ready' && !workspace.sourceChanged;
  const busy = profileMutation.isPending || presentationMutation.isPending || restoreMutation.isPending || syncQuery.isFetching;
  const operationError = profileMutation.error ?? restoreMutation.error;
  const queryError = workspaceQuery.error;

  useEffect(() => {
    if (selectionPending || focusProfileId.current !== selectedId) return;
    focusProfileId.current = null;
    pickerRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
  }, [selectedId, selectionPending]);

  useEffect(() => {
    if (busy || !restoreOptionsFocus.current) return;
    restoreOptionsFocus.current = false;
    (hasInspectorSpace ? optionsHeading.current : optionsTrigger.current)?.focus();
  }, [busy, hasInspectorSpace, optionsVersion]);

  // handlers
  function selectProfile(profileId: number) {
    if (selected?.id === profileId) return;
    focusProfileId.current = profileId;
    setOptionsProfileId(null);
    select({ profile: String(profileId), module: null, widget: null, panel: null });
  }

  function resetOptions() {
    restoreOptionsFocus.current = true;
    presentationMutation.reset();
    setOptionsProfileId(null);
    setOptionsVersion((version) => version + 1);
  }

  function saveOptions(id: number, values: ProfilePresentation) {
    presentationMutation.mutate({ id, ...values }, { onSuccess: () => {
      setStatus(profileOptionsCopy.saved);
      resetOptions();
    } });
  }

  async function syncProfiles(intent: 'from' | 'to') {
    setSyncIntent(intent);
    if (intent === 'to') {
      setReviewMode('library');
      setLibraryObservation(undefined);
    }
    const response = await syncQuery.refetch();
    if (response.isSuccess) {
      setShowObservation(true);
      if (intent === 'to') setLibraryObservation(response.data);
      if (response.data.revision !== workspace?.revision) void workspaceQuery.refetch();
    }
  }

  function openDialog(next: ScreenDialog, trigger: HTMLButtonElement) {
    dialogTrigger.current = trigger;
    setStatus('');
    profileMutation.reset();
    restoreMutation.reset();
    setDeleteConfirmed(false);
    nameForm.reset({ name: next.kind === 'rename' ? next.profile.name : '' });
    setDialog(next);
  }

  function closeDialog() {
    setDialog(null);
  }

  function saveProfile(input: ProfileChange) {
    setStatus('');
    profileMutation.mutate(input, {
      onSuccess: (result) => {
        if (input.action === 'create' && result.configured) {
          const created = result.project.profiles.find((profile) => !profiles.some((previous) => previous.id === profile.id));
          if (created) selectProfile(created.id);
        }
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

  function restorePageFocus(event: Event) {
    event.preventDefault();
    const trigger = dialogTrigger.current;
    dialogTrigger.current = null;
    window.requestAnimationFrame(() => {
      if (trigger?.isConnected && !trigger.disabled) trigger.focus();
      else (hasInspectorSpace ? optionsHeading.current : optionsTrigger.current)?.focus();
      if (document.activeElement === document.body) titleRef.current?.focus();
    });
  }

  // jsx
  return (
    <Section ref={ref} aria-labelledby="profiles-title" className={cn(styles.root(), className)} innerClassName={cn(styles.inner())} {...rest}>
      <Heading as="h1" variant="page" ref={titleRef} id="profiles-title" tabIndex={-1} description={copy.introduction}>{copy.title}</Heading>

      <p role="status" className={cn(styles.status())}>{status}</p>
      {!dialog && operationError && <p role="alert" className={cn(styles.error())}>{message(operationError)}</p>}
      {queryError && (
        <Card>
          <CardContent className={cn(styles.cardContent())}>
            <p role="alert" className={cn(styles.error())}>{copy.failed} {message(queryError)}</p>
            <div className={cn(styles.actionGroup())}>
              <Button variant="secondary" onClick={() => {
                void workspaceQuery.refetch();
              }}>{copy.retry}</Button>
            </div>
          </CardContent>
        </Card>
      )}
      {workspaceQuery.isPending && <p role="status" className={cn(styles.summary())}>{copy.loading}</p>}
      {workspaceQuery.data?.configured === false && (
        <Card>
          <CardHeader as="h2">{copy.emptyTitle}</CardHeader>
          <CardContent className={cn(styles.cardContent())}>
            <p className={cn(styles.summary())}>{copy.emptyHelp}</p>
            <div className={cn(styles.actionGroup())}>
              <Button asChild><Link href="/settings#workspace-configuration">{copy.openConfigurationSettings}</Link></Button>
            </div>
          </CardContent>
        </Card>
      )}

      {workspace && <>
        {workspace.phase === 'recovery-required' && <Card>
          <CardContent className={cn(styles.cardContent())}>
            <p role="alert" className={cn(styles.error())}>{workspace.lastResult ?? reviewCopy.recovery}</p>
            <div><Button variant="outline" disabled={busy || workspace.sourceChanged} onClick={() => {
              setStatus('');
              profileMutation.reset();
              restoreMutation.mutate(workspace.revision, { onSettled: () => setShowObservation(false), onSuccess: (result) => { if (result.configured) setStatus(result.lastResult ?? ''); } });
            }}>{restoreMutation.isPending ? reviewCopy.busy : reviewCopy.restore}</Button></div>
          </CardContent>
        </Card>}
        <section aria-labelledby="profile-library-title" className={cn(styles.library())}>
          <Heading id="profile-library-title" badge={workspace.dirty && <Badge variant="warning">{copy.dirty}</Badge>} actions={<>
            <Button variant="ghost" disabled={busy} onClick={() => { void syncProfiles('from'); }}><ArrowDownToLine aria-hidden="true" />{syncIntent === 'from' && syncQuery.isFetching ? copy.checkingDevice : copy.syncFrom}</Button>
            <Button ref={syncTrigger} disabled={busy || !selected || !editingAllowed} onClick={() => { void syncProfiles('to'); }}><ArrowUpFromLine aria-hidden="true" />{copy.syncTo}</Button>
          </>}>{copy.libraryTitle}</Heading>
          {syncIntent === 'from' && syncQuery.error && <p role="alert" className={cn(styles.error())}>{message(syncQuery.error)}</p>}
          {observed && <p role="status" className={cn(styles.summary())}>
            {Number.isFinite(observationTime) && copy.checked(deviceTime.format(observationTime))}
            {observed.activeProfileId === null && <> {copy.activeUnknown}</>}
          </p>}
          <InspectorRow options={selected && <ProfileOptions key={`${selected.id}-${optionsVersion}`} view={workspace} profile={selected} disabled={busy}
            desktop={hasInspectorSpace} open={optionsOpen} headingRef={optionsHeading}
            actions={<>
              {!selected.preferred && <Button variant="ghost" size="icon" disabled={busy || !editingAllowed}
                aria-label={copy.setDefault(selected.name)} title={copy.makeDefault}
                onClick={() => saveProfile({ action: 'default', revision: workspace.revision, id: selected.id })}><Star aria-hidden="true" /></Button>}
              <Button variant="ghost" size="icon" disabled={busy || !editingAllowed}
                aria-label={copy.renameProfile(selected.name)} title={copy.rename}
                onClick={(event) => openDialog({ kind: 'rename', revision: workspace.revision, profile: selected }, event.currentTarget)}><Pencil aria-hidden="true" /></Button>
              <Button variant="ghost" size="icon" disabled={busy || !editingAllowed || !removal?.allowed}
                aria-label={profileOptionsCopy.removeTitle(selected.name)} title={removal?.reason ?? profileOptionsCopy.remove}
                onClick={(event) => openDialog({ kind: 'delete', revision: workspace.revision, profile: selected }, event.currentTarget)}><Trash2 aria-hidden="true" /></Button>
            </>}
            saving={presentationMutation.isPending} saveError={presentationMutation.variables?.id === selected.id ? presentationMutation.error?.message : undefined}
            onSave={(values) => saveOptions(selected.id, values)} onDismiss={resetOptions} />}
          >
            <ProfilePicker pickerRef={pickerRef} view={workspace} selected={selected} observed={observed} disabled={busy || selectionPending}
              actions={!hasInspectorSpace && selected && <Button ref={optionsTrigger} variant="ghost" disabled={busy || !editingAllowed || optionsOpen}
                aria-haspopup="dialog" onClick={() => setOptionsProfileId(selected.id)}><Settings2 aria-hidden="true" />{profileOptionsCopy.title}</Button>}
              canCreate={!busy && editingAllowed} onSelect={selectProfile}
              onCreate={(trigger) => openDialog({ kind: 'create', revision: workspace.revision }, trigger)} />
          </InspectorRow>
          {deviceOnly.length > 0 && <Card asChild>
            <section aria-labelledby="device-only-profiles">
              <CardHeader as="h3" size="subsection" id="device-only-profiles">{copy.deviceOnly}</CardHeader>
              <CardContent className={cn(styles.devicePanel())}>
                <p className={cn(styles.summary())}>{copy.deviceOnlyHelp}</p>
                <ul className={cn(styles.deviceList())}>{deviceOnly.map((profile) => <li key={profile.id} className={cn(styles.deviceItem())}>
                  <span className={cn(styles.identity(), styles.profileName())}><Monitor className={cn(styles.icon())} aria-hidden="true" />{profile.name || copy.unnamedProfile}</span>
                  {profile.id === observed?.activeProfileId && <Badge variant="success">{copy.activeOnDevice}</Badge>}
                </li>)}</ul>
              </CardContent>
            </section>
          </Card>}
        </section>
        {selected && <ConfigureScreen key={selected.id} view={workspace} profile={selected} disabled={busy} />}
        {selected && reviewMode && <ReviewDialog view={workspace} selectedProfileId={selected.id} open onOpenChange={() => setReviewMode(null)}
          onFocusReturn={() => {
            const trigger = syncTrigger.current;
            if (trigger && !trigger.disabled) trigger.focus();
            else titleRef.current?.focus();
          }}
          onDeviceMutation={() => setShowObservation(false)}
          library={{ observation: libraryObservation, loading: syncQuery.isFetching, error: syncQuery.error, refresh: () => { void syncProfiles('to'); } }} />}
      </>}

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        {dialog && (
          <DialogContent onCloseAutoFocus={restorePageFocus}>
            <DialogHeader>
              <DialogTitle>
                {editor && (renamedProfile ? copy.renameProfile(renamedProfile.name || copy.unnamedProfile) : copy.newProfile)}
                {dialog.kind === 'delete' && profileOptionsCopy.removeTitle(dialog.profile.name || copy.unnamedProfile)}
              </DialogTitle>
              <DialogDescription>
                {editor && (renamedProfile ? copy.renameHelp : copy.newHelp)}
                {dialog.kind === 'delete' && profileOptionsCopy.removeHelp}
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
          </DialogContent>
        )}
      </Dialog>
    </Section>
  );
});
ProfilesScreen.displayName = 'ProfilesScreen';

export { ProfilesScreen };
export type { ProfilesScreenProps, ProfilesScreenRef };
