import { beszelCardModel } from './beszel-card-model.mjs';

// Contract recovered from UltraPulse 1.0.346. Host rendering is not yet accepted.
const version = 'v0.9.1';
const catalogId = 'https://a2ui.org/specification/v0_9_1/catalogs/basic/catalog.json';
const binding = field => ({ path: `/${field}` });

function identity(systemId) {
  if (typeof systemId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(systemId)) throw new Error('Choose a valid Beszel system');
  return `ultra-craft-beszel-${systemId}`;
}

export function beszelA2uiData(input) {
  const { title, diskLabel, values, state, time } = beszelCardModel(input);
  return { title, diskLabel, cpu: values[0] ?? '—', memory: values[1] ?? '—', disk: values[2] ?? '—',
    temperature: values[3] ?? '—', status: state, observedTime: time };
}

export function createBeszelA2uiCard(input) {
  const layoutId = identity(input.systemId);
  const components = [
    { id: 'root', component: 'Card', child: 'body', style: {
      background: { color: '#FF1E1E1E', cornerRadius: 24 }, padding: [18, 16, 18, 16], clipToOutline: true,
    } },
    { id: 'body', component: 'Column', children: ['title', 'topRow', 'bottomRow', 'footer'], justify: 'spaceBetween', align: 'stretch' },
    { id: 'title', component: 'Text', text: binding('title'), style: { textSize: 18, textColor: '#EEF2FF' } },
    { id: 'topRow', component: 'Row', children: ['cpuCell', 'memoryCell'], justify: 'stretch', align: 'start' },
    { id: 'bottomRow', component: 'Row', children: ['diskCell', 'temperatureCell'], justify: 'stretch', align: 'start' },
    { id: 'footer', component: 'Row', children: ['status', 'observedTime'], justify: 'spaceBetween', align: 'center' },
    { id: 'status', component: 'Text', text: binding('status'), style: { textSize: 11, textColor: '#AAB4C5' } },
    { id: 'observedTime', component: 'Text', text: binding('observedTime'), style: { textSize: 11, textColor: '#AAB4C5' } },
  ];
  for (const [field, label, color] of [['cpu', 'CPU', '#93C5FD'], ['memory', 'MEMORY', '#C4B5FD'],
    ['disk', binding('diskLabel'), '#5EEAD4'], ['temperature', 'TEMP', '#FDBA74']]) {
    components.push(
      { id: `${field}Cell`, component: 'Column', children: [`${field}Label`, `${field}Value`], align: 'start' },
      { id: `${field}Label`, component: 'Text', text: label, style: { textSize: 11, textColor: '#AAB4C5' } },
      { id: `${field}Value`, component: 'Text', text: binding(field), style: { textSize: 29, textColor: color } },
    );
  }
  return { layoutId, cardId: layoutId, name: `${beszelA2uiData(input).title} · Beszel`, width: 261, ui: [
    { version, createSurface: { surfaceId: layoutId, catalogId, sendDataModel: true } },
    { version, updateComponents: { surfaceId: layoutId, components } },
    { version, updateDataModel: { surfaceId: layoutId, value: beszelA2uiData(input) } },
  ] };
}

// Use the instance ID provided by a2ui_render, not the catalog's layout ID.
export function createBeszelA2uiUpdate({ instanceId, layoutId, ...input }) {
  if (typeof instanceId !== 'string' || !instanceId || instanceId.length > 256) throw new Error('A host render instance is required');
  if (layoutId !== identity(input.systemId)) throw new Error('Beszel system does not match this card layout');
  const timestamp = input.now ?? Date.now();
  if (!Number.isFinite(timestamp)) throw new Error('A valid update time is required');
  return { instanceId, layoutId, timestamp, incremental: false,
    dataModel: JSON.stringify({ version, updateDataModel: { surfaceId: instanceId, value: beszelA2uiData({ ...input, now: timestamp }) } }),
  };
}
