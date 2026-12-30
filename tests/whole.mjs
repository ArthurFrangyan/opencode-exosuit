import { readFileSync } from "node:fs"
import path from "node:path"
import { ollama as fakeOllama, opencode, project } from "./fake.mjs"

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

// The whole part, with an imitated Ollama and ComfyUI's questions over the real connection.
export async function start(folder, before) {
  let loaded = ["qwen3.5:4b"]
  const api = await fakeOllama([], (url, body) => {
    if (url === "/api/ps") return { models: loaded.map((name) => ({ name, size_vram: 1 })) }
    if (url === "/api/generate" && body.keep_alive === 0) loaded = []
  })
  project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: api.url } }, mine: { settings: { baseURL: "http://second/v1" } } } }) })
  const { default: plugin } = await import("../src/controller/index.js")
  const oc = opencode(folder)
  const send = []
  oc.ctx.event.subscribe = async function* () { while (true) yield await new Promise((done) => send.push(done)) }
  before?.()
  const end = await plugin.setup(oc.ctx)
  const event = { sessionID: "s", kind: "primary", model: { providerID: "ollama", id: "qwen3.5:4b" } }
  const comfy = async (what, order) => {
    const { port, key } = JSON.parse(readFileSync(path.join(process.env.EXOSUIT_HOME, "card.json"), "utf8"))
    return (await (await fetch(`http://127.0.0.1:${port}/card/${what}`, { method: "POST", headers: { "x-exosuit": key }, body: JSON.stringify({ program: "comfyui", order }) })).json()).yours
  }
  const answer = async () => {
    let write
    const body = new ReadableStream({ start: (c) => void (write = c) })
    const request = { ...event, request: { url: `${api.url}/chat/completions` } }
    await oc.run("session.http.request", request)
    const { response } = await oc.run("session.http.response", { ...request, response: new Response(body, { status: 200 }) })
    return { write, response }
  }
  return { ...oc, event, comfy, answer, send: (e) => send.shift()(e), models: () => loaded, end: async () => { end(); await sleep(20); api.close() } }
}
