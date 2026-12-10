'use client';

import { Layers3 } from 'lucide-react';
import { useId } from 'react';
import type { ConfiguredWorkspace, Profile, ProfileSync } from '@ultra-craft/api';
import { Badge, cn, cva } from '@ultra-craft/ui';
import { profilesCopy as copy } from '@/constants/profiles';
import { SavedImage } from './device-preview';

const styles = {
  card: cva('focus-ring grid h-full min-h-24 w-full content-start gap-3 rounded-xl border p-3 text-left motion-safe:transition-colors disabled:opacity-50 sm:p-4', {
    variants: { selected: { true: 'border-primary bg-raised', false: 'border-border bg-surface hover:border-control hover:bg-raised' } },
  }),
  head: cva('flex min-w-0 items-center gap-2.5'),
  icon: cva('grid size-9 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-background text-muted-foreground'),
  glyph: cva('size-4 shrink-0'),
  name: cva('block min-w-0 wrap-break-word text-sm font-semibold'),
  details: cva('grid min-w-0 gap-1'),
  meta: cva('text-xs leading-relaxed text-muted-foreground'),
  badges: cva('flex flex-wrap gap-1.5'),
};

type ProfileCardProps = {
  profile: Profile;
  view: ConfiguredWorkspace;
  observed?: ProfileSync;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
};

export function ProfileCard({ profile, view, observed, selected, disabled, onSelect }: ProfileCardProps) {
  const cardId = useId();
  const name = profile.name || copy.unnamedProfile;
  const deviceId = `profile_${profile.id}`;
  const onDevice = observed?.profiles.find((item) => item.id === deviceId);
  const isActive = observed?.activeProfileId === deviceId;
  const deviceName = onDevice?.name !== profile.name ? onDevice?.name : undefined;
  const moduleIds = view.profileModules?.find((item) => item.profileId === profile.id)?.moduleIds;
  const moduleCount = view.profileModules ? moduleIds?.length ?? 0 : view.modules.modules.length;
  const icon = <Layers3 className={cn(styles.glyph())} aria-hidden="true" />;
  const saved = view.appliedProject.profiles.find((item) => item.id === profile.id);
  const edits = view.profileChanges?.find((item) => item.profileId === profile.id);
  const hasChanges = !saved || saved.name !== profile.name || saved.showName !== profile.showName || saved.hasIcon !== profile.hasIcon || saved.preferred !== profile.preferred
    || (edits ? edits.widgetsChanged || edits.modulesChanged || edits.bindingsChanged : JSON.stringify(saved.widgets) !== JSON.stringify(profile.widgets));
  const hasBadges = Boolean(profile.preferred || observed || hasChanges);
  const description = [`${cardId}-counts`, hasBadges ? `${cardId}-badges` : '', deviceName !== undefined ? `${cardId}-device` : ''].filter(Boolean).join(' ');

  return <button type="button" className={cn(styles.card({ selected }))} aria-label={copy.editProfile(name)} aria-describedby={description} aria-pressed={selected} disabled={disabled} onClick={onSelect}>
    <span className={cn(styles.head())}>
      <span className={cn(styles.icon())} aria-hidden="true">
        {profile.hasIcon ? <SavedImage src={`/api/workspace/preview?kind=profile&id=${profile.id}&revision=${view.revision}`} size={36} alt="" fallback={icon} /> : icon}
      </span>
      <span className={cn(styles.details())}>
        <span className={cn(styles.name())}>{name}</span>
        <span id={`${cardId}-counts`} className={cn(styles.meta())}>{copy.profileCounts(profile.widgets.length, moduleCount)}</span>
      </span>
    </span>
    {hasBadges && <span id={`${cardId}-badges`} className={cn(styles.badges())}>
      {profile.preferred && <Badge variant="secondary">{copy.default}</Badge>}
      {isActive && <Badge variant="success">{copy.activeOnDevice}</Badge>}
      {observed && !isActive && <Badge variant={onDevice ? 'outline' : 'secondary'}>{onDevice ? copy.onDevice : copy.localOnly}</Badge>}
      {hasChanges && <Badge variant="warning">{copy.profileDraft}</Badge>}
    </span>}
    {deviceName !== undefined && <span id={`${cardId}-device`} className={cn(styles.meta())}>{copy.deviceName(deviceName)}</span>}
  </button>;
}
