'use client';

import { forwardRef, useId, useState, type ComponentPropsWithoutRef } from 'react';
import Link from 'next/link';
import { Activity, ArrowUpRight, Check, ChevronDown, HardDrive, Laptop, Monitor, Moon, Sun } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bridgeApi, type StoreStatus } from '@ultra-craft/api';
import { bridgeInvalidations, bridgeQueries, useBridgeMutation, useWorkspace } from '@ultra-craft/query';
import { Heading, Badge, Button, Card, CardContent, CardHeader, Section, Switch, cn, cva } from '@ultra-craft/ui';
import { readRuntime } from '@/providers/access-gate';
import { ConfigurationManagement } from './configuration-management';
import { ConfirmOperation, readObject, readText } from './secondary-controls';
import { settingsCopy as copy } from '@/constants/settings';

const styles = {
  root: cva('grid gap-5'),
  cardContent: cva('grid content-start gap-3'),
  help: cva('text-sm text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  grid: cva('grid gap-3 md:grid-cols-2'),
  group: cva('grid gap-3'),
  identity: cva('flex min-w-0 items-center gap-2'),
  identityIcon: cva('grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-raised text-muted-foreground'),
  icon: cva('size-4 shrink-0'),
  actions: cva('flex flex-wrap items-center gap-2'),
  list: cva('grid gap-2 wrap-break-word text-sm'),
  permissions: cva('group/permissions rounded-md border border-border px-3'),
  summary: cva('focus-ring flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-sm font-medium [&::-webkit-details-marker]:hidden'),
  chevron: cva('size-4 shrink-0 text-muted-foreground transition-transform group-open/permissions:rotate-180'),
  permissionList: cva('grid divide-y divide-border border-t border-border'),
  switchRow: cva('flex min-h-10 items-center justify-between gap-3 py-1 text-sm'),
  form: cva('grid gap-3'),
  themeGroup: cva('grid grid-cols-3 gap-2'),
  themeOption: cva('grid h-auto min-w-0 justify-stretch gap-2 rounded-lg border bg-background p-2 text-left', {
    variants: { selected: { true: 'border-control bg-raised', false: 'border-border' } },
  }),
  themeLabel: cva('flex min-w-0 items-center gap-1.5 text-meta sm:text-sm'),
  themeIcon: cva('hidden sm:block'),
  themeCheck: cva('ml-auto size-4 text-success'),
  themeSample: cva('flex h-12 overflow-hidden rounded-md border border-border'),
  themeIllustration: cva('grid min-w-0 flex-1 grid-cols-[1fr_3fr] gap-1.5 bg-[Canvas] p-1.5', {
    variants: { scheme: { dark: 'scheme-dark', light: 'scheme-light' } },
  }),
  themeSidebar: cva('min-w-0 rounded-sm bg-[CanvasText] opacity-10'),
  themeLayout: cva('grid min-w-0 auto-rows-min gap-1'),
  themeLine: cva('h-1.5 rounded-sm bg-[CanvasText] opacity-25'),
  themeTiles: cva('grid grid-cols-2 gap-1'),
  themeTile: cva('h-4 min-w-0 rounded-sm bg-[CanvasText] opacity-10'),
};

type Theme = 'dark' | 'light' | 'system';

const themes = [
  { value: 'system', label: copy.system, icon: Monitor },
  { value: 'dark', label: copy.dark, icon: Moon },
  { value: 'light', label: copy.light, icon: Sun },
] as const;

const providers = [
  { id: 'truenas', label: copy.truenas, icon: HardDrive },
] as const;

function themeValue(value: unknown): Theme {
  return value === 'dark' || value === 'light' ? value : 'system';
}

async function readPreferences() {
  const response = await fetch('/api/preferences', { cache: 'no-store' });
  if (!response.ok) throw new Error(copy.couldNotReadAppearancePreferences);
  return readObject(await response.json());
}

type SettingsScreenProps = ComponentPropsWithoutRef<'section'>;
type SettingsScreenRef = HTMLElement;

const SettingsScreen = forwardRef<SettingsScreenRef, SettingsScreenProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // hooks
  const status = useQuery(bridgeQueries.storeStatus());
  const connection = useQuery(bridgeQueries.connections());
  const workspace = useWorkspace();
  const runtime = useQuery({ queryKey: ['runtime'], queryFn: readRuntime, retry: false });
  const macAvailable = runtime.data?.capabilities.macHostActions === true;

  // jsx
  return (
    <Section ref={ref} {...rest} className={cn(className)} innerClassName={cn(styles.root())}>
      <Heading as="h1" variant="page" description={copy.manageLocalRuntimesAndTelemetry}>{copy.applicationSettings}</Heading>
      <AppearanceSettings />
      <ConfigurationManagement />
      <section aria-labelledby="connection-settings" className={cn(styles.group())}>
        <Heading as="h2" variant="section" id="connection-settings">{copy.providerConnections}</Heading>
        {connection.error && <p role="alert" className={cn(styles.error())}>{connection.error.message}</p>}
        <div className={cn(styles.grid())}>
          {providers.map(({ id, label, icon: Icon }) => {
            const provider = connection.data?.[id];
            return (
              <Card key={id}>
                <CardHeader as="h3" size="item" titleClassName={cn(styles.identity())}
                  actions={provider && <Badge variant={provider.hasCredential ? 'success' : 'secondary'}>{provider.hasCredential ? copy.credentialSaved : copy.credentialsUnavailable}</Badge>}
                >
                  <span className={cn(styles.identityIcon())}><Icon className={cn(styles.icon())} aria-hidden="true" /></span>{label}
                </CardHeader>
                <CardContent className={cn(styles.cardContent())}>
                  <div className={cn(styles.actions())}>
                    <Button variant="secondary" asChild><Link href={`/providers/${id}`} aria-label={copy.settingsForProvider(label)}>{copy.connectionSettings}<ArrowUpRight aria-hidden="true" /></Link></Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
      {status.isPending && <p role="status" className={cn(styles.help())}>{copy.readingMacCompanionSettings}</p>}
      {status.error && <p role="alert" className={cn(styles.error())}>{status.error.message}</p>}
      {status.data && <div className={cn(styles.grid())}>
        <RuntimeActions status={status.data} configured={workspace.data?.configured === true} macAvailable={macAvailable} />
        <RuntimeMetrics status={status.data} configured={workspace.data?.configured === true} macAvailable={macAvailable} />
      </div>}
    </Section>
  );
});
SettingsScreen.displayName = 'SettingsScreen';

function AppearanceSettings() {
  const client = useQueryClient();
  const preferences = useQuery({ queryKey: ['preferences'], queryFn: readPreferences, retry: false });
  const [draft, setDraft] = useState<Theme | null>(null);
  const [saved, setSaved] = useState(false);
  const theme = themeValue(preferences.data?.theme);
  const mutation = useMutation({
    retry: false,
    mutationFn: async (next: Theme) => {
      const response = await fetch('/api/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: next }),
      });
      if (!response.ok) throw new Error(copy.couldNotSaveAppearancePreferences);
      return readObject(await response.json());
    },
    onSuccess: (updated) => {
      client.setQueryData(['preferences'], updated);
      setDraft(null);
      setSaved(true);
    },
  });

  return (
    <Card>
      <CardHeader as="h2">{copy.appearance}</CardHeader>
      <CardContent className={cn(styles.cardContent())}>
        <form className={cn(styles.form())} onSubmit={(event) => { event.preventDefault(); if (draft && draft !== theme) mutation.mutate(draft); }}>
          <div className={cn(styles.themeGroup())} role="group" aria-label={copy.theme}>
            {themes.map(({ value, label, icon: Icon }) => {
              const selected = (draft ?? theme) === value;
              return (
                <Button key={value} variant="ghost" className={cn(styles.themeOption({ selected }))} type="button" aria-pressed={selected} disabled={preferences.isPending || mutation.isPending} onClick={() => { setSaved(false); setDraft(value); }}>
                  <span className={cn(styles.themeSample())} aria-hidden="true">
                    {(value === 'system' ? ['dark', 'light'] as const : [value]).map((scheme) => (
                      <span key={scheme} className={cn(styles.themeIllustration({ scheme }))}>
                        <span className={cn(styles.themeSidebar())} />
                        <span className={cn(styles.themeLayout())}>
                          <span className={cn(styles.themeLine())} />
                          <span className={cn(styles.themeTiles())}><span className={cn(styles.themeTile())} /><span className={cn(styles.themeTile())} /></span>
                        </span>
                      </span>
                    ))}
                  </span>
                  <span className={cn(styles.themeLabel())}>
                    <Icon className={cn(styles.themeIcon())} aria-hidden="true" />{label}{selected && <Check className={cn(styles.themeCheck())} aria-hidden="true" />}
                  </span>
                </Button>
              );
            })}
          </div>
          {preferences.error && <p role="alert" className={cn(styles.error())}>{preferences.error.message}</p>}
          {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
          {saved && <p role="status" className={cn(styles.help())}>{copy.themeSaved}</p>}
          <div className={cn(styles.actions())}><Button type="submit" disabled={preferences.isPending || mutation.isPending || !draft || draft === theme}>{copy.savePreferences}</Button></div>
        </form>
      </CardContent>
    </Card>
  );
}

function RuntimeActions({ status, configured, macAvailable }: { status: StoreStatus; configured: boolean; macAvailable: boolean }) {
  const [textEntry, setTextEntry] = useState(false);
  const [localFiles, setLocalFiles] = useState(false);
  const [commands, setCommands] = useState(false);
  const [volume, setVolume] = useState(false);
  const mutation = useBridgeMutation(
    (input: Parameters<typeof bridgeApi.storeAction<'enable'>>[1]) => bridgeApi.storeAction('enable', input),
    bridgeInvalidations.store,
  );
  const runtime = status.runtime;
  const disabled = !macAvailable || runtime.enabled || mutation.isPending;

  return (
    <Card>
      <CardHeader titleClassName={cn(styles.identity())}
        actions={<Badge variant={runtime.enabled ? 'success' : 'secondary'}>{runtime.enabled ? copy.enabled : copy.stopped}</Badge>}
      ><Laptop className={cn(styles.icon())} aria-hidden="true" />{copy.macActions}</CardHeader>
      <CardContent className={cn(styles.cardContent())}>
        <p className={cn(styles.help())}>{macAvailable ? copy.allowAppliedCorebarActionsTo : copy.macCompanionControlsAreAvailable}</p>
        <details className={cn(styles.permissions())}>
          <summary className={cn(styles.summary())}>{copy.reviewAppliedActions}<ChevronDown className={cn(styles.chevron())} aria-hidden="true" /></summary>
          {status.hostActions.length === 0 && <p className={cn(styles.help())}>{copy.noSupportedAppliedMacActions}</p>}
          <ul className={cn(styles.list())}>
            {status.hostActions.map((action, index) => {
              const payload = readObject(action.payload ?? action);
              const parameters = readObject(payload.params);
              const kinds = Object.values(parameters).filter((value) => typeof value === 'string').join(' · ');
              return <li key={index}>{readText(action.name, readText(payload.action, copy.macAction))}{kinds && <> · {kinds}</>}</li>;
            })}
          </ul>
        </details>
        {macAvailable && <details className={cn(styles.permissions())}>
          <summary className={cn(styles.summary())}>{copy.macPermissions}<ChevronDown className={cn(styles.chevron())} aria-hidden="true" /></summary>
          <div className={cn(styles.permissionList())}>
            <SwitchSetting label={copy.allowConfiguredTextEntry} checked={runtime.enabled ? runtime.textEntryEnabled : textEntry} disabled={disabled} onChange={setTextEntry} />
            <SwitchSetting label={copy.allowConfiguredFilesFoldersAnd} checked={runtime.enabled ? runtime.localFilesEnabled : localFiles} disabled={disabled} onChange={setLocalFiles} />
            <SwitchSetting label={copy.allowExactConfiguredShellCommands} checked={runtime.enabled ? runtime.commandsEnabled : commands} disabled={disabled} onChange={setCommands} />
            {status.macVolumeAvailable && <SwitchSetting label={copy.allowKnobBindingsToControl} checked={runtime.enabled ? runtime.volumeEnabled : volume} disabled={disabled} onChange={setVolume} />}
          </div>
        </details>}
        {runtime.lastResult && <p role="status" className={cn(styles.help())}>{runtime.lastResult}</p>}
        <div className={cn(styles.actions())}>
          {runtime.enabled
            ? <Button variant="secondary" disabled={!macAvailable || mutation.isPending} onClick={() => mutation.mutate({ enabled: false })}>{copy.stopMacActions}</Button>
            : <ConfirmOperation label={copy.enableMacActions} explanation={copy.startTheCompanionForEligible} disabled={!macAvailable || !configured || mutation.isPending} onConfirm={() => mutation.mutateAsync({ enabled: true, confirm: true, textEntry, localFiles, commands, volume: status.macVolumeAvailable && volume })} />}
        </div>
        {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
      </CardContent>
    </Card>
  );
}

function RuntimeMetrics({ status, configured, macAvailable }: { status: StoreStatus; configured: boolean; macAvailable: boolean }) {
  const mutation = useBridgeMutation(
    (input: Parameters<typeof bridgeApi.storeAction<'enable-metrics'>>[1]) => bridgeApi.storeAction('enable-metrics', input),
    bridgeInvalidations.store,
  );
  const metrics = status.metrics;

  return <Card id="metrics-sharing">
    <CardHeader titleClassName={cn(styles.identity())}
      actions={<Badge variant={metrics.enabled ? 'success' : 'secondary'}>{metrics.working ? copy.starting : metrics.enabled ? copy.enabled : copy.stopped}</Badge>}
    ><Activity className={cn(styles.icon())} aria-hidden="true" />{copy.metricsSharing}</CardHeader>
    <CardContent className={cn(styles.cardContent())}>
      <p className={cn(styles.help())}>{macAvailable ? copy.metricsFromThisMac : copy.macCompanionControlsAreAvailable}</p>
      {metrics.lastResult && <p role="status" className={cn(styles.help())}>{metrics.lastResult}</p>}
      <div className={cn(styles.actions())}>
        {metrics.enabled
          ? <Button variant="secondary" disabled={mutation.isPending} onClick={() => mutation.mutate({ enabled: false })}>{copy.stopSharing}</Button>
          : <ConfirmOperation label={copy.startSharingMetrics} explanation={copy.shareThisMacMetrics} disabled={!configured || !macAvailable || mutation.isPending}
              onConfirm={() => mutation.mutateAsync({ enabled: true, confirm: true })} />}
      </div>
      {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
    </CardContent>
  </Card>;
}

function SwitchSetting({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className={cn(styles.switchRow())}>
      <label htmlFor={id}>{label}</label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

export { SettingsScreen };
export type { SettingsScreenProps, SettingsScreenRef };
