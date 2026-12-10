export interface MetricReadings {
  cpu: number | null;
  ram: number | null;
  temperature: number | null;
  sensors: Record<string, number>;
}

export type MetricsStatus = 'unconfigured' | 'error' | 'waiting' | 'stale' | 'live';

export interface MetricsSource<Kind extends string = string, Readings extends MetricReadings = MetricReadings> {
  id: Kind;
  name: string;
  kind: Kind;
  configured: boolean;
  error: string | null;
  observedAt: number | null;
  staleAfterMs: number;
  metrics: Readings;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readProperty(value: unknown, key: string): unknown {
  return (value as Record<string, unknown> | null | undefined)?.[key];
}

export function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function percent(value: unknown): number | null {
  const n = finite(value);
  return n !== null && n >= 0 && n <= 100 ? n : null;
}

export function memoryPercent(totalValue: unknown, availableValue: unknown): number | null {
  const total = finite(totalValue);
  const available = finite(availableValue);
  if (total === null || total <= 0 || available === null || available < 0 || available > total) return null;
  return (1 - available / total) * 100;
}

export function truenasMetrics(fields: unknown, sensor = '') {
  if (!isRecord(fields)) throw new Error('Invalid TrueNAS event');
  const cpu = fields.cpu;
  const sensors = Object.fromEntries(Object.entries<unknown>(Object(cpu)).flatMap(([key, core]) => {
    const temperature = finite(readProperty(core, 'temp'));
    return temperature === null ? [] : [[key, temperature] as const];
  }));
  const temperatures = Object.values(sensors);
  return {
    cpu: percent(readProperty(readProperty(cpu, 'cpu'), 'usage')),
    ram: memoryPercent(readProperty(fields.memory, 'physical_memory_total'), readProperty(fields.memory, 'physical_memory_available')),
    temperature: sensor ? (sensors[sensor] ?? null) : (temperatures.length ? Math.max(...temperatures) : null),
    sensors,
  };
}

export function snapshot<Kind extends string, Readings extends MetricReadings>(source: MetricsSource<Kind, Readings>, now = Date.now()) {
  const age = source.observedAt === null ? null : now - source.observedAt;
  const status: MetricsStatus = !source.configured ? 'unconfigured' : source.error ? 'error'
    : age === null ? 'waiting' : age < -5000 || age > source.staleAfterMs ? 'stale' : 'live';
  return { id: source.id, name: source.name, kind: source.kind, status, error: source.error,
    observedAt: source.observedAt, staleAfterMs: source.staleAfterMs, ...source.metrics };
}
