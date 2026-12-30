// How fast the models of llama.cpp write, from the answers somebody really got. It writes the speed of every answer into its log, so no test is needed.
// Kept in llama-speed.json: { at, model, context, answers: { [model]: [{ context, power, chat, write, day }] } }
//   at        how far the log has been read, with the model that was on the card there
//   chat      tokens in the chat after the answer. The same model writes slower in a long chat: Qwen 3.5 4B 63 tokens/s with 2,000 tokens, 44 with 27,000
import { open } from "node:fs/promises"
import path from "node:path"
import { HOME, readJson, writeJson } from "../home.js"
import { today } from "../measure.js"
import { power } from "../power.js"

const FILE = path.join(HOME, "llama-speed.json")
const SHORT = 20 // tokens. Shorter answers say nothing: with 1 to 4 tokens the same model had everything from 0 to 95 tokens/s, from 20 on 54 to 64
const KEPT = 40 // for each model, context and power
const LATER = 1000 // ms. The answer has ended for us a moment before llama.cpp writes its speed into the log

// The new answers in a part of the log. `end`: how much of it is done, an answer that is only half there is read the next time.
export function read(text, { model, context } = {}) {
  const answers = []
  let end = 0
  let place = 0
  let last
  for (const line of text.split("\n").slice(0, -1)) {
    place += line.length + 1
    const name = /spawning server instance with name=(.+) on port \d+/.exec(line)?.[1]
    const room = /n_ctx_slot = (\d+)/.exec(line)?.[1]
    const [, tokens, write] = /print_timing:.*\| +eval time = .*?\/ +(\d+) tokens .*?([\d.]+) tokens per second/.exec(line) ?? []
    const chat = /stop processing: n_tokens = (\d+)/.exec(line)?.[1]
    if (name) [model, context, last] = [Buffer.from(name, "latin1").toString(), undefined, undefined]
    if (room) context = Number(room)
    if (tokens) last = { tokens: Number(tokens), write: Number(write) }
    if (chat && last && model && context && last.tokens >= SHORT) answers.push({ model, context, chat: Number(chat), write: last.write })
    if (chat) last = undefined
    if (!last) end = place
  }
  return { answers, end, model, context }
}

// llama.cpp has begun a new log.
export function begin() {
  const { answers } = readJson(FILE, {})
  writeJson(FILE, { at: 0, answers })
}

// Call it after an answer, nobody has to wait for it.
let before = Promise.resolve()
export async function learn(log, later = LATER) {
  await new Promise((done) => setTimeout(done, later))
  return (before = before.then(() => add(log)).catch(() => {})) // a speed less is no reason to disturb anybody
}
async function add(log) {
  const known = readJson(FILE, {})
  const file = await open(log)
  let text
  try {
    const { size } = await file.stat()
    const at = known.at > size ? 0 : (known.at ?? 0)
    known.at = at
    const data = Buffer.alloc(size - at)
    await file.read(data, 0, data.length, at)
    text = data.toString("latin1") // one letter is one byte
  } finally {
    await file.close()
  }
  const { answers, end, model, context } = read(text, known)
  if (!end) return
  const now = answers.length ? await power() : undefined
  const all = { ...known.answers }
  for (const { model: id, ...one } of answers) {
    const list = [...(all[id] ?? []), { ...one, power: now, day: today() }]
    const same = list.filter((a) => a.context === one.context && a.power === now)
    all[id] = same.length > KEPT ? list.filter((a) => a !== same[0]) : list
  }
  writeJson(FILE, { at: known.at + end, model, context, answers: all })
}

export const answersOf = (id) => readJson(FILE, {}).answers?.[id] ?? []
