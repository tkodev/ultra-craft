import {createHash} from 'node:crypto';

const unavailable = 'Device profile readback unavailable';
const profileIdValid = id => typeof id === 'string' && id.length <= 200 && id.trim().length > 0;

function normalizeLabels(data, idField, nameField) {
  if (!Array.isArray(data) || data.length > 1000) throw Error(unavailable);
  const labels = new Map();
  for (const entry of data) {
    const id = entry?.[idField], name = entry?.[nameField];
    if (!profileIdValid(id) || typeof name !== 'string' || name.length > 200 || labels.has(id)) throw Error(unavailable);
    labels.set(id,name);
  }
  return [...labels.keys()].sort().map(id => ({id,name:labels.get(id)}));
}

export function profileLabels(data) {
  return normalizeLabels(data,'value','label');
}

function changesFor(deviceProfiles, localProfiles) {
  const device = new Map(deviceProfiles.map(profile => [profile.id,profile.name]));
  const local = new Map(localProfiles.map(profile => [profile.id,profile.name]));
  return [...new Set([...device.keys(),...local.keys()])].sort().flatMap(id => {
    const deviceName = device.get(id) ?? null;
    const localName = local.get(id) ?? null;
    if (deviceName === localName) return [];
    const kind = deviceName === null ? 'added' : localName === null ? 'removed' : 'renamed';
    return [{id,kind,deviceName,localName}];
  });
}

export function profileListConflicts(previousLabels, liveLabels, selectedProfileId) {
  const previous = normalizeLabels(previousLabels,'id','name');
  const live = normalizeLabels(liveLabels,'id','name');
  const selected = Number.isSafeInteger(selectedProfileId) && selectedProfileId > 0
    ? `profile_${selectedProfileId}` : selectedProfileId;
  const knownSelection = typeof selected === 'string' && /^profile_[1-9]\d*$/u.test(selected)
    && previous.some(profile => profile.id === selected);
  return changesFor(live,previous).filter(change => !knownSelection || change.id !== selected);
}

export function profileSyncReview({revision,serialNo,deviceProfiles,activeProfileId = null,localProfiles}) {
  if (typeof revision !== 'string' || !revision || typeof serialNo !== 'string' || !serialNo) throw Error('Invalid profile sync context');
  if (activeProfileId !== null && !profileIdValid(activeProfileId)) throw Error(unavailable);
  const profiles = normalizeLabels(deviceProfiles,'id','name');
  const local = normalizeLabels(localProfiles,'id','name');
  const fingerprint = JSON.stringify({revision,serialNo,deviceProfiles:profiles,activeProfileId});
  return {
    revision,deviceRevision:createHash('sha256').update(fingerprint).digest('hex'),checkedAt:new Date().toISOString(),
    profiles,activeProfileId,changes:changesFor(profiles,local),
  };
}
