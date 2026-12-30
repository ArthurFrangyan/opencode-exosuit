// Which llama.cpp we started, and whether an OpenCode is still there. Small, because llama-watch.js runs all the time.
import { statSync, utimesSync } from "node:fs"
import path from "node:path"
import { HOME, readJson, writeJson } from "../home.js"

export const STARTED = path.join(HOME, "llama.json") // [{ pid, name, watch }], watch: the pid of its llama-watch.js. Two OpenCodes may start one at the same moment, then one of them ends by itself. The time of the file says when an OpenCode was there
const HERE = 15000 // ms

let says
export const here = {
  // Every OpenCode that is there says so, as long as there is one.
  say() {
    const now = () => {
      try {
        utimesSync(STARTED, new Date(), new Date())
      } catch {} // nothing was started
    }
    now()
    says ??= setInterval(now, HERE).unref()
  },
  // When somebody said it. `one`: put it into the file again if it is missing there. Two OpenCodes may have written it at the same moment
  last(one) {
    const all = one ? readJson(STARTED, []) : []
    if (one && !all.some((s) => s.pid === one.pid)) writeJson(STARTED, [...all, { ...one, watch: process.pid }])
    return statSync(STARTED, { throwIfNoEntry: false })?.mtimeMs
  },
  runs(pid) {
    try {
      return process.kill(pid, 0)
    } catch (error) {
      return error.code === "EPERM"
    }
  },
}
