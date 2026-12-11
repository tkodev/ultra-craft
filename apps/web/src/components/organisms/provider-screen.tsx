'use client';

import { forwardRef, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { bridgeApi, type Connections } from '@ultra-craft/api';
import { bridgeKeys, bridgeQueries } from '@ultra-craft/query';
import { Heading, Badge, Button, Card, CardContent, Section, cn, cva } from '@ultra-craft/ui';
import { TextField, errorMessage } from './secondary-controls';
import { providerCopy as copy } from '@/constants/provider';

const styles = {
  root: cva('grid gap-5'),
  help: cva('text-sm text-muted-foreground'),
  cardContent: cva('grid gap-4'),
  form: cva('grid gap-4'),
  fields: cva('grid gap-4 sm:grid-cols-2'),
  actions: cva('flex flex-wrap gap-2'),
  status: cva('text-sm text-success empty:sr-only'),
  error: cva('text-sm text-destructive'),
};

type ConnectionFormValues = { url: string; name: string; sensor: string; secret: string };
type ProviderScreenProps = ComponentPropsWithoutRef<'section'>;
type ProviderScreenRef = HTMLElement;

const ProviderScreen = forwardRef<ProviderScreenRef, ProviderScreenProps>((props, ref) => {
  const { className, ...rest } = props;
  const query = useQuery(bridgeQueries.connections());
  const settings = query.data?.truenas;

  return (
    <Section ref={ref} {...rest} className={cn(className)} innerClassName={cn(styles.root())}>
      <div className={cn(styles.actions())}><Button asChild variant="secondary"><Link href="/settings">{copy.back}</Link></Button></div>
      <Heading as="h1" variant="page">{copy.title}</Heading>
      {query.isPending && <p role="status" className={cn(styles.help())}>{copy.loadingTheConnection}</p>}
      {query.error && <p role="alert" className={cn(styles.error())}>{query.error.message}</p>}
      {settings && <ProviderForm connection={settings} />}
    </Section>
  );
});
ProviderScreen.displayName = 'ProviderScreen';

function ProviderForm({ connection }: { connection: Connections['truenas'] }) {
  const queryClient = useQueryClient();
  const form = useForm<ConnectionFormValues>({
    defaultValues: { url: connection.url, name: connection.name || copy.provider, sensor: connection.sensor, secret: '' },
  });
  const server = useWatch({ control: form.control, name: 'url' });
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const needsCredential = !connection.hasCredential || URL.parse(server)?.origin !== URL.parse(connection.url)?.origin;

  async function submit({ url, name, sensor, secret }: ConnectionFormValues) {
    if (saving.current) return;
    saving.current = true;
    form.resetField('secret');
    setPending(true);
    setError('');
    setStatus('');
    try {
      const updated = await bridgeApi.updateConnection('truenas', { url, name, sensor, ...(secret ? { key: secret } : {}) });
      queryClient.setQueryData(bridgeKeys.connectionSettings, updated);
      await queryClient.invalidateQueries({ queryKey: bridgeKeys.connections });
      setStatus(copy.connectionSettingsSaved);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return <Card>
    <CardContent className={cn(styles.cardContent())}>
      <div><Badge variant={connection.hasCredential ? 'secondary' : 'warning'}>{connection.hasCredential ? copy.credentialSaved : copy.credentialRequired}</Badge></div>
      <form className={cn(styles.form())} onSubmit={form.handleSubmit(submit)}>
        <div className={cn(styles.fields())}>
          <TextField {...form.register('url')} label={copy.serverUrl} type="url" maxLength={2048} required disabled={pending} />
          <TextField {...form.register('name')} label={copy.displayName} maxLength={100} required disabled={pending} />
          <TextField {...form.register('secret')} label={copy.truenasApiKey} type="password" autoComplete="off" required={needsCredential} description={needsCredential ? undefined : copy.leaveEmptyToKeepThe} disabled={pending} />
          <TextField {...form.register('sensor')} label={copy.temperatureSensor} maxLength={200} disabled={pending} />
        </div>
        <div className={cn(styles.actions())}><Button type="submit" disabled={pending}>{pending ? copy.saving : copy.saveConnection}</Button></div>
      </form>
      <p role="status" className={cn(styles.status())}>{status}</p>
      {error && <p role="alert" className={cn(styles.error())}>{error}</p>}
    </CardContent>
  </Card>;
}

export { ProviderScreen };
export type { ProviderScreenProps, ProviderScreenRef };
