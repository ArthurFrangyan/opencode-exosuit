// Stand-ins, so the plugins can be tested without OpenCode, Ollama or a graphics card.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"

// An empty folder for this test. Call it before importing a plugin: the paths are read at the import.
export function home() {
  const folder = mkdtempSync(path.join(os.tmpdir(), "exosuit-"))
  process.env.EXOSUIT_HOME = path.join(folder, "home")
  process.env.OPENCODE_CONFIG_DIR = path.join(folder, "opencode")
  delete process.env.OPENCODE_CONFIG
  return folder
}

export function project(folder, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true })
    writeFileSync(path.join(folder, name), text)
  }
  return folder
}

// OpenCode, as far as our plugins use it. `run("session.prompt", event)` calls what a plugin has hooked in there.
export function opencode(directory) {
  const hooks = {}
  const tools = {}
  const hook = (group) => async (name, run) => void (hooks[`${group}.${name}`] ??= []).push(run)
  const ctx = {
    location: { directory },
    session: { hook: hook("session"), get: async () => ({}), context: async () => [], synthetic: async () => {} },
    permission: { hook: hook("permission"), assert: async () => {} },
    tool: { hook: hook("tool"), transform: async (change) => change({ add: (t) => (tools[t.name] = t), remove: (name) => delete tools[name] }) },
    event: { subscribe: async function* () {} },
    experimental: { generate: { text: async () => undefined } },
  }
  const run = async (name, event) => {
    for (const one of hooks[name] ?? []) await one(event)
    return event
  }
  return { ctx, tools, run }
}

// Ollama with a few installed models. `calls` shows what was asked. `say(url, body)` can give another answer, or a number for an error.
export async function ollama(models, say = () => undefined) {
  const calls = []
  const server = http.createServer((request, answer) => {
    let body = ""
    request.on("data", (d) => (body += d))
    request.on("end", () => {
      calls.push([request.url, body && JSON.parse(body)])
      const own = say(request.url, body && JSON.parse(body))
      if (typeof own === "number") answer.statusCode = own
      answer.end(JSON.stringify(own ?? (request.url === "/api/tags" ? { models: models.map((name) => ({ name })) } : { status: "success" })))
    })
  })
  await new Promise((done) => server.listen(0, "127.0.0.1", done))
  return { url: `http://127.0.0.1:${server.address().port}/v1`, calls, close: () => server.close() }
}
