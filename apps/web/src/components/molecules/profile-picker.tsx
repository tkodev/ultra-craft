'use client';

import { useId, type ReactNode, type Ref } from 'react';
import { Layers3 } from 'lucide-react';
import type { ConfiguredWorkspace, Profile, ProfileSync } from '@ultra-craft/api';
import { Badge, cn, cva } from '@ultra-craft/ui';
import { profilesCopy as copy } from '@/constants/profiles';
import { SavedImage } from './device-preview';
import { AddTile, SelectionTile, TilePicker } from './tile-picker';

const styles = {
  icon: cva('grid aspect-square h-full place-items-center overflow-hidden rounded-md border border-border bg-background text-muted-foreground'),
  glyph: cva('size-4 max-h-full max-w-full'),
  meta: cva('wrap-anywhere text-xs leading-relaxed text-muted-foreground'),
  tile: cva('gap-0.5 py-1 [&>span]:leading-3.5'),
  preview: cva('min-h-4 shrink'),
  status: cva('flex w-full shrink-0 flex-wrap justify-center gap-x-1 gap-y-0.5'),
  deviceName: cva('w-full shrink-0 truncate text-xs text-muted-foreground'),
};

type ProfilePickerProps = {
  view: ConfiguredWorkspace;
  selected?: Profile;
  observed?: ProfileSync;
  disabled: boolean;
  canCreate: boolean;
  actions?: ReactNode;
  pickerRef?: Ref<HTMLElement>;
  onSelect: (id: number) => void;
  onCreate: (trigger: HTMLButtonElement) => void;
};

type ProfileTileProps = Pick<ProfilePickerProps, 'view' | 'observed' | 'disabled'> & {
  profile: Profile;
  selected: boolean;
  onSelect: () => void;
};

function ProfileTile({ profile, view, observed, disabled, selected, onSelect }: ProfileTileProps) {
  const id = useId();
  const name = profile.name || copy.unnamedProfile;
  const deviceId = `profile_${profile.id}`;
  const onDevice = observed?.profiles.find((item) => item.id === deviceId);
  const active = observed?.activeProfileId === deviceId;
  const deviceName = onDevice?.name !== profile.name ? onDevice?.name : undefined;
  const moduleIds = view.profileModules?.find((item) => item.profileId === profile.id)?.moduleIds;
  const moduleCount = view.profileModules ? moduleIds?.length ?? 0 : view.modules.modules.length;
  const saved = view.appliedProject.profiles.find((item) => item.id === profile.id);
  const edits = view.profileChanges?.find((item) => item.profileId === profile.id);
  const dirty = !saved || saved.name !== profile.name || saved.hasIcon !== profile.hasIcon || saved.preferred !== profile.preferred
    || (edits ? edits.widgetsChanged || edits.modulesChanged || edits.bindingsChanged : JSON.stringify(saved.widgets) !== JSON.stringify(profile.widgets));
  const hasStatus = Boolean(profile.preferred || observed || dirty);
  const deviceStatus = active ? copy.activeOnDevice : onDevice ? copy.onDevice : copy.localOnly;
  const counts = copy.profileCounts(profile.widgets.length, moduleCount);
  const deviceLabel = deviceName !== undefined ? copy.deviceName(deviceName) : undefined;
  const description = [`${id}-counts`, hasStatus && `${id}-status`, deviceLabel && `${id}-device`].filter(Boolean).join(' ');
  const glyph = <Layers3 className={cn(styles.glyph())} aria-hidden="true" />;

  return <SelectionTile className={cn(styles.tile())} label={name} title={name} selected={selected} aria-label={copy.editProfile(name)}
    aria-describedby={description} aria-pressed={selected} disabled={disabled} onClick={onSelect}
    previewClassName={cn(styles.preview())}
    preview={<span className={cn(styles.icon())}>
      {profile.hasIcon ? <SavedImage src={`/api/workspace/preview?kind=profile&id=${profile.id}&revision=${view.revision}`} size={36} alt="" fallback={glyph} /> : glyph}
    </span>}
    detail={<span id={`${id}-counts`} title={counts}>{counts}</span>}
  >
    {hasStatus && <span id={`${id}-status`} className={cn(styles.status())}>
      {profile.preferred && <Badge size="compact" variant="secondary" title={copy.default}>{copy.default}</Badge>}
      {observed && <Badge size="compact" variant={active ? 'success' : onDevice ? 'outline' : 'secondary'} title={deviceStatus}>{deviceStatus}</Badge>}
      {dirty && <Badge size="compact" variant="warning" title={copy.profileDraft}>{copy.profileDraft}</Badge>}
    </span>}
    {deviceLabel && <span id={`${id}-device`} title={deviceLabel} className={cn(styles.deviceName())}>{deviceLabel}</span>}
  </SelectionTile>;
}

export function ProfilePicker({ view, selected, observed, disabled, canCreate, actions, pickerRef, onSelect, onCreate }: ProfilePickerProps) {
  const profiles = view.project.profiles;
  return <TilePicker ref={pickerRef} fluid headingAs="h3" headingId="profile-picker-title" label={copy.title} actions={actions} navigationLabel={copy.selectProfile}
    footer={profiles.length === 0 && <p className={cn(styles.meta())}>{copy.emptyProfiles}</p>}
  >
    {profiles.map((profile) => <ProfileTile key={profile.id} view={view} profile={profile} observed={observed}
      selected={profile.id === selected?.id} disabled={disabled} onSelect={() => onSelect(profile.id)} />)}
    <AddTile disabled={!canCreate} onClick={(event) => onCreate(event.currentTarget)}>{copy.newProfile}</AddTile>
  </TilePicker>;
}
