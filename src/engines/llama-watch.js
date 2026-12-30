// A small program of its own, started together with llama.cpp: ends it when no OpenCode is there any more. Windows ends OpenCode's part in the background at once, so that one cannot do it.
//   llama-watch.js <pid> <name> [ms between two looks]
import { here } from "./llama-here.js"

const SILENT = 12 // looks, together a minute. They are counted, not the time: after the PC slept, a time would be over at once
const [pid, name, every = 5000] = process.argv.slice(2)

let last
let silent = 0
for (;;) {
  await new Promise((done) => setTimeout(done, Number(every)))
  if (!here.runs(Number(pid))) break // somebody ended it
  const said = here.last({ pid: Number(pid), name })
  silent = said === last ? silent + 1 : 0
  last = said
  if (silent < SILENT) continue
  const { llama } = await import("./llama.js") // not before, it takes much more RAM than this
  // Nobody reads an answer OpenCode had asked for, and llama.cpp stops writing it. If it still works, it is for somebody else
  if (await llama.busy().catch(() => false)) continue
  const { closed } = await llama.close({ unless: () => here.last() !== last }).catch(() => ({}))
  if (closed) break
  silent = 0
}
process.exit()
