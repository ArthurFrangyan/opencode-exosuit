// ComfyUI, for the controller. Our file in ComfyUI tells every few seconds that it is there, and at which address.
import { HOME } from "../home.js"
import { connected, renew } from "./comfyui-connect.js"
import { open } from "./hidden.js"

const LONGEST = 20000 // ms
const LITTLE = 300 * 1024 ** 2 // bytes that stay on the card although no model is there
const QUIET = 15000 // ms: who says nothing for this long is closed
const STARTS = 120000 // ms a start may take
const ENDS = 25000 // ms until it is closed: up to 3 s until it hears of it, then it has 10 s
// The AI reads these. It has to know that it cannot do it itself, otherwise it tries to open ComfyUI with `shell`.
const USER = "Nothing was started, and only the user can change that. Tell them, and do not try to open ComfyUI yourself."
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

let place
let heard = -Infinity
let starting = -Infinity
let quiet // since when it answers without a word of our file
const needs = new Map() // order -> when it was heard of
const ask = async (where, body) => {
  const answer = await fetch(new URL(where, place), { signal: AbortSignal.timeout(5000), ...(body && { method: "POST", body: JSON.stringify(body) }) })
  return body ? answer.ok : await answer.json()
}
async function jobs() {
  const queue = await ask("/queue")
  return queue.queue_running.length + queue.queue_pending.length
}
let counted = { at: -Infinity, n: 0 }
let works // what it does right now, with the time it last grew
// Is this program still running?
const there = (pid) => {
  try {
    return process.kill(pid, 0)
  } catch (error) {
    return error.code === "EPERM"
  }
}
const ended = new Set() // jobs that were told to stop. Only once, so that the next one is never hit

export const comfyui = {
  stays: 3000,
  silent: 12000, // ms. Our file says every 3 s that it is there. If ComfyUI answers so long without a word of it, it runs without our file
  started: false, // true: we started it. Whether its page is open does not count: a workflow can open it too
  full: false, // it may have models in memory
  ended: Date.now(), // when the last job was finished
  leave: false, // it shall close itself, if we started it
  asked: undefined, // the person wants it closed, also if they opened it: "now", or "later" when its work is done
  run: undefined, // the number of its process. Another one: it was opened again
  open: () => Date.now() - heard < QUIET && (!comfyui.run || comfyui.run === 1 || there(comfyui.run)),
  address: () => place,
  // A workflow says every few seconds that it still needs ComfyUI. Between two of its orders ComfyUI has nothing to do, but must not close.
  need: (order) => void needs.set(order, Date.now()),
  over: (order) => void needs.delete(order),
  needed: () => [...needs.values()].some((at) => Date.now() - at < QUIET),
  // ComfyUI is there. The answer tells it whether to close itself.
  here({ address, started, run, job }) {
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(address)) return // only on this PC
    place = address
    heard = Date.now()
    if (started !== undefined) comfyui.started = started
    if (job !== undefined && JSON.stringify(job) !== works?.text) works = { job, text: JSON.stringify(job), moved: Date.now() }
    if (run !== undefined && run !== comfyui.run) (comfyui.run = run), (comfyui.asked = undefined)
    if (comfyui.asked === "now") return { close: "now" }
    return { close: comfyui.asked && !comfyui.needed() ? "asked" : comfyui.leave } // it looks itself if there is still work
  },
  // The job that runs: { id, made, page, word, part, parts, step, steps, moved }. Undefined if there is none, see extras/comfyui
  job: () => (comfyui.open() && works?.job ? { ...works.job, moved: works.moved } : undefined),
  // Opens it the way that is known, but without the browser. Comes back at once: ask again until it is open.
  async start() {
    comfyui.leave = false
    comfyui.ended = Date.now()
    if (!comfyui.open()) comfyui.asked = undefined // it was closed, and is needed again
    if (comfyui.open() || Date.now() - starting < STARTS) return
    const how = connected()
    if (!how) throw new Error(`ComfyUI is not connected to OpenCode yet. ${USER}`)
    if (how.gone) throw new Error(`ComfyUI is not in its old place any more: ${how.folder ?? how.nodes}. It has to be connected again. ${USER}`)
    if (how.waits) throw new Error(`ComfyUI is connected, but OpenCode does not know yet how to open it. The user has to close it if it is open, and open it once the way they always do. After that it opens by itself. ${USER}`)
    const port = how.command[how.command.indexOf("--port") + 1 || how.command.length] ?? 8188
    if (await fetch(`http://127.0.0.1:${port}/queue`, { signal: AbortSignal.timeout(1000) }).then((answer) => answer.ok, () => false)) {
      quiet ??= Date.now()
      if (Date.now() - quiet < comfyui.silent || comfyui.open()) return // its first word may be on the way
      quiet = undefined
      throw new Error(`ComfyUI is open, but it was opened before it was connected. The user has to close it once, then it opens by itself. ${USER}`)
    }
    quiet = undefined
    if (Date.now() - starting < STARTS) return // another workflow was faster
    starting = Date.now()
    renew() // now it is closed
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(XDG_|OPENCODE)/.test(name))) // these belong to OpenCode
    const [program, ...options] = [...how.command, ...(how.command.includes("--disable-auto-launch") ? [] : ["--disable-auto-launch"])]
    open(program, options, { cwd: how.folder, env: { ...env, ...how.env, EXOSUIT_STARTED: "1", EXOSUIT_HOME: HOME } }, () => {
      starting = -Infinity
      if (comfyui.started && (!comfyui.run || !there(comfyui.run))) heard = -Infinity
    })
  },
  async busy() {
    return (await jobs()) > 0
  },
  // Takes back the jobs it got since `began`. Those from its page stay, only the page sends its drawing of the workflow along.
  // Gives back how many are still there: a running one stops only when its step is done, so ask again.
  async back(began) {
    if (!comfyui.open()) return 0
    const queue = await ask("/queue")
    const own = (list) => list.filter(([, , , extra]) => extra?.create_time >= began && !extra.extra_pnginfo).map(([, id]) => id)
    const [waiting, running] = [own(queue.queue_pending), own(queue.queue_running)]
    if (waiting.length) await ask("/queue", { delete: waiting })
    for (const id of running) if (!ended.has(id)) ended.add(id), await ask("/interrupt", { prompt_id: id })
    return waiting.length + running.length
  },
  // Its unfinished jobs, for the card in the chat. A workflow between two of its jobs is not finished either.
  async jobs() {
    if (Date.now() - counted.at >= 1000) counted = { at: Date.now(), n: await jobs().catch(() => counted.n) }
    return Math.max(counted.n, comfyui.needed() ? 1 : 0)
  },
  // For the window of /shutdown: { working, loading }. Undefined if it is closed
  async state() {
    if (comfyui.open()) return { working: Math.max(await jobs(), comfyui.needed() ? 1 : 0) }
    if (Date.now() - starting < STARTS) return { working: 0, loading: true }
  },
  // For "End everything" and manual Stop in /exosuit -> Programs. During /shutdown, one that the person opened stays open.
  async close({ manual = false } = {}) {
    if (!comfyui.open()) return Date.now() - starting < STARTS ? { closed: false, reason: "it is still opening. It closes itself after a minute" } : { closed: true }
    if (!comfyui.started && !manual) return { closed: false, reason: "you opened it yourself" }
    const { run } = comfyui
    comfyui.asked = "now"
    for (const end = Date.now() + ENDS; Date.now() < end; await sleep(200)) if (!run || run === 1 || !there(run)) return (heard = -Infinity), { closed: true }
    return { closed: false, reason: "it does not end" }
  },
  async free() {
    if (!place) return
    comfyui.full = false
    if (!(await ask("/free", { unload_models: true, free_memory: true }).catch(() => false))) return // it was closed, so its models are gone
    for (const end = Date.now() + LONGEST; Date.now() < end; await sleep(200)) {
      const card = (await ask("/system_stats").catch(() => undefined))?.devices?.[0]
      if (!card || card.type === "cpu" || card.torch_vram_total < LITTLE) return
    }
    throw new Error("ComfyUI did not take its model off the graphics card.")
  },
}
