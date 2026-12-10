'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { bridgeApi, type ConfiguredWorkspace, type WorkspaceAction, type WorkspaceActionInput } from '@ultra-craft/api';
import { useBridgeMutation, bridgeQueries, bridgeInvalidations } from '@ultra-craft/query';
import { Button, Field, Input, Select, cn, cva } from '@ultra-craft/ui';
import { NativeFields, nativeParams } from '@/components/molecules/native-fields';
import { HostFields, hostPayload } from '@/components/molecules/host-fields';
import { ShortcutFields } from '@/components/molecules/shortcut-fields';
import { ActionSequenceEditor } from './action-sequence-editor';
import { editorCopy as copy } from '@/constants/editor';
import { record, text } from '@/utils/records';
const styles = { root: cva('space-y-5'), note: cva('text-sm text-muted-foreground'), error: cva('text-sm text-destructive'), row: cva('flex flex-wrap gap-3') };
const sources = ['native','host','shortcut','beszel','scene','integration','group'] as const;
const labels = { native: copy.nativeSource, host: copy.hostSource, shortcut: copy.shortcutSource, beszel: copy.beszelSource, scene: copy.sceneSource, integration: copy.integrationSource, group: copy.groupSource };
type Props = { view: ConfiguredWorkspace; profileId: number; onSaved: () => void };
export function AddWidgetEditor({ view, profileId, onSaved }: Props) {
  // hooks
  const [source, setSource] = useState<typeof sources[number]>('native');
  const layout = view.layout.find((item) => item.profileId === profileId);
  const [type, setType] = useState(view.widgetCatalog.find((item) => layout && item.slots + layout.usedSlots <= layout.capacity)?.type ?? '');
  const [params, setParams] = useState<Record<string, unknown>>({});
  const [name, setName] = useState('');
  const [payload, setPayload] = useState<Record<string, unknown>>({});
  const [keys, setKeys] = useState<number[]>([]);
  const [actions, setActions] = useState<Record<string, unknown>[]>([{ type: 'DELAY', seconds: 1 }]);
  const [system, setSystem] = useState('');
  const [sensor, setSensor] = useState('');
  const [entity, setEntity] = useState('');
  const [group, setGroup] = useState('');
  const systems = useQuery({ ...bridgeQueries.beszelSystems(), enabled: source === 'beszel' });
  const metrics = useQuery({ ...bridgeQueries.beszelMetrics(system), enabled: source === 'beszel' && Boolean(system) });
  const mutation = useBridgeMutation(({ action, input }: { action: WorkspaceAction; input: WorkspaceActionInput<WorkspaceAction> }) => bridgeApi.workspaceAction(action, input), bridgeInvalidations.workspace);
  const refresh = useBridgeMutation((capabilities?: Record<string, unknown>[]) => bridgeApi.workspaceAction(source === 'integration' ? 'refresh-integrations' : 'refresh-scene-actions', { revision: view.revision, capabilities }), bridgeInvalidations.workspace);
  // render vars
  const definition = view.widgetCatalog.find((item) => item.type === type);
  const full = !layout?.canAdd || (source === 'native' && (definition?.slots ?? 1) + layout.usedSlots > layout.capacity);
  const sensors = Object.entries(record(metrics.data?.sensors)).filter(([, value]) => typeof value === 'number' && Number.isFinite(value));
  const busy = mutation.isPending || refresh.isPending || view.phase !== 'ready' || view.sourceChanged;
  const ready = source === 'native' ? Boolean(definition)
    : source === 'integration' ? view.integrationCatalog.entities.some((item) => item.id === entity)
    : source === 'group' ? view.pluginGroups.catalog.some((item) => item.identifier === group)
    : Boolean(name.trim());
  // handlers
  const submit = (event: FormEvent) => {
    event.preventDefault(); if (busy || full || !ready) return;
    const input = { revision: view.revision, profileId };
    const submit = (action: WorkspaceAction, fields: Record<string, unknown>) => mutation.mutate({ action, input: { ...input, ...fields } }, { onSuccess: onSaved });
    if (source === 'native' && definition) submit('add-native', { type, params: nativeParams(definition, params) });
    if (source === 'host') submit('add-host-widget', { name: name.trim(), iconScale: 60, payload: hostPayload(view.hostWidgets.catalog, payload) });
    if (source === 'shortcut') submit('add-shortcut-widget', { name: name.trim(), keys });
    if (source === 'beszel' && systems.data?.systems.some((item) => item.id === system) && sensors.some(([key]) => key === sensor)) submit('add-beszel-widget', { name: name.trim(), systemId: system, sensor });
    if (source === 'scene') submit('add-scene-card', { name: name.trim(), iconScale: 60, actions });
    if (source === 'integration' && entity) submit('add-integration-widget', { entityId: entity });
    if (source === 'group' && group) submit('add-plugin-group', { identifier: group });
  };
  // jsx
  return <form className={cn(styles.root())} onSubmit={submit}>
    <Field label={copy.addType}>{(control) => <Select {...control} value={source} disabled={busy} onChange={(event) => { setSource(event.target.value as typeof source); mutation.reset(); }}>{sources.map((item) => <option key={item} value={item}>{labels[item]}</option>)}</Select>}</Field>
    {source === 'native' ? <><Field label={copy.native}>{(control) => <Select {...control} value={type} required disabled={busy} onChange={(event) => { setType(event.target.value); setParams({}); }}><option disabled value="">{copy.none}</option>{view.widgetCatalog.map((item) => <option key={item.type} value={item.type} disabled={!layout || item.slots + layout.usedSlots > layout.capacity}>{item.name} · {item.slots}</option>)}</Select>}</Field>{definition && <NativeFields definition={definition} value={params} onChange={setParams} disabled={busy} />}</> : !['group','integration'].includes(source) && <Field label={copy.name}>{(control) => <Input {...control} maxLength={100} required value={name} disabled={busy} onChange={(event) => setName(event.target.value)} />}</Field>}
    {source === 'host' && <HostFields catalog={view.hostWidgets.catalog} value={payload} onChange={setPayload} disabled={busy} />}
    {source === 'shortcut' && <ShortcutFields catalog={view.pluginShortcuts.catalog} keys={keys} onChange={setKeys} disabled={busy} />}
    {source === 'beszel' && <><Field label={copy.beszel}>{(control) => <Select {...control} required value={system} onChange={(event) => { setSystem(event.target.value); setSensor(''); }}><option value="">{copy.none}</option>{systems.data?.systems.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>}</Field><Field label={copy.sensors}>{(control) => <Select {...control} required value={sensor} onChange={(event) => setSensor(event.target.value)}><option value="">{copy.none}</option>{sensors.map(([key]) => <option key={key} value={key}>{key}</option>)}</Select>}</Field><p className={cn(styles.note())}>{copy.temperatureNote}</p>{systems.error && <p role="alert">{systems.error.message}</p>}{metrics.error && <p role="alert">{metrics.error.message}</p>}<Button asChild variant="secondary"><Link href="/providers/beszel">{copy.providers}</Link></Button></>}
    {source === 'scene' && <><Button variant="secondary" disabled={busy} onClick={() => refresh.mutate(undefined)}>{copy.refreshActions}</Button><ActionSequenceEditor actions={actions} onChange={setActions} catalog={view.sceneCards.actions} profiles={view.project.profiles} disabled={busy} onRefreshCapabilities={(requests) => refresh.mutateAsync(requests)} /></>}
    {source === 'integration' && <><Button variant="secondary" disabled={busy} onClick={() => refresh.mutate(undefined)}>{copy.loadEntities}</Button><Field label={copy.integrations}>{(control) => <Select {...control} required value={entity} onChange={(event) => setEntity(event.target.value)}><option value="">{copy.none}</option>{view.integrationCatalog.entities.map((item) => <option key={text(item.id)} value={text(item.id)}>{text(item.name)} · {text(item.category)} {item.online === false ? '· Offline' : ''}</option>)}</Select>}</Field></>}
    {source === 'group' && <Field label={copy.group}>{(control) => <Select {...control} required value={group} onChange={(event) => setGroup(event.target.value)}><option value="">{copy.none}</option>{view.pluginGroups.catalog.map((item) => <option key={text(item.identifier)} value={text(item.identifier)}>{text(item.name)}</option>)}</Select>}</Field>}
    {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}{refresh.error && <p role="alert" className={cn(styles.error())}>{refresh.error.message}</p>}
    <div className={cn(styles.row())}><Button type="submit" disabled={busy || full || !ready}>{copy.create}</Button><Button asChild variant="secondary"><Link href={`/marketplace?profile=${profileId}&view=installed`}>{copy.installedApps}</Link></Button></div>
  </form>;
}
