import { mutationOptions, type QueryClient, type QueryKey } from "@tanstack/react-query"

import { bridgeKeys } from "./queries"

/** Query groups affected by writes to each bridge domain. */
export const bridgeInvalidations = {
  workspace: [bridgeKeys.workspace, bridgeKeys.configuration, bridgeKeys.automation, bridgeKeys.settings, bridgeKeys.storeStatus],
  configuration: [bridgeKeys.workspace, bridgeKeys.configuration, bridgeKeys.automation, bridgeKeys.settings, bridgeKeys.storeStatus],
  device: [bridgeKeys.device, bridgeKeys.workspace, bridgeKeys.settings, bridgeKeys.storeStatus],
  automation: [bridgeKeys.automation, bridgeKeys.workspaceReview, bridgeKeys.configuration, bridgeKeys.storeStatus],
  settings: [bridgeKeys.settings, bridgeKeys.device, bridgeKeys.modules],
  store: [bridgeKeys.storeStatus, bridgeKeys.workspace, bridgeKeys.configuration, bridgeKeys.settings, bridgeKeys.device],
  connections: [bridgeKeys.connections, bridgeKeys.metrics],
} as const

/** Creates mutation options that reread affected state after an operation settles. */
export function bridgeMutationOptions<Data, Input>(
  queryClient: QueryClient,
  mutationFn: (input: Input) => Promise<Data>,
  invalidateKeys: readonly QueryKey[],
) {
  return mutationOptions({
    mutationFn,
    retry: false,
    networkMode: "always",
    async onSettled() {
      await Promise.all(invalidateKeys.map(queryKey => queryClient.invalidateQueries({ queryKey })))
    },
  })
}
