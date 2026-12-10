'use client';

import { forwardRef, useId, useState, type ComponentPropsWithoutRef } from 'react';
import { ChevronDown, CloudSun, MonitorPause, Power, RefreshCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { bridgeApi, type ConfiguredWorkspace, type Settings, type SettingsAction } from '@ultra-craft/api';
import { bridgeInvalidations, bridgeQueries, useBridgeMutation } from '@ultra-craft/query';
import { Badge, Button, Panel, Slider, Switch, cn, cva } from '@ultra-craft/ui';
import { CheckField, ChoiceField, ConfirmOperation, TextField, readObject, readOptions, readText } from './secondary-controls';
import { hardwareSettingsCopy as copy } from '@/constants/hardware-settings';

const styles = {
  root: cva('grid scroll-mt-20 gap-3'),
  panel: cva('grid gap-3 p-4'),
  heading: cva('flex flex-wrap items-center justify-between gap-3'),
  title: cva('text-section font-medium tracking-tight'),
  subtitle: cva('font-medium'),
  identity: cva('flex min-w-0 items-center gap-2'),
  identityIcon: cva('size-4 shrink-0 text-muted-foreground'),
  help: cva('text-sm text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  status: cva('text-sm empty:sr-only'),
  actions: cva('flex flex-wrap items-center gap-3'),
  row: cva('grid gap-3 border-t border-border pt-3'),
  fields: cva('grid gap-3 md:grid-cols-2'),
  sensitivity: cva('grid min-w-0 gap-3 rounded-lg border border-border bg-background p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end'),
  sensitivityControl: cva('grid min-w-0 gap-1.5'),
  sensitivityLabel: cva('text-sm font-medium'),
  sensitivityValue: cva('font-mono text-sm tabular-nums'),
  slider: cva('min-h-8'),
  switchRow: cva('flex min-h-10 items-center justify-between gap-3 rounded-md border border-border px-3 text-sm font-medium'),
  disclosure: cva('group/details'),
  disclosureTrigger: cva('focus-ring flex min-h-10 cursor-pointer list-none flex-wrap items-center justify-between gap-2 rounded-md [&::-webkit-details-marker]:hidden'),
  disclosureChevron: cva('ml-1 size-4 shrink-0 text-muted-foreground transition-transform group-open/details:rotate-180'),
  disclosureHeader: cva('flex flex-wrap items-center gap-2'),
  disclosureBody: cva('grid gap-3 border-t border-border pt-3'),
};

type Hardware = Extract<Settings, { inventory: unknown }>;

type HardwareSettingsScope = { kind: 'corebar' } | { kind: 'module'; moduleId: number } | { kind: 'advanced' };
type HardwareSettingsScreenProps = ComponentPropsWithoutRef<'section'> & { scope: HardwareSettingsScope; disabled?: boolean };
type HardwareSettingsScreenRef = HTMLElement;

const HardwareSettingsScreen = forwardRef<HardwareSettingsScreenRef, HardwareSettingsScreenProps>((props, ref) => {
  // props
  const { className, scope, disabled = false, ...rest } = props;

  // hooks
  const headingId = useId();
  const query = useQuery({ ...bridgeQueries.settings(), enabled: false });

  // render vars
  const settings = query.data && 'inventory' in query.data ? query.data : null;
  const scopeCopy = copy.scopes[scope.kind];
  const scopeKey = scope.kind === 'module' ? `${scope.kind}-${scope.moduleId}` : scope.kind;

  // jsx
  return (
    <section ref={ref} {...rest} aria-labelledby={headingId} className={cn(styles.root(), className)}>
      <div className={cn(styles.heading())}>
        <h2 id={headingId} className={cn(styles.title())}>{scopeCopy.heading}</h2>
        <Button type="button" variant="secondary" disabled={disabled || query.isFetching} onClick={() => { void query.refetch(); }}><RefreshCw aria-hidden="true" />{copy.readCurrentSettings}</Button>
      </div>
      <p className={cn(styles.help())}>{scopeCopy.help}</p>
      {query.isFetching && <p role="status" className={cn(styles.help())}>{copy.readingHardwareSettings}</p>}
      {!query.isFetching && !query.data && !query.error && <p className={cn(styles.help())}>{copy.readCurrentValuesFromCorebar}</p>}
      {query.error && <p role="alert" className={cn(styles.error())}>{query.error.message}</p>}
      {query.data && !settings && <p className={cn(styles.help())}>{copy.importAConfigurationAndPair}</p>}
      {settings && <HardwareControls key={scopeKey} scope={scope} settings={settings} disabled={disabled} reread={() => query.refetch()} />}
    </section>
  );
});
HardwareSettingsScreen.displayName = 'HardwareSettingsScreen';

function HardwareControls({ scope, settings, disabled, reread }: {
  scope: HardwareSettingsScope;
  settings: Hardware;
  disabled: boolean;
  reread: () => Promise<unknown>;
}) {
  // hooks
  const [result, setResult] = useState('');
  const [restartReview, setRestartReview] = useState<Hardware['maintenance'] | null>(null);
  const mutation = useBridgeMutation(
    ({ action, input }: { action: SettingsAction; input: Parameters<typeof bridgeApi.settingsAction>[1] }) => bridgeApi.settingsAction(action, input),
    bridgeInvalidations.settings,
  );

  // render vars
  const workspace = settings.project.configured ? settings.project : null;
  const busy = disabled || mutation.isPending;
  const hardwareRecovery = settings.screensaver.phase !== 'ready' || settings.backups.some((backup) => ['applying', 'uncertain', 'recovery-required'].includes(readText(backup.state)));
  const module = scope.kind === 'module' ? settings.inventory.modules.find((item) => item.id === scope.moduleId) : undefined;
  const sensitivity = module?.kind === 'sense-cube' ? settings.sensitivities.find((item) => item.moduleId === module.id) : undefined;
  const backups = scope.kind === 'module' ? settings.backups.filter((backup) => backup.moduleId === scope.moduleId) : [];

  // handlers
  async function run(action: SettingsAction, input: Parameters<typeof bridgeApi.settingsAction>[1]) {
    setResult('');
    try {
      const response = await mutation.mutateAsync({ action, input });
      setResult(readText(response.lastResult, readText(response.state)));
      if (action === 'restart') setRestartReview(settings.maintenance);
    } finally {
      if (action !== 'restart') await reread();
    }
  }

  // jsx
  return (
    <>
      <p role="status" className={cn(styles.status())}>{result}</p>
      {scope.kind === 'corebar' && <ScreensaverControl key={readText(settings.screensaver.revision)} screensaver={settings.screensaver} busy={busy} run={run} />}
      {scope.kind === 'module' && (
        <Panel className={cn(styles.panel())}>
          {settings.inventory.error && <p className={cn(styles.help())}>{settings.inventory.error}</p>}
          {!module && <p className={cn(styles.help())}>{copy.moduleMissing}</p>}
          {module && (
            <>
              <div className={cn(styles.heading())}>
                <h3 className={cn(styles.subtitle())}>{module.name}</h3>
                <Badge variant={module.online === true ? 'success' : 'secondary'}>{module.online === true ? copy.online : module.online === false ? copy.offline : copy.connectionUnknown}</Badge>
              </div>
              {module.kind === 'sense-cube' && (
                sensitivity?.available && typeof sensitivity.value === 'number' && typeof sensitivity.revision === 'string'
                  ? <SensitivityControl key={sensitivity.revision} current={sensitivity.value} moduleName={module.name} disabled={busy || module.online !== true} onApply={(value) => run('sensitivity', { moduleId: module.id, value, expectedRevision: String(sensitivity.revision), confirm: true })} />
                  : <p className={cn(styles.help())}>{readText(sensitivity?.reason, copy.tapSensitivityIsUnavailableFor)}</p>
              )}
              {module.kind !== 'sense-cube' && <p className={cn(styles.help())}>{copy.noModuleSettings}</p>}
            </>
          )}
        </Panel>
      )}
      {backups.length > 0 && (
        <Panel className={cn(styles.panel())}>
          <h3 className={cn(styles.subtitle())}>{copy.sensitivityRecovery}</h3>
          {backups.map((backup) => {
            const id = readText(backup.backupId);
            return (
              <div key={id} className={cn(styles.row())}>
                <p className={cn(styles.help())}>
                  {module?.name ?? copy.senseCube} · {String(backup.before)} → {String(backup.value)} · {readText(backup.state)}
                </p>
                <div className={cn(styles.actions())}>
                  <ConfirmOperation label={copy.restorePreviousSensitivity} explanation={copy.thePreviousValueIsWritten} disabled={busy || !id || ['restored', 'rolled-back'].includes(readText(backup.state))} onConfirm={() => run('restore-sensitivity', { backupId: id, confirm: true })} />
                </div>
              </div>
            );
          })}
        </Panel>
      )}
      {scope.kind === 'advanced' && (
        <>
          <Panel className={cn(styles.panel())}>
            <h3 className={cn(styles.identity(), styles.subtitle())}><Power className={cn(styles.identityIcon())} aria-hidden="true" />{copy.corebarMaintenance}</h3>
            {settings.maintenance.lastResult && <p className={cn(styles.help())}>{settings.maintenance.lastResult}</p>}
            <p className={cn(styles.help())}>{copy.finishPendingProfileAndAutomation}</p>
            {hardwareRecovery && <p className={cn(styles.help())}>{copy.resolveHardwareRecovery}</p>}
            <div className={cn(styles.actions())}>
              <ConfirmOperation
                label={copy.restartCorebar}
                explanation={copy.corebarAndItsAppsWill}
                disabled={busy || hardwareRecovery || restartReview === settings.maintenance || !settings.maintenance.canRestart || !workspace || workspace.phase !== 'ready' || workspace.dirty || workspace.sourceChanged || workspace.automation.phase !== 'ready' || workspace.automation.dirty}
                onConfirm={() => run('restart', { revision: workspace?.revision ?? '', confirm: true })}
              />
            </div>
          </Panel>
          {workspace && <WeatherControl key={workspace.revision} workspace={workspace} disabled={disabled} onSaved={async () => {
            setResult(copy.weatherSaved);
            await reread();
          }} />}
        </>
      )}
    </>
  );
}

function SensitivityControl({ current, moduleName, disabled, onApply }: { current: number; moduleName: string; disabled: boolean; onApply: (value: number) => Promise<unknown> }) {
  // hooks
  const id = useId();
  const [next, setNext] = useState(current);

  // render vars
  const valid = Number.isInteger(next) && next >= 0 && next <= 100;

  // jsx
  return (
    <div className={cn(styles.sensitivity())}>
      <div className={cn(styles.sensitivityControl())}>
        <div className={cn(styles.heading())}>
          <span className={cn(styles.sensitivityLabel())}>{copy.tapSensitivity}</span>
          <span className={cn(styles.sensitivityValue())}>{next}</span>
        </div>
        <Slider aria-label={copy.tapSensitivity} aria-describedby={id} className={cn(styles.slider())} min={0} max={100} step={1} value={[next]} disabled={disabled} onValueChange={([value]) => setNext(value)} />
        <p id={id} className={cn(styles.help())}>{copy.currentSensitivity(current)}</p>
      </div>
      <div className={cn(styles.actions())}>
        <ConfirmOperation label={copy.applySensitivity} explanation={copy.writeSensitivity(moduleName, next)} disabled={disabled || !valid || current === next} onConfirm={() => onApply(next)} />
      </div>
    </div>
  );
}

function ScreensaverControl({ screensaver, busy, run }: {
  screensaver: Hardware['screensaver'];
  busy: boolean;
  run: (action: SettingsAction, input: Parameters<typeof bridgeApi.settingsAction>[1]) => Promise<void>;
}) {
  // hooks
  const id = useId();
  const saved = readObject(screensaver.settings);
  const [enabled, setEnabled] = useState(saved.featureEnabled === true);
  const [delay, setDelay] = useState(readText(saved.lockTime));
  const options = readOptions(screensaver.delayOptions);
  const revision = readText(screensaver.revision);
  const ready = screensaver.phase === 'ready';

  return (
    <Panel className={cn(styles.panel())}>
      <div className={cn(styles.heading())}>
        <h3 className={cn(styles.identity(), styles.subtitle())}><MonitorPause className={cn(styles.identityIcon())} aria-hidden="true" />{copy.screensaver}</h3>
        {screensaver.available && <Badge variant={saved.featureEnabled === true ? 'success' : 'secondary'}>{saved.featureEnabled === true ? copy.enabled : copy.disabled}</Badge>}
      </div>
      {screensaver.available ? (
        <>
          {screensaver.mediaConfigured === false && <p className={cn(styles.help())}>{copy.chooseAScreensaverOnCorebar}</p>}
          <div className={cn(styles.fields())}>
            <div className={cn(styles.switchRow())}>
              <label htmlFor={id}>{copy.enableScreensaver}</label>
              <Switch id={id} checked={enabled} disabled={busy || !ready} onCheckedChange={setEnabled} />
            </div>
            <ChoiceField label={copy.idleDelay} options={options} value={delay} disabled={busy || !ready} onChange={(event) => setDelay(event.target.value)} />
          </div>
          <p className={cn(styles.help())}>{copy.switchProfilesOnCorebarAfter}</p>
          <div className={cn(styles.actions())}>
            <ConfirmOperation label={copy.applyScreensaverSettings} explanation={copy.writeTheSelectedScreensaverSettings} disabled={busy || !ready || !revision || !options.some((option) => option.value === delay)} onConfirm={() => run('screensaver', { revision, featureEnabled: enabled, lockTime: delay, confirm: true })} />
            {screensaver.recoveryAvailable === true && <ConfirmOperation label={copy.restorePreviousScreensaverSettings} explanation={copy.writeTheRetainedScreensaverSettings} disabled={busy || !revision} onConfirm={() => run('restore-screensaver', { revision, confirm: true })} />}
          </div>
        </>
      ) : <p className={cn(styles.help())}>{readText(screensaver.reason, copy.aRecoverableScreensaverBaselineIs)}</p>}
      {screensaver.phase && !ready ? <p role="alert" className={cn(styles.error())}>{copy.resolveThePendingScreensaverRecovery}</p> : null}
      <p className={cn(styles.help())}>{readText(screensaver.lastResult)}</p>
    </Panel>
  );
}

function WeatherControl({ workspace, disabled, onSaved }: { workspace: ConfiguredWorkspace; disabled: boolean; onSaved: () => Promise<void> }) {
  // hooks
  const [key, setKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [fahrenheit, setFahrenheit] = useState(workspace.weather.isUnitFahrenheit === true);

  // render vars
  const weather = workspace.weather;
  const locked = disabled || workspace.phase !== 'ready' || workspace.sourceChanged;
  const units = [{ value: 'false', label: copy.celsius }, { value: 'true', label: copy.fahrenheit }];

  // handlers
  async function save() {
    const apiKey = key;
    setKey('');
    await bridgeApi.workspaceAction('configure-weather', {
      revision: workspace.revision,
      isUnitFahrenheit: fahrenheit,
      confirmLocal: true,
      ...(clearKey ? { clearKey: true } : apiKey ? { apiKey } : {}),
    });
    await onSaved();
  }

  // jsx
  if (!weather.available && !weather.reason) return null;
  return (
    <Panel className={cn(styles.panel())}>
      <details className={cn(styles.disclosure())}>
        <summary className={cn(styles.disclosureTrigger())}>
          <span className={cn(styles.identity(), styles.subtitle())}><CloudSun className={cn(styles.identityIcon())} aria-hidden="true" />{copy.weather}</span>
          <span className={cn(styles.disclosureHeader())}>
            {weather.available && <Badge variant={weather.configured ? 'success' : 'secondary'}>{weather.configured ? copy.keySaved : copy.keyRequired}</Badge>}
            <ChevronDown className={cn(styles.disclosureChevron())} aria-hidden="true" />
          </span>
        </summary>
        <div className={cn(styles.disclosureBody())}>
          {weather.reason && <p className={cn(styles.help())}>{weather.reason}</p>}
          {weather.available && <>
            <div className={cn(styles.fields())}>
              <TextField label={copy.weatherKey} description={weather.configured ? copy.retainKey : undefined} maxLength={512} type="password" autoComplete="new-password" value={key} disabled={locked || clearKey} onChange={(event) => setKey(event.target.value)} />
              <ChoiceField label={copy.temperatureUnit} options={units} value={String(fahrenheit)} disabled={locked} onChange={(event) => setFahrenheit(event.target.value === 'true')} />
            </div>
            {weather.configured && <CheckField label={copy.clearWeatherKey} checked={clearKey} disabled={locked} onCheckedChange={(checked) => { setClearKey(checked === true); setKey(''); }} />}
            <div className={cn(styles.actions())}><ConfirmOperation label={copy.saveWeather} explanation={copy.weatherScope} disabled={locked} onConfirm={save} /></div>
          </>}
        </div>
      </details>
    </Panel>
  );
}

export { HardwareSettingsScreen };
export type { HardwareSettingsScope, HardwareSettingsScreenProps, HardwareSettingsScreenRef };
