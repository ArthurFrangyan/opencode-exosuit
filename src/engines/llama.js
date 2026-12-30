// llama.cpp, for the controller. One program ("router") that loads the model a question asks for, one at a time.
// We start it with the first question, not before. It goes on while OpenCode's part in the background starts again, and ends a minute after the last one is gone, see llama-watch.js.
// In opencode.json it is the provider "llama". Its apiKey is needed: without one, every web page in the browser could use llama.cpp.
// In exosuit.json: "llama": { "program": "...llama-server.exe", "settings": "...llama.ini", "env": {} }
import { execFile, spawn } from "node:child_process"
import { closeSync, mkdirSync, openSync, rmSync } from "node:fs"
import { statfs } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { config } from "../config.js"
import { HOME, readJson, SETTINGS, writeJson } from "../home.js"
import { closed } from "./closed.js"
import { full, kept } from "./llama-full.js"
import { here, STARTED } from "./llama-here.js"
import { makeFolder, over, removeAll, removeOld, saved, setLimit, shrink } from "./llama-files.js"
import { bounds, change, facts, largest, learnNeeds, memory, outdated, plan, prepare, room, RUN, set, size } from "./llama-models.js"
import { say } from "./llama-sizes.js"
import { answersOf, begin, learn } from "./llama-speed.js"

const LOG = path.join(HOME, "llama.log")
const LONGEST = 120000 // ms. An answer somebody else is getting is written to its end first, the same time as for Ollama
const START = 60000 // ms until it answers
const LOAD = 240000 // ms until a model is loaded. OpenCode waits 5 minutes for an answer
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

const provider = () => readJson(SETTINGS, {}).providers?.llama?.settings ?? {}
const address = () => provider().baseURL
const setup = () => config().llama ?? {}
const ask = (where, { wait = 5000, ...options } = {}) => fetch(new URL(where, address()), { signal: AbortSignal.timeout(wait), headers: { Authorization: `Bearer ${provider().apiKey}` }, ...options })
const answers = () => ask("/health").then((a) => a.ok, () => false)

// All models with their state. This question never loads one.
async function states() {
  if (!address()) return []
  try {
    return (await (await ask("/models")).json()).data.map((m) => ({ id: m.id, state: m.status.value, failed: m.status.failed }))
  } catch (error) {
    if (closed(error)) return []
    throw error
  }
}
// The answer comes when the model is really gone and its chat is saved. If it hangs, llama.cpp ends it by itself (stop-timeout).
const unload = (model) => ask("/models/unload?wait=1", { wait: LONGEST, method: "POST", body: JSON.stringify({ model }) })

const environment = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(XDG_|OPENCODE)/.test(name))), ...setup().env }) // those belong to OpenCode

// With OpenCode's own program, not everybody has Node. In no project: Bun would read the settings there, and Windows would not let go of the folder.
function watch(pid, name) {
  const child = spawn(process.execPath, [fileURLToPath(new URL("llama-watch.js", import.meta.url)), String(pid), name], { cwd: os.homedir(), env: { ...process.env, BUN_BE_BUN: "1", EXOSUIT_HOME: HOME }, detached: true, stdio: "ignore", windowsHide: true })
  child.on("error", () => {}) // then only /shutdown ends it
  child.unref()
  return child.pid
}

let starting
let larger = {} // { [model]: context }, while a chat has more room than usual
let resizing
async function start() {
  const { program, settings } = setup()
  if (!program || !settings) throw new Error("llama.cpp is not set up yet.")
  const { baseURL, apiKey } = provider()
  if (!apiKey) throw new Error("llama.cpp needs an apiKey in opencode.json.")
  const { hostname, port } = new URL(baseURL)
  await makeFolder(settings)
  mkdirSync(HOME, { recursive: true })
  const values = await prepare(settings, larger)
  const log = openSync(LOG, "w")
  begin()
  const [command, ...first] = [program].flat()
  const child = spawn(command, [...first, "--models-preset", values, "--models-max", "1", "--host", hostname, "--port", port, "--no-webui", "--offline"], { env: { ...environment(), LLAMA_API_KEY: apiKey }, detached: true, stdio: ["ignore", log, log], windowsHide: true })
  closeSync(log)
  let over
  child.on("error", (error) => (over = error.message)).on("exit", () => (over ??= `it ended by itself, see ${LOG}`))
  child.unref()
  if (child.pid) {
    const name = path.basename(command)
    const one = { pid: child.pid, name, watch: watch(child.pid, name) } // at once, OpenCode may be ended at any moment
    writeJson(STARTED, [...(await ours()), one])
  }
  for (const end = Date.now() + START; Date.now() < end; await sleep(200)) {
    if (await answers()) return // ours, or that of another OpenCode that was faster
    if (over) break
  }
  throw new Error(`llama.cpp did not start: ${over ?? "no answer"}`)
}

// Those we started and that still run. Windows gives an old number to a new program, so the name has to fit too.
async function ours() {
  const all = readJson(STARTED, [])
  const there = await Promise.all(all.map(runs))
  return all.filter((_, i) => there[i])
}
async function runs({ pid, name }) {
  const [command, ...options] = process.platform === "win32" ? ["tasklist", "/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"] : ["ps", "-p", String(pid), "-o", "comm=", "-o", "args="]
  const { stdout } = await promisify(execFile)(command, options, { windowsHide: true }).catch(() => ({ stdout: "" }))
  return stdout.toLowerCase().includes(name.toLowerCase())
}

const calm = async (signal) => {
  for (const end = Date.now() + LONGEST; Date.now() < end; await sleep(200)) {
    signal?.throwIfAborted()
    if (!(await llama.busy().catch(() => true))) return // no answer counts as "still working"
  }
  throw new Error("llama.cpp is still writing an answer.")
}

const asks = () => ({ program: setup().program, env: { ...environment(), LLAMA_API_KEY: provider().apiKey } }) // for a short start of llama.cpp that loads nothing
const rooms = new Map() // model -> the answer that is on its way, for room()
async function look(id, chat) {
  const { settings } = setup()
  await set(settings, id).then(({ context }) => learnNeeds(settings, id, context, asks())).catch(() => {}) // the first question waits some seconds for it, once
  // A chat that had more room gets it back at once, and is not loaded twice. If RAM is missing for it, only somebody's choice counts, not the setting
  const usual = (await bounds(settings))[id]
  const more = usual && kept(chat, id, usual)
  const answer = more && (await room(settings, id, { ...asks(), context: more.size }))
  const fits = answer && (!answer.missing || more.chosen)
  await enlarge(id, fits ? more.size : undefined, usual?.context)
  return fits ? answer : room(settings, id, asks())
}
// Only for a model that is not on the card.
async function enlarge(id, context, usual) {
  larger = { ...larger, [id]: context }
  if ((await answers()) && (await size(id)) !== (context ?? usual)) await reload() // another OpenCode may have changed it. If llama.cpp does not run, the start does it
}
const loads = new Map() // model -> { waits, ours: true if we began it }, for load()

export const llama = {
  // Does this address belong to it?
  mine: (url) => {
    try {
      return new URL(url).origin === new URL(address()).origin
    } catch {
      return false
    }
  },
  // Call it before a question. Comes back when llama.cpp takes questions; the question itself loads the model.
  async ready() {
    here.say() // first: then llama-watch.js does not end it now
    await (starting ??= answers()
      .then((on) => on || start())
      .finally(() => (starting = undefined)))
  },
  // Call it before ready() and a question for this model: { need, vram, ram, missing }, see llama-models.js. Another model leaves the card first, the question would do that anyway, and its RAM is free then.
  // chat: the one that asks. If it had more room than usual, the numbers are for that.
  async room(id, { signal, chat } = {}) {
    const { program, settings } = setup()
    await resizing?.catch(() => {})
    if (!program || !settings) return
    await renew(signal)
    if ((await llama.loaded()).includes(id)) return
    await llama.free({ signal })
    // The question and the one for the title come at the same moment, one answer is enough for both
    if (!rooms.has(id)) rooms.set(id, look(id, chat).finally(() => rooms.delete(id)))
    return rooms.get(id)
  },
  // Loads a model without a question, after ready(). Comes back when it is loaded, also if somebody else began it.
  // signal: ends the loading, but not if a question began it or another one still waits here.
  async load(id, { signal } = {}) {
    const now = async () => (await states()).find((m) => m.id === id)
    if (!(await now())) throw new Error(`llama.cpp has no model "${id}".`)
    if (!loads.has(id)) loads.set(id, { waits: 0 })
    const one = loads.get(id)
    one.waits++
    one.ours ??= now().then(async ({ state }) => state === "unloaded" && (await ask("/models/load", { wait: LONGEST, method: "POST", body: JSON.stringify({ model: id }) })).ok)
    try {
      const ours = await one.ours
      for (const end = Date.now() + LOAD; Date.now() < end; await sleep(200)) {
        signal?.throwIfAborted()
        const { state, failed } = await now()
        if (["loaded", "sleeping"].includes(state)) return
        if (failed || (state === "unloaded" && !ours)) break
      }
      throw new Error(`llama.cpp could not load the model, see ${LOG}`)
    } catch (error) {
      if (signal?.aborted && one.waits === 1 && (await one.ours)) await unload(id)
      throw error
    } finally {
      if (!--one.waits) loads.delete(id)
    }
  },
  // Call it when an answer is finished, without waiting for it: keeps how fast it was, see llama-speed.js.
  learn: () => learn(LOG),
  loaded: async () => (await states()).filter((m) => ["loading", "loaded", "sleeping"].includes(m.state)).map((m) => m.id),
  async busy() {
    for (const { id, state } of await states()) {
      if (state === "loading") return true
      if (state === "loaded" && (await (await ask(`/slots?model=${encodeURIComponent(id)}&autoload=false`)).json()).some((slot) => slot.is_processing)) return true
    }
    return false
  },
  // signal: stops the waiting, then nothing has changed
  async free({ signal } = {}) {
    if (!(await llama.loaded()).length) return
    await calm(signal)
    for (const model of await llama.loaded()) await unload(model)
    if ((await llama.loaded()).length) throw new Error("llama.cpp did not take its model off the graphics card.")
    void removeOld(setup().settings).catch(() => {}) // nobody waits for this
  },
  // For the window of /shutdown: { model, working, loading }. Undefined if it does not run. Never loads a model
  async state() {
    if (!address() || !(await answers())) return
    const on = (await states()).filter((m) => ["loading", "loaded", "sleeping"].includes(m.state))
    return { model: on[0]?.id, working: (await llama.busy()) ? 1 : 0, loading: on.some((m) => m.state === "loading") }
  },
  // The end, for "End everything" and llama-watch.js. An answer in progress is cut off, so stop the chats first.
  // unless(): asked when the chat is saved. If it says true, llama.cpp goes on
  async close({ unless } = {}) {
    await starting?.catch(() => {}) // otherwise it would come up after its end
    const on = async () => Boolean(address()) && answers()
    const started = await ours()
    if (!started.length) return (await on()) ? { closed: false, reason: "You started it yourself." } : { closed: true }
    larger = {}
    if (await on()) for (const model of await llama.loaded()) await unload(model).catch(() => {}) // saves the chat
    if (unless?.()) return { closed: false, reason: "It is needed again." }
    for (const { pid } of started) {
      try {
        process.kill(pid) // it has no command for this, and nothing is left to save
      } catch {} // it was faster
    }
    for (const end = Date.now() + 5000; Date.now() < end; await sleep(100)) {
      if ((await on()) || (await ours()).length) continue
      rmSync(STARTED, { force: true })
      return { closed: true }
    }
    return { closed: false, reason: "It does not end." }
  },
  setup(...how) {
    if (setup().program) here.say() // OpenCode may have started again while llama.cpp went on
    return inOpenCode(...how)
  },
}

const inOpenCode = full({ mine: (url) => llama.mine(url), settings: () => setup().settings, bounds: async () => (setup().settings ? bounds(setup().settings) : {}), size, resize, count })

// Changes the settings file. llama.cpp reads it again only when it is told to, and takes a model off the card if its values are others now.
async function rewrite(write, signal) {
  const on = address() && (await answers())
  if (on) await calm(signal)
  await write(setup().settings)
  if (!on) return // the next start reads it
  await reload()
}
async function reload() {
  await prepare(setup().settings, larger)
  await ask("/models?reload=1", { wait: LONGEST })
}
// New values count from the next question on. So saving them never waits, and an answer that is just written goes on with the old ones. One after the other: two questions often come at the same moment.
let renewing = Promise.resolve()
function renew(signal) {
  return (renewing = renewing
    .catch(() => {})
    .then(async () => {
      const waits = async () => (await outdated(setup().settings)) && (await answers()) // if it does not run, its start reads them
      if (!(await waits())) return
      await calm(signal)
      if (await waits()) await reload()
    }))
}

// How many tokens this question has, exactly. Loads the model if it is not on the card. Undefined if llama.cpp does not take the question.
async function count(body) {
  const answer = await ask("/v1/chat/completions/input_tokens", { wait: LOAD, method: "POST", body })
  return answer.ok ? (await answer.json()).input_tokens : undefined
}
// Another size for one model, until it is changed again. With a question it is loaded at once. False if RAM is missing for it (unless `anyway`) or it does not load, then everything is as before.
function resize(...how) {
  return (resizing = other(...how).finally(() => (resizing = undefined)))
}
async function other(id, context, { question, anyway } = {}) {
  await calm()
  const before = larger[id]
  larger[id] = context
  await reload()
  if (!question) return true
  await learnNeeds(RUN, id, context, asks()).catch(() => {})
  const { missing } = (!anyway && (await room(RUN, id, asks()))) || {}
  if (!missing && (await count(question).catch(() => undefined))) return true
  larger[id] = before
  await calm()
  await reload()
  return false
}

// The models with their settings, for the windows. None of these starts llama.cpp.
export const models = {
  facts: () => facts(setup().settings),
  settings: (id) => set(setup().settings, id),
  plan: (id) => plan(setup().settings, id),
  // How much memory it takes with any context, and what this PC has: { model, free, total, at(context) }, see llama-models.js. Quick enough for every key press
  async memory(id) {
    const { settings } = setup()
    if (!settings) return
    const loaded = await Promise.all((await llama.loaded()).map(async (one) => [one, await size(one).catch(() => undefined)]))
    return memory(settings, id, Object.fromEntries(loaded))
  },
  // The last real answers of this model, the oldest first: [{ context, power, chat, write, day }], see llama-speed.js
  answers: answersOf,
  // { [id]: { context, mapping, level } } or numbers of one's own instead of the level: { context, mapping, checkpoints, step }. The context in opencode.json has to follow. Written at once, see renew().
  change: (edits) => change(setup().settings, edits),
}

// The saved chats, for a window. limit and least (the smallest limit that is allowed) in GB, used and free (the room left on that disk) in bytes.
// llama.cpp deletes the oldest chats for a new one. But one that is larger than the whole limit is not saved at all.
const least = async () => (await largest(setup().settings)) / 1024 ** 3
export const chats = {
  async state() {
    const { folder, limit, files } = await saved(setup().settings)
    const disk = await statfs(folder ?? "").catch(() => undefined) // no folder yet
    return { folder, limit, least: await least(), count: files.length, used: files.reduce((sum, f) => sum + f.size, 0), free: disk && disk.bavail * disk.bsize }
  },
  // { count, bytes } a smaller limit would delete
  async wouldGo(gb) {
    const files = over((await saved(setup().settings)).files, gb)
    return { count: files.length, bytes: files.reduce((sum, f) => sum + f.size, 0) }
  },
  async limit(gb, { signal } = {}) {
    if (gb < (await least())) throw new Error(`A long chat can take ${say((await least()) * 1024 ** 3)}. With a smaller limit it would not be saved.`)
    await rewrite((settings) => setLimit(settings, gb), signal)
    await shrink(setup().settings)
  },
  // The model has to leave the card first, otherwise its chat would be saved again later.
  async clear({ signal } = {}) {
    await llama.free({ signal })
    await removeAll(setup().settings)
  },
}
