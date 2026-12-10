import assert from "node:assert/strict"
import test from "node:test"

import { BridgeError, createBridgeClient } from "./client"

const device = {
  configured: true,
  host: "192.0.2.8",
  paired: false,
  pairing: false,
  state: "unchecked",
  checkedAt: null,
  version: null,
}

const configuration = {
  configured: false,
  revision: "configuration-revision",
  workspaceRevision: null,
  active: null,
  records: [],
  dirty: false,
}

test("reads and decodes public data through the same-origin client", async () => {
  const signal = new AbortController().signal
  const api = createBridgeClient({
    fetch: async (input, init) => {
      assert.equal(input, "/api/device/status")
      assert.equal(init?.signal, signal)
      return Response.json({ ...device, token: "private-field" })
    },
  })

  assert.deepEqual(await api.device(signal), device)
})

test("rejects malformed data without including response contents", async () => {
  const api = createBridgeClient({
    fetch: async () => Response.json({ ...device, paired: "private-field" }),
  })

  await assert.rejects(api.device(), {
    name: "BridgeError",
    kind: "decode",
    status: 200,
    message: "The bridge returned an unexpected response.",
  })
})

test("uses the bridge's public error and sends a failed write once", async () => {
  let requests = 0
  const error = "Project changed. Refresh before editing"
  const api = createBridgeClient({
    fetch: async (input, init) => {
      requests += 1
      assert.equal(input, "/api/workspace/rename")
      assert.equal(init?.method, "POST")
      assert.equal(init?.body, JSON.stringify({ id: 8, name: "New profile", revision: "reviewed" }))
      return Response.json({ error, token: "private-field" }, { status: 400 })
    },
  })

  await assert.rejects(api.workspaceAction("rename", { id: 8, name: "New profile", revision: "reviewed" }), {
    name: "BridgeError",
    kind: "http",
    status: 400,
    message: error,
  })
  assert.equal(requests, 1)
})

test("keeps HTTP error bodies and network error causes private", async () => {
  let sent = false
  const api = createBridgeClient({
    fetch: async () => {
      if (sent) throw new Error("private-field")
      sent = true
      return new Response("private-field", { status: 502 })
    },
  })

  await assert.rejects(api.device(), {
    kind: "http",
    status: 502,
    message: "The bridge could not complete the request (HTTP 502).",
  })
  await assert.rejects(api.device(), error => {
    assert.ok(error instanceof BridgeError)
    assert.equal(error.kind, "network")
    assert.equal(error.message, "Could not reach the local bridge.")
    assert.equal(error.cause, undefined)
    return true
  })
})

test("uploads the raw configuration and downloads raw export bytes with an injected transport", async () => {
  const origin = "https://bridge.example.test"
  const bytes = Uint8Array.of(0, 128, 255).buffer
  const preview = {
    ...configuration,
    token: "preview-token",
    association: "unpaired",
    profiles: [{ name: "Default", widgets: 2 }],
    moduleCount: 1,
    attachmentCount: 0,
  }
  const api = createBridgeClient({
    baseURL: `${origin}/`,
    fetch: async (input, init) => {
      if (input === `${origin}/api/configuration/preview`) {
        assert.equal(init?.method, "POST")
        assert.equal(init?.body, bytes)
        assert.equal(new Headers(init?.headers).get("content-type"), "application/octet-stream")
        return Response.json(preview)
      }
      assert.equal(input, `${origin}/api/workspace/export`)
      return new Response(bytes, { headers: { "content-type": "application/octet-stream" } })
    },
  })

  assert.deepEqual(await api.previewConfiguration(bytes), preview)
  assert.deepEqual(await api.exportWorkspace(), bytes)
})

test("waits for the current configuration request and skips a canceled read", async () => {
  const seen: string[] = []
  let finishConfiguration: ((response: Response) => void) | undefined
  const first = new Promise<Response>(resolve => {
    finishConfiguration = resolve
  })
  const api = createBridgeClient({
    fetch: async input => {
      const url = String(input)
      seen.push(url)
      return url === "/api/configuration" ? first : Response.json(device)
    },
  })
  const controller = new AbortController()
  const pending = api.configuration()
  const workspace = api.workspace(controller.signal)
  controller.abort()
  assert.deepEqual(await api.device(), device)
  assert.ok(finishConfiguration)
  finishConfiguration(Response.json(configuration))
  assert.deepEqual(await pending, configuration)
  await assert.rejects(workspace, { kind: "aborted" })
  assert.deepEqual(seen.sort(), ["/api/configuration", "/api/device/status"])
})

test("profile sync reads metadata without returning private fields", async () => {
  const observation = {
    revision: "local", deviceRevision: "device", checkedAt: "2026-12-10T00:00:00.000Z",
    profiles: [{ id: "profile_1", name: "Home" }], activeProfileId: "profile_1", changes: [],
  }
  const api = createBridgeClient({ fetch: async (input, init) => {
    assert.equal(input, "/api/workspace/profile-sync")
    assert.notEqual(init?.method, "POST")
    return Response.json({ ...observation, token: "private", serialNo: "private" })
  } })
  assert.deepEqual(await api.profileSync(), observation)
})
