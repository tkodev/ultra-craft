// Explicit sharing only. Source failures render unavailable; deployment failures
// stop the loop and leave the workspace recovery journal in charge.
export function createBeszelTileRuntime({workspace,readMetrics,intervalMs=30000}){
 let enabled=false,working=null,timer,lease,failed=false,lastResult=null;
 const status=()=>({enabled,working:!!working,lastResult});
 async function publish(stopped=false){
  const frames=await Promise.all(lease.widgets.map(async widget=>{
   let sample; if(!stopped)try{sample=await readMetrics({systemId:widget.systemId,sensor:widget.sensor});}catch{sample={status:'unavailable',systemId:widget.systemId,sensor:widget.sensor};}
   return {...widget,sample,stopped};
  }));
  await workspace.publishBeszelTiles({lease:lease.applied,frames});
  lastResult=stopped?'Beszel tile sharing paused.':'Sharing CPU, memory, disk and temperature in one tile.';
 }
 function tick(){working=publish().catch(()=>{enabled=false;failed=true;lastResult='Tile refresh stopped. Review workspace recovery and enable sharing again.';}).finally(()=>{working=null;if(enabled){timer=setTimeout(tick,intervalMs);timer.unref?.();}});return working;}
 return {status,
  async start(){lease=await workspace.appliedBeszelTiles();if(!lease.widgets.length)return status();failed=false;enabled=true;await tick();if(!enabled)throw Error('Beszel tile refresh failed');return status();},
  async stop(){enabled=false;clearTimeout(timer);await working;if(!failed&&lease?.widgets.length){working=publish(true);try{await working;}finally{working=null;lease=null;}}return status();},
  async close(){return this.stop();},
 };
}
