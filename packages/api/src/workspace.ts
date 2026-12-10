import { z } from "zod"

const profileIdentity = z.object({ id: z.int(), name: z.string() })
const bridgeObject = z.record(z.string(), z.unknown())

/** A widget placed on the CoreBAR homescreen. */
export const widgetSchema = z.object({
  id: z.int(),
  name: z.string(),
  kind: z.string(),
  nativeType: z.string(),
  order: z.int().nullable(),
  application: z.string().optional(),
  params: bridgeObject.optional(),
  iconScale: z.number().optional(),
  removable: z.boolean(),
  editableName: z.boolean(),
})

/** A saved CoreBAR profile and its homescreen widgets. */
export const profileSchema = profileIdentity.extend({
  preferred: z.boolean(),
  showName: z.boolean().nullable(),
  hasIcon: z.boolean(),
  widgets: z.array(widgetSchema),
})

/** A profile's homescreen capacity and occupancy. */
export const profileLayoutSchema = z.object({
  profileId: z.int(),
  usedSlots: z.int(),
  capacity: z.int(),
  unknownSize: z.boolean(),
  canAdd: z.boolean(),
})

const widgetOption = z.object({ value: z.string(), label: z.string() })
const widgetField = z.object({
  key: z.string(),
  label: z.string(),
  type: z.string(),
  required: z.boolean().optional(),
  default: z.unknown().optional(),
  options: z.array(widgetOption).optional(),
})

const widgetDefinition = z.object({
  type: z.string(),
  name: z.string(),
  slots: z.int(),
  fields: z.array(widgetField),
  presets: z.array(bridgeObject).optional(),
})

const moduleBinding = z.looseObject({
  event: z.string(),
  state: z.string(),
  enabled: z.boolean().nullable().optional(),
  button: z.string().optional(),
  control: z.string().optional(),
  targetProfile: z.string().nullable().optional(),
  canCreate: z.boolean().optional(),
  canEdit: z.boolean().optional(),
  canClear: z.boolean().optional(),
  canEnable: z.boolean().optional(),
  canDisable: z.boolean().optional(),
  reason: z.string().nullable().optional(),
})

/** A project module and its per-profile bindings. */
export const moduleSchema = z.object({
  id: z.int(),
  name: z.string(),
  kind: z.string(),
  profiles: z.array(z.object({
    profileId: z.int(),
    targetProfile: z.string().nullable(),
    bindings: z.array(moduleBinding),
  })),
  online: z.boolean().nullable().optional(),
  connection: z.object({ mode: z.enum(["automatic", "custom", "unknown"]), ssid: z.string().nullable() }).optional(),
  displayResourcesUnverified: z.literal(true).optional(),
})

/** An inventory of modules by profile, with connection status when available. */
export const modulesSchema = z.object({
  profiles: z.array(profileIdentity),
  modules: z.array(moduleSchema),
  deferred: z.literal(true).optional(),
  error: z.string().optional(),
})

const projectSchema = z.object({
  format: z.literal("umpf-sqlite"),
  profiles: z.array(profileSchema),
  moduleCount: z.int(),
})

const workspaceAutomation = z.object({
  phase: z.string(),
  dirty: z.boolean(),
  authorityConfirmed: z.boolean(),
})

const widgetCollections = z.object({ catalog: z.array(bridgeObject), widgets: z.array(bridgeObject) })
const localModuleChanges = z.object({
  pending: z.boolean(),
  modules: z.array(bridgeObject),
  applyAvailable: z.boolean().optional(),
  deploymentAvailable: z.boolean().optional(),
  reason: z.string().nullable(),
})

const gatewayLocalChanges = localModuleChanges.extend({
  mayConfigureWifi: z.boolean().default(false),
})

const gatewayDeployment = z.object({
  phase: z.enum(["applying", "verification-required", "recovery-required"]),
  direction: z.enum(["apply", "restore"]),
  verificationId: z.string(),
  inventoryMatched: z.boolean(),
  canRecheck: z.boolean(),
  exactReadbackAvailable: z.literal(false),
  reason: z.string(),
})

const moduleRemovalReview = z.object({
  moduleId: z.int(),
  allowed: z.boolean(),
  reason: z.string().nullable(),
  scope: z.literal("project"),
  profileIds: z.array(z.int()),
  ownedAttachmentCount: z.int(),
})

const profileModuleMembership = z.object({ profileId: z.int(), moduleIds: z.array(z.int()) })
const profileModuleRemoval = z.object({
  profileId: z.int(),
  moduleId: z.int(),
  scope: z.literal("profile"),
  allowed: z.boolean(),
  reason: z.string().nullable(),
  removedWidgetIds: z.array(z.int()),
})

const configuredWorkspace = z.object({
  configured: z.literal(true),
  project: projectSchema,
  appliedProject: projectSchema,
  widgetCatalog: z.array(widgetDefinition),
  layout: z.array(profileLayoutSchema),
  revision: z.string(),
  baselineHash: z.string(),
  dirty: z.boolean(),
  authorityConfirmed: z.boolean(),
  sourceChanged: z.boolean(),
  phase: z.string(),
  lastResult: z.string().nullable(),
  recoveryAvailable: z.boolean(),
  moduleReloadRequired: z.boolean(),
  modules: modulesSchema,
  appliedModules: modulesSchema,
  moduleRemoval: z.array(moduleRemovalReview).default([]),
  profileModules: z.array(profileModuleMembership).optional(),
  appliedProfileModules: z.array(profileModuleMembership).optional(),
  appliedProfileId: z.int().nullable().optional(),
  profileModuleRemoval: z.array(profileModuleRemoval).optional(),
  profileChanges: z.array(z.object({
    profileId: z.int(),
    widgetsChanged: z.boolean(),
    modulesChanged: z.boolean(),
    bindingsChanged: z.boolean(),
  })).optional(),
  profileAutomationConflicts: z.array(z.object({ profileId: z.int(), ruleId: z.int().nullable(), name: z.string(), reason: z.string() })).optional(),
  profileDeletion: z.array(z.object({ id: z.int(), allowed: z.boolean(), reason: z.string().nullable() })),
  automation: workspaceAutomation,
  vivoLocal: localModuleChanges,
  gatewayLocal: gatewayLocalChanges,
  gatewayDeployment: gatewayDeployment.nullable().default(null),
  vivoDeployment: bridgeObject.nullable(),
  assetCleanup: z.looseObject({ pending: z.int() }),
  lastFailure: bridgeObject.nullable(),
  weather: z.object({
    available: z.boolean(),
    configured: z.boolean().optional(),
    recordPresent: z.boolean().optional(),
    isUnitFahrenheit: z.boolean().optional(),
    localOnly: z.boolean(),
    deviceStatus: z.string(),
    applyAvailable: z.boolean(),
    reason: z.string(),
  }),
  pluginShortcuts: widgetCollections,
  appliedPluginShortcuts: widgetCollections,
  pluginGroups: widgetCollections,
  appliedPluginGroups: widgetCollections,
  knobTargets: z.object({ loaded: z.boolean(), targets: z.array(bridgeObject) }),
  hostWidgets: widgetCollections,
  appliedHostWidgets: widgetCollections,
  moduleActions: z.array(bridgeObject),
  appliedModuleActions: z.array(bridgeObject),
  sceneCards: z.object({ actions: z.array(bridgeObject), widgets: z.array(bridgeObject), appsLoaded: z.boolean() }),
  appliedSceneCards: z.object({ actions: z.array(bridgeObject), widgets: z.array(bridgeObject) }),
  integrationCatalog: z.object({ available: z.boolean(), fetchedAt: z.number().nullable(), entities: z.array(bridgeObject) }),
  integrationWidgets: z.array(bridgeObject),
})

/** The current workspace and its applied baseline, or an unconfigured bridge. */
export const workspaceSchema = z.discriminatedUnion("configured", [
  configuredWorkspace,
  z.object({ configured: z.literal(false) }),
])

/** A widget placed in a CoreBAR profile. */
export type Widget = z.infer<typeof widgetSchema>

/** A saved CoreBAR profile and its widgets. */
export type Profile = z.infer<typeof profileSchema>

/** A profile's available and used homescreen slots. */
export type ProfileLayout = z.infer<typeof profileLayoutSchema>

/** A CoreBAR module and its profile bindings. */
export type Module = z.infer<typeof moduleSchema>

/** The current workspace module inventory. */
export type Modules = z.infer<typeof modulesSchema>

/** The current workspace and its applied baseline, when configured. */
export type Workspace = z.infer<typeof workspaceSchema>

/** The workspace view after configuration has been confirmed. */
export type ConfiguredWorkspace = Extract<Workspace, { configured: true }>


/** Device metadata only; firmware does not expose complete profile configurations. */
export const profileSyncSchema = z.object({
  revision: z.string(),
  deviceRevision: z.string(),
  checkedAt: z.string(),
  profiles: z.array(z.object({ id: z.string(), name: z.string() })),
  activeProfileId: z.string().nullable(),
  changes: z.array(z.object({
    id: z.string(),
    kind: z.enum(["added", "removed", "renamed"]),
    deviceName: z.string().nullable(),
    localName: z.string().nullable(),
  })),
})
export type ProfileSync = z.infer<typeof profileSyncSchema>
