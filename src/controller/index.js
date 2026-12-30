// Programs that need the whole graphics card take turns: the programs for text models, and ComfyUI.
// A question to a local model waits here until ComfyUI has finished its job. ComfyUI asks through extras/comfyui.
// A workflow that puts a model on the card itself counts as a program too, see withCard.
import os from "node:os"
import path from "node:path"
import { comfyui } from "../engines/comfyui.js"
import { connected } from "../engines/comfyui-connect.js"
import { engineAt, engines } from "../engines/index.js"
import { config } from "../config.js"
import { PACKAGE, readJson, SETTINGS } from "../home.js"
import { scripts } from "../modes/auto.js"
import { FOLDER as WORKFLOWS } from "../workflow/list.js"
import { asks } from "./asks.js"
import { ending } from "./ending.js"
import { flows } from "./flows.js"
import { line } from "./line.js"
import { memory } from "./memory.js"
import { turn } from "./turn.js"

const AGAIN = 250 // ms between two questions
const BEAT = 2000 // ms between two signs of life
const START = 30000 // ms from "it has the card" until the request goes out
const ANSWER = 600000 // ms until the answer begins, a big model loads slowly

const LOOK = 5000 // ms between two looks at the memory
const HEAR = 500 // ms between two words of a question that waits for memory
const LEAVES = 5000 // ms a model may need to be gone when its loading was taken back
const SLOW = 5000 // ms. If finding out how much memory a model needs takes longer, the answer of another chat can be in the way. On a full PC it is only slow
const OPENS = 120000 // ms ComfyUI may need to open
const STEP = 20000 // ms. A job in ComfyUI stops only when its step is done
const HERE = 2000 // ms between two words of this OpenCode to the one with the list
const SOON = 1500 // ms a program has to say what it does. Longer: it is not known
const ENDS = 30000 // ms a program may need to end. llama.cpp saves its chat first

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const settings = () => ({ start: true, after: "automatic", keep: 2, ...config().comfyui })
const care = memory(comfyui, settings)
// After ComfyUI the text model comes, and it needs memory too. Windows has the memory back a moment later.
const cards = turn({
  ...Object.fromEntries(Object.entries(engines).map(([name, engine]) => [name, { free: engine.free }])), // only this: when an answer is over, we hear it ourselves
  comfyui: { ...comfyui, free: () => comfyui.free().finally(() => setTimeout(() => care.look(true), 1500).unref()) },
  script: { single: true, free: async () => {} }, // it leaves the card when it ends
})
const waits = asks()
const runs = flows(comfyui.job)
const all = ending()
const programs = { ...engines, comfyui }
const closing = new Map() // program -> how its end went, while everything ends: undefined, or { closed, why }
const within = (promise, ms, otherwise) => Promise.race([promise, sleep(ms).then(otherwise)])
// Ends one program, once. The window asks until there is an answer, because this can take longer than one question may.
function close(name) {
  if (closing.has(name)) return
  closing.set(name, undefined)
  const late = () => ({ closed: false, reason: "it does not end" })
  within(programs[name].close(), ENDS, late).catch((error) => ({ closed: false, reason: error.message })).then(({ closed, reason }) => closing.set(name, { closed, why: reason && reason[0].toLowerCase() + reason.slice(1).replace(/\.$/, "") })) // it stands behind "because"
}
const WHY = { comfyui: "comfyui", script: "workflow" } // who has the card. Everything else is the answer in another chat
const card = line({
  async want({ program, order, address, about }) {
    if (address) comfyui.here({ address })
    if (!cards.has(order) && all.refuses(about?.chat)) {
      if (about) waits.hear(order, { ...about, why: "ending" })
      return { yours: false }
    }
    const { has, orders } = cards.state()
    if (program === "comfyui" && has === "script" && orders) return (comfyui.full = true), { yours: true } // the script may wait for this job
    const yours = await cards.want(program, order)
    if (yours && program === "comfyui") comfyui.full = true
    if (!yours && about) waits.hear(order, about)
    return { yours }
  },
  async done({ program, order, waiting }) {
    if (!waiting) waits.end(order)
    if (program === "comfyui") comfyui.ended = Date.now()
    comfyui.over(order)
    if (program === "script" && comfyui.full) await comfyui.free().catch(() => {}) // the next script needs the whole card
    cards.done(order)
  },
  state: () => ({ ...cards.state(), comfyui: comfyui.open() }),
  here: comfyui.here, // ComfyUI, every few seconds
  sign: care.sign, // a chat works
  // An OpenCode, and a window of one, see ending.js
  server: ({ pid, ...about }) => ({ how: all.server(pid, about) }),
  window({ id, left }) {
    if (left) return void all.left(id)
    care.sign()
    return { close: all.window(id) }
  },
  // What runs, for the window of /shutdown: [{ id, windows, model, working, loading }]. Who does not run is left out, working is undefined if it does not say
  async programs({ window }) {
    if (window) all.window(window)
    const { has, orders } = cards.state()
    const { windows, chats } = all.state()
    const list = await Promise.all(Object.entries(programs).map(async ([id, program]) => {
      const now = await within(program.state(), SOON, () => ({})).catch(() => ({}))
      return now && { id, ...now, working: now.working === undefined ? undefined : Math.max(now.working, has === id ? orders : 0) }
    }))
    return [{ id: "opencode", windows, working: chats }, ...list.filter(Boolean)]
  },
  // The window that ends everything, again and again until it is over. Gives back what still works
  async ending({ window, how }) {
    if (!["stop", "close"].includes(all.how())) closing.clear() // a new end, not the next word of the same one
    all.set(window, how)
    if (how === "stop") for (const { id } of runs.list()) runs.stop(id)
    void here()
    const { windows, chats, servers } = all.state()
    const jobs = comfyui.open() && comfyui.started ? await comfyui.jobs() : 0 // one that the person opened stays open
    return { windows, chats, servers, flows: runs.list().length, jobs }
  },
  // Ends one program: {} until it is over, then { closed, why }
  endOne({ id }) {
    if (!all.how() || !Object.hasOwn(programs, id)) throw new Error("Nothing is being ended.")
    close(id)
    return closing.get(id)
  },
  need: ({ order }) => comfyui.need(order),
  // A question that waits for memory, or whose model is loaded. The first time it is short, ComfyUI does not wait for the next look
  hear({ order, about }) {
    const already = waits.short()
    const said = waits.hear(order, about)
    if (!already && waits.short()) void care.look(false, true)
    return { said }
  },
  end: ({ order }) => waits.end(order),
  // For the card in the chat, see src/notices
  async waits({ window }) {
    const list = waits.list(window)
    if (!list.length) return []
    const { has } = cards.state()
    const open = comfyui.open() && comfyui.asked !== "now"
    const more = { ram: os.freemem(), canClose: open, closing: open && comfyui.asked === "later", jobs: open ? await comfyui.jobs() : 0 }
    return list.map(({ order, id, chat, model, state, why, short }) => ({ id, chat, model, state, why: short ? "memory" : (why ?? WHY[has] ?? "chat"), before: cards.before(order), ...short, ...more }))
  },
  // How far the workflows are, see flows.js
  flow: ({ id, about }) => runs.hear(id, about),
  flowEnd: ({ id }) => runs.end(id),
  flowStop: ({ id }) => runs.stop(id),
  // Its program was stopped. left: its jobs that are still in ComfyUI, undefined if nobody can say which are its own
  async flowBack({ id }) {
    const began = runs.own(id)
    return { left: began ? await comfyui.back(began) : began }
  },
  flows: () => runs.list(),
  take: ({ id, window }) => ({ yours: waits.take(id, window) }),
  choose({ id, what }) {
    if (what === "start" || what === "back") waits.choose(id, what)
    else comfyui.asked = { close: "now", "close later": "later" }[what] // "keep": not at all
  },
  async start({ order }) {
    if (all.how() === "stop" || all.how() === "close") throw new Error("OpenCode is being closed.")
    comfyui.need(order)
    if (!comfyui.open() && !settings().start) throw new Error("ComfyUI is not open. Ask the user to open it.") // the user's choice
    await comfyui.start()
    return { open: comfyui.open() && comfyui.asked !== "now", address: comfyui.address() } // it may be closing right now
  },
})
let users = 0 // folders that are open in this OpenCode
let count = 0
const held = new Map() // "chat/kind" -> its order
const working = new Set() // chats in which the AI works
let stopChat // stops the answer in a chat, like esc
let beat
let hereBeat
let looking = false

async function look() {
  if (looking) return
  looking = true
  try {
    await card.start() // if the OpenCode with the list was closed, this one takes over
    if (working.size) await card.call("sign")
    if (card.mine()) await care.look(false, waits.short())
  } catch (error) {
    console.error(`opencode-exosuit: ${error.message}`)
  }
  looking = false
}

// This OpenCode tells which chats it works on, and hears whether everything ends.
const KIND = process.argv.includes("--service") ? "service" : process.argv.includes("serve") ? "serve" : "window"
async function here() {
  const said = await card.call("server", { pid: process.pid, kind: KIND, chats: [...working] }).catch(() => undefined)
  if (said?.how === "stop" || said?.how === "close") for (const id of [...working]) await stopChat?.(id).catch(() => {})
}

const LOOKS = /^\s*\(*\s*(get-(content|childitem|item|filehash)|gc|gci|cat|type|dir|ls|select-string|sls|findstr|grep|rg|head|tail|wc|more|test-path|(measure|select|sort|where|group)-object|git\s+(diff|log|show|status|blame|add|ls-files))\b/i
const comfyPort = (how) => Number(how?.command?.[how.command.indexOf("--port") + 1 || how.command.length]) || 8188
const slash = (file) => file.replaceAll("\\", "/")
const COMFY_GUIDE = path.join(PACKAGE, "extras", "comfyui", "GUIDE.md")

function usesComfyUI(command, cwd, port) {
  if (!command) return false
  const match = new RegExp(`\\b(?:127\\.0\\.0\\.1|localhost):${port}\\b|\\bCOMFYUI_URL\\b`, "i")
  const activeCommand = command.split(/[|;&\n]+/).filter((part) => !LOOKS.test(part)).join("\n")
  if (match.test(activeCommand)) return true
  return scripts(command, cwd).some((s) => s.text && match.test(s.text))
}

function startsComfyUI(command, how) {
  if (!command) return false
  const active = command.split(/[|;&\n]+/).filter((part) => !LOOKS.test(part)).join("\n")
  if (/(?:^|\s)-m\s+comfyui\b|\brun_(?:nvidia_gpu|cpu)\.bat\b/i.test(active)) return true
  if (/\bmain\.py\b/i.test(active)) {
    const folder = how?.folder && slash(how.folder).toLowerCase()
    const norm = slash(active).toLowerCase()
    if (/(?:--listen|--port)\b/.test(norm) || (folder && norm.includes(folder)) || /comfyui/i.test(norm)) return true
  }
  return false
}

function comfyNote(how) {
  const url = `http://127.0.0.1:${comfyPort(how)}`
  const curl = process.platform === "win32" ? "curl.exe" : "curl"
  const program = how.command?.[0]
  const rawPy = program && /python/i.test(path.basename(program)) ? slash(program) : undefined
  const shellPy = rawPy && (/\s/.test(rawPy) ? (process.platform === "win32" ? `& "${rawPy}"` : `"${rawPy}"`) : rawPy)
  return [
    how.waits
      ? `ComfyUI is connected at ${url} (the user has to open it once the first time; do not start ComfyUI yourself).`
      : `ComfyUI is connected at ${url}. Never start ComfyUI yourself and never use \`webfetch\` for ${url}: OpenCode opens ComfyUI automatically and manages the GPU whenever a \`shell\` command or script uses ${url} or \`COMFYUI_URL\`.`,
    shellPy && `Python with ComfyUI packages (run directly, not bare \`python\`): ${shellPy} script.py`,
    "When to use what & when to dig deeper:",
    "1. Active workflow fits every requirement -> call `workflow` with only `name` first to check its fields and limits, then run it.",
    `2. No active workflow fits (workflows are off, or the user asks for a specific checkpoint, negative prompt, custom nodes, a new workflow, or how workflows/ComfyUI work) -> do not guess from memory: first \`read\` \`${slash(COMFY_GUIDE)}\` for the exact ComfyUI API recipe, \`workflow.md\` format, and official docs links, and query live \`${curl} -s ${url}/object_info/<NodeClass>\` (e.g. \`CheckpointLoaderSimple\`, \`KSampler\`) via \`shell\` to verify installed models and node inputs. If the user asks to generate something now, run it via \`shell\` instead of only writing a script.`,
    `Workflows folder: ${slash(WORKFLOWS)}/<name>/workflow.md`,
  ].filter(Boolean).join("\n")
}

async function openComfyUI(order, signal) {
  for (const end = Date.now() + OPENS; ; await sleep(500)) {
    signal?.throwIfAborted()
    const now = await card.call("start", { order })
    if (!now) await card.start() // the OpenCode with the list was closed
    if (now?.open) return now.address
    if (Date.now() > end) throw new Error("ComfyUI did not start.")
  }
}

// Runs `run` when ComfyUI is open, and keeps it open until then. ComfyUI itself asks for the card, for each order.
export async function withComfyUI(run, signal) {
  const order = `${process.pid}-${++count}`
  let beat
  try {
    const address = await openComfyUI(order, signal)
    beat = setInterval(() => void card.call("need", { order }).catch(() => {}), LOOK)
    return await run({ COMFYUI_URL: address })
  } finally {
    clearInterval(beat)
    void card.done(order)
  }
}

// Tells every second how far a workflow is, until end(). `state()`: { done, total, moved, told, began }, see workflow/progress.js.
// `stop()` is called when the person chose "Stop it". It comes again every second until end(true).
// end() gives back { told, quiet, left }: did it say how far it is, its longest time without progress in seconds, and may ComfyUI still work for it.
export async function follow(ctx, { sessionID, ...about }, state, stop = () => {}) {
  const id = `${process.pid}-${++count}`
  const chat = await chatOf(ctx, sessionID)
  let told = false
  let quiet = 0
  const tell = async () => {
    const seen = await card.call("flow", { id, about: { ...about, chat, ...state() } }).catch(() => undefined)
    if (!seen) return
    told ||= seen.told
    quiet = Math.max(quiet, seen.quiet)
    if (seen.state === "stops") stop()
  }
  await tell()
  const clock = setInterval(tell, 1000)
  return {
    async end(stopped) {
      clearInterval(clock)
      await tell()
      let left = Boolean(stopped)
      for (const end = Date.now() + STEP; left && Date.now() < end; await sleep(AGAIN)) {
        const back = await card.call("flowBack", { id }).catch(() => ({ left: 1 })) // ComfyUI does not answer
        if (back && back.left === undefined) break
        left = Boolean(back?.left)
      }
      await card.call("flowEnd", { id }).catch(() => {})
      return { told, quiet, left }
    },
  }
}

// Runs `run` while nobody else uses the graphics card.
export async function withCard(run, signal) {
  const order = `${process.pid}-${++count}`
  let beat
  try {
    while (!(await card.want("script", order))) {
      signal?.throwIfAborted()
      await sleep(AGAIN)
    }
    beat = setInterval(() => void card.want("script", order).catch(() => {}), BEAT)
    return await run()
  } finally {
    clearInterval(beat)
    await card.call("done", { program: "script", order }).catch(() => {})
  }
}

// A helper has no chat of its own that anybody looks at, so it is seen in the chat that called it
const parents = new Map()
async function chatOf(ctx, id) {
  if (!parents.has(id)) parents.set(id, (await ctx.session.get({ sessionID: id }).catch(() => undefined))?.parentID)
  return parents.get(id) ? chatOf(ctx, parents.get(id)) : id
}

// The program on this PC that runs this model. Undefined for a model on the internet.
const engineOf = (model) => {
  if (Object.hasOwn(engines, model.providerID)) return model.providerID
  try {
    return engineAt(readJson(SETTINGS, {}).providers?.[model.providerID]?.settings?.baseURL)
  } catch {}
}

function release(name) {
  const one = held.get(name)
  if (!one) return
  held.delete(name)
  one.over = true
  one.stop.abort()
  clearInterval(one.beat)
  void card.done(one.order)
}

// Comes back when this engine has the card and there is memory for the model. False if the question was taken back meanwhile.
// `about`: { chat, kind, model }, what the person sees while it waits.
async function hold(name, engine, about) {
  const now = held.get(name)
  if (now?.engine === engine) return await now.ready
  release(name) // the chat got another model
  const one = { name, engine, order: `${process.pid}-${++count}`, until: Infinity, stop: new AbortController(), waits: true }
  held.set(name, one)
  one.ready = enter(one, about).then(
    (in_) => {
      one.waits = false
      one.until = Date.now() + START
      return in_
    },
    (error) => {
      if (one.over) return false
      release(name) // the card is free again, and the next question tries it once more
      throw error
    },
  )
  return await one.ready
}

async function enter(one, about) {
  const engine = engines[one.engine]
  const { signal } = one.stop
  const beat = () => {
    one.beat = setInterval(() => (Date.now() > one.until ? release(one.name) : void card.want(one.engine, one.order).catch(() => {})), BEAT)
    one.beat.unref()
  }
  let seen = false // the person may read about it
  const tell = async (more) => {
    if (one.over) return
    seen = true
    return (await card.call("hear", { order: one.order, about: { ...about, ...more } }).catch(() => undefined))?.said
  }
  const giveBack = async () => {
    clearInterval(one.beat)
    await card.call("done", { program: one.engine, order: one.order, waiting: true }).catch(() => {})
  }

  for (let start = false; ; ) {
    while (!one.over && !(await card.want(one.engine, one.order, about))) {
      seen = true
      await sleep(AGAIN)
    }
    if (one.over) return void card.done(one.order), false // esc while it waited
    beat()
    if (!start) {
      const short = await room(engine, about.model, one.name.split("/")[0], signal, () => tell({ why: "chat" }))
      if (one.over) return false
      if (short) {
        await giveBack() // while somebody thinks about it, ComfyUI and other chats go on
        start = await enough(one, engine, about.model, short, tell)
        if (one.over) return false
        continue
      }
    }
    await engine.ready?.()
    if (start && engine.load && !(await load(one, engine, about.model, tell))) {
      if (one.over) return false
      await giveBack()
      start = false
      continue
    }
    if (one.over) return false
    if (seen) await card.call("end", { order: one.order }).catch(() => {})
    return true
  }
}

// { need, vram } in bytes if memory is missing for this model, undefined if not, or if nobody can say. slow(): it takes long, and another answer is the reason
async function room(engine, model, chat, signal, slow) {
  if (!engine.room) return
  let clock
  const look = async () => (await engine.busy?.().catch(() => false)) && slow()
  const wait = setTimeout(() => (clock = setInterval(look, HEAR)), SLOW)
  try {
    for (;;) {
      try {
        const { need, vram, missing } = (await engine.room(model, { signal, chat })) ?? {}
        return missing > 0 ? { need, vram } : undefined
      } catch {
        // Another answer is longer than the program waits by itself. Nobody is interrupted, so it waits on
        if (signal.aborted || !(await engine.busy?.().catch(() => false))) return
      }
    }
  } finally {
    clearTimeout(wait)
    clearInterval(clock)
  }
}

// Comes back when there seems to be enough memory, or somebody else has loaded this model. True if the person wants to start without it.
async function enough(one, engine, model, short, tell) {
  for (let n = 1; !one.over; n++) {
    if ((await tell({ short })) === "start") return true
    await sleep(HEAR)
    if (n % 4) continue // every 2 s
    if (os.freemem() >= short.need - short.vram) return false
    // Loaded by another chat, or by another question of this one after "start". That counts for this one too, and it may not have heard it yet
    if ((await engine.loaded?.().catch(() => []))?.includes(model)) return (await tell({ short })) === "start"
  }
}

// Loads the model before the question goes out, because only then it can be taken back. False if it was.
async function load(one, engine, model, tell) {
  const back = new AbortController()
  const hear = async () => (await tell({ state: "loads" })) === "back" && back.abort()
  await hear()
  const clock = setInterval(hear, HEAR)
  try {
    await engine.load(model, { signal: AbortSignal.any([one.stop.signal, back.signal]) })
    return true
  } catch (error) {
    if (!one.over && !back.signal.aborted) throw error
    // The question for the title is taken back a moment later. Until then the model still counts as loading, and this question would go out
    for (const end = Date.now() + LEAVES; Date.now() < end && !one.over; await sleep(AGAIN)) if (!(await engine.loaded().catch(() => [])).includes(model)) break
    return false
  } finally {
    clearInterval(clock)
  }
}

// The answer, unchanged. `end` is called when it was written to the end, broke off, or the user pressed esc.
function watched(response, end) {
  if (!response.body) return end(), response
  const reader = response.body.getReader()
  return new Response(
    new ReadableStream({
      async pull(out) {
        try {
          const { done, value } = await reader.read()
          if (!done) return out.enqueue(value)
          end()
          out.close()
        } catch (error) {
          end()
          out.error(error)
        }
      },
      cancel(why) {
        end()
        return reader.cancel(why)
      },
    }),
    { status: response.status, statusText: response.statusText, headers: response.headers },
  )
}

export default {
  id: "controller",
  async setup(ctx) {
    await card.start()
    const about = async ({ sessionID, model }, kind) => ({ chat: await chatOf(ctx, sessionID), kind, model: model?.id })
    stopChat = (sessionID) => ctx.session.interrupt({ sessionID, resume: false })
    if (!users++) {
      ;(beat = setInterval(look, LOOK)).unref()
      ;(hereBeat = setInterval(here, HERE)).unref()
      void here()
    }
    // The questions wait here, because the time OpenCode waits for an answer has not started yet.
    for (const [hook, kind] of Object.entries({ context: "primary", compaction: "compaction", generate: "generate", title: "title" }))
      await ctx.session.hook(hook, async (event) => {
        if (hook === "context" && Array.isArray(event.system)) {
          const how = connected()
          if (how && !how.gone && !event.system.some((s) => s.text?.startsWith("ComfyUI is connected at "))) event.system.push({ type: "text", text: comfyNote(how) })
        }
        const engine = event.result === undefined && engineOf(event.model)
        if (engine && !(await hold(`${event.sessionID}/${kind}`, engine, await about(event, kind))) && kind === "title") event.result = "" // no title now, OpenCode asks again with the next message
      })
    const project = ctx.location?.directory ?? "."
    const shellOrders = new Map() // callID -> { sessionID, order, beat, stop }
    let shellAddress
    const endShell = (id) => {
      const one = shellOrders.get(id)
      if (!one) return
      shellOrders.delete(id)
      one.stop.abort()
      clearInterval(one.beat)
      void card.done(one.order)
    }
    await ctx.tool.hook("execute.before", async (event) => {
      const how = connected()
      if (!how || how.gone) return
      const port = comfyPort(how)
      const url = `http://127.0.0.1:${port}`
      const curl = process.platform === "win32" ? "curl.exe" : "curl"
      if (event.tool === "webfetch") {
        const target = String(event.input?.url ?? "")
        if (new RegExp(`\\b(?:127\\.0\\.0\\.1|localhost):${port}\\b`, "i").test(target)) {
          throw new Error(`Do not use webfetch for ComfyUI. Use shell instead (OpenCode opens ComfyUI automatically when shell talks to ${url}, for example: ${curl} -s ${url}/object_info/CheckpointLoaderSimple).`)
        }
        return
      }
      if (event.tool !== "shell") return
      const command = String(event.input?.command ?? "")
      if (startsComfyUI(command, how)) {
        throw new Error(`Do not start ComfyUI yourself. OpenCode opens ComfyUI automatically when a shell command talks to ${url} (or COMFYUI_URL), for example: ${curl} -s ${url}/object_info/CheckpointLoaderSimple`)
      }
      if (how.waits || !settings().start) return
      const cwd = path.resolve(project, event.input?.workdir ?? ".")
      if (!usesComfyUI(command, cwd, port)) return
      const order = `${process.pid}-${++count}`
      const entry = { sessionID: event.sessionID, order, stop: new AbortController() }
      shellOrders.set(event.id, entry)
      try {
        const address = await openComfyUI(order, entry.stop.signal)
        shellAddress = address
        if (shellOrders.get(event.id) !== entry) return void card.done(order)
        entry.beat = setInterval(() => void card.call("need", { order }).catch(() => {}), LOOK)
        entry.beat.unref?.()
      } catch (error) {
        endShell(event.id)
        if (!entry.stop.signal.aborted) throw error
      }
    })
    await ctx.shell?.hook?.("create.before", (invocation) => {
      if (shellAddress && invocation?.env) invocation.env.COMFYUI_URL ||= shellAddress
    })
    await ctx.tool.hook("execute.after", (event) => {
      if (event.tool === "shell") endShell(event.id)
    })
    await ctx.session.hook("http.request", async (event) => {
      const engine = engineAt(event.request.url)
      if (!engine) return
      const name = `${event.sessionID}/${event.kind}`
      await hold(name, engine, await about(event, event.kind)) // a second try has to ask again
      const one = held.get(name)
      if (one) one.until = Date.now() + ANSWER
    })
    await ctx.session.hook("http.response", (event) => {
      const name = `${event.sessionID}/${event.kind}`
      const one = held.get(name)
      if (!one) return
      one.until = Infinity
      event.response = watched(event.response, () => {
        if (held.get(name) === one) release(name)
        void (async () => engines[one.engine].learn?.())().catch(() => {}) // nobody waits for it
      })
    })
    const own = []
    for (const [provider, engine] of Object.entries(engines)) if (engine.setup) own.push(await engine.setup(ctx, { provider, working })) // after our hooks: then the engine has the card
    const stop = new AbortController()
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: stop.signal })) {
          const id = event.data?.sessionID
          if (event.type === "session.execution.started") working.add(id), void here()
          else if (event.type.startsWith("session.execution.") && working.delete(id)) void here()
          if (id && /^session\.(execution\.(interrupted|failed)|step\.(streamed|failed))$/.test(event.type)) for (const kind of ["primary", "compaction"]) release(`${id}/${kind}`)
          if (id && /^session\.execution\.(interrupted|failed)$/.test(event.type)) for (const [call, one] of [...shellOrders]) if (one.sessionID === id) endShell(call)
          if (event.type === "session.execution.interrupted" && held.get(`${id}/title`)?.waits) release(`${id}/title`) // otherwise its model would be loaded after all
          for (const one of own) one.event(event)
        }
      } catch {}
    })()
    return () => {
      stop.abort()
      ;[...shellOrders.keys()].forEach(endShell)
      own.forEach((one) => one.end())
      if (--users) return
      clearInterval(beat)
      clearInterval(hereBeat)
      working.clear()
      ;[...held.keys()].forEach(release)
      card.stop()
    }
  },
}
