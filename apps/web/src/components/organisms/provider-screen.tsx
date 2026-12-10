'use client';

import { forwardRef, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { bridgeApi, type Connections } from '@ultra-craft/api';
import { bridgeKeys, bridgeQueries } from '@ultra-craft/query';
import { Badge, Button, Panel, Section, cn, cva } from '@ultra-craft/ui';
import { ChoiceField, TextField, errorMessage, readObject } from './secondary-controls';
import { providerCopy as copy } from '@/constants/provider';

const styles = {
  root: cva('grid gap-5'),
  heading: cva('grid gap-2'),
  title: cva('text-page font-semibold tracking-tight'),
  subtitle: cva('text-section font-semibold'),
  help: cva('text-sm text-muted-foreground'),
  panel: cva('grid gap-4 p-4'),
  form: cva('grid gap-4'),
  fields: cva('grid gap-4 sm:grid-cols-2'),
  actions: cva('flex flex-wrap gap-2'),
  status: cva('text-sm text-success empty:sr-only'),
  error: cva('text-sm text-destructive'),
};

type Provider = keyof Connections;
type ConnectionFormValues = {
  url: string;
  name: string;
  sensor: string;
  mode: 'account' | 'token';
  identity: string;
  secret: string;
};
type DefaultsFormValues = { systemId: string; sensor: string };

function originOf(url: string) {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

type ProviderScreenProps = ComponentPropsWithoutRef<'section'> & { provider: Provider; returnHref: string };
type ProviderScreenRef = HTMLElement;

const ProviderScreen = forwardRef<ProviderScreenRef, ProviderScreenProps>((props, ref) => {
  // props
  const { provider, returnHref, className, ...rest } = props;

  // hooks
  const query = useQuery(bridgeQueries.connections());
  const settings = query.data?.[provider];
  const title = provider === 'beszel' ? 'Beszel' : 'TrueNAS';

  // jsx
  return (
    <Section ref={ref} {...rest} className={cn(className)} innerClassName={cn(styles.root())}>
      <div className={cn(styles.heading())}>
        <div className={cn(styles.actions())}><Button asChild variant="secondary"><Link href={returnHref}>{copy.back}</Link></Button></div>
        <h1 className={cn(styles.title())}>{title}{copy.connection}</h1>
        <p className={cn(styles.help())}>{copy.thisConnectionIsSavedIn}</p>
      </div>
      {query.isPending && <p role="status" className={cn(styles.help())}>{copy.loadingTheConnection}</p>}
      {query.error && <p role="alert" className={cn(styles.error())}>{query.error.message}</p>}
      {settings && <ProviderForm key={provider} provider={provider} connection={settings} title={title} />}
    </Section>
  );
});
ProviderScreen.displayName = 'ProviderScreen';

function ProviderForm({ provider, connection, title }: { provider: Provider; connection: Connections[Provider]; title: string }) {
  // hooks
  const queryClient = useQueryClient();
  const form = useForm<ConnectionFormValues>({
    defaultValues: {
      url: connection.url, name: connection.name || title, sensor: connection.sensor,
      mode: 'account', identity: '', secret: '',
    },
  });
  const defaults = useForm<DefaultsFormValues>({
    defaultValues: { systemId: 'systemId' in connection ? connection.systemId : '', sensor: connection.sensor },
  });
  const [server, mode] = useWatch({ control: form.control, name: ['url', 'mode'] });
  const [system, sensor] = useWatch({ control: defaults.control, name: ['systemId', 'sensor'] });
  const [catalogEnabled, setCatalogEnabled] = useState(false);
  const [readSensors, setReadSensors] = useState(false);
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const systems = useQuery({ ...bridgeQueries.beszelSystems(), enabled: provider === 'beszel' && catalogEnabled });
  const effectiveSystem = systems.data?.systems.some((entry) => entry.id === system) ? system : systems.data?.systems[0]?.id ?? '';
  const metrics = useQuery({ ...bridgeQueries.beszelMetrics(effectiveSystem), enabled: provider === 'beszel' && readSensors && Boolean(effectiveSystem) });

  // render vars
  const sensors = Object.keys(readObject(metrics.data?.sensors));
  const systemOptions = systems.data?.systems.map((entry) => ({ value: entry.id, label: entry.name })) ?? [];
  const sensorOptions = [{ value: '', label: copy.noTemperatureSensor }, ...sensors.map((entry) => ({ value: entry, label: entry }))];
  if (sensor && !sensors.includes(sensor)) sensorOptions.push({ value: sensor, label: sensor });
  const needsCredential = !connection.hasCredential || originOf(server) !== originOf(connection.url);

  // handlers
  async function save(task: () => Promise<Connections>) {
    if (saving.current) return false;
    saving.current = true;
    setPending(true);
    setError('');
    setStatus('');
    try {
      const updated = await task();
      queryClient.setQueryData(bridgeKeys.connectionSettings, updated);
      await queryClient.invalidateQueries({ queryKey: bridgeKeys.connections });
      setStatus(copy.connectionSettingsSaved);
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  function clearSecret() {
    form.resetField('secret');
  }

  async function submit({ url, name, sensor, mode, identity, secret }: ConnectionFormValues) {
    clearSecret();
    let saved: boolean;
    if (provider === 'truenas') {
      saved = await save(() => bridgeApi.updateConnection('truenas', { url, name, sensor, ...(secret ? { key: secret } : {}) }));
    } else if (mode === 'account' && secret) {
      saved = await save(() => bridgeApi.loginBeszel({ url, name, identity, password: secret }));
    } else {
      saved = await save(() => bridgeApi.updateConnection('beszel', { url, name, ...(secret ? { token: secret } : {}) }));
    }
    if (saved && provider === 'beszel') setCatalogEnabled(true);
  }

  // jsx
  return (
    <>
      <Panel className={cn(styles.panel())}>
        <h2 className={cn(styles.subtitle())}>{copy.connection2}</h2>
        <Badge variant={connection.hasCredential ? 'secondary' : 'warning'}>{connection.hasCredential ? copy.credentialSaved : copy.credentialRequired}</Badge>
        <form className={cn(styles.form())} onSubmit={form.handleSubmit(submit)}>
          <div className={cn(styles.fields())}>
            <TextField {...form.register('url')} label={copy.serverUrl} type="url" maxLength={2048} required disabled={pending} />
            <TextField {...form.register('name')} label={copy.displayName} maxLength={100} required disabled={pending} />
          </div>
          {provider === 'beszel' && (
            <ChoiceField {...form.register('mode', { onChange: () => { form.resetField('identity'); clearSecret(); } })} label={copy.authenticationMethod} options={[{ value: 'account', label: copy.beszelAccount }, { value: 'token', label: copy.apiToken }]} disabled={pending} />
          )}
          <div className={cn(styles.fields())}>
            {provider === 'beszel' && mode === 'account' && (
              <TextField
                {...form.register('identity', { validate: (identity, values) => !values.secret || Boolean(identity) || copy.enterTheAccountEmailFor })}
                label={copy.accountEmail}
                type="email"
                autoComplete="username"
                required={needsCredential}
                error={form.formState.errors.identity?.message}
                disabled={pending}
              />
            )}
            <TextField {...form.register('secret')} label={provider === 'truenas' ? copy.truenasApiKey : mode === 'account' ? copy.password : copy.beszelApiToken} type="password" autoComplete={provider === 'beszel' && mode === 'account' ? 'current-password' : 'off'} required={needsCredential} description={needsCredential ? undefined : copy.leaveEmptyToKeepThe} disabled={pending} />
            {provider === 'truenas' && <TextField {...form.register('sensor')} label={copy.temperatureSensor} maxLength={200} disabled={pending} />}
          </div>
          <div className={cn(styles.actions())}><Button type="submit" disabled={pending}>{pending ? copy.saving : copy.saveConnection}</Button></div>
        </form>
        <p role="status" className={cn(styles.status())}>{status}</p>
        {error && <p role="alert" className={cn(styles.error())}>{error}</p>}
      </Panel>
      {provider === 'beszel' && (
        <Panel className={cn(styles.panel())}>
          <h2 className={cn(styles.subtitle())}>{copy.systemsAndWidgetDefaults}</h2>
          <p className={cn(styles.help())}>{copy.theDefaultFeedsOlderMetrics}</p>
          <div className={cn(styles.actions())}>
            <Button variant="secondary" disabled={!connection.hasCredential || systems.isFetching || pending} onClick={() => { if (catalogEnabled) void systems.refetch(); else setCatalogEnabled(true); }}>{copy.loadSystems}</Button>
            <Button variant="secondary" disabled={!effectiveSystem || metrics.isFetching || pending} onClick={() => { if (readSensors) void metrics.refetch(); else setReadSensors(true); }}>{copy.readTemperatureSensors}</Button>
          </div>
          {systems.error && <p role="alert" className={cn(styles.error())}>{systems.error.message}</p>}
          {metrics.error && <p role="alert" className={cn(styles.error())}>{metrics.error.message}</p>}
          {systems.data && !systemOptions.length && <p role="status" className={cn(styles.help())}>{copy.noSystemsAreAvailableTo}</p>}
          {systemOptions.length > 0 && (
            <form className={cn(styles.form())} onSubmit={defaults.handleSubmit(async ({ sensor }) => {
              if (effectiveSystem) await save(() => bridgeApi.updateConnection('beszel', { systemId: effectiveSystem, sensor }));
            })}>
              <div className={cn(styles.fields())}>
                <Controller control={defaults.control} name="systemId" render={({ field }) => (
                  <ChoiceField {...field} label={copy.system} options={systemOptions} value={effectiveSystem} onChange={(event) => {
                    field.onChange(event);
                    defaults.setValue('sensor', '', { shouldDirty: true });
                    setReadSensors(false);
                  }} disabled={pending} />
                )} />
                <Controller control={defaults.control} name="sensor" render={({ field }) => (
                  <ChoiceField {...field} label={copy.temperatureSensor} options={sensorOptions} disabled={pending} />
                )} />
              </div>
              <div className={cn(styles.actions())}><Button type="submit" disabled={pending}>{copy.saveDefaults}</Button></div>
            </form>
          )}
        </Panel>
      )}
    </>
  );
}

export { ProviderScreen };
export type { ProviderScreenProps, ProviderScreenRef };
