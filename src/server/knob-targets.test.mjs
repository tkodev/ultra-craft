import test from 'node:test';import assert from 'node:assert/strict';
import {readKnobTargets,profileKnobIntegrationTargets} from './knob-targets.mjs';
test('Knob discovery reads only supported integration branches and filters private metadata',async()=>{
 const calls=[],targets=await readKnobTargets({request:async(act,data)=>{calls.push([act,data]);return {code:200,data:data==='light'?[{id:'lamp',name:'Lamp',type:'LIGHT_HS_TEMP',last:true,private:'secret'}]:[]};}});
 assert.deepEqual(calls,[[1617,'light'],[1617,'air'],[1617,'fan'],[1617,'curtain'],[1617,'audio_player']]);assert.deepEqual(targets,[{id:'lamp',name:'Lamp',type:'LIGHT_HS_TEMP'}]);
 assert.deepEqual(profileKnobIntegrationTargets([{module:[{productId:268435458,config:{clockwise:{id:'lamp',type:'LIGHT_HS_TEMP'},counterclockwise:{id:'local:volume',type:'LOCAL_VOLUME'}}}]}]),[{id:'lamp',type:'LIGHT_HS_TEMP'}]);
});
test('Knob discovery rejects wrong branch types, duplicate identities and malformed leaves',async()=>{
 const valid={id:'lamp',name:'Lamp',type:'LIGHT_HS_TEMP',last:true};for(const invalid of [{...valid,type:'PC_VOLUME'},{...valid,last:false},{...valid,id:'../a'},{...valid,name:'bad\nname'}])await assert.rejects(readKnobTargets({request:async()=>({code:200,data:[invalid]})}));
 await assert.rejects(readKnobTargets({request:async()=>({code:200,data:[valid,valid]})}));
});
