import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverCorebar } from '@ultra-craft/corebar/corebar';
import type { readConfig } from './config.mjs';
import { createConfigurationService } from './modules/configuration/configuration.mjs';
import { createConnections } from './modules/connections/connections.mjs';
import { createCorebarManager } from './modules/device/corebar-manager.mjs';
import type { captureDeviceScreen } from './modules/device/device-screen.mjs';
import { createHardwareSettings } from './modules/settings/hardware-settings.mjs';
import { createMarketplace } from './modules/marketplace/marketplace.mjs';
import { createNativeWorkspace } from './modules/workspace/native-workspace.mjs';
import type { fileStateStore } from './state-store.mjs';
import { createStore } from './modules/marketplace/store.mjs';

export interface Dependencies {
  artifactsDirectory?: string;
  stateStore?: typeof fileStateStore;
  stateFile?: string;
  browserAppConfiguration?: boolean;
  macMetricsAvailable?: boolean;
  captureDeviceScreen?: (host: string) => ReturnType<typeof captureDeviceScreen>;
  corebarManager?: ReturnType<typeof createCorebarManager>;
  discoverCorebar?: typeof discoverCorebar;
  marketplace?: ReturnType<typeof createMarketplace>;
  nativeWorkspace?: ReturnType<typeof createNativeWorkspace>;
  store?: ReturnType<typeof createStore>;
  hardwareSettings?: ReturnType<typeof createHardwareSettings>;
  WebSocketClass?: typeof WebSocket;
  retryMs?: number;
  timeoutMs?: number;
}

/** Owns configuration-scoped runtimes and closes them with the HTTP application. */
export function createServices(config: ReturnType<typeof readConfig>, dependencies: Dependencies = {}) {
  const artifacts = dependencies.artifactsDirectory ?? fileURLToPath(new URL('../../../artifacts', import.meta.url));
  const stateStore = dependencies.stateStore;
  const connections = createConnections(config, {
    ...dependencies,
    ...(stateStore ? { stateFile: dependencies.stateFile ?? resolve(artifacts, 'connections.json'), stateStore } : {}),
  });
  const corebar = dependencies.corebarManager ?? createCorebarManager(config.corebarHost, {
    discover: dependencies.discoverCorebar ?? discoverCorebar,
    ...(stateStore ? {
      stateFile: resolve(artifacts, 'corebar-auth.json'),
      settingsFile: resolve(artifacts, 'corebar-device.json'),
      stateStore,
    } : {}),
  });
  const marketplace = dependencies.marketplace ?? createMarketplace({
    directory: resolve(artifacts, 'store/packages'),
    stateStore,
  });
  const configuration = createConfigurationService({
    directory: resolve(artifacts, 'configurations'),
    source: config.nativeProjectFile,
    device: corebar,
    stateStore,
    factory: (source: string) => {
      const nativeKey = createHash('sha256').update(source || '').digest('hex').slice(0, 16);
      const workspace = dependencies.nativeWorkspace ?? createNativeWorkspace({
        source,
        workingCopy: resolve(artifacts, `native-editor-${nativeKey}.umpf`),
        directory: resolve(artifacts, `native-workspace-${nativeKey}`),
        device: corebar,
        browserAppConfiguration: dependencies.browserAppConfiguration,
        openUrl: undefined,
        ownedAssetsTransport: undefined,
        stateStore,
      });
      const store = dependencies.store ?? createStore({
        directory: resolve(artifacts, 'store'),
        device: corebar,
        workspace,
        marketplace,
        macMetricsAvailable: dependencies.macMetricsAvailable,
        stateStore,
      });
      const hardware = dependencies.hardwareSettings ?? createHardwareSettings({
        directory: resolve(artifacts, `hardware-settings-${nativeKey}`),
        device: corebar,
        workspace,
        operationStatus: () => store.status(),
        stateStore,
      });
      return { configured: Boolean(source), hardwareConfigured: Boolean(source || dependencies.hardwareSettings), workspace, store, hardware };
    },
  });

  return { connections, corebar, marketplace, configuration };
}
