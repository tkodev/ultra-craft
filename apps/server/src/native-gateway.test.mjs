import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {serializeGatewayModules, previewNativeGateway, allocateModuleAddress,
  parseModuleDiscovery, parseModulePairingResult, reviewNativeModuleReferences} from './native-gateway.mjs';

const moduleRow = (id, overrides = {}) => ({id, columns: {gatewayType: 'can', name: 'Sense Cube',
  sn: id.toString(16).padStart(16, '0'), workMode: 1, productId: 268435460, netId: id,
  extraConfig: {unknown: ['preserve', {nested: true}]}, ...overrides}});

test('complete gateway serializer groups endpoints, keeps native UIDs and preserves extra configuration', () => {
  const rows = [moduleRow(8), moduleRow(5, {gatewayType: 'mesh', productId: 268435461, netId: 8})];
  const before = structuredClone(rows), request = serializeGatewayModules(rows);
  assert.deepEqual(request, {act: 30300, data: {
    canGateway: {endpoints: [{interfaceType: 'can', uid: '8', name: 'Sense Cube', serialNumber: '0000000000000008',
      workMode: 1, productId: 268435460, netId: 8, extraConfig: rows[0].columns.extraConfig}]},
    meshGateway: {endpoints: [{interfaceType: 'mesh', uid: '5', name: 'Sense Cube', serialNumber: '0000000000000005',
      workMode: 1, productId: 268435461, netId: 8, extraConfig: rows[1].columns.extraConfig}]},
  }});
  request.data.canGateway.endpoints[0].extraConfig.unknown[1].nested = false;
  assert.deepEqual(rows, before);
  assert.deepEqual(serializeGatewayModules([]), {act: 30300, data: {canGateway: {endpoints: []}, meshGateway: {endpoints: []}}});
  assert.equal(serializeGatewayModules([moduleRow(8, {extraConfig: undefined})]).data.canGateway.endpoints[0].extraConfig, null);
});

test('gateway serializer rejects ambiguous identities and unsupported interfaces instead of silently omitting them', () => {
  for (const rows of [
    [moduleRow(8), moduleRow(8)], [moduleRow(8), moduleRow(9, {sn: '0000000000000008'})],
    [moduleRow(8), moduleRow(9, {netId: 8})], [moduleRow(8, {gatewayType: 'CAN'})],
    [moduleRow(8, {sn: 'bad'})], [moduleRow(8, {productId: 268435456})],
    [moduleRow(8, {workMode: 2})], [moduleRow(8, {netId: -1})],
    [moduleRow(8, {extraConfig: {invalid: NaN}})], [moduleRow(8, {extraConfig: {invalid: 1n}})],
  ]) assert.throws(() => serializeGatewayModules(rows));
  assert.throws(() => serializeGatewayModules([moduleRow(8, {sn: 'abcdef0000000008'}), moduleRow(9, {sn: 'ABCDEF0000000008'})]));
});

test('address allocation preserves the desktop preferred/CAN rules and caps mesh fallback at the device limit', () => {
  assert.equal(allocateModuleAddress('can', [1, 2], 75), 75);
  assert.equal(allocateModuleAddress('can', [1, 2, 75], 75), 3);
  assert.equal(allocateModuleAddress('can', [], 126), 126);
  assert.equal(allocateModuleAddress('can', [], 127), 1);
  assert.equal(allocateModuleAddress('mesh', [3, 5, 7]), 9);
  assert.equal(allocateModuleAddress('mesh', [], 2), 2);
  const canFull = Array.from({length: 125}, (_, i) => i + 1);
  assert.throws(() => allocateModuleAddress('can', canFull), /No supported/);
  assert.equal(allocateModuleAddress('can', canFull, 126), 126);
  const meshFull = Array.from({length: 127}, (_, i) => 3 + i * 2);
  assert.equal(allocateModuleAddress('mesh', meshFull.slice(0, -1)), 255);
  assert.throws(() => allocateModuleAddress('mesh', meshFull), /No supported/);
});

test('discovery and pairing completion require validated event envelopes and the expected device', () => {
  const data = {interfaceType: 'mesh', serialNumber: '000000000000000a', workMode: 1, productId: 268435461, netId: 3};
  assert.deepEqual(parseModuleDiscovery({act: 30102, code: 200, data}), {...data, extraConfig: null});
  assert.throws(() => parseModuleDiscovery({act: 30100, code: 200, data}));
  const result = errorCode => ({act: 30104, code: 200, data: {serialNumber: data.serialNumber, errorCode}});
  assert.deepEqual(parseModulePairingResult(result(0), '000000000000000A'), {paired: true, errorCode: 0});
  assert.deepEqual(parseModulePairingResult(result(255), data.serialNumber), {paired: false, errorCode: 255});
  assert.throws(() => parseModulePairingResult(result(0), '000000000000000b'));
  assert.throws(() => parseModulePairingResult({...result(0), act: 30103}, data.serialNumber));
  assert.throws(() => parseModulePairingResult(result(undefined), data.serialNumber));
});

test('native review is read-only, excludes device serials and reports known references without promising safe removal', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-gateway-review-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const path = join(directory, 'project.umpf'), db = new DatabaseSync(path);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER); CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB)');
  const put = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  put.run(2, 'profile', null, '{"name":"Home"}', '{"moduleConfigList":[{"serialNo":"0000000000000008","config":[]}]}', 0);
  put.run(8, 'module', null, JSON.stringify(moduleRow(8).columns), '{"profiles":{"profile_2":{}}}', 0);
  put.run(9, 'profileCbWidget', '2', '{}', '{"moduleUid":"8","deploymentData":{"type":"SENSE_CUBE","param":{"uid":"8"}}}', 0);
  put.run(10, 'automation', null, '{}', '{"triggers":[{"type":"DEVICE_STATE","params":{"id":"8"}}],"unknown":{"module":"8"}}', 0);
  db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(8, 'private-name', Buffer.from('private-data'));
  db.close();
  const before = await readFile(path), preview = previewNativeGateway(path), review = reviewNativeModuleReferences(path, 8);
  assert.equal(preview.request.data.canGateway.endpoints.length, 1);
  assert.equal(JSON.stringify(preview.review).includes('0000000000000008'), false);
  assert.equal(preview.review.deploymentAvailable, false);
  assert.equal(preview.review.baselineSource, 'native-project');
  assert.deepEqual(review.references.map(item => item.field), ['data.moduleConfigList.0.serialNo', 'data.moduleUid', 'data.deploymentData.param.uid', 'data.triggers.0.params.id']);
  assert.deepEqual(review.profileConfigurations, ['profile_2']);
  assert.equal(review.ownedAttachmentCount, 1);
  assert.equal(review.removalAvailable, false);
  assert.equal(JSON.stringify(review).includes('private-'), false);
  assert.throws(() => reviewNativeModuleReferences(path, 99), /Unknown module/);
  assert.deepEqual(await readFile(path), before);
});
