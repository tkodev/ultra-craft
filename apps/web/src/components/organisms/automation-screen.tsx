'use client';

import { forwardRef, useEffect, useRef, useState, type ComponentPropsWithoutRef, type FormEvent } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, Pencil, Play, Plus, RefreshCw, Zap } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { bridgeApi, type Automation, type AutomationAction, type AutomationActionInput } from '@ultra-craft/api';
import { bridgeInvalidations, bridgeQueries, useBridgeMutation } from '@ultra-craft/query';
import { Badge, Button, Panel, Section, cn, cva } from '@ultra-craft/ui';
import { ActionSequenceEditor, type ActionDraft } from './action-sequence-editor';
import { ChoiceField, ConfirmOperation, TextField, readObject, readOptions, readText } from './secondary-controls';
import { automationCopy as copy } from '@/constants/automation';

const styles = {
  root: cva('grid gap-5'),
  title: cva('text-page font-medium tracking-tight'),
  subtitle: cva('text-section font-medium tracking-tight'),
  name: cva('min-w-0 wrap-break-word font-medium'),
  help: cva('min-w-0 wrap-break-word text-sm text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  notice: cva('text-sm text-success empty:sr-only'),
  panel: cva('grid gap-3 p-4'),
  library: cva('grid gap-3'),
  heading: cva('flex flex-wrap items-center justify-between gap-3'),
  identity: cva('flex min-w-0 items-center gap-2'),
  icon: cva('size-4 shrink-0 text-muted-foreground'),
  actions: cva('flex flex-wrap items-center gap-2'),
  form: cva('grid gap-4'),
  editor: cva('scroll-mt-24'),
  compactForm: cva('grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]'),
  columns: cva('grid min-w-0 gap-3 md:grid-cols-2'),
  rule: cva('grid min-w-0 gap-3'),
  sequence: cva('grid min-w-0 items-start gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-stretch'),
  step: cva('grid min-w-0 content-start gap-1.5 rounded-lg border border-border bg-background p-3'),
  stepTitle: cva('flex items-center gap-2 text-meta font-medium text-muted-foreground'),
  stepList: cva('grid gap-1 wrap-break-word text-sm'),
  stepArrow: cva('mx-3 size-4 shrink-0 text-muted-foreground sm:mx-0 sm:self-center'),
  stepArrowHorizontal: cva('hidden sm:block'),
  stepArrowVertical: cva('sm:hidden'),
  fieldset: cva('grid min-w-0 gap-3 rounded-lg border border-border bg-background p-3'),
  legend: cva('px-1 text-sm font-medium text-muted-foreground'),
  reviewList: cva('grid gap-2 text-sm'),
  empty: cva('flex items-start gap-3 rounded-lg border border-dashed border-border px-4 py-5 text-muted-foreground'),
  disclosure: cva('group/details'),
  detailsTrigger: cva('focus-ring flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-sm font-medium [&::-webkit-details-marker]:hidden'),
  chevron: cva('size-4 shrink-0 text-muted-foreground transition-transform group-open/details:rotate-180'),
  detailsBody: cva('grid gap-3 border-t border-border pt-3'),
};

type View = Extract<Automation, { configured: true }>;
type Rule = View['rules'][number];
type Trigger = Record<string, unknown>;
type Draft = { revision: string; ruleId?: number; name: string; triggers: Trigger[]; actions: ActionDraft[] };
type Request = { action: AutomationAction; input: AutomationActionInput<AutomationAction> };

const foregroundOptions = [{ value: 'true', label: copy.foreground }, { value: 'false', label: copy.background }];

type AutomationScreenProps = ComponentPropsWithoutRef<'section'>;
type AutomationScreenRef = HTMLElement;

const AutomationScreen = forwardRef<AutomationScreenRef, AutomationScreenProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // hooks
  const query = useQuery(bridgeQueries.automation());
  const view = query.data?.configured ? query.data : null;

  // jsx
  return (
    <Section ref={ref} {...rest} className={cn(className)} innerClassName={cn(styles.root())}>
      <header>
        <h1 className={cn(styles.title())}>{copy.automations}</h1>
        <p className={cn(styles.help())}>{copy.createDeviceRulesLocallyThen}</p>
      </header>
      {query.isPending && <p role="status" className={cn(styles.help())}>{copy.loadingAutomationRules}</p>}
      {query.error && <p role="alert" className={cn(styles.error())}>{query.error.message}</p>}
      {query.data && !view && <p className={cn(styles.help())}>{copy.importAConfigurationBeforeCreating}</p>}
      {view && <AutomationRules view={view} refetch={() => { void query.refetch(); }} />}
    </Section>
  );
});
AutomationScreen.displayName = 'AutomationScreen';

function AutomationRules({ view, refetch }: { view: View; refetch: () => void }) {
  // hooks
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState('');
  const editorTitle = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const mutation = useBridgeMutation(({ action, input }: Request) => bridgeApi.automationAction(action, input), bridgeInvalidations.automation);
  const editorOpen = draft !== null;
  const editedRuleId = draft?.ruleId;
  useEffect(() => {
    if (editorOpen) {
      editorTitle.current?.focus();
    } else if (document.activeElement === document.body) {
      returnFocus.current?.focus();
    }
  }, [editorOpen, editedRuleId]);

  // render vars
  const locked = view.sourceChanged || view.phase !== 'ready';
  const busy = mutation.isPending;
  const types = triggerTypes(view);
  const catalog = actionCatalog(view);
  // handlers
  function send<Action extends AutomationAction>(action: Action, payload: Omit<AutomationActionInput<Action>, 'revision'>, revision = view.revision) {
    setNotice('');
    return mutation.mutateAsync({ action, input: { ...payload, revision } }).then((result) => {
      if (result.configured && result.lastResult) setNotice(result.lastResult);
      return result;
    });
  }

  function run<Action extends AutomationAction>(action: Action, payload: Omit<AutomationActionInput<Action>, 'revision'>) {
    void send(action, payload).catch(() => {});
  }

  function create(trigger: HTMLButtonElement) {
    returnFocus.current = trigger;
    const first = defaultTrigger(view, types[0]?.value);
    setDraft({ revision: view.revision, name: '', triggers: first ? [first] : [], actions: [{ type: 'DELAY', seconds: 1 }] });
  }

  function openRule(rule: Rule, button: HTMLButtonElement) {
    returnFocus.current = button;
    const triggers = rule.triggers.map((trigger, sourceIndex) => {
      const { supported: _supported, ...fields } = trigger;
      if (fields.type === 'PROFILE') {
        return { type: fields.type, fromProfileId: Number(readText(fields.from).replace(/^profile_/, '')), toProfileId: Number(readText(fields.to).replace(/^profile_/, '')), sourceIndex };
      }
      return { ...fields, sourceIndex };
    });
    setDraft({ revision: view.revision, name: rule.name, ruleId: rule.id, triggers, actions: rule.actions.map(({ supported: _supported, ...action }) => action) });
  }

  function moveRule(index: number, direction: number) {
    const ids = view.rules.map((rule) => rule.id);
    const previous = ids[index];
    ids[index] = ids[index + direction];
    ids[index + direction] = previous;
    run('reorder', { ids });
  }

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy || locked || !draft.triggers.length || !draft.actions.length || draft.revision !== view.revision) return;
    const actions = draft.actions.map(({ searches: _searches, ...action }) => action);
    const input = { triggers: draft.triggers, actions };
    const save = draft.ruleId === undefined
      ? send('add', { ...input, name: draft.name.trim() }, draft.revision)
      : send('update', { ...input, id: draft.ruleId }, draft.revision);
    void save.then(() => {
      setDraft(null);
      setNotice(copy.automationDraftSaved);
    }).catch(() => {});
  }

  // jsx
  return (
    <>
      <p role="status" className={cn(styles.notice())}>{notice || view.lastResult}</p>
      {mutation.error && <p role="alert" className={cn(styles.error())}>{mutation.error.message}</p>}
      {view.profilesDirty && <p className={cn(styles.help())}>{copy.applyRelevantProfileChangesBefore}</p>}
      {view.sourceChanged && <p role="alert" className={cn(styles.error())}>{copy.theSourceConfigurationChangedImport}</p>}
      <section className={cn(styles.library())} aria-labelledby="rule-library-title">
        <div className={cn(styles.heading())}>
          <h2 id="rule-library-title" className={cn(styles.subtitle())}>{copy.ruleLibrary}</h2>
          <div className={cn(styles.actions())}>
            <Button variant="secondary" disabled={busy} onClick={refetch}><RefreshCw aria-hidden="true" />{copy.refreshRules}</Button>
            <Button disabled={busy || locked || !view.creationSupported} onClick={(event) => create(event.currentTarget)}><Plus aria-hidden="true" />{copy.newAutomation}</Button>
          </div>
        </div>
        {view.rules.length === 0 && <p className={cn(styles.empty(), styles.help())}><Zap className={cn(styles.icon())} aria-hidden="true" />{copy.createARuleToRespond}</p>}
        {view.rules.map((rule, index) => (
          <article key={rule.id}>
            <Panel className={cn(styles.panel(), styles.rule())}>
              <div className={cn(styles.heading())}>
                <div className={cn(styles.identity())}>
                  <h3 className={cn(styles.name())}>{rule.name || copy.untitledRule}</h3>
                  <Badge variant={rule.enabled === true ? 'success' : 'secondary'}>{rule.enabled === true ? copy.enabled : rule.enabled === false ? copy.disabled : copy.stateUnavailable}</Badge>
                </div>
                <Button variant="secondary" disabled={locked || busy || !rule.configurable} onClick={(event) => openRule(rule, event.currentTarget)}><Pencil aria-hidden="true" />{copy.editRule}</Button>
              </div>
              <RuleSequence rule={rule} view={view} />
              {rule.issue && <p className={cn(styles.help())}>{rule.issue}</p>}
              {!rule.configurable && <p className={cn(styles.help())}>{copy.unsupportedConditionsStayIntactRefresh}</p>}
              {rule.editable && <details className={cn(styles.disclosure())}>
                <summary className={cn(styles.detailsTrigger())}>{copy.manageRule}<ChevronDown className={cn(styles.chevron())} aria-hidden="true" /></summary>
                <div className={cn(styles.detailsBody())}>
                  <form key={`${rule.id}:${rule.name}`} className={cn(styles.compactForm())} onSubmit={(event) => {
                    event.preventDefault();
                    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim();
                    if (name && name !== rule.name) run('rename', { id: rule.id, name });
                  }}>
                    <TextField label={copy.ruleName} name="name" defaultValue={rule.name} maxLength={100} required disabled={locked || busy} />
                    <Button type="submit" variant="secondary" disabled={locked || busy}>{copy.rename}</Button>
                  </form>
                  <div className={cn(styles.actions())}>
                    <Button variant="secondary" disabled={locked || busy || rule.enabled === null} onClick={() => run('toggle', { id: rule.id, enabled: !rule.enabled })}>{rule.enabled ? copy.disable : copy.enable}</Button>
                    <Button variant="ghost" disabled={locked || busy || index === 0} onClick={() => moveRule(index, -1)}><ArrowUp aria-hidden="true" />{copy.moveEarlier}</Button>
                    <Button variant="ghost" disabled={locked || busy || index === view.rules.length - 1} onClick={() => moveRule(index, 1)}><ArrowDown aria-hidden="true" />{copy.moveLater}</Button>
                    <ConfirmOperation label={copy.removeRule} explanation={copy.removeRuleHelp(rule.name)} variant="destructive" disabled={locked || busy} onConfirm={() => send('remove', { id: rule.id })} />
                  </div>
                </div>
              </details>}
            </Panel>
          </article>
        ))}
      </section>
      {draft && (
        <Panel className={cn(styles.panel())}>
          <h2 ref={editorTitle} tabIndex={-1} className={cn(styles.subtitle(), styles.editor())}>{draft.ruleId === undefined ? copy.newAutomation : copy.editRuleName(draft.name || copy.untitledRule)}</h2>
          {draft.revision !== view.revision && <p role="alert" className={cn(styles.error())}>{copy.rulesChangedAfterOpeningThis}</p>}
          <form className={cn(styles.form())} onSubmit={saveDraft}>
            {draft.ruleId === undefined && <TextField label={copy.ruleName} value={draft.name} maxLength={100} required disabled={busy || locked} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />}
            <div>
              <h3 className={cn(styles.identity(), styles.name())}><Zap className={cn(styles.icon())} aria-hidden="true" />{copy.when}</h3>
              <p className={cn(styles.help())}>{copy.anyOfTheseTriggersCan}</p>
            </div>
            {!types.length && <p className={cn(styles.help())}>{copy.addAnotherProfileOrLoad}</p>}
            {draft.triggers.map((trigger, index) => (
              <fieldset key={index} disabled={busy || locked} className={cn(styles.fieldset())}>
                <legend className={cn(styles.legend())}>{copy.trigger}{index + 1}</legend>
                <TriggerFields trigger={trigger} view={view} onChange={(next) => setDraft({ ...draft, triggers: draft.triggers.map((item, position) => position === index ? next : item) })} />
                <div className={cn(styles.actions())}><Button variant="ghost" disabled={draft.triggers.length <= 1} onClick={() => setDraft({ ...draft, triggers: draft.triggers.filter((_, position) => index !== position) })}>{copy.removeTrigger}</Button></div>
              </fieldset>
            ))}
            <div className={cn(styles.actions())}><Button variant="secondary" disabled={busy || locked || !types.length || draft.triggers.length >= 20} onClick={() => {
              const next = defaultTrigger(view, types[0]?.value);
              if (next) setDraft({ ...draft, triggers: [...draft.triggers, next] });
            }}>{copy.addTrigger}</Button></div>
            <h3 className={cn(styles.identity(), styles.name())}><Play className={cn(styles.icon())} aria-hidden="true" />{copy.do}</h3>
            <ActionSequenceEditor actions={draft.actions} catalog={catalog} profiles={view.profiles} disabled={busy || locked}
              onChange={(actions) => setDraft({ ...draft, actions })} onRefreshCapabilities={(capabilities) => send('refresh-actions', { capabilities })} />
            <div className={cn(styles.actions())}>
              <Button variant="secondary" onClick={() => setDraft(null)}>{copy.closeEditor}</Button>
              <Button type="submit" disabled={busy || locked || !draft.triggers.length || draft.revision !== view.revision || (draft.ruleId === undefined && !draft.name.trim()) || draft.triggers.some(invalidTransition)}>{draft.ruleId === undefined ? copy.createRule : copy.saveToDraft}</Button>
            </div>
          </form>
        </Panel>
      )}
      <AutomationReview view={view} busy={busy} send={send} />
      <Panel className={cn(styles.panel())}>
        <details className={cn(styles.disclosure())}>
          <summary className={cn(styles.detailsTrigger())}>{copy.eligibleTriggersAndActions}<ChevronDown className={cn(styles.chevron())} aria-hidden="true" /></summary>
          <div className={cn(styles.detailsBody())}>
            <p className={cn(styles.help())}>{copy.readThePairedDeviceTo}</p>
            <div className={cn(styles.actions())}>
              <Button variant="secondary" disabled={locked || busy} onClick={() => run('refresh-apps', {})}>{copy.readAppTriggers}</Button>
              <Button variant="secondary" disabled={locked || busy} onClick={() => run('refresh-devices', {})}>{copy.readIntegrationTriggers}</Button>
              <Button variant="secondary" disabled={locked || busy} onClick={() => run('refresh-actions', {})}>{copy.readAppActions}</Button>
            </div>
            {(view.triggerCatalog.appsLoaded || view.triggerCatalog.devicesLoaded || view.actionCatalog.appsLoaded) && <div className={cn(styles.actions())}>
              {view.triggerCatalog.appsLoaded && <Badge variant="success">{copy.appTriggersLoaded}</Badge>}
              {view.triggerCatalog.devicesLoaded && <Badge variant="success">{copy.integrationTriggersLoaded}</Badge>}
              {view.actionCatalog.appsLoaded && <Badge variant="success">{copy.appActionsLoaded}</Badge>}
            </div>}
          </div>
        </details>
      </Panel>
    </>
  );
}

function triggerTypes(view: View) {
  return view.triggerCatalog.types.flatMap(({ type, label }) => {
    if (type === 'PROFILE' && view.profiles.length < 2) return [];
    if (type === 'DEVICE_STATE' && (!view.triggerCatalog.modules.length || !view.triggerCatalog.properties.length)) return [];
    if (type === 'APP_STATE' && !view.triggerCatalog.apps.length) return [];
    if (type === 'INTEGRATION_STATE' && !view.triggerCatalog.devices.length) return [];
    return [{ value: type, label }];
  });
}

function defaultTrigger(view: View, type?: string): Trigger | null {
  switch (type) {
    case 'PROFILE':
      return { type, fromProfileId: view.profiles[0]?.id, toProfileId: view.profiles[1]?.id, sourceIndex: null };
    case 'APP_STATE':
      return { type, package: view.triggerCatalog.apps[0]?.value, in: 'true', sourceIndex: null };
    case 'DEVICE_STATE': {
      const property = view.triggerCatalog.properties[0];
      const states = readOptions(property?.options);
      return { type, moduleId: view.triggerCatalog.modules[0]?.id, property: property?.id, from: states[0]?.value, to: states[1]?.value, sourceIndex: null };
    }
    case 'INTEGRATION_STATE': {
      const device = view.triggerCatalog.devices[0];
      const states = readOptions(device?.options);
      return { type, deviceId: device?.id, from: states[0]?.value, to: states[1]?.value, sourceIndex: null };
    }
    default:
      return null;
  }
}

function invalidTransition(trigger: Trigger) {
  return trigger.type === 'PROFILE' ? trigger.fromProfileId === trigger.toProfileId : trigger.type !== 'APP_STATE' && trigger.from === trigger.to;
}

function TriggerFields({ trigger, view, onChange }: { trigger: Trigger; view: View; onChange: (next: Trigger) => void }) {
  const types = triggerTypes(view);
  const type = readText(trigger.type);
  const profiles = view.profiles.map(({ id, name }) => ({ value: String(id), label: name }));
  const property = view.triggerCatalog.properties.find((entry) => entry.id === trigger.property);
  const integration = view.triggerCatalog.devices.find((entry) => entry.id === trigger.deviceId);
  const states = readOptions((type === 'DEVICE_STATE' ? property : integration)?.options);
  const update = (key: string, value: unknown) => onChange({ ...trigger, [key]: value });

  return (
    <>
      <ChoiceField label={copy.triggerType} options={types} value={type} onChange={(event) => {
        const next = defaultTrigger(view, event.target.value);
        if (next) onChange({ ...next, sourceIndex: trigger.sourceIndex ?? null });
      }} />
      {type === 'PROFILE' && <div className={cn(styles.columns())}>
        <ChoiceField label={copy.fromProfile} options={profiles} value={String(trigger.fromProfileId ?? '')} required onChange={(event) => update('fromProfileId', Number(event.target.value))} />
        <ChoiceField label={copy.toProfile} options={profiles} value={String(trigger.toProfileId ?? '')} required onChange={(event) => update('toProfileId', Number(event.target.value))} />
      </div>}
      {type === 'APP_STATE' && <div className={cn(styles.columns())}>
        <ChoiceField label={copy.corebarApp} options={view.triggerCatalog.apps} placeholder={copy.chooseAnApp} value={readText(trigger.package)} required onChange={(event) => update('package', event.target.value)} />
        <ChoiceField label={copy.appState} options={foregroundOptions} value={readText(trigger.in)} required onChange={(event) => update('in', event.target.value)} />
      </div>}
      {type === 'DEVICE_STATE' && <div className={cn(styles.columns())}>
        <ChoiceField label={copy.senseCube} options={view.triggerCatalog.modules.map(({ id, name }) => ({ value: String(id), label: name }))} value={String(trigger.moduleId ?? '')} required onChange={(event) => update('moduleId', Number(event.target.value))} />
        <ChoiceField label={copy.sensorReading} options={view.triggerCatalog.properties.map((entry) => ({ value: readText(entry.id), label: readText(entry.label) }))} value={readText(trigger.property)} required onChange={(event) => {
          const next = view.triggerCatalog.properties.find((entry) => entry.id === event.target.value);
          const values = readOptions(next?.options);
          onChange({ ...trigger, property: event.target.value, from: values[0]?.value, to: values[1]?.value });
        }} />
      </div>}
      {type === 'INTEGRATION_STATE' && <ChoiceField label={copy.integrationDevice} options={view.triggerCatalog.devices.map((entry) => ({ value: readText(entry.id), label: readText(entry.name) }))} value={readText(trigger.deviceId)} required onChange={(event) => {
        const next = view.triggerCatalog.devices.find((entry) => entry.id === event.target.value);
        const values = readOptions(next?.options);
        onChange({ ...trigger, deviceId: event.target.value, from: values[0]?.value, to: values[1]?.value });
      }} />}
      {(type === 'DEVICE_STATE' || type === 'INTEGRATION_STATE') && <div className={cn(styles.columns())}>
        <ChoiceField label={copy.previousState} options={states} value={readText(trigger.from)} placeholder={copy.chooseAState} required onChange={(event) => update('from', event.target.value)} />
        <ChoiceField label={copy.newState} options={states} value={readText(trigger.to)} placeholder={copy.chooseAState} required onChange={(event) => update('to', event.target.value)} />
      </div>}
      {invalidTransition(trigger) && <p className={cn(styles.error())}>{copy.chooseTwoDifferentStatesFor}</p>}
    </>
  );
}

function actionCatalog(view: View): ActionDraft[] {
  const { apps, sounds, capabilities, hostActions } = view.actionCatalog;
  const percent = { key: 'percent', label: copy.percent, type: 'number', min: 1, max: 100, default: 50 };
  return [
    { type: 'DELAY', label: copy.delay, fields: [{ key: 'seconds', label: copy.seconds, type: 'number', min: 1, max: 300, default: 1 }] },
    { type: 'CHANGE_PROFILE', label: copy.switchProfile, fields: [{ key: 'profileId', label: copy.targetProfile, type: 'profile' }] },
    { type: 'BRIGHT', label: copy.corebarBrightness, fields: [percent] },
    { type: 'VOLUME', label: copy.corebarVolume, fields: [percent] },
    ...(sounds.length ? [{ type: 'SOUND_SCAPE', label: copy.playWhiteNoise, fields: [{ key: 'soundId', label: copy.sound, type: 'select', options: sounds }] }] : []),
    ...(apps.length ? [{ type: 'ACTIVITY', label: copy.openCorebarApp, fields: [{ key: 'package', label: copy.app, type: 'select', options: apps }] }] : []),
    ...(hostActions.length ? [{ type: 'PC_CONTROL', label: copy.macAction, fields: [{ key: 'payload', label: copy.macAction, type: 'host', options: hostActions }] }] : []),
    ...(capabilities.length ? [{ type: 'APP_CAPABILITY', label: copy.appCapability, fields: [], capabilities }] : []),
  ];
}

function describeRule(rule: Rule, view: View) {
  const profileName = (value: unknown) => view.profiles.find((profile) => profile.id === value || `profile_${profile.id}` === value)?.name ?? copy.profileUnavailable;
  const triggers = rule.triggers.map((trigger) => {
    if (!trigger.supported) return copy.unsupportedTrigger;
    switch (trigger.type) {
      case 'PROFILE': return `${profileName(trigger.from)} → ${profileName(trigger.to)}`;
      case 'APP_STATE': return `${view.triggerCatalog.apps.find((app) => app.value === trigger.package)?.label ?? readText(trigger.package)} · ${trigger.in === 'true' ? copy.foreground : copy.background}`;
      case 'DEVICE_STATE': return `${view.triggerCatalog.modules.find((module) => module.id === trigger.moduleId)?.name ?? copy.senseCube} · ${readText(trigger.from)} → ${readText(trigger.to)}`;
      case 'INTEGRATION_STATE': return `${readText(view.triggerCatalog.devices.find((device) => device.id === trigger.deviceId)?.name, copy.integration)} · ${readText(trigger.from)} → ${readText(trigger.to)}`;
      default: return trigger.type;
    }
  });
  const catalog = actionCatalog(view);
  const actions = rule.actions.map((action) => {
    if (!action.supported) return copy.unsupportedAction;
    if (action.type === 'CHANGE_PROFILE') return copy.switchTo(profileName(action.profileId));
    if (action.type === 'DELAY' && typeof action.seconds === 'number') return copy.delayFor(action.seconds);
    if (action.type === 'PC_CONTROL') return readText(readObject(action.payload).action, copy.macAction);
    const label = readText(catalog.find((entry) => entry.type === action.type)?.label, action.type);
    return typeof action.percent === 'number' ? `${label} · ${action.percent}%` : label;
  });
  return { triggers, actions };
}

function RuleSequence({ rule, view }: { rule: Rule; view: View }) {
  const { triggers, actions } = describeRule(rule, view);

  return (
    <div className={cn(styles.sequence())}>
      <div className={cn(styles.step())}>
        <span className={cn(styles.stepTitle())}><Zap className={cn(styles.icon())} aria-hidden="true" />{copy.when}</span>
        {triggers.length
          ? <ul className={cn(styles.stepList())}>{triggers.map((trigger, index) => <li key={index}>{index > 0 ? copy.orTrigger(trigger) : trigger}</li>)}</ul>
          : <p className={cn(styles.help())}>{copy.noTriggers}</p>}
      </div>
      <ArrowRight aria-hidden="true" className={cn(styles.stepArrow(), styles.stepArrowHorizontal())} />
      <ArrowDown aria-hidden="true" className={cn(styles.stepArrow(), styles.stepArrowVertical())} />
      <div className={cn(styles.step())}>
        <span className={cn(styles.stepTitle())}><Play className={cn(styles.icon())} aria-hidden="true" />{copy.then}</span>
        {actions.length
          ? <ol className={cn(styles.stepList())}>{actions.map((action, index) => <li key={index}>{index > 0 ? copy.thenAction(action) : action}</li>)}</ol>
          : <p className={cn(styles.help())}>{copy.noActions}</p>}
      </div>
    </div>
  );
}

type Send = <Action extends AutomationAction>(action: Action, payload: Omit<AutomationActionInput<Action>, 'revision'>) => Promise<Automation>;

function AutomationReview({ view, busy, send }: { view: View; busy: boolean; send: Send }) {
  const locked = view.sourceChanged || view.phase === 'applying';
  const empty = view.rules.length === 0;
  const restoreEmpty = view.appliedRules.length === 0;
  return (
    <Panel className={cn(styles.panel())}>
      <div className={cn(styles.heading())}>
        <h2 className={cn(styles.subtitle())}>{copy.reviewAndApplyAutomations}</h2>
        <Badge variant={view.dirty ? 'warning' : 'secondary'}>{view.dirty ? copy.unappliedChanges : copy.noChanges}</Badge>
      </div>
      <div className={cn(styles.columns())}>
        {([{ label: copy.lastApplied, rules: view.appliedRules }, { label: copy.currentDraft, rules: view.rules }]).map(({ label, rules }) => (
          <div key={label}>
            <h3 className={cn(styles.name())}>{label}</h3>
            {rules.length === 0 ? <p className={cn(styles.help())}>{copy.noRules}</p> : <ul className={cn(styles.reviewList())}>
              {rules.map((rule) => {
                const { triggers, actions } = describeRule(rule, view);
                const summary = [triggers.join(copy.or), actions.join(copy.thenSeparator)].filter(Boolean).join(' · ');
                return <li key={rule.id}>
                  {rule.name || copy.untitledRule} · {rule.enabled === true ? copy.enabled : rule.enabled === false ? copy.disabled : copy.stateUnavailable}
                  <p className={cn(styles.help())}>{summary}</p>
                </li>;
              })}
            </ul>}
          </div>
        ))}
      </div>
      {view.phase.startsWith('awaiting-') && <p role="status" className={cn(styles.help())}>{copy.corebarAcknowledgedTheListCheck}</p>}
      {view.phase === 'recovery-required' && <p role="alert" className={cn(styles.error())}>{copy.recoveryIsRequiredBeforeSending}</p>}
      <div className={cn(styles.actions())}>
        {!view.authorityConfirmed && <ConfirmOperation label={copy.confirmAutomationBaseline} explanation={copy.confirmThatTheImportedBaseline} disabled={busy || locked || view.phase !== 'ready'} onConfirm={() => send('confirm-baseline', { confirm: true, completeBaselineConfirmed: true })} />}
        {view.authorityConfirmed && view.phase === 'ready' && <ConfirmOperation label={copy.applyAutomationRules} variant={empty ? 'destructive' : 'default'} explanation={empty ? copy.replaceAllCorebarAutomationRules : copy.replaceTheFullCorebarAutomation} disabled={busy || locked || view.profilesDirty || !view.dirty || !view.deploymentAvailable} onConfirm={() => send('deploy', { confirm: true, authorityConfirmed: true, confirmEmpty: empty })} />}
        {view.phase.startsWith('awaiting-') && <ConfirmOperation label={copy.recordVerification} explanation={copy.confirmYouCheckedTheCurrent} disabled={busy || locked} onConfirm={() => send('verify', { confirm: true })} />}
        {view.authorityConfirmed && view.recoveryAvailable && <ConfirmOperation label={copy.restoreLastAppliedRules} explanation={restoreEmpty ? copy.restoreTheEmptySavedList : copy.sendTheLastVerifiedRule} disabled={busy || locked} onConfirm={() => send('restore', { confirm: true, authorityConfirmed: true, confirmEmpty: restoreEmpty })} />}
        <Button asChild variant="secondary"><a href="/api/workspace/export" download="Ultra-Craft.umpf">{copy.exportConfiguration}</a></Button>
      </div>
    </Panel>
  );
}

export { AutomationScreen };
export type { AutomationScreenProps, AutomationScreenRef };
