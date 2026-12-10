import { z } from "zod"

import { modulesSchema, workspaceSchema } from "./workspace"

const object = z.record(z.string(), z.unknown())
const option = z.object({ value: z.string(), label: z.string() })

/** The bridge's saved connection and latest CoreBAR observation. */
export const deviceStatusSchema = z.object({
  configured: z.boolean(),
  host: z.string(),
  paired: z.boolean(),
  pairing: z.boolean(),
  state: z.string(),
  checkedAt: z.string().nullable(),
  version: z.string().nullable(),
})

/** A CoreBAR discovery response with public device information. */
export const deviceDiscoverySchema = z.object({
  paired: z.literal(false),
  device: z.object({
    host: z.string(),
    name: z.string(),
    version: z.string(),
    advertisedTcpPort: z.int(),
  }),
})

/** A category or leaf in the paired CoreBAR widget catalog. */
export const deviceCatalogSchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    name: z.string(),
    type: z.string().nullable(),
    leaf: z.boolean(),
  })),
})

/** The active configuration and previously imported configurations. */
export const configurationSchema = z.object({
  configured: z.boolean(),
  revision: z.string(),
  workspaceRevision: z.string().nullable(),
  active: z.string().nullable(),
  records: z.array(z.object({ id: z.string(), label: z.string() })),
  dirty: z.boolean(),
})

/** A staged .umpf import and the revisions required to activate it. */
export const configurationPreviewSchema = configurationSchema.extend({
  token: z.string(),
  profiles: z.array(z.object({ name: z.string(), widgets: z.int() })),
  moduleCount: z.int(),
  attachmentCount: z.int(),
  association: z.enum(["matched", "different", "unpaired"]),
})

const automationEntry = z.looseObject({ type: z.string(), supported: z.boolean() })
const automationRule = z.object({
  id: z.int(),
  name: z.string(),
  enabled: z.boolean().nullable(),
  order: z.int().nullable(),
  editable: z.boolean(),
  issue: z.string().nullable(),
  triggerTypes: z.array(z.string()),
  actionTypes: z.array(z.string()),
  triggers: z.array(automationEntry),
  actions: z.array(automationEntry),
  configurable: z.boolean(),
})

/** Draft and applied automation rules and eligible actions and triggers. */
export const automationSchema = z.discriminatedUnion("configured", [
  z.object({ configured: z.literal(false) }),
  z.object({
    configured: z.literal(true),
    rules: z.array(automationRule),
    appliedRules: z.array(automationRule),
    profiles: z.array(z.object({ id: z.int(), name: z.string() })),
    actionCatalog: z.object({
      capabilities: z.array(object),
      hostActions: z.array(object),
      sounds: z.array(option),
      apps: z.array(option),
      appsLoaded: z.boolean(),
    }),
    triggerCatalog: z.object({
      devices: z.array(object),
      types: z.array(z.object({ type: z.string(), label: z.string() })),
      modules: z.array(z.object({ id: z.int(), name: z.string(), kind: z.string() })),
      properties: z.array(object),
      apps: z.array(option),
      devicesLoaded: z.boolean(),
      appsLoaded: z.boolean(),
    }),
    creationSupported: z.boolean(),
    deploymentAvailable: z.boolean(),
    dirty: z.boolean(),
    phase: z.string(),
    authorityConfirmed: z.boolean(),
    revision: z.string(),
    lastResult: z.string().nullable(),
    recoveryAvailable: z.boolean(),
    profilesDirty: z.boolean(),
    sourceChanged: z.boolean(),
  }),
])

const connection = z.object({ url: z.string(), name: z.string(), sensor: z.string(), hasCredential: z.boolean() })

/** Public connection settings. Credential values stay in the bridge. */
export const connectionsSchema = z.object({
  truenas: connection,
  beszel: connection.extend({ systemId: z.string() }),
})

/** The systems available through the saved Beszel connection. */
export const beszelSystemsSchema = z.object({
  systems: z.array(z.object({ id: z.string(), name: z.string() })),
})

const packageKind = z.enum(["app", "plugin"])
const marketplaceEntry = z.object({
  kind: packageKind,
  id: z.string(),
  name: z.string(),
  versionCode: z.int(),
  versionName: z.string(),
  sha256: z.string(),
  description: z.string(),
  author: z.string(),
  official: z.boolean(),
  changeLog: z.string(),
})

/** One page of marketplace apps or plugins. */
export const storeCatalogSchema = z.object({
  items: z.array(marketplaceEntry.extend({ icon: z.string().nullable(), previews: z.array(z.string()) })),
  page: z.int(),
  total: z.int(),
})

const storeJob = z.object({
  operation: z.string(),
  state: z.string(),
  packageName: z.string(),
  message: z.string(),
  observed: object.optional(),
  progress: z.number().nullable().optional(),
  versionCode: z.int().optional(),
  versionName: z.string().optional(),
})

/** A downloaded package with its local review metadata. */
export const storeDownloadSchema = marketplaceEntry.extend({ bytes: z.int(), support: object.optional() })

/** Current progress for the latest device app operation. */
export const storeJobSchema = z.object({ job: storeJob.nullable(), active: z.boolean().optional() })

/** The status of the Mac actions runtime. */
export const storeRuntimeSchema = z.object({
  enabled: z.boolean(),
  working: z.boolean(),
  textEntryEnabled: z.boolean(),
  localFilesEnabled: z.boolean(),
  commandsEnabled: z.boolean(),
  volumeEnabled: z.boolean(),
  lastResult: z.string().nullable(),
})

/** The status of the Mac or Beszel metrics runtime. */
export const storeMetricsSchema = z.looseObject({
  enabled: z.boolean(),
  working: z.boolean(),
  tiles: object.optional(),
  source: z.string().nullable(),
  systemId: z.string().nullable(),
  temperatureAvailable: z.boolean(),
  temperature: object.optional(),
})

/** Marketplace job progress, packages, and runtime state. */
export const storeStatusSchema = storeJobSchema.extend({
  active: z.boolean(),
  runtime: storeRuntimeSchema,
  metrics: storeMetricsSchema,
  macVolumeAvailable: z.boolean(),
  hostActions: z.array(object),
  downloads: z.array(storeDownloadSchema),
  plugins: z.array(z.object({
    identifier: z.string(),
    name: z.string(),
    version: z.string(),
    versionCode: z.int().nullable(),
    supported: z.boolean(),
    buttons: z.array(object),
  })),
})

/** CoreBAR-installed apps and the capabilities available to the workspace. */
export const appsSchema = z.object({
  apps: z.array(z.object({
    application: z.string(),
    appName: z.string(),
    allowProfile: z.boolean(),
    supported: z.boolean(),
    systemApp: z.boolean().nullable(),
    isScreensaver: z.boolean().nullable(),
    configurable: z.boolean(),
    configLabel: z.string(),
    versionCode: z.int().nullable(),
    versionName: z.string(),
  })),
})

const settingsAvailable = z.object({
  project: workspaceSchema,
  inventory: modulesSchema,
  screensaver: z.looseObject({ available: z.boolean() }),
  sensitivities: z.array(z.looseObject({ moduleId: z.int(), available: z.boolean() })),
  backups: z.array(object),
  maintenance: z.object({
    state: z.string(),
    requestedAt: z.number().nullable(),
    canRestart: z.boolean(),
    lastResult: z.string().nullable(),
  }),
})

/** Hardware settings review or an unconfigured bridge. */
export const settingsSchema = z.union([settingsAvailable, z.object({ configured: z.literal(false) })])

/** Public CoreBAR connection and observation. */
export type DeviceStatus = z.infer<typeof deviceStatusSchema>

/** Current configuration selection with revisions. */
export type Configuration = z.infer<typeof configurationSchema>

/** Staged configuration and activation metadata. */
export type ConfigurationPreview = z.infer<typeof configurationPreviewSchema>

/** Draft and applied automation state when configured. */
export type Automation = z.infer<typeof automationSchema>

/** Public TrueNAS and Beszel settings. */
export type Connections = z.infer<typeof connectionsSchema>

/** Supported marketplace package categories. */
export type PackageKind = z.infer<typeof packageKind>

/** The results of a page of the marketplace catalog. */
export type StoreCatalog = z.infer<typeof storeCatalogSchema>

/** Marketplace job, packages, and local runtime state. */
export type StoreStatus = z.infer<typeof storeStatusSchema>

/** Current hardware settings and recovery status. */
export type Settings = z.infer<typeof settingsSchema>
