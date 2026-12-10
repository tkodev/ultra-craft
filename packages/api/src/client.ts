import { z } from "zod"

import {
  appsSchema,
  automationSchema,
  configurationPreviewSchema,
  configurationSchema,
  connectionsSchema,
  deviceCatalogSchema,
  deviceDiscoverySchema,
  deviceStatusSchema,
  settingsSchema,
  storeCatalogSchema,
  storeDownloadSchema,
  storeJobSchema,
  storeMetricsSchema,
  storeRuntimeSchema,
  storeStatusSchema,
  type PackageKind,
} from "./schemas"
import { modulesSchema, workspaceSchema, profileSyncSchema } from "./workspace"

/** Transport options for a bridge client. Omit the base URL for same-origin requests. */
export interface BridgeClientOptions {
  baseURL?: string
  fetch?: typeof globalThis.fetch
}

/** A bridge failure that can be shown to the operator. */
export class BridgeError extends Error {
  constructor(
    readonly kind: "network" | "http" | "decode" | "aborted",
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = "BridgeError"
  }
}

/** Reviewed identifiers required to switch active configurations. */
export type ConfigurationActivation = {
  revision: string
  workspaceRevision: string | null
  confirm: true
} & ({ id: string } | { token: string; name: string })

/** Parameters for a marketplace search. */
export interface StoreCatalogInput {
  kind: PackageKind
  page?: number
  keyword?: string
}

type WithRevision = { revision: string }
type ProfileSyncOptions = { scope?: "library"; deviceRevision?: string }
type Confirmed = { confirm: true }
type ProfileId = { id: number }
type ProfileSelection = { profileId: number }
type WithName = { name: string }
type WidgetInput = ProfileSelection & { type: string; name?: string; params?: Record<string, unknown> }
type AdvancedWorkspaceInput = WithRevision & Record<string, unknown>

interface WorkspaceActions {
  create: WithName
  rename: ProfileId & WithName
  default: ProfileId
  "delete-profile": ProfileId
  "select-profile": ProfileId & Confirmed
  "profile-presentation": ProfileId & { iconPng?: string; clearIcon?: boolean }
  reorder: ProfileSelection & { ids: number[] }
  "widget-name": ProfileId & WithName
  "remove-widget": ProfileSelection & { id: number }
  "add-app": ProfileSelection & { application: string }
  "add-native": WidgetInput
  "configure-native": ProfileId & { name?: string; params?: Record<string, unknown> }
  "add-plugin": ProfileSelection & { identifier: string; buttonId: string }
  "plugin-scale": { id: number; scale: number }
  "configure-plugin-widget": { id: number; name?: string; scale?: number; shortcuts?: { buttonId?: string; keys: number[] }[] }
  "rename-module": { moduleId: number; name: string }
  "reorder-modules": ProfileSelection & { ids: number[] }
  "remove-module": ProfileSelection & { moduleId: number } & Confirmed
  "configure-weather": { confirmLocal: true; isUnitFahrenheit: boolean; apiKey?: string; clearKey?: boolean }
  "refresh-knob-targets": object
  "refresh-scene-actions": { capabilities?: unknown[] }
  "refresh-integrations": object
  "confirm-module-reload": Confirmed
  "confirm-baseline": { baselineHash: string; authorityConfirmed: true }
  deploy: { authorityConfirmed: true; profileId?: number } & ProfileSyncOptions
  "save-draft": { profileId: number }
  "save-profile": ProfileSelection & { authorityConfirmed: true } & ProfileSyncOptions
  restore: { authorityConfirmed: true }
  reset: object
  "add-shortcut-widget": Record<string, unknown>
  "add-host-widget": Record<string, unknown>
  "configure-host-widget": Record<string, unknown>
  "add-integration-widget": Record<string, unknown>
  "add-scene-card": Record<string, unknown>
  "configure-scene-card": Record<string, unknown>
  "add-plugin-group": Record<string, unknown>
  "plugin-shortcut": Record<string, unknown>
  "remove-plugin": { identifier: string; confirm: true }
  "module-actions": Record<string, unknown>
  "knob-binding": Record<string, unknown>
  "sense-profile": Record<string, unknown>
  "dot-profile": Record<string, unknown>
}

/** Workspace actions returning the bridge's current workspace review. */
export type WorkspaceAction = keyof WorkspaceActions

/** Input for a workspace action with the caller's reviewed revision. */
export type WorkspaceActionInput<Action extends WorkspaceAction> = WorkspaceActions[Action] & WithRevision

interface AutomationActions {
  "refresh-devices": object
  "refresh-actions": { capabilities?: unknown[] }
  "refresh-apps": object
  "confirm-baseline": Confirmed & { completeBaselineConfirmed: true }
  add: Record<string, unknown>
  update: Record<string, unknown>
  rename: ProfileId & WithName
  toggle: ProfileId & { enabled: boolean }
  remove: ProfileId
  reorder: { ids: number[] }
  deploy: Confirmed & { authorityConfirmed: true; confirmEmpty?: boolean }
  restore: Confirmed & { authorityConfirmed: true; confirmEmpty?: boolean }
  verify: Confirmed
}

/** Actions available to the automation editor. */
export type AutomationAction = keyof AutomationActions

/** Input for an automation action with the caller's reviewed revision. */
export type AutomationActionInput<Action extends AutomationAction> = AutomationActions[Action] & WithRevision

const storeActions = {
  download: storeDownloadSchema,
  install: storeJobSchema,
  uninstall: storeJobSchema,
  inspect: storeJobSchema,
  register: workspaceSchema,
  enable: storeRuntimeSchema,
  "enable-metrics": storeMetricsSchema,
}

type PackageReference = { id: string; sha256: string }
type RuntimeChoice = { enabled: false } | { enabled: true; confirm: true }
interface StoreActions {
  download: PackageReference & { kind: PackageKind }
  install: PackageReference & Confirmed
  uninstall: { id: string } & Confirmed
  inspect: Record<string, never>
  register: PackageReference & WithRevision & ({ replace?: false } | { replace: true; confirm: true })
  enable: RuntimeChoice & { textEntry?: boolean; localFiles?: boolean; commands?: boolean; volume?: boolean }
  "enable-metrics": RuntimeChoice
}

/** Actions available on the marketplace and local runtimes. */
export type StoreAction = keyof StoreActions

/** Input for the specified marketplace action. */
export type StoreActionInput<Action extends StoreAction> = StoreActions[Action]

interface SettingsActions {
  restart: WithRevision & Confirmed
  screensaver: WithRevision & Confirmed & { featureEnabled: boolean; lockTime: string }
  "restore-screensaver": WithRevision & Confirmed
  sensitivity: Confirmed & { moduleId: number; value: number; expectedRevision: string }
  "restore-sensitivity": Confirmed & { backupId: string }
}

/** Hardware settings operations requiring explicit confirmation. */
export type SettingsAction = keyof SettingsActions

type ConnectionFields = { url?: string; name?: string; sensor?: string }
interface ConnectionUpdates {
  truenas: ConnectionFields & { key?: string }
}

const sharedContextPath = /^\/api\/(automation|configuration|workspace|settings|store)(?:[/?]|$)/
const binaryType = "application/octet-stream"
const flexibleObject = z.record(z.string(), z.unknown())
const bridgeErrorSchema = z.object({
  error: z.string().min(1).max(400).regex(/^[^\p{Cc}]+$/u),
})

async function readError(response: Response) {
  const fallback = response.status === 409
    ? "The bridge is busy or unavailable. Try again after the current operation finishes."
    : `The bridge could not complete the request (HTTP ${response.status}).`

  if (!response.headers.get("content-type")?.includes("application/json")) return fallback

  try {
    // The bridge supplies public errors in this envelope.
    const result = bridgeErrorSchema.safeParse(await response.json())
    return result.success ? result.data.error : fallback
  } catch {
    return fallback
  }
}

/** Creates a fetch client for the bridge's public HTTP API. */
export function createBridgeClient({ baseURL = "", fetch: fetchOverride }: BridgeClientOptions = {}) {
  const base = baseURL.replace(/\/+$/, "")
  let pendingContext: Promise<void> = Promise.resolve()

  async function request<T>(
    path: string,
    init: RequestInit,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    async function send() {
      if (init.signal?.aborted) throw new BridgeError("aborted", "The bridge request was canceled.")
      let response: Response
      try {
        const fetchRequest = fetchOverride ?? globalThis.fetch
        response = await fetchRequest(base + path, { ...init, cache: "no-store", redirect: "error" })
      } catch {
        if (init.signal?.aborted) throw new BridgeError("aborted", "The bridge request was canceled.")
        throw new BridgeError("network", "Could not reach the local bridge.")
      }
      if (!response.ok) throw new BridgeError("http", await readError(response), response.status)

      try {
        return await read(response)
      } catch {
        if (init.signal?.aborted) throw new BridgeError("aborted", "The bridge request was canceled.")
        throw new BridgeError("decode", "The bridge returned an unexpected response.", response.status)
      }
    }

    if (!sharedContextPath.test(path)) return send()

    // The bridge accepts one request against the active configuration at a time.
    const result = pendingContext.then(send)
    pendingContext = result.then(() => {}, () => {})
    return result
  }

  function json<Schema extends z.ZodType>(path: string, schema: Schema, init: RequestInit): Promise<z.output<Schema>> {
    return request(path, init, async response => schema.parse(await response.json()))
  }

  function get<Schema extends z.ZodType>(path: string, schema: Schema, signal?: AbortSignal) {
    return json(path, schema, { signal })
  }

  function post<Schema extends z.ZodType>(path: string, schema: Schema, input?: object) {
    return json(path, schema, {
      method: "POST",
      headers: input === undefined ? undefined : { "Content-Type": "application/json" },
      body: input === undefined ? undefined : JSON.stringify(input),
    })
  }

  return {
    workspace: (signal?: AbortSignal) => get("/api/workspace", workspaceSchema, signal),
    modules: (signal?: AbortSignal) => get("/api/workspace/modules", modulesSchema, signal),
    apps: (signal?: AbortSignal) => get("/api/workspace/apps", appsSchema, signal),
    modulePreparation(profileId?: number, signal?: AbortSignal) {
      const query = profileId === undefined ? "" : `?${new URLSearchParams({ profileId: String(profileId) })}`
      return get(`/api/workspace/module-preparation${query}`, flexibleObject, signal)
    },
    prepareModule: (input: AdvancedWorkspaceInput) => post("/api/workspace/prepare-module", flexibleObject, input),
    openApp: (application: string) => post("/api/workspace/open-app", z.union([
      z.object({ opened: z.literal(true) }),
      z.object({ url: z.url({ protocol: /^https?$/ }) }),
    ]), { application }),
    workspaceAction<Action extends WorkspaceAction>(action: Action, input: WorkspaceActionInput<Action>) {
      return post(`/api/workspace/${encodeURIComponent(action)}`, workspaceSchema, input)
    },

    device: (signal?: AbortSignal) => get("/api/device/status", deviceStatusSchema, signal),
    deviceCatalog(parent: string | null = null, signal?: AbortSignal) {
      const query = parent === null ? "" : `?${new URLSearchParams({ parent })}`
      return get(`/api/device/catalog${query}`, deviceCatalogSchema, signal)
    },
    setDeviceAddress: (host: string) => post("/api/device/address", deviceStatusSchema, { host }),
    checkDevice: () => post("/api/device/check", deviceStatusSchema),
    discoverDevice: () => post("/api/device/discover", deviceDiscoverySchema),
    pairDevice: () => post("/api/device/pair", deviceStatusSchema),

    configuration: (signal?: AbortSignal) => get("/api/configuration", configurationSchema, signal),
    previewConfiguration(bytes: ArrayBuffer | Blob) {
      return json("/api/configuration/preview", configurationPreviewSchema, {
        method: "POST",
        headers: { "Content-Type": binaryType },
        body: bytes,
      })
    },
    renameConfiguration: (input: { id: string; name: string; revision: string }) =>
      post("/api/configuration/rename", configurationSchema, input),
    activateConfiguration: (input: ConfigurationActivation) =>
      post("/api/configuration/activate", configurationSchema, input),
    exportWorkspace(signal?: AbortSignal) {
      return request("/api/workspace/export", { signal }, async response => {
        if (response.headers.get("content-type")?.split(";")[0]?.trim() !== binaryType) {
          throw new Error("Expected a binary export")
        }
        return response.arrayBuffer()
      })
    },

    profileSync: (signal?: AbortSignal) => get("/api/workspace/profile-sync", profileSyncSchema, signal),

    automation: (signal?: AbortSignal) => get("/api/automation", automationSchema, signal),
    automationAction<Action extends AutomationAction>(action: Action, input: AutomationActionInput<Action>) {
      return post(`/api/automation/${encodeURIComponent(action)}`, automationSchema, input)
    },

    settings: (signal?: AbortSignal) => get("/api/settings", settingsSchema, signal),
    settingsAction<Action extends SettingsAction>(action: Action, input: SettingsActions[Action]) {
      return post(`/api/settings/${encodeURIComponent(action)}`, flexibleObject, input)
    },

    storeStatus: (signal?: AbortSignal) => get("/api/store/status", storeStatusSchema, signal),
    storeCatalog({ kind, page = 1, keyword = "" }: StoreCatalogInput, signal?: AbortSignal) {
      const query = new URLSearchParams({ kind, page: String(page), keyword })
      return get(`/api/store/catalog?${query}`, storeCatalogSchema, signal)
    },
    storeAction<Action extends StoreAction>(action: Action, input: StoreActionInput<Action>) {
      return post(`/api/store/${encodeURIComponent(action)}`, storeActions[action], input)
    },

    connections: (signal?: AbortSignal) => get("/api/connections", connectionsSchema, signal),
    updateConnection<Kind extends keyof ConnectionUpdates>(kind: Kind, input: ConnectionUpdates[Kind]) {
      return post(`/api/connections/${encodeURIComponent(kind)}`, connectionsSchema, input)
    },
    metrics: (signal?: AbortSignal) => get("/api/metrics", z.object({ sources: z.array(flexibleObject) }), signal),
  }
}

/** The public bridge transport and domain methods. */
export type BridgeClient = ReturnType<typeof createBridgeClient>

/** The same-origin bridge client used by the web application. */
export const bridgeApi = createBridgeClient()
