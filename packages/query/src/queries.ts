import { queryOptions } from "@tanstack/react-query"
import { bridgeApi, type BridgeClient, type Modules, type StoreCatalogInput } from "@ultra-craft/api"

const all = ["bridge"] as const
const workspace = [...all, "workspace"] as const
const device = [...all, "device"] as const
const connections = [...all, "connections"] as const
const store = [...all, "store"] as const

/** Query cache keys for bridge data. Parent keys match all reads in that section. */
export const bridgeKeys = {
  all,
  workspace,
  workspaceReview: [...workspace, "review"] as const,
  profileSync: [...workspace, "profile-sync"] as const,
  modules: [...workspace, "modules"] as const,
  apps: [...workspace, "apps"] as const,
  modulePreparation: [...workspace, "module-preparation"] as const,
  device,
  deviceStatus: [...device, "status"] as const,
  deviceCatalog: (parent: string | null) => [...device, "catalog", parent] as const,
  configuration: [...all, "configuration"] as const,
  automation: [...all, "automation"] as const,
  settings: [...all, "settings"] as const,
  connections,
  connectionSettings: [...connections, "settings"] as const,
  metrics: [...all, "metrics"] as const,
  store,
  storeStatus: [...store, "status"] as const,
  storeCatalog: ({ kind, page = 1, keyword = "" }: StoreCatalogInput) =>
    [...store, "catalog", kind, page, keyword] as const,
}

const readDefaults = {
  staleTime: 5_000,
  retry: false,
  refetchOnWindowFocus: false,
} as const

/** Builds reusable TanStack Query options using the given bridge transport. */
export function createBridgeQueries(api: BridgeClient = bridgeApi) {
  return {
    workspace: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.workspaceReview,
      queryFn: ({ signal }) => api.workspace(signal),
    }),
    profileSync: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.profileSync,
      queryFn: ({ signal }) => api.profileSync(signal),
      enabled: false,
    }),
    modules: (revision?: string) => queryOptions({
      ...readDefaults,
      queryKey: revision === undefined ? bridgeKeys.modules : [...bridgeKeys.modules, revision] as const,
      queryFn: async ({ signal, client, queryKey }) => {
        const next = await api.modules(signal)
        return next.deferred ? client.getQueryData<Modules>(queryKey) ?? next : next
      },
      refetchInterval: 3_000,
      refetchIntervalInBackground: true,
    }),
    apps: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.apps,
      queryFn: ({ signal }) => api.apps(signal),
    }),
    modulePreparation: (profileId?: number) => queryOptions({
      ...readDefaults,
      queryKey: [...bridgeKeys.modulePreparation, profileId],
      queryFn: ({ signal }) => api.modulePreparation(profileId, signal),
    }),
    device: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.deviceStatus,
      queryFn: ({ signal }) => api.device(signal),
    }),
    deviceCatalog: (parent: string | null = null) => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.deviceCatalog(parent),
      queryFn: ({ signal }) => api.deviceCatalog(parent, signal),
    }),
    configuration: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.configuration,
      queryFn: ({ signal }) => api.configuration(signal),
    }),
    automation: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.automation,
      queryFn: ({ signal }) => api.automation(signal),
    }),
    settings: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.settings,
      queryFn: ({ signal }) => api.settings(signal),
    }),
    connections: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.connectionSettings,
      queryFn: ({ signal }) => api.connections(signal),
    }),
    metrics: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.metrics,
      queryFn: ({ signal }) => api.metrics(signal),
    }),
    storeStatus: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.storeStatus,
      queryFn: ({ signal }) => api.storeStatus(signal),
      refetchInterval: ({ state }) => state.data?.active ? 1_000 : false,
    }),
    storeCatalog: (input: StoreCatalogInput) => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.storeCatalog(input),
      queryFn: ({ signal }) => api.storeCatalog(input, signal),
    }),
  }
}

/** Query options for the same-origin bridge. */
export const bridgeQueries = createBridgeQueries()
