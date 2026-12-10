'use client';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { CircleDot, Hand, MousePointer2, RotateCcw, RotateCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { bridgeApi, type ConfiguredWorkspace, type Module, type WorkspaceAction } from '@ultra-craft/api';
import { bridgeInvalidations, bridgeQueries, useBridgeMutation } from '@ultra-craft/query';
import { Heading, Button, Checkbox, Field, Input, Select, cn, cva } from '@ultra-craft/ui';
import { ActionSequenceEditor } from './action-sequence-editor';
import { VivoEditor } from './vivo-editor';
import { configurationCopy as configCopy, editorCopy as copy } from '@/constants/editor';
import { editorPayloadCopy as operationCopy } from '@/constants/editor-payload';
import { numeric, record, records, text } from '@/utils/records';
const styles = {
  root: cva('min-w-0 space-y-4'),
  workspace: cva('grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(17.5rem,24rem)]'),
  stage: cva('min-w-0 overflow-hidden rounded-xl border border-border bg-surface'),
  header: cva('px-4 pb-3 sm:px-5'),
  stageBody: cva('space-y-4 bg-background bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-size-[16px_16px] p-4 sm:p-5'),
  group: cva('space-y-2 rounded-lg border border-control bg-background p-3'),
  label: cva('text-sm font-medium text-muted-foreground'),
  cards: cva('grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(8.75rem,1fr))]'),
  card: cva('focus-ring flex min-h-20 min-w-0 flex-col items-center justify-center gap-2 rounded-md border px-2 py-2 text-center motion-safe:transition-colors', {
    variants: {
      selected: {
        true: 'border-primary bg-raised text-foreground',
        false: 'border-border bg-background text-foreground hover:border-control hover:bg-raised',
      },
    },
  }),
  cardLabel: cva('block text-sm font-medium wrap-break-word'),
  cardValue: cva('mt-1 block text-xs leading-relaxed text-muted-foreground wrap-break-word'),
  eventIcon: cva('size-5 shrink-0 text-muted-foreground'),
  inspectorBody: cva('space-y-4 p-4'),
  form: cva('space-y-4'),
  fields: cva('grid gap-4'),
  row: cva('flex flex-wrap gap-2'),
  note: cva('text-sm leading-relaxed text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  check: cva('flex min-h-11 items-center gap-2 text-sm'),
  divider: cva('space-y-4'),
  summary: cva('focus-ring min-h-11 cursor-pointer py-3 text-sm font-medium'),
  details: cva('rounded-lg border border-border bg-surface px-4'),
  detailsBody: cva('space-y-4 pb-4'),
  detailForm: cva('flex flex-wrap items-end gap-3'),
};

type Props = { view: ConfiguredWorkspace; module: Module; profileId: number; disabled?: boolean; toolbar?: ReactNode };
type Binding = Module['profiles'][number]['bindings'][number];
type Group = keyof typeof configCopy.bindingGroups;

const eventIcons = {
  turnLeft: RotateCcw,
  turnRight: RotateCw,
  click: MousePointer2,
  doubleClick: MousePointer2,
  longPress: MousePointer2,
};

function bindingLabel(binding: Binding) {
  return text(binding.label, configCopy.bindingEvents[binding.event as keyof typeof configCopy.bindingEvents] ?? binding.event);
}

function bindingValue(binding: Binding, view: ConfiguredWorkspace) {
  const target = text(binding.target ?? binding.targetProfile);
  const state = configCopy.bindingStates[binding.state as keyof typeof configCopy.bindingStates];
  const label = target === 'local:volume' ? copy.volume
    : target === 'pc:volume' ? operationCopy.macVolume
    : target === 'local:bright' ? copy.brightness
    : view.project.profiles.find((item) => `profile_${item.id}` === target)?.name
      ?? text(view.knobTargets.targets.find((item) => item.id === target)?.name, target);
  if (!label) return state ?? configCopy.emptyBinding;
  return binding.state === 'disabled' ? `${label} · ${state}` : label;
}

export function ModuleEditor({ view, module, profileId, disabled, toolbar }: Props) {
  // hooks
  const [selected, setSelected] = useState(0);

  // render vars
  const bindings = module.profiles.find((item) => item.profileId === profileId)?.bindings ?? [];
  const index = selected < bindings.length ? selected : 0;
  const binding = bindings[index];
  const groups = new Map<string, { binding: Binding; index: number }[]>();
  bindings.forEach((binding, index) => {
    const key = binding.button ?? binding.control ?? 'tap';
    const group = groups.get(key) ?? [];
    group.push({ binding, index });
    groups.set(key, group);
  });
  const isVivo = module.kind === 'vivo-cube';
  const stageHeader = (
    <Heading className={cn(styles.header())} description={module.name} actions={toolbar}>{isVivo ? configCopy.widgets : configCopy.actions}</Heading>
  );

  // jsx
  return (
    <section aria-label={module.name} className={cn(styles.root())}>
      {isVivo ? <VivoEditor view={view} moduleId={module.id} profileId={profileId} stageHeader={stageHeader} /> : (
        <div className={cn(styles.workspace())}>
          <section aria-label={configCopy.actions} className={cn(styles.stage())}>
            {stageHeader}
            <div className={cn(styles.stageBody())}>
              {groups.size ? Array.from(groups, ([key, entries]) => (
                <section key={key} className={cn(styles.group())}>
                  <Heading as="h3" variant="plain" className={cn(styles.label())}>{configCopy.bindingGroups[key as Group] ?? key}</Heading>
                  <div className={cn(styles.cards())}>
                    {entries.map(({ binding, index: buttonIndex }) => {
                      const Icon = eventIcons[binding.event as keyof typeof eventIcons] ?? (key === 'tap' ? Hand : CircleDot);
                      return (
                        <button
                          key={`${key}-${binding.event}`}
                          type="button"
                          aria-pressed={index === buttonIndex}
                          className={cn(styles.card({ selected: index === buttonIndex }))}
                          onClick={() => setSelected(buttonIndex)}
                        >
                          <Icon className={cn(styles.eventIcon())} aria-hidden="true" />
                          <span>
                            <span className={cn(styles.cardLabel())}>{bindingLabel(binding)}</span>
                            <span className={cn(styles.cardValue())}>{bindingValue(binding, view)}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )) : <p className={cn(styles.note())}>{copy.noBindings}</p>}
            </div>
          </section>

          {binding && (
            <aside aria-label={bindingLabel(binding)} className={cn(styles.stage())}>
              <Heading variant="plain" className={cn(styles.header())}>{bindingLabel(binding)}</Heading>
              <div className={cn(styles.inspectorBody())}>
                <BindingEditor key={`${index}-${view.revision}`} view={view} module={module} profileId={profileId} binding={binding} disabled={disabled} />
              </div>
            </aside>
          )}
        </div>
      )}
    </section>
  );
}

export function ModuleIdentitySettings({ view, module, disabled }: Pick<Props, 'view' | 'module' | 'disabled'>) {
  return <>
    <ModuleNameEditor key={view.revision} view={view} module={module} disabled={disabled} />
    {module.kind !== 'vivo-cube' && <ReplacementReview view={view} module={module} disabled={disabled} />}
  </>;
}

function ModuleNameEditor({ view, module, disabled }: Pick<Props, 'view' | 'module' | 'disabled'>) {
  // hooks
  const [name, setName] = useState(module.name);
  const rename = useBridgeMutation(() => bridgeApi.workspaceAction('rename-module', { revision: view.revision, moduleId: module.id, name }), bridgeInvalidations.workspace);

  // render vars
  const locked = disabled || rename.isPending;

  // jsx
  return (
    <details className={cn(styles.details())}>
      <summary className={cn(styles.summary())}>{configCopy.moduleSettings}</summary>
      <div className={cn(styles.detailsBody())}>
        <p className={cn(styles.note())}>{copy.moduleHelp}</p>
        <form className={cn(styles.detailForm())} onSubmit={(event) => { event.preventDefault(); if (!locked && name !== module.name) rename.mutate(); }}>
          <Field label={copy.moduleName}>{(control) => <Input {...control} value={name} maxLength={100} required disabled={locked} onChange={(event) => setName(event.target.value)} />}</Field>
          <Button type="submit" variant="secondary" disabled={locked || name === module.name}>{copy.renameModule}</Button>
        </form>
        {rename.error && <p role="alert" className={cn(styles.error())}>{rename.error.message}</p>}
        {rename.isSuccess && <p role="status" className={cn(styles.note())}>{copy.saved}</p>}
      </div>
    </details>
  );
}

function BindingEditor({ view, module, profileId, binding, disabled }: Props & { binding: Module['profiles'][number]['bindings'][number] }) {
  // hooks
  const [target, setTarget] = useState(text(binding.target ?? binding.targetProfile, binding.control === 'rotation' ? 'local:volume' : `profile_${profileId}`));
  const sequence = view.moduleActions.find((item) => item.moduleId === module.id && item.profileId === profileId && item.event === binding.event && item.button === binding.button);
  const [actions, setActions] = useState(records(sequence?.actions).length ? records(sequence?.actions) : [{ type: 'DELAY', seconds: 1, sourceIndex: null }]);
  const [prompt, setPrompt] = useState(text(sequence?.promptText));
  const promptId = useId();
  const [showPrompt, setShowPrompt] = useState(sequence?.promptEnabled === true);
  const mutation = useBridgeMutation(({ action, extra }: { action: WorkspaceAction; extra: Record<string, unknown> }) => {
    if (action === 'refresh-knob-targets' || action === 'refresh-scene-actions') return bridgeApi.workspaceAction(action, { revision: view.revision, ...extra });
    return bridgeApi.workspaceAction(action, {
      revision: view.revision, moduleId: module.id, profileId, event: binding.event,
      ...(binding.button ? { button: binding.button } : {}),
      ...(action === 'knob-binding' ? { control: binding.control } : {}),
      ...extra,
    });
  }, bridgeInvalidations.workspace);
  // render vars
  const rotation = binding.control === 'rotation';
  const action = module.kind === 'dot-key' ? 'dot-profile' : module.kind === 'knob-key' ? 'knob-binding' : 'sense-profile';
  const busy = disabled || mutation.isPending;
  // handlers
  const save = (event: FormEvent) => { event.preventDefault(); mutation.mutate({ action, extra: { operation: binding.canCreate ? 'create' : 'set', ...(rotation ? { target } : { targetProfileId: Number(target.slice(8)) }) } }); };
  // jsx
  return <div className={cn(styles.root())}>
    {binding.canCreate || binding.canEdit ? <form className={cn(styles.form())} onSubmit={save}><Field label={copy.bindingTarget}>{(control) => <Select {...control} value={target} disabled={busy} onChange={(event) => setTarget(event.target.value)}>{rotation ? <><option value="pc:volume">{operationCopy.macVolume}</option><option value="local:volume">{copy.volume}</option><option value="local:bright">{copy.brightness}</option>{view.knobTargets.targets.map((item) => <option key={text(item.id)} value={text(item.id)}>{text(item.name)}</option>)}</> : view.project.profiles.map((item) => <option key={item.id} value={`profile_${item.id}`}>{item.name}</option>)}</Select>}</Field><Button type="submit" disabled={busy}>{copy.saveBinding}</Button></form> : <p className={cn(styles.note())}>{text(binding.reason, copy.unavailable)}</p>}
    <div className={cn(styles.row())}>{rotation && <Button variant="ghost" disabled={busy} onClick={() => mutation.mutate({ action: 'refresh-knob-targets', extra: {} })}>{copy.readTargets}</Button>}{([['canEnable','enable',copy.enable],['canDisable','disable',copy.disable],['canClear','clear',copy.clear]] as const).map(([capability, operation, label]) => binding[capability] && <Button key={operation} variant="secondary" disabled={busy} onClick={() => mutation.mutate({ action, extra: { operation } })}>{label}</Button>)}</div>
    {sequence?.supported === false && <p className={cn(styles.note())}>{text(sequence.reason, copy.unavailable)}</p>}
    {sequence?.supported === true && <form className={cn(styles.divider())} onSubmit={(event) => { event.preventDefault(); mutation.mutate({ action: 'module-actions', extra: { operation: 'save', actions: actions.map(({ searches: _searches, ...action }) => action), promptText: prompt, promptEnabled: showPrompt } }); }}><Heading as="h3">{copy.actions}</Heading><Button variant="secondary" disabled={busy} onClick={() => mutation.mutate({ action: 'refresh-scene-actions', extra: {} })}>{copy.refreshActions}</Button><ActionSequenceEditor actions={actions} onChange={setActions} catalog={view.sceneCards.actions} profiles={view.project.profiles} disabled={busy} onRefreshCapabilities={(capabilities) => mutation.mutateAsync({ action: 'refresh-scene-actions', extra: { capabilities } })} /><Field label={copy.prompt}>{(control) => <Input {...control} maxLength={100} value={prompt} disabled={busy} onChange={(event) => setPrompt(event.target.value)} />}</Field><div className={cn(styles.check())}><Checkbox id={promptId} checked={showPrompt} disabled={busy} onCheckedChange={(checked) => setShowPrompt(checked === true)} /><label htmlFor={promptId}>{copy.showPrompt}</label></div><div className={cn(styles.row())}><Button type="submit" disabled={busy}>{copy.save}</Button>{sequence.empty === false && <><Button variant="secondary" disabled={busy || (sequence.enabled !== true && sequence.eligible !== true)} onClick={() => mutation.mutate({ action: 'module-actions', extra: { operation: sequence.enabled ? 'disable' : 'enable' } })}>{sequence.enabled ? copy.disable : copy.enable}</Button><Button variant="secondary" disabled={busy} onClick={() => mutation.mutate({ action: 'module-actions', extra: { operation: 'clear' } })}>{copy.clear}</Button></>}</div></form>}
    {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
  </div>;
}

function ReplacementReview({ view, module, disabled }: Pick<Props, 'view' | 'module' | 'disabled'>) {
  // hooks
  const inventory = useQuery(bridgeQueries.modulePreparation());
  const [serial, setSerial] = useState('');
  const [address, setAddress] = useState<string | null>(null);
  const mutation = useBridgeMutation((input: { serialNumber: string; address: number }) => bridgeApi.prepareModule({
    operation: 'replace-wired', revision: view.revision, moduleId: module.id, ...input,
  }), []);

  // render vars
  const item = records(inventory.data?.modules).find((entry) => entry.id === module.id);
  const candidate = record(mutation.data?.after);
  const nextAddress = address ?? String(numeric(item?.address, 1));
  const locked = disabled || mutation.isPending;

  // jsx
  if (item?.canPrepareReplacement !== true) return null;
  return <details className={cn(styles.divider())}>
    <summary>{operationCopy.reviewReplacement}</summary>
    <p className={cn(styles.note())}>{operationCopy.replacementScope}</p>
    <form className={cn(styles.form())} onSubmit={(event) => {
      event.preventDefault();
      if (!locked) mutation.mutate({ serialNumber: serial.trim(), address: Number(nextAddress) });
    }}>
      <div className={cn(styles.fields())}>
        <Field label={operationCopy.replacementSerial}>{(control) => <Input {...control} value={serial} pattern="[A-Fa-f0-9]{16}" maxLength={16} autoComplete="off" disabled={locked} required onChange={(event) => setSerial(event.target.value)} />}</Field>
        <Field label={operationCopy.replacementAddress}>{(control) => <Input {...control} value={nextAddress} type="number" min={1} max={126} step={1} disabled={locked} required onChange={(event) => setAddress(event.target.value)} />}</Field>
      </div>
      <Button type="submit" variant="secondary" disabled={locked}>{operationCopy.prepareReplacement}</Button>
    </form>
    {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
    {mutation.data && <p role="status" className={cn(styles.note())}>{text(candidate.name)} · {operationCopy.replacementAddress} {text(candidate.address)}. {text(mutation.data.warning)}</p>}
  </details>;
}
