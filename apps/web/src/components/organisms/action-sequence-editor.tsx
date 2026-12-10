'use client';

import { forwardRef, useState, type ReactNode } from 'react';
import { Button, Field, Textarea, cn, cva } from '@ultra-craft/ui';
import { ChoiceField, TextField, errorMessage, readObject, readOptions, readText, type ChoiceOption } from './secondary-controls';
import { actionSequenceCopy as copy } from '@/constants/action-sequence';

const styles = {
  root: cva('grid gap-3'),
  row: cva('grid min-w-0 gap-3 rounded-lg border border-border p-3'),
  title: cva('px-1 text-sm font-medium'),
  actions: cva('flex flex-wrap items-center gap-2'),
  help: cva('text-sm text-muted-foreground'),
  error: cva('text-sm text-destructive'),
};

type ActionDraft = Record<string, unknown>;
type ProfileChoice = { id: number; name: string };
type HostEditorProps = { payload: ActionDraft; catalog: ActionDraft[]; disabled: boolean; onChange: (payload: ActionDraft) => void };
type ActionSequenceEditorRef = HTMLDivElement;
type HostActionFieldsRef = HTMLDivElement;

type ActionSequenceEditorProps = {
  actions: ActionDraft[];
  onChange: (actions: ActionDraft[]) => void;
  catalog: ActionDraft[];
  profiles: ProfileChoice[];
  disabled?: boolean;
  allowEmpty?: boolean;
  onRefreshCapabilities?: (requests: ActionDraft[]) => Promise<unknown> | void;
  renderHostFields?: (props: HostEditorProps) => ReactNode;
};

function records(value: unknown): ActionDraft[] {
  return Array.isArray(value) ? value.map(readObject) : [];
}

function options(value: unknown): ChoiceOption[] {
  return records(value).flatMap((entry) => {
    const option = entry.value;
    return (typeof option === 'number' || typeof option === 'string') && typeof entry.label === 'string'
      ? [{ value: String(option), label: entry.label }]
      : [];
  });
}

function namedChoices(value: unknown, key: string) {
  return records(value).map((entry) => ({ value: readText(entry[key]), label: readText(entry.label) })).filter((entry) => entry.value && entry.label);
}

function defaultHostAction(entry: ActionDraft = {}): ActionDraft {
  return {
    action: entry.action,
    params: Object.fromEntries(records(entry.fields).flatMap((field) => {
      const key = readText(field.key);
      const value = records(field.options)[0]?.value;
      return key && value !== undefined ? [[key, value]] : [];
    })),
  };
}

function actionDefaults(definition: ActionDraft, profiles: ProfileChoice[], sourceIndex: unknown): ActionDraft {
  if (definition.type === 'APP_CAPABILITY') {
    const capability = records(definition.capabilities)[0];
    return { type: definition.type, sourceIndex: sourceIndex ?? null, packageName: capability?.packageName, actionId: capability?.actionId, params: {} };
  }
  const fields = Object.fromEntries(records(definition.fields).map((field) => [
    readText(field.key),
    field.default ?? (field.type === 'profile' ? profiles[0]?.id
      : field.type === 'host' ? defaultHostAction(records(field.options)[0])
      : records(field.options)[0]?.value),
  ]));
  return { type: definition.type, sourceIndex: sourceIndex ?? null, ...fields };
}

const ActionSequenceEditor = forwardRef<ActionSequenceEditorRef, ActionSequenceEditorProps>((props, ref) => {
  // props
  const { actions, onChange, catalog, profiles, disabled = false, allowEmpty = false, onRefreshCapabilities, renderHostFields } = props;

  // hooks
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // render vars
  const actionOptions = namedChoices(catalog, 'type');
  const delay = catalog.find((entry) => entry.type === 'DELAY') ?? catalog[0];

  // handlers
  function replace(index: number, next: ActionDraft) {
    onChange(actions.map((action, i) => i === index ? next : action));
  }

  function move(index: number, direction: number) {
    const next = [...actions];
    const action = next[index];
    next[index] = next[index + direction];
    next[index + direction] = action;
    onChange(next);
  }

  async function refresh(index: number, next: ActionDraft) {
    if (!onRefreshCapabilities) return;
    const sequence = actions.map((action, position) => index === position ? next : action);
    const requests = sequence.filter((action) => action.type === 'APP_CAPABILITY').map(({ packageName, actionId, params, searches }) => ({
      packageName, actionId, params, ...(searches ? { searches } : {}),
    }));
    setRefreshing(true);
    setError('');
    try {
      await onRefreshCapabilities(requests);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setRefreshing(false);
    }
  }

  // jsx
  return (
    <div ref={ref} className={cn(styles.root())}>
      {actions.map((action, index) => {
        const type = readText(action.type);
        const definition = catalog.find((entry) => entry.type === type);
        const available = definition ? actionOptions : [{ value: type, label: type }, ...actionOptions];
        return (
          <fieldset key={index} disabled={disabled || refreshing} className={cn(styles.row())}>
            <legend className={cn(styles.title())}>{copy.action}{index + 1}</legend>
            <ChoiceField label={copy.actionType} options={available} value={type} onChange={(event) => {
              const next = catalog.find((entry) => entry.type === event.target.value);
              if (next) replace(index, actionDefaults(next, profiles, action.sourceIndex));
            }} />
            {!definition && <p className={cn(styles.help())}>{copy.readTheCurrentActionCatalog}</p>}
            {type === 'APP_CAPABILITY' && <CapabilityFields
              action={action}
              catalog={records(definition?.capabilities)}
              onChange={(next) => replace(index, next)}
              onRefresh={onRefreshCapabilities ? (next) => { void refresh(index, next); } : undefined}
            />}
            {records(definition?.fields).map((field) => {
              const key = readText(field.key);
              const label = readText(field.label, key);
              const update = (value: unknown) => replace(index, { ...action, [key]: value });
              if (field.type === 'host') {
                const hostProps = { payload: readObject(action[key]), catalog: records(field.options), disabled: disabled || refreshing, onChange: update };
                return <div key={key}>{renderHostFields ? renderHostFields(hostProps) : <HostActionFields {...hostProps} />}</div>;
              }
              const choices = field.type === 'profile' ? profiles.map(({ id, name }) => ({ value: String(id), label: name })) : options(field.options);
              if (field.type === 'select' || field.type === 'profile') {
                return <ChoiceField key={key} label={label} options={choices} placeholder={copy.chooseAnOption} value={String(action[key] ?? '')} required onChange={(event) => update(field.type === 'profile' ? Number(event.target.value) : event.target.value)} />;
              }
              return <TextField key={key} label={label} required type="number" step={1} min={typeof field.min === 'number' ? field.min : undefined} max={typeof field.max === 'number' ? field.max : undefined} value={String(action[key] ?? '')} onChange={(event) => update(event.target.value === '' ? '' : Number(event.target.value))} />;
            })}
            {type === 'SOUND_SCAPE' && <p className={cn(styles.help())}>{copy.playsTheSelectedSoundThis}</p>}
            <div className={cn(styles.actions())}>
              <Button variant="ghost" disabled={index === 0} onClick={() => move(index, -1)}>{copy.moveEarlier}</Button>
              <Button variant="ghost" disabled={index === actions.length - 1} onClick={() => move(index, 1)}>{copy.moveLater}</Button>
              <Button variant="ghost" disabled={!allowEmpty && actions.length <= 1} onClick={() => onChange(actions.filter((_, position) => position !== index))}>{copy.removeAction}</Button>
            </div>
          </fieldset>
        );
      })}
      <div className={cn(styles.actions())}><Button variant="secondary" disabled={disabled || refreshing || !delay || actions.length >= 20} onClick={() => { if (delay) onChange([...actions, actionDefaults(delay, profiles, null)]); }}>{copy.addAction}</Button></div>
      {error && <p role="alert" className={cn(styles.error())}>{error}</p>}
    </div>
  );
});
ActionSequenceEditor.displayName = 'ActionSequenceEditor';

const HostActionFields = forwardRef<HostActionFieldsRef, HostEditorProps>((props, ref) => {
  // props
  const { payload, catalog, disabled, onChange } = props;

  // render vars
  const selected = catalog.find((entry) => entry.action === payload.action);
  const params = readObject(payload.params);

  // jsx
  return (
    <div ref={ref} className={cn(styles.root())}>
      <ChoiceField label={copy.macAction} options={namedChoices(catalog, 'action')} placeholder={copy.chooseAMacAction} value={readText(payload.action)} disabled={disabled} required onChange={(event) => {
        const match = catalog.find((entry) => entry.action === event.target.value);
        if (match) onChange(defaultHostAction(match));
      }} />
      {records(selected?.fields).map((field) => {
        const key = readText(field.key);
        const choices = options(field.options);
        const update = (value: unknown) => onChange({ ...payload, params: { ...params, [key]: value } });
        return choices.length
          ? <ChoiceField key={key} label={readText(field.label)} options={choices} value={String(params[key] ?? '')} disabled={disabled} required onChange={(event) => update(key === 'launchMode' ? Number(event.target.value) : event.target.value)} />
          : <TextField key={key} label={readText(field.label)} maxLength={typeof field.maxLength === 'number' ? field.maxLength : undefined} value={readText(params[key])} disabled={disabled} required onChange={(event) => update(event.target.value)} />;
      })}
      {payload.action === 'execCmd' && <p className={cn(styles.help())}>{copy.theAppliedActionRunsThis}</p>}
    </div>
  );
});
HostActionFields.displayName = 'HostActionFields';

function CapabilityFields({ action, catalog, onChange, onRefresh }: {
  action: ActionDraft;
  catalog: ActionDraft[];
  onChange: (next: ActionDraft) => void;
  onRefresh?: (next: ActionDraft) => void;
}) {
  const [searches, setSearches] = useState<Record<string, string>>({});
  const capabilityIndex = catalog.findIndex((entry) => entry.packageName === action.packageName && entry.actionId === action.actionId);
  const capability = catalog[capabilityIndex];
  const params = readObject(action.params);
  const parameters = records(capability?.parameters);

  function changeParameter(id: string, value: unknown) {
    const nextParams = { ...params };
    const nextSearches = { ...readObject(action.searches) };
    if (value === undefined) delete nextParams[id];
    else nextParams[id] = value;

    const changed = new Set([id]);
    for (let size = 0; size !== changed.size;) {
      size = changed.size;
      for (const entry of parameters) {
        const key = readText(entry.id);
        if (key && !changed.has(key) && Array.isArray(entry.dependsOn) && entry.dependsOn.some((dependency) => changed.has(String(dependency)))) {
          delete nextParams[key];
          delete nextSearches[key];
          changed.add(key);
        }
      }
    }
    onChange({ ...action, params: nextParams, searches: nextSearches });
  }

  return (
    <div className={cn(styles.root())}>
      <ChoiceField label={copy.appCapability} options={catalog.map((entry, index) => ({ value: String(index), label: `${readText(entry.appName)} · ${readText(entry.name)}` }))} placeholder={copy.chooseACapability} value={capabilityIndex < 0 ? '' : String(capabilityIndex)} required onChange={(event) => {
        const next = catalog[Number(event.target.value)];
        if (next) onChange({ ...action, packageName: next.packageName, actionId: next.actionId, params: {}, searches: {} });
      }} />
      {parameters.map((parameter) => {
        const key = readText(parameter.id);
        const label = readText(parameter.name, key);
        const dependencies = Array.isArray(parameter.dependsOn) ? parameter.dependsOn.map(String) : [];
        const optionSets = records(parameter.optionSets ?? [{ optionsFor: parameter.optionsFor, items: parameter.items }]).filter((set) => set.optionsFor && dependencies.every((dependency) => JSON.stringify(readObject(set.optionsFor)[dependency]) === JSON.stringify(params[dependency])));
        const remote = parameter.provider === 'remote';
        const multiple = parameter.type === 'multi_select';
        const choices = parameter.type === 'boolean' ? [{ value: 'true', label: copy.yes }, { value: 'false', label: copy.no }]
          : remote ? [...new Map(optionSets.flatMap((set) => readOptions(set.items)).map((option) => [option.value, option])).values()] : readOptions(parameter.items);
        const current = multiple && Array.isArray(params[key]) ? (params[key] as unknown[]).map(String) : String(params[key] ?? '');
        const required = parameter.required === true;

        function searchChoices() {
          const selected = Array.isArray(current) ? current : [current];
          const retained = optionSets.filter((set) => readOptions(set.items).some((option) => selected.includes(option.value))).map((set) => readText(set.searchText));
          const next = { ...action, searches: { ...readObject(action.searches), [key]: [...new Set([...retained, searches[key] ?? ''])] } };
          onChange(next);
          onRefresh?.(next);
        }

        return (
          <div key={key} className={cn(styles.root())}>
            {['boolean', 'select', 'multi_select'].includes(readText(parameter.type)) ? (
              <ChoiceField label={label} options={choices} placeholder={multiple ? undefined : copy.chooseAnOption} multiple={multiple} value={multiple && !Array.isArray(current) ? [] : current} disabled={remote && !optionSets.length} required={required} onChange={(event) => {
                const input = event.target;
                const value = multiple ? Array.from(input.selectedOptions, (option) => option.value) : input.value;
                changeParameter(key, value === '' ? undefined : parameter.type === 'boolean' ? value === 'true' : value);
              }} />
            ) : parameter.type === 'textarea' ? (
              <Field label={label}>{(control) => <Textarea {...control} value={String(current)} required={required} maxLength={typeof parameter.maxLength === 'number' ? parameter.maxLength : undefined} onChange={(event) => changeParameter(key, event.target.value || undefined)} />}</Field>
            ) : (
              <TextField label={label} type={parameter.type === 'number' ? 'number' : 'text'} step={parameter.type === 'number' ? 'any' : undefined} value={String(current)} required={required} maxLength={typeof parameter.maxLength === 'number' ? parameter.maxLength : undefined} onChange={(event) => changeParameter(key, event.target.value === '' ? undefined : parameter.type === 'number' ? Number(event.target.value) : event.target.value)} />
            )}
            {remote && !optionSets.length && <p className={cn(styles.help())}>{copy.selectTheRequiredValuesAnd}</p>}
            {remote && parameter.searchable === true && onRefresh && (
              <div className={cn(styles.actions())}>
                <TextField label={`Search ${label}`} type="search" maxLength={200} value={searches[key] ?? ''} onChange={(event) => setSearches({ ...searches, [key]: event.target.value })} />
                <Button variant="secondary" disabled={dependencies.some((dependency) => params[dependency] === undefined)} onClick={searchChoices}>{copy.searchChoices}</Button>
              </div>
            )}
          </div>
        );
      })}
      {onRefresh && parameters.some((parameter) => parameter.provider === 'remote') && <div className={cn(styles.actions())}><Button variant="secondary" onClick={() => onRefresh(action)}>{copy.refreshParameterChoices}</Button></div>}
    </div>
  );
}

export { ActionSequenceEditor, HostActionFields };
export type { ActionDraft, ActionSequenceEditorProps, ActionSequenceEditorRef, HostActionFieldsRef, HostEditorProps };
