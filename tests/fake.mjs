// Stand-ins, so the plugins can be tested without OpenCode, Ollama or a graphics card.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import http from "node:http"
import net from "node:net"
import os from "node:os"
import path from "node:path"

// An empty folder for this test. Call it before importing a plugin: the paths are read at the import.
export function home() {
  const folder = mkdtempSync(path.join(os.tmpdir(), "exosuit-"))
  process.env.EXOSUIT_HOME = path.join(folder, "home")
  process.env.OPENCODE_CONFIG_DIR = path.join(folder, "opencode")
  // Otherwise a test finds the OpenCode that is open on this PC, and the chats in it
  for (const [name, own] of Object.entries({ XDG_STATE_HOME: "state", XDG_DATA_HOME: "data", XDG_CONFIG_HOME: "config" })) process.env[name] = path.join(folder, own)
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

// A port for a program that is started later. Not one the system gives away by itself (mostly those above 32767, on some PCs 1024 to 15000): another test could get the same one meanwhile.
export async function freePort() {
  for (;;) {
    const port = 20000 + Math.floor(Math.random() * 12000)
    const free = await new Promise((done) => {
      const s = net.createServer().once("error", () => done(false)).listen(port, "127.0.0.1", () => s.close(() => done(true)))
    })
    if (free) return port
  }
}

// OpenCode, as far as our plugins use it. `run("session.prompt", event)` calls what a plugin has hooked in there.
export function opencode(directory) {
  const hooks = {}
  const tools = {}
  const agents = ["build", "plan"] // OpenCode's own modes
  const rules = { build: { permissions: ["everything"] }, plan: { permissions: ["no changes"] } }
  const hook = (group) => async (name, run) => void (hooks[`${group}.${name}`] ??= []).push(run)
  const ctx = {
    location: { directory },
    agent: { transform: async (change) => change({ get: (name) => rules[name], remove: (name) => (delete rules[name], agents.includes(name) && agents.splice(agents.indexOf(name), 1)), update: (name, how) => (agents.includes(name) || agents.push(name), how((rules[name] ??= { permissions: [] }))) }), reload: async () => {} },
    session: { hook: hook("session"), get: async () => ({}), context: async () => [], synthetic: async () => {}, interrupt: async () => {} },
    model: { transform: async () => {}, reload: async () => {} },
    permission: { hook: hook("permission"), assert: async () => {} },
    tool: { hook: hook("tool"), transform: async (change) => change({ add: (t) => (tools[t.name] = t), remove: (name) => delete tools[name] }) },
    event: { subscribe: async function* () {} },
    experimental: { generate: { text: async () => undefined } },
  }
  const run = async (name, event) => {
    for (const one of hooks[name] ?? []) await one(event)
    return event
  }
  return { ctx, tools, agents, rules, run }
}

// Some ports have a fixed meaning, for example 5060 for phone calls. `fetch` refuses them, but Windows hands them out.
const REFUSED = [1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]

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
  const open = () => new Promise((done) => server.listen(0, "127.0.0.1", done))
  await open()
  while (REFUSED.includes(server.address().port)) await new Promise((done) => server.close(done)).then(open)
  server.unref() // a test that fails before close() should end, not wait forever
  return { url: `http://127.0.0.1:${server.address().port}/v1`, calls, close: () => server.close() }
}

// A GGUF file with these values and one tensor of 6 x 7 numbers
export function gguf(values) {
  const parts = []
  const u32 = (n) => parts.push(Buffer.from(new Uint32Array([n]).buffer))
  const u64 = (n) => parts.push(Buffer.from(new BigUint64Array([BigInt(n)]).buffer))
  const text = (s) => (u64(Buffer.byteLength(s)), parts.push(Buffer.from(s)))
  const inside = (v) => (typeof v === "string" ? [8, () => text(v)] : typeof v === "boolean" ? [7, () => parts.push(Buffer.from([v ? 1 : 0]))] : [4, () => u32(v)])
  parts.push(Buffer.from("GGUF"))
  u32(3), u64(1), u64(Object.keys(values).length)
  for (const [name, v] of Object.entries(values)) {
    text(name)
    if (!Array.isArray(v)) u32(inside(v)[0]), inside(v)[1]()
    else u32(9), u32(inside(v[0])[0]), u64(v.length), v.forEach((x) => inside(x)[1]())
  }
  text("one"), u32(2), u64(6), u64(7), u32(0), u64(0)
  return Buffer.concat(parts)
}
