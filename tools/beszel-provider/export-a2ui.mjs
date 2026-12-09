import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createBeszelA2uiCard, createBeszelA2uiUpdate } from '../../src/providers/beszel-a2ui.mjs';

const directory = resolve(process.argv[2] ?? 'artifacts/beszel-a2ui-prototype');
const now = Date.parse('2026-12-09T17:00:00Z');
// Deliberately synthetic: this export has no credentials or live system IDs.
const hosts = [
  ['arcturus', 'Arcturus', 12, 33, 11, 43, undefined],
  ['regulus', 'Regulus', 24, 58, 42, 51, 8],
  ['sirius', 'Sirius', 7, 46, 65, 39, 99],
].map(([systemId, name, cpu, ram, disk, temperature, pool]) => ({ name, systemId, sensor: 'cpu-package', now,
  sample: { systemId, sensor: 'cpu-package', status: 'live', observedAt: now, staleAfterMs: 90000,
    cpu, ram, disk, temperature, ...(pool === undefined ? {} : { zfsPools: { corehdd: pool } }) },
}));
const items = hosts.map(createBeszelA2uiCard);
const update = (host, index) => createBeszelA2uiUpdate({ ...host, layoutId: items[index].layoutId,
  instanceId: items[index].layoutId }); // The isolated renderer uses layout IDs as demo instances.
const bundle = { synthetic: true, width: 261, height: 240, items,
  updates: hosts.map((host, index) => update({ ...host, sample: { ...host.sample, cpu: 0, temperature: 0 } }, index)),
  unavailable: hosts.map((host, index) => update({ ...host, now: now + 180001 }, index)),
};
await mkdir(directory, { recursive: true });
await writeFile(resolve(directory, 'cards.json'), `${JSON.stringify(bundle, null, 2)}\n`);
console.log(`Wrote ${items.length} synthetic A2UI cards to ${resolve(directory, 'cards.json')}`);
