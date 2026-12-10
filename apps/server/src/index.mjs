import {captureDeviceScreen} from './device-screen.mjs';
import {existsSync} from 'node:fs';
import {createBeszelTemperaturePublisher} from './providers/beszel-temperature.mjs';
import {createSelectableMetrics} from './selectable-metrics.mjs';
import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { discoverCorebar } from '@ultra-craft/corebar/corebar';
import { createCorebarManager } from './corebar-manager.mjs';
import { createConfigurationService, configurationLimit } from './configuration.mjs';
import { createNativeWorkspace } from './native-workspace.mjs';
import { createHash } from 'node:crypto';
import { createStore } from './store.mjs';
import {createMarketplace} from './marketplace.mjs';
import { createHardwareSettings } from './hardware-settings.mjs';
import { createConnections } from './connections.mjs';

export function createApp(config, dependencies = {}) {
  const artifacts=dependencies.artifactsDirectory??fileURLToPath(new URL('../../../artifacts',import.meta.url));
  const stateStore=dependencies.stateStore;
  const temperatureConfigFile=resolve(artifacts,'beszel-temperature.json');
  const temperatureConfigured=dependencies.temperatureConfigured??(!stateStore&&existsSync(temperatureConfigFile));
  const connections = createConnections(config, {...dependencies,...(stateStore?{stateFile:dependencies.stateFile??resolve(artifacts,'connections.json'),stateStore}:{})});
  const corebar = dependencies.corebarManager ?? createCorebarManager(config.corebarHost, { discover: dependencies.discoverCorebar ?? discoverCorebar, ...(stateStore?{stateFile:resolve(artifacts,'corebar-auth.json'),settingsFile:resolve(artifacts,'corebar-device.json'),stateStore}:{}) });
  const marketplace=dependencies.marketplace??createMarketplace({stateStore,directory:resolve(artifacts,'store/packages')});
  const configuration=createConfigurationService({stateStore,directory:resolve(artifacts,'configurations'),source:config.nativeProjectFile,device:corebar,factory:source=>{
   const nativeKey=createHash('sha256').update(source||'').digest('hex').slice(0,16);
   const workspace=dependencies.nativeWorkspace??createNativeWorkspace({stateStore,source,workingCopy:resolve(artifacts,`native-editor-${nativeKey}.umpf`),directory:resolve(artifacts,`native-workspace-${nativeKey}`),device:corebar,browserAppConfiguration:dependencies.browserAppConfiguration});
   const store=dependencies.store??createStore({stateStore,directory:resolve(artifacts,'store'),device:corebar,workspace,marketplace,metrics:createSelectableMetrics({device:corebar,workspace,readBeszelMetrics:input=>connections.beszelSystemMetrics(input),macMetricsAvailable:dependencies.macMetricsAvailable,...(temperatureConfigured?{temperature:createBeszelTemperaturePublisher({readMetrics:input=>connections.beszelSystemMetrics(input),configFile:temperatureConfigFile,stateStore})}:{})})});
   return {configured:Boolean(source),workspace,store,hardware:dependencies.hardwareSettings??createHardwareSettings({stateStore,directory:resolve(artifacts,`hardware-settings-${nativeKey}`),device:corebar,workspace,operationStatus:()=>store.status()})};
  }});
  async function handle(req,res,context,configurationApi) {
    const {workspace:nativeWorkspace,store,hardware}=context;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
    const host = req.headers.host ?? '';
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) { res.writeHead(403); return res.end('Local access only'); }
    if (req.headers['sec-fetch-site'] === 'cross-site') { res.writeHead(403); return res.end('Local access only'); }
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { res.writeHead(400); return res.end(); }
    if(pathname==='/api/marketplace/media'){
      if(req.method!=='GET'){res.writeHead(405);return res.end();}
      try{
        const params=new URL(req.url,'http://localhost').searchParams,index=params.get('index');
        if(!/^[0-6]$/.test(index))throw Error();
        const bytes=await marketplace.media({kind:params.get('kind'),id:params.get('id'),sha256:params.get('sha256'),index:Number(index)});
        res.setHeader('Content-Type','image/png');return res.end(bytes);
      }catch{res.writeHead(404);return res.end('Catalog image unavailable');}
    }
    if(pathname==='/api/device/screen'){
      if(req.method!=='POST'){res.writeHead(405);return res.end();}
      if(req.headers.origin!==`http://${host}`){res.writeHead(403);return res.end();}
      try{
        const status=await corebar.status();
        if(!status.paired)throw Error('Pair CoreBAR first');
        const bytes=await (dependencies.captureDeviceScreen??captureDeviceScreen)(status.host);
        res.setHeader('Content-Type','image/png');res.setHeader('X-Captured-At',new Date().toISOString());return res.end(bytes);
      }catch{res.writeHead(503,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Screen capture unavailable. Wireless ADB must already be enabled and connected. No debugging settings were changed.'}));}
    }
    if(pathname==='/api/workspace/preview'){
      if(req.method!=='GET'){res.writeHead(405);return res.end();}
      try{
        const query=new URL(req.url,'http://localhost').searchParams;
        const bytes=await nativeWorkspace.previewAsset({kind:query.get('kind'),id:Number(query.get('id')),buttonId:Number(query.get('buttonId')),pressed:query.get('pressed')==='true'});
        res.setHeader('Content-Type','image/png');return res.end(bytes);
      }catch{res.writeHead(404);return res.end('Saved preview unavailable');}
    }
    if(pathname.startsWith('/api/configuration')){
      res.setHeader('Content-Type','application/json');
      if(req.headers.origin&&req.headers.origin!==`http://${host}`){res.writeHead(403);return res.end();}
      try{
        if(req.method==='GET'&&pathname==='/api/configuration')return res.end(JSON.stringify(await configurationApi.view()));
        if(req.method!=='POST'||!['/api/configuration/preview','/api/configuration/activate'].includes(pathname)){res.writeHead(405);return res.end();}
        const limit=pathname.endsWith('/preview')?configurationLimit:10000;const chunks=[];let size=0;
        for await(const chunk of req){size+=chunk.length;if(size>limit)throw Error('Upload too large');chunks.push(chunk);}
        const bytes=Buffer.concat(chunks);const result=pathname.endsWith('/preview')?await configurationApi.prepare(bytes):await configurationApi.activate(JSON.parse(bytes.toString('utf8')));
        return res.end(JSON.stringify(result));
      }catch{res.writeHead(400);return res.end(JSON.stringify({error:'Cannot import or switch configuration. Use a closed .umpf export under 20 MB, stop Mac actions and metrics, wait for installs, resolve recovery, and review the file again.'}));}
    }
    if(pathname==='/api/automation'||pathname.startsWith('/api/automation/')){
      res.setHeader('Content-Type','application/json');
      if(req.headers.origin&&req.headers.origin!==`http://${host}`){res.writeHead(403);return res.end();}
      try{
        if(req.method==='GET'&&pathname==='/api/automation')return res.end(JSON.stringify(context.configured?await nativeWorkspace.automation():{configured:false}));
        const action=pathname.slice('/api/automation/'.length);
        if(req.method!=='POST'||!['refresh-devices','refresh-actions','refresh-apps','add','update','rename','toggle','remove','reorder','confirm-baseline','deploy','restore','verify'].includes(action)){res.writeHead(405);return res.end();}
        const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>32000)throw Error('Request too large');chunks.push(chunk);}
        return res.end(JSON.stringify(await nativeWorkspace.automation(action,JSON.parse(Buffer.concat(chunks).toString('utf8')))));
      }catch(error){const safe=new Set(['Refresh eligible CoreBAR apps before configuring this trigger','An app trigger is no longer available on CoreBAR','App trigger metadata unavailable','Automation triggers must be distinct','Provide 1 to 20 automation triggers','CoreBAR brightness and volume must be 1 to 100 percent','Automation source and destination profiles must differ','Automation changed. Review the latest state first','Verify or restore the pending automation change before continuing','Confirm replacing all automation with an empty rule list']);res.writeHead(400);return res.end(JSON.stringify({error:safe.has(error.message)?error.message:'Cannot complete automation request. Review the current configuration, confirmations and recovery status.'}));}
    }
    if(pathname==='/api/settings'||pathname.startsWith('/api/settings/')){
      res.setHeader('Content-Type','application/json');
      if(req.headers.origin&&req.headers.origin!==`http://${host}`){res.writeHead(403);return res.end();}
      try{
        if(req.method==='GET'&&pathname==='/api/settings')return res.end(JSON.stringify(context.configured || dependencies.hardwareSettings ? await hardware.review() : {configured:false}));
        const action=pathname.slice('/api/settings/'.length);
        if(req.method!=='POST'||!['restart','screensaver','restore-screensaver','sensitivity','restore-sensitivity'].includes(action)){res.writeHead(405);return res.end();}
        const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>10000)throw new Error();chunks.push(chunk);}
        return res.end(JSON.stringify(await hardware.change(action,JSON.parse(Buffer.concat(chunks).toString('utf8')))));
      }catch{res.writeHead(400);return res.end(JSON.stringify({error:'Settings operation failed. Refresh the current values, check the device, and review recovery status before retrying.'}));}
    }
    if (pathname.startsWith('/api/store/')) {
      res.setHeader('Content-Type','application/json');
      if(req.headers.origin && req.headers.origin!==`http://${host}`){res.writeHead(403);return res.end();}
      try {
        const action=pathname.slice('/api/store/'.length);
        if(req.method==='GET'&&action==='status')return res.end(JSON.stringify(await store.status()));
        if(req.method==='GET'&&action==='catalog'){
          const query=new URL(req.url,'http://localhost').searchParams;
          return res.end(JSON.stringify(await store.list(query.get('kind'),Number(query.get('page')||1),query.get('keyword')||'')));
        }
        if(req.method!=='POST'||!['download','install','uninstall','inspect','register','enable','enable-metrics'].includes(action)){res.writeHead(405);return res.end();}
        const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>10000)throw new Error();chunks.push(chunk);}
        const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        return res.end(JSON.stringify(await store[action](input)));
      }catch(error){
        const safe=new Set([
          'Text entry requires macOS Accessibility access for Ultra Craft’s text-input helper or the app launching Ultra Craft. Grant access in System Settings, then enable text entry again.',
          'Build the text-entry helper with node scripts/build-host-text.mjs before enabling text entry.',
          'Apply a supported host-action button first, then enable its matching action type.',
          'Text entry is supported only on macOS',
          'Build the macOS metrics helper with node scripts/build-host-metrics.mjs before enabling metrics',
          'Apply a native host metrics widget before enabling metrics',
          'Native host metrics currently require macOS',
          'Mac metrics require a local macOS server',
        ]);
        res.writeHead(400);return res.end(JSON.stringify({error:safe.has(error.message)?error.message:'Store operation failed. Refresh the catalog/status, check the device, and retry explicitly.'}));
      }
    }
    if (pathname.startsWith('/api/connections')) {
      res.setHeader('Content-Type', 'application/json');
      if (req.headers.origin && req.headers.origin !== `http://${host}`) { res.writeHead(403); return res.end(); }
      try {
        if (pathname === '/api/connections' && req.method === 'GET') return res.end(JSON.stringify(connections.settings()));
        if (pathname === '/api/connections/beszel/metrics' && req.method === 'GET') {
          const params=new URL(req.url,'http://localhost').searchParams;
          return res.end(JSON.stringify(await connections.beszelSystemMetrics({systemId:params.get('systemId'),sensor:params.get('sensor')??''})));
        }
        if (pathname === '/api/connections/beszel/systems' && req.method === 'GET') return res.end(JSON.stringify({ systems: await connections.beszelSystems() }));
        if (req.method !== 'POST' || !['/api/connections/truenas','/api/connections/beszel','/api/connections/beszel/login'].includes(pathname)) { res.writeHead(405); return res.end(); }
        const chunks = []; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size > 32000) throw new Error(); chunks.push(chunk); }
        const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const result = pathname.endsWith('/login') ? await connections.loginBeszel(input) : await connections.update(pathname.split('/').at(-1), input);
        return res.end(JSON.stringify(result));
      } catch { res.writeHead(400); return res.end(JSON.stringify({ error: 'Cannot save or verify this connection. Check its address, credentials, and TLS trust.' })); }
    }
    if (pathname.startsWith('/api/native-project') || pathname.startsWith('/api/workspace')) {
      if (req.headers.origin && req.headers.origin !== `http://${host}`) { res.writeHead(403); return res.end(); }
      res.setHeader('Content-Type', 'application/json');
      try {
        if (req.method === 'GET' && ['/api/workspace', '/api/native-project'].includes(pathname)) {
          const view = context.configured ? await nativeWorkspace.review() : { configured: false };
          return res.end(JSON.stringify(pathname === '/api/native-project' && view.configured ? view.project : view));
        }
        if (pathname === '/api/workspace/module-preparation' && req.method === 'GET') return res.end(JSON.stringify(await nativeWorkspace.modulePreparation()));
        if (pathname === '/api/workspace/modules' && req.method === 'GET') return res.end(JSON.stringify(await nativeWorkspace.modules()));
        if (pathname === '/api/workspace/apps' && req.method === 'GET') return res.end(JSON.stringify({ apps: await nativeWorkspace.apps() }));
        if (['/api/native-project/export', '/api/workspace/export'].includes(pathname) && req.method === 'GET') {
          const bytes = await nativeWorkspace.export();
          res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="Ultra-Craft.umpf"' });
          return res.end(bytes);
        }
        const action = pathname.slice('/api/workspace/'.length);
        if (req.method !== 'POST' || !pathname.startsWith('/api/workspace/') || !['configure-weather','prepare-module','add-shortcut-widget','refresh-knob-targets','add-host-widget','add-beszel-widget','configure-host-widget','module-actions','profile-presentation','refresh-scene-actions','knob-binding','refresh-integrations','add-integration-widget','add-scene-card','configure-scene-card','select-profile','sense-profile','add-plugin-group','confirm-module-reload','plugin-shortcut','remove-plugin','delete-profile','rename-module','reorder-modules','remove-module','add-native','configure-native','open-app','confirm-baseline','save-profile','deploy','restore','create','rename','default','reorder','widget-name','remove-widget','add-app','add-plugin','plugin-scale','dot-profile','reset'].includes(action)) { res.writeHead(405); return res.end(); }
        const chunks = []; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size > (action === 'profile-presentation' ? 710000 : action === 'prepare-module' ? 4*1024*1024 : 10000)) throw new Error('Request too large'); chunks.push(chunk); }
        const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const result = action === 'prepare-module' ? await nativeWorkspace.modulePreparation(input) : action === 'refresh-knob-targets' ? await nativeWorkspace.refreshKnobTargets(input) : action === 'refresh-scene-actions' ? await nativeWorkspace.refreshSceneActions(input) : action === 'refresh-integrations' ? await nativeWorkspace.refreshIntegrations(input) : action === 'open-app' ? await nativeWorkspace.openApp(input) : action === 'confirm-baseline' ? await nativeWorkspace.confirmBaseline(input)
          : action === 'save-profile' ? await nativeWorkspace.saveProfile(input)
          : action === 'deploy' ? await nativeWorkspace.deploy(input)
          : action === 'restore' ? await nativeWorkspace.restore(input) : action === 'select-profile' ? await nativeWorkspace.selectProfile(input) : action === 'confirm-module-reload' ? await nativeWorkspace.confirmModuleReload(input) : await nativeWorkspace.edit(action, input);
        return res.end(JSON.stringify(result));
      } catch (error) {
        const messages = new Set([
          'Project changed. Review the latest changes first', 'Project changed. Refresh before editing',
          'Confirm this project is current and no external configuration changes need importing',
          'CoreBAR profile names differ from the last applied project. Import external changes first',
          'Source project changed. Import a current export under a new path', 'Source project changed. Import its current export using a new source path before continuing',
          'Resolve automation recovery before saving', 'Unknown profile to display',
          'Restore the last applied profile state before editing', 'Recovery is required before deployment',
          'Native workspace operation in progress', 'Choose exactly one default profile',
          'The CoreBAR homescreen supports five widget slots; Clock uses two', 'Cannot add a widget while the profile contains a widget of unknown size',
          'This app is already on the profile', 'App is unavailable or unsupported',
          'A changed module is offline. Reconnect it before applying',
          'An app action is no longer available on CoreBAR', 'Read eligible app actions before editing this card', 'Refresh eligible app actions before configuring this action',
          'A profile app is no longer available on CoreBAR', 'Project belongs to a different CoreBAR',
          'The app configuration service is not responding. CoreBAR advertises configuration access, but its HTTP service is unavailable.',
          'Request too large', 'Invalid Vivo name', 'Unknown Vivo layer', 'Unknown Vivo button',
          'Confirm saving Vivo changes locally', 'Prepare Vivo edits before saving them',
          'Choose either saving or discarding Vivo changes', 'Resolve automation recovery before saving Vivo edits',
          'Vivo module identity changed; restore its source configuration first',
          'Discard Vivo binding changes before discarding its saved resources',
          'Vivo bindings are ambiguous or unsupported; preserve them and edit in UltraWorkspace',
          'Invalid Vivo binding removal choice',
          'Vivo changes are saved locally for export. Discard them before applying profiles; Vivo resource deployment is not implemented.',
          'Vivo Cube supports at most six buttons per layer', 'Vivo Cube supports at most six layers',
          'Vivo image attachments are ambiguous or the button slot has retained assets',
          'Invalid Vivo PNG image', 'Choose a PNG image for this button',
          'Vivo image scale must be between 1 and 100',
          'Image is too narrow at this scale; choose a larger scale or a less narrow image',
          'Vivo Cube image needs a non-interlaced 8-bit RGB or RGBA PNG',
          'Invalid PNG icon', 'PNG icon checksum mismatch', 'PNG dimensions exceed limit',
          'Unsupported Vivo Cube PNG feature', 'Invalid Vivo Cube PNG data length',
          'Vivo Cube resources exceed the 1 MiB preparation limit', 'Vivo Cube decoded images exceed the preparation limit',
          'Layer buttons have bindings or unknown references; remove those in UltraWorkspace first',
          'Keep at least one Vivo layer', 'Choose another default before removing this layer',
          'Choose a module in the current project', 'Invalid module order', 'Module order must include every project module exactly once',
          'Confirm project-wide module removal', 'Resolve automation recovery before removing a module',
          'Remove the widget references to this module first', 'Remove the automation references to this module first', 'Another native record references this module',
          'Confirm adding discovered modules locally', 'Choose discovered modules to add', 'Choose an unconfigured module from the latest scan',
          'Scan connected modules again before adding them', 'Unsupported wired module onboarding',
          'Confirm the gateway operation', 'Confirm the complete current project before changing the gateway', 'No gateway changes are pending',
          'Gateway deployment is required before applying profiles. Review and apply the pending module changes first.',
          'Check or restore the pending gateway deployment before continuing.', 'Resolve Vivo and automation recovery before changing the gateway',
          'Only fresh wired additions and wired removals can be applied here', 'Only wired module removals can be applied here',
          'The complete gateway configuration could not be validated', 'CoreBAR module inventory unavailable',
          'The applied project lacks recoverable Vivo gateway configuration',
          'CoreBAR module inventory differs from the confirmed project. Import its current configuration first',
          'Clear and apply the module dependencies before removing it from CoreBAR', 'The new module ID overlaps an applied record',
          'Clear and apply the module bindings before removing the module',
          'The applied module dependencies could not be validated', 'Apply the automation changes that remove references to this module first',
          'Confirm the complete automation baseline and remove applied rule references before changing the gateway',
          'Connect newly added modules before editing their configuration', 'Gateway recovery changed. Refresh the latest review',
          'Project changed during gateway deployment. The recovery snapshots are retained',
          'Test the connected modules on CoreBAR and confirm the result', 'CoreBAR no longer reports the expected module inventory',
          'No uncertain gateway deployment is available to recheck', 'Could not open an authenticated CoreBAR session for the gateway operation',
        ]);
        res.writeHead(400); return res.end(JSON.stringify({ error: messages.has(error.message) ? error.message : 'Cannot complete the native request. Check the project, device connection, and latest review.' }));
      }
    }
    if (pathname === '/api/device/status' && req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json');
      try { return res.end(JSON.stringify(await corebar.status())); }
      catch { res.writeHead(500); return res.end(JSON.stringify({ error: 'Cannot read local CoreBAR state' })); }
    }
    if (pathname === '/api/device/catalog' && req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json');
      try {
        const parent = new URL(req.url, 'http://localhost').searchParams.get('parent');
        return res.end(JSON.stringify({ items: await corebar.catalog(parent) }));
      } catch { res.writeHead(502); return res.end(JSON.stringify({ error: 'Cannot read the paired CoreBAR widget catalog' })); }
    }
    if (pathname === '/api/device/pair' && req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) { res.writeHead(403); return res.end(); }
      res.setHeader('Content-Type', 'application/json');
      try { return res.end(JSON.stringify(await corebar.pair())); }
      catch { res.writeHead(502); return res.end(JSON.stringify({ error: 'Pairing failed. Confirm on CoreBAR within ten seconds and check its connection.' })); }
    }
    if (['/api/device/discover', '/api/device/address', '/api/device/check'].includes(pathname) && req.method === 'POST') {
      if (req.headers.origin && req.headers.origin !== `http://${host}`) { res.writeHead(403); return res.end(); }
      res.setHeader('Content-Type', 'application/json');
      try {
        let result;
        if (pathname.endsWith('/address')) {
          const chunks = []; let size = 0;
          for await (const chunk of req) { size += chunk.length; if (size > 1000) throw new Error(); chunks.push(chunk); }
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          result = await corebar.setHost(input.host);
        } else result = pathname.endsWith('/check') ? await corebar.check() : await corebar.discover();
        return res.end(JSON.stringify(result));
      } catch { res.writeHead(400); return res.end(JSON.stringify({ error: 'Cannot complete the CoreBAR request. Check the address and wait for any active operation to finish.' })); }
    }
    if (req.method !== 'GET') { res.writeHead(405, { Allow: pathname === '/api/device/discover' ? 'POST' : 'GET' }); return res.end(); }
    if (pathname === '/api/metrics') {
      const sources = await connections.metrics();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ sources }));
    }
    res.writeHead(404);
    return res.end('Not found');
  }
  const server=createServer(async(req,res)=>{try{if(/^\/api\/(automation|configuration|workspace|native-project|settings|store)(?:[/?]|$)/.test(req.url))await configuration.run((context,api)=>handle(req,res,context,api));else await handle(req,res,{},null);}catch{if(!res.headersSent){res.writeHead(409,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Configuration is busy or unavailable. Retry after the current operation finishes.'}));}else res.destroy();}});
  server.on('close', () => { connections.close(); configuration.close(); });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  throw new Error('The standalone web entry is retired. Run pnpm start for the authenticated web interface.');
}
