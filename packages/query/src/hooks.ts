"use client"

import { useMutation, useQuery, useQueryClient, type QueryKey, type UseQueryOptions } from "@tanstack/react-query"

import { bridgeMutationOptions } from "./mutations"
import { bridgeKeys, bridgeQueries } from "./queries"

/** Reads the workspace using the current query client. */
export function useWorkspace() {
  return useQuery(bridgeQueries.workspace())
}

/** Reads the saved CoreBAR connection and latest observation. */
export function useDevice() {
  return useQuery(bridgeQueries.device())
}

/** Reads the active configuration and saved import history. */
export function useConfiguration() {
  return useQuery(bridgeQueries.configuration())
}

/** Reads bridge data using the supplied query options. */
export function useBridgeQuery<QueryData, ErrorType, Data, Key extends QueryKey>(
  options: UseQueryOptions<QueryData, ErrorType, Data, Key>,
) {
  return useQuery(options)
}

/** Runs one explicit operation and refreshes the affected bridge state. */
export function useBridgeMutation<Data, Input>(
  mutationFn: (input: Input) => Promise<Data>,
  invalidateKeys: readonly QueryKey[] = [bridgeKeys.all],
) {
  return useMutation(bridgeMutationOptions(useQueryClient(), mutationFn, invalidateKeys))
}
