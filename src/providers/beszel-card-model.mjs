const percent = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? `${Math.round(value)}%` : null;

// Shared by the current image tiles and the experimental native card layout.
export function beszelCardModel({ name = 'Beszel', sample, systemId, sensor, now = Date.now(), stopped = false } = {}) {
  const age = now - sample?.observedAt;
  const fresh = !stopped && sample?.status === 'live' && sample.systemId === systemId && sample.sensor === sensor
    && Number.isFinite(age) && age >= -5000 && Number.isFinite(sample?.staleAfterMs)
    && sample.staleAfterMs > 0 && age <= Math.min(sample.staleAfterMs, 180000);
  const corehdd = sample?.zfsPools && Object.hasOwn(sample.zfsPools, 'corehdd');
  const values = fresh ? [percent(sample.cpu), percent(sample.ram), percent(corehdd ? sample.zfsPools.corehdd : sample.disk),
    typeof sample.temperature === 'number' && Number.isFinite(sample.temperature) && sample.temperature >= -100 && sample.temperature <= 300 ? `${Math.round(sample.temperature)}°C` : null] : [null, null, null, null];
  const state = stopped ? 'PAUSED' : !sample ? 'WAITING' : !fresh ? 'UNAVAILABLE' : values.every(value => value !== null) ? 'LIVE' : 'PARTIAL';
  return {
    title: String(name).replace(/[\p{Cc}]/gu, '').slice(0, 18),
    diskLabel: corehdd ? 'COREHDD' : 'DISK', values, state,
    color: state === 'LIVE' ? '#6ee7b7' : state === 'PARTIAL' ? '#fbbf24' : '#94a3b8',
    time: Number.isFinite(sample?.observedAt) && Math.abs(sample.observedAt) <= 8640000000000000
      ? new Date(sample.observedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '',
  };
}
