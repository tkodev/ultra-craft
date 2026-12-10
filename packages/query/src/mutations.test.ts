import assert from "node:assert/strict"
import test from "node:test"

import { MutationObserver, QueryClient, onlineManager } from "@tanstack/react-query"
import { createBridgeClient } from "@ultra-craft/api"

import { bridgeInvalidations, bridgeMutationOptions } from "./mutations"
import { bridgeKeys } from "./queries"

test("refreshes affected views after a successful bridge mutation", async () => {
  const client = new QueryClient()
  client.setQueryData(bridgeKeys.workspaceReview, { revision: "before" })
  client.setQueryData(bridgeKeys.configuration, { revision: "before" })
  client.setQueryData(bridgeKeys.deviceStatus, { paired: true })

  const mutation = new MutationObserver(client, bridgeMutationOptions(
    client,
    async (revision: string) => ({ revision }),
    bridgeInvalidations.workspace,
  ))

  assert.deepEqual(await mutation.mutate("after"), { revision: "after" })
  assert.deepEqual(client.getQueryData(bridgeKeys.workspaceReview), { revision: "before" })
  assert.equal(client.getQueryState(bridgeKeys.workspaceReview)?.isInvalidated, true)
  assert.equal(client.getQueryState(bridgeKeys.configuration)?.isInvalidated, true)
  assert.equal(client.getQueryState(bridgeKeys.deviceStatus)?.isInvalidated, false)
})

test("rereads state after failure without retrying or waiting for network reconnect", async () => {
  const wasOnline = onlineManager.isOnline()
  onlineManager.setOnline(false)
  try {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: 2, retryDelay: 0 } } })
    client.setQueryData(bridgeKeys.deviceStatus, { paired: false })
    let attempts = 0
    const api = createBridgeClient({
      fetch: async () => {
        attempts += 1
        return Response.json({ error: "Pairing failed. Check the device connection." }, { status: 502 })
      },
    })
    const mutation = new MutationObserver(client, bridgeMutationOptions(client, api.pairDevice, bridgeInvalidations.device))

    await assert.rejects(mutation.mutate(undefined), {
      kind: "http",
      status: 502,
      message: "Pairing failed. Check the device connection.",
    })
    assert.equal(attempts, 1)
    assert.equal(client.getQueryState(bridgeKeys.deviceStatus)?.isInvalidated, true)
  } finally {
    onlineManager.setOnline(wasOnline)
  }
})

test("refreshes state while preserving an uncertain device write result", async () => {
  const client = new QueryClient()
  client.setQueryData(bridgeKeys.settings, { maintenance: { state: "idle" } })
  const uncertain = {
    state: "uncertain",
    requestedAt: 100,
    canRestart: false,
    lastResult: "Restart may have been sent. Check CoreBAR before retrying.",
  }
  let attempts = 0
  const api = createBridgeClient({
    fetch: async (input, init) => {
      attempts += 1
      assert.equal(input, "/api/settings/restart")
      assert.equal(init?.body, JSON.stringify({ revision: "reviewed", confirm: true }))
      return Response.json(uncertain)
    },
  })
  const mutation = new MutationObserver(client, bridgeMutationOptions(
    client,
    (revision: string) => api.settingsAction("restart", { revision, confirm: true }),
    bridgeInvalidations.settings,
  ))

  assert.deepEqual(await mutation.mutate("reviewed"), uncertain)
  assert.equal(attempts, 1)
  assert.deepEqual(client.getQueryData(bridgeKeys.settings), { maintenance: { state: "idle" } })
  assert.equal(client.getQueryState(bridgeKeys.settings)?.isInvalidated, true)
})
