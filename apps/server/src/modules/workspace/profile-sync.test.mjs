import assert from 'node:assert/strict';
import test from 'node:test';
import {profileLabels,profileListConflicts,profileSyncReview} from './profile-sync.mjs';

const home = {id:'profile_1',name:'Home'};
const servers = {id:'profile_2',name:'Servers'};
const travel = {id:'profile_3',name:'Travel'};
const deviceOnly = {id:'profile_4',name:'Device profile'};
const native = ({id,name}) => ({value:id,label:name});

test('profile labels are sorted and retain only IDs and names', () => {
  const input = [servers,{id:'profile_12',name:''},{...home,name:'Servers'},travel];
  assert.deepEqual(profileLabels(input.map(p => ({...native(p),token:'private-token'}))),[input[2],input[1],input[0],input[3]]);
  assert.deepEqual(profileLabels([]),[]);
});

test('profile labels reject malformed records, duplicate IDs and oversized responses', () => {
  const valid = native(home);
  const invalid = [null,{},[null],[{...valid,value:''}],[{...valid,value:'   '}],[{...valid,value:'x'.repeat(201)}],
    [{...valid,label:123}],[{...valid,label:'x'.repeat(201)}],Array(1),[valid,{...valid,label:'private-field'}],
    Array.from({length:1001},(_,i) => ({value:String(i),label:''}))];
  for (const data of invalid) assert.throws(() => profileLabels(data),{message:'Device profile readback unavailable'});
});

test('saving a selected profile ignores its own external rename or removal without suppressing other conflicts', () => {
  const previous = [home,servers];
  const live = [{...home,name:'Home on CoreBAR'},servers];
  assert.deepEqual(profileListConflicts(previous,live,1),[]);
  assert.deepEqual(profileListConflicts(previous,[servers],'profile_1'),[]);
  assert.deepEqual(profileListConflicts(previous,[{...servers,name:'Servers on CoreBAR'}],1),[
    {id:servers.id,kind:'renamed',deviceName:'Servers on CoreBAR',localName:'Servers'},
  ]);
  assert.deepEqual(profileListConflicts(previous,[home],1),[
    {id:servers.id,kind:'added',deviceName:null,localName:'Servers'},
  ]);
  assert.deepEqual(profileListConflicts(previous,live,null),[
    {id:home.id,kind:'renamed',deviceName:'Home on CoreBAR',localName:'Home'},
  ]);
  assert.deepEqual(previous,[home,servers]);
  assert.deepEqual(live,[{id:'profile_1',name:'Home on CoreBAR'},servers]);
});

test('a newly observed profile ID is always an external conflict', () => {
  const unknown = {id:deviceOnly.id,kind:'removed',deviceName:deviceOnly.name,localName:null};
  assert.deepEqual(profileListConflicts([home],[home,deviceOnly],1),[unknown]);
  assert.deepEqual(profileListConflicts([home],[home,deviceOnly],4),[unknown]);
  assert.throws(() => profileListConflicts([home,home],[home],1),/readback unavailable/);
});

test('sync review gives a stable change list and binds device revision to the current observation', () => {
  const input = {revision:'working-revision',serialNo:'private-device-serial',activeProfileId:home.id,
    deviceProfiles:[deviceOnly,servers,{...home,extra:'private-field'}],localProfiles:[travel,{...servers,name:'Work'},home]};
  const review = profileSyncReview(input);
  assert.equal(review.revision,input.revision);
  assert.equal(review.activeProfileId,home.id);
  assert.equal(new Date(review.checkedAt).toISOString(),review.checkedAt);
  assert.match(review.deviceRevision,/^[a-f\d]{64}$/u);
  assert.deepEqual(review.profiles,[home,servers,deviceOnly]);
  assert.deepEqual(review.changes,[
    {id:servers.id,kind:'renamed',deviceName:'Servers',localName:'Work'},
    {id:travel.id,kind:'added',deviceName:null,localName:'Travel'},
    {id:deviceOnly.id,kind:'removed',deviceName:'Device profile',localName:null},
  ]);
  assert.doesNotMatch(JSON.stringify(review),/private-/u);
  assert.equal(profileSyncReview({...input,deviceProfiles:[...input.deviceProfiles].reverse()}).deviceRevision,review.deviceRevision);
  for (const changed of [{revision:'new-revision'},{serialNo:'different-device'},{activeProfileId:null},
    {activeProfileId:servers.id},{deviceProfiles:[{...home,name:'Renamed'},servers,deviceOnly]}]) {
    assert.notEqual(profileSyncReview({...input,...changed}).deviceRevision,review.deviceRevision);
  }
  assert.throws(() => profileSyncReview({...input,activeProfileId:2}),/readback unavailable/);
});
