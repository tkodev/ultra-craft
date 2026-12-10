import { queryOptions } from "@tanstack/react-query"
import { bridgeApi, type BridgeClient, type StoreCatalogInput } from "@ultra-craft/api"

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
  beszelSystems: [...connections, "beszel-systems"] as const,
  beszelMetrics: (systemId: string, sensor: string) => [...connections, "beszel-metrics", systemId, sensor] as const,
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
    modules: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.modules,
      queryFn: ({ signal }) => api.modules(signal),
    }),
    apps: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.apps,
      queryFn: ({ signal }) => api.apps(signal),
    }),
    modulePreparation: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.modulePreparation,
      queryFn: ({ signal }) => api.modulePreparation(signal),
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
    beszelSystems: () => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.beszelSystems,
      queryFn: ({ signal }) => api.beszelSystems(signal),
    }),
    beszelMetrics: (systemId: string, sensor = "") => queryOptions({
      ...readDefaults,
      queryKey: bridgeKeys.beszelMetrics(systemId, sensor),
      queryFn: ({ signal }) => api.beszelMetrics(systemId, sensor, signal),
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
