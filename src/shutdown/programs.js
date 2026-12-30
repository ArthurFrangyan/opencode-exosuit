// What runs, and how everything is ended. The controller knows it, see controller/ending.js. For the window of /shutdown, and for a command outside of OpenCode.
//   running()                      [{ id, windows, model, working, loading }]   what runs. A program that does not run is left out
//       working                    how many chats are answered, or how many jobs ComfyUI has. undefined: it does not answer
//   end({ wait, signal, tell })    [{ id, windows, closed, why }]   ends everything except this window and the part in the background
//       wait                       first lets them finish, without taking anything new. `signal` stops the waiting, then it throws and everything goes on as before
//       tell(id, step)             "closing", then "closed" or "open"
//   atLast(results)                the part in the background, when this window is closed: an open window would start it again. Gives back the results as they are then
import { spawnSync } from "node:child_process"
import path from "node:path"
import { config } from "../config.js"
import { ask } from "../controller/line.js"
import { window } from "../controller/tui.js"

const AGAIN = 500 // milliseconds
const STOPS = 30000 // the chats and workflows. A step of ComfyUI is finished first
const CLOSES = 10000 // the other windows
const LAST = 5000 // the part in the background
const pause = (ms) => new Promise((done) => setTimeout(done, ms))
const NOBODY = "The controller does not answer. Nothing was ended."

let servers = [] // [{ pid, kind }], see controller/ending.js

export async function running() {
  const list = await ask("programs", { window })
  if (!list) throw new Error(config().parts.controller ? NOBODY : 'Switch on "ComfyUI and AI take turns" in /exosuit first, under "Help". It knows what runs.')
  return list
}

// `here`: false for a command outside, then every window closes
export async function end({ wait, signal, tell = () => {}, here = true }) {
  const say = async (how) => {
    const now = await ask("ending", { window, how }).catch(() => undefined)
    if (now) servers = now.servers
    return now
  }
  // Says it again and again until `over`, or until the time is up. Gives back the last answer
  async function until(how, over, longest) {
    for (const last = Date.now() + longest; ; await pause(AGAIN)) {
      const now = await say(how)
      if (how === "wait") signal?.throwIfAborted()
      if ((now && over(now)) || Date.now() > last) return now
    }
  }
  const list = await running()
  try {
    if (wait) await until("wait", (now) => !now.chats && !now.flows && !now.jobs, Infinity)
  } catch (error) {
    await say(undefined)
    throw error
  }
  const windows = list.find((p) => p.id === "opencode").windows
  tell("opencode", "closing")
  const left = await until("stop", (now) => !now.chats && !now.flows, STOPS)
  if (!left) throw new Error(NOBODY)
  const results = await Promise.all((await running()).filter((p) => p.id !== "opencode").map(async ({ id }) => {
    tell(id, "closing")
    let one = {}
    while (!("closed" in one)) {
      await say("stop")
      one = (await ask("endOne", { id }).catch((error) => ({ closed: false, why: error.message }))) ?? { closed: false, why: "the controller does not answer" }
      if (!("closed" in one)) await pause(AGAIN)
    }
    tell(id, one.closed ? "closed" : "open")
    return { id, ...one }
  }))
  const open = (await until("close", (now) => now.windows <= (here ? 1 : 0), CLOSES))?.windows ?? 0
  const more = open - (here ? 1 : 0)
  return [...results, { id: "opencode", windows, closed: more <= 0, ...(more > 0 && { why: `${more} of them did not close` }) }]
}

const there = (pid) => {
  try {
    return process.kill(pid, 0)
  } catch (error) {
    return error.code === "EPERM"
  }
}
// A window is OpenCode itself, also when it is started with node or bun
const self = () => (/^(node|bun)/i.test(path.basename(process.execPath)) ? [process.execPath, process.argv[1]] : [process.execPath])

// OpenCode's own command ends its part in the background with all it started. `program`: how to call OpenCode, for a command outside.
// Nothing here may wait for something else: this program is ending.
export function atLast(results, { program: [program, ...first] = self() } = {}) {
  const ours = servers.filter((s) => s.kind === "service")
  if (ours.length) spawnSync(program, [...first, "service", "stop"], { env: { ...process.env, BUN_BE_BUN: undefined }, timeout: 15000, stdio: "ignore", windowsHide: true })
  const still = () => ours.filter((s) => there(s.pid))
  for (const last = Date.now() + LAST; still().length && Date.now() < last; ) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
  const more = [...still().map(() => "it does not end"), ...servers.filter((s) => s.kind === "serve").map(() => "you started it yourself")]
  return [...results, ...more.map((why) => ({ id: "server", closed: false, why }))]
}
