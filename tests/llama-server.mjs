// A stand-in for llama-server with two models. It takes the same options, wants the key, and loads nothing.
import { appendFileSync, readFileSync } from "node:fs"
import http from "node:http"

// With a model instead of a list it says what llama.cpp says before it loads: 2,000 MB for everything on the card. "big" in the name of the file: only 5 layers fit.
if (process.argv.includes("-m")) {
  const table = (card, host) => `| memory breakdown [MiB] |\n|   - CUDA0 (RTX)   | 6143 = 5105 + (${card} = 1 + 1 + 1) + -9 |\n|   - Host          |          ${host.reduce((a, b) => a + b)} =  ${host[0]} +    ${host[1]} +   ${host[2]}      |`
  const context = 200 * Math.max(1, Number(process.argv[process.argv.indexOf("-c") + 1]) / 32768) // MB
  const fits = !/big/.test(process.argv[process.argv.indexOf("-m") + 1])
  const say = ["loading model tensors, this can take a while", table(4000, [2000, context, 50]), "projected to use 4000 MiB of device memory vs. 5105 MiB of free device memory"]
  if (fits) say.push("will leave 1105 >= 1024 MiB of free device memory, no changes needed")
  else say.push("cannot meet free memory target of 1324 MiB, need to reduce device memory by 1900 MiB", table(1700, [3300, context, 50]), "id=0, n_layer= 4, n_part= 0, overflow_type=4, mem=  1700 MiB", table(2100, [3000, context, 50]), "id=0, n_layer= 5, n_part= 0, overflow_type=4, mem=  2100 MiB", table(2300, [2900, context, 50]), "id=0, n_layer= 6, n_part= 0, overflow_type=4, mem=  2300 MiB", "  - CUDA0 (RTX):  5 layers,   2100 MiB used,   3005 MiB free")
  if (process.env.ASKED) (await import("node:fs")).appendFileSync(process.env.ASKED, `${process.argv.slice(2).join(" ")}\n`)
  for (const line of [...say, "successfully fit params to free device memory"]) {
    console.error(line)
    await new Promise((done) => setTimeout(done, 5)) // not all at once
  }
  setInterval(() => {}, 1000) // it would load the model now
  await new Promise(() => {})
}

const option = (name) => process.argv[process.argv.indexOf(name) + 1]
const states = { small: "unloaded", big: "unloaded" }
const failed = new Set() // "broken" can not be loaded
let busy = false
let slow = 0 // ms until a model is unloaded
let reloads = 0
const told = () => Object.fromEntries(Object.keys(states).map((id) => [id, readFileSync(option("--models-preset"), "utf8").split(`[${id}]`)[1]?.split("\n[")[0].trim()]))
let has = told()
// Like the real one: a model only leaves the card if its own values are others now
function reload() {
  const now = told()
  for (const id of Object.keys(states)) if (now[id] !== has[id]) states[id] = "unloaded"
  has = now
  reloads++
}
const server = http
  .createServer((request, answer) => {
    const url = new URL(request.url, "http://x")
    let body = ""
    request.on("data", (d) => (body += d)).on("end", () => {
      const say = (value) => answer.end(JSON.stringify(value))
      if (url.pathname === "/health") return say({ status: "ok" })
      if (url.searchParams.has("reload")) reload()
      if (url.pathname === "/models") return say({ data: Object.entries(states).map(([id, value]) => ({ id, status: { value, ...(value === "unloaded" && failed.has(id) && { failed: true, exit_code: 1 }) } })) })
      if (request.headers.authorization !== `Bearer ${process.env.LLAMA_API_KEY}`) return answer.writeHead(401).end("{}")
      if (url.pathname === "/slots") return say([{ is_processing: busy }])
      if (url.pathname === "/models/load") {
        const { model } = JSON.parse(body)
        states[model] = "loading"
        setTimeout(() => states[model] === "loading" && (model === "broken" ? (failed.add(model), (states[model] = "unloaded")) : (states[model] = "loaded")), 600)
        return say({ success: true })
      }
      if (url.pathname === "/models/unload") {
        if (process.env.SAVED) appendFileSync(process.env.SAVED, "saved ")
        return setTimeout(() => ((states[JSON.parse(body).model] = "unloaded"), say({ success: true })), slow)
      }
      if (url.pathname === "/test" && JSON.parse(body).deaf) return say({}), server.close(), server.closeIdleConnections(), void setInterval(() => server.closeAllConnections(), 50) // goes on, but takes no questions any more
      if (url.pathname === "/test") return Object.assign(states, JSON.parse(body).states), (busy = JSON.parse(body).busy ?? busy), (slow = JSON.parse(body).slow ?? slow), say({ env: process.env.OPENCODE_TEST ?? "", own: process.env.OWN ?? "", reloads, preset: option("--models-preset") })
      if (url.pathname === "/v1/chat/completions/input_tokens") {
        const { model, tokens } = JSON.parse(body)
        const context = Number(readFileSync(option("--models-preset"), "utf8").split(`[${model}]`)[1]?.match(/^c = (\d+)/m)?.[1])
        if (!context || context > 65536) return answer.writeHead(500).end("{}") // does not load
        return (states[model] = "loaded"), say({ input_tokens: tokens })
      }
      answer.writeHead(404).end()
    })
  })
  .listen(Number(option("--port")), option("--host"))
