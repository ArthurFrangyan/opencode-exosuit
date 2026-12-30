// The models in the settings file of llama.cpp: what their files say, and the values that belong to each. Nothing here starts llama.cpp.
// The settings file belongs to the user and only holds what somebody chose. llama.cpp gets a second file, RUN, where the values that follow from them are filled in.
import { createHash } from "node:crypto"
import { readFile, rename, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { HOME, readJson, writeJson } from "../home.js"
import { head } from "./gguf.js"
import { saved } from "./llama-files.js"
import { lines, NAMES, read, write } from "./llama-ini.js"
import { ITSELF, need, reserve } from "./llama-need.js"
import { above, say, sizes, work } from "./llama-sizes.js"

export const RUN = path.join(HOME, "llama-run.ini")
const NEEDS = path.join(HOME, "llama-needs.json") // { [id]: { own, sizes: { [context]: RAM }, rest, card } }, in bytes. own: the settings it was asked with. rest: see REST. card: what was free on the card
const MB = 1024 ** 2
const GB = 1024 ** 3
// Old answers are sent without their thinking part. So with nearly every new question the model has to go back to the end of the last one, and some (Qwen 3.5, Gemma 4) need a
// checkpoint there, a copy of their state in RAM. Without it the chat is read from its beginning again. llama.cpp makes about 2 for each call and deletes the oldest first,
// so the number decides how many calls an answer may have: 3 are enough for 2 calls, 7 for 4, 10 for 5, 14 for 7 (measured with Qwen 3.5). The length of the chat does not matter.
const LEVELS = { least: 3, less: 7, balanced: 10, more: 14 } // balanced is the start
const STEP = 8192 // tokens between older checkpoints, the makers' value. With up to 10 checkpoints, 4096 to 65536 made next to no difference, with 14 it was the best
// Memory mapping: the part of the model that does not fit on the card is read from its file, and Windows may take that RAM back when it gets short. Then the model is slow, otherwise the PC.
// The makers' default is on, ours is off (decided by the user).
const MAPPED = /^(auto|mmap)/
const WORTH = 100 * MB // a level that differs less from balanced is not offered
const SPARE = 1.01 // the sizes were at most 0.1 % off
const REST = 1100 * MB // what a model takes besides its files, its context and its checkpoints: llama.cpp itself and the work for pictures. 762 to 1448 MB for 11 models, nearly the same for every context. Only until llama.cpp was asked
const GAP = 125 * MB // what stays empty on the card on average, because only whole layers go there. With it the RAM is 79 MB beside what llama.cpp says on average, 252 MB at most (56 cases)
const PACKING = /(?:UD-)?(?:I?Q\d+(?:_[A-Z0-9]+)*|BF16|F16|F32)$/i

let temp = 0
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const replace = async (file, text) => {
  const next = `${file}.${process.pid}.${++temp}.new`
  await writeFile(next, text)
  try {
    for (let i = 0; ; i++) {
      try {
        return await rename(next, file)
      } catch (error) {
        if (i >= 8 || !["EPERM", "EACCES", "EBUSY"].includes(error.code)) throw error
        await sleep(15)
      }
    }
  } catch (error) {
    await rm(next, { force: true }).catch(() => {})
    throw error
  }
}
const all = async (settings) => read(await readFile(settings, "utf8"))
async function one(settings, id) {
  const model = (await all(settings))[id]
  if (!model) throw new Error(`llama.cpp has no model "${id}".`)
  return model
}

// What would belong to a model, for any context, at once. In bytes: ram for its checkpoints, save for the largest chat that is kept when it leaves the card.
//   levels(context)            from the least RAM to the most. Empty if the model needs no checkpoints
//   at(context, checkpoints)   the same for a number of one's own. Undefined for a model we cannot calculate
async function planOf(model) {
  const { values: inside } = (await head(model.model).catch(() => undefined)) ?? {}
  const room = (context) => inside && sizes(inside, context, model.typeK, model.typeV)
  const at = (context, checkpoints = 0) => {
    const { chat, each = 0 } = room(context) ?? {}
    if (!chat) return
    const ram = each && checkpoints * each
    return { ram, save: model.save === undefined ? Math.ceil(((chat + ram) * SPARE) / MB) * MB : Number(model.save) * MB }
  }
  const levels = (context) => {
    const { each } = room(context) ?? {}
    if (!each) return []
    return Object.entries(LEVELS)
      .filter(([key, count]) => key === "balanced" || Math.abs(LEVELS.balanced - count) * each >= WORTH)
      .map(([key, checkpoints]) => ({ key, checkpoints, step: STEP, ...at(context, checkpoints) }))
  }
  return { levels, at }
}

// What counts now: { context, mapping, level, checkpoints, step, ram, save }. mapping is true or false. level is "own" if somebody chose the numbers themselves.
async function values(model) {
  const context = Number(model.context) || undefined
  return { context, mapping: MAPPED.test(model.loading), ...chosen(await planOf(model), context, model) }
}
function chosen({ levels, at }, context, { level, checkpoints, step }) {
  const all = levels(context)
  if (!all.length) return at(context)
  if (checkpoints !== undefined || step !== undefined) {
    const count = Number(checkpoints ?? LEVELS.balanced)
    return { level: "own", checkpoints: count, step: Number(step ?? STEP), ...at(context, count) }
  }
  const { key, ...numbers } = all.find((l) => l.key === level) ?? all.find((l) => l.key === "balanced")
  return { level: key, ...numbers }
}

// All models with what stands in their files, in the order of the settings file.
export async function facts(settings) {
  const list = []
  // One after the other: together they would need some hundred MB of RAM for a moment
  for (const [id, model] of Object.entries(settings ? await all(settings) : {})) {
    const h = await head(model.model).catch(() => undefined)
    const eyes = model.mmproj && (await head(model.mmproj).catch(() => undefined))
    const context = Number(model.context) || undefined
    if (!h) {
      list.push({ id, file: model.model, context, missing: true })
      continue
    }
    const of = (name) => h.values[`general.${name}`]
    const template = h.values["tokenizer.chat_template"] ?? ""
    list.push({
      id,
      file: model.model,
      bytes: h.bytes,
      eyes: eyes?.bytes, // the file next to it, for pictures and sound
      params: h.params,
      quant: PACKING.exec(path.basename(model.model, ".gguf"))?.[0],
      most: h.values[`${of("architecture")}.context_length`],
      context,
      thinks: template.includes("enable_thinking"), // can be switched on and off
      tools: /\btools\b/.test(template),
      pictures: eyes?.values["clip.has_vision_encoder"] ?? false,
      sound: eyes?.values["clip.has_audio_encoder"] ?? false,
      name: of("name"),
      maker: of("organization"),
      base: of("base_model.0.name") && { name: of("base_model.0.name"), maker: of("base_model.0.organization") },
    })
  }
  return list
}

// The memory a chat with this context takes, VRAM and RAM together: what it is itself and what llama.cpp needs to work with it, "about". NaN if it cannot be calculated.
const memoryOf = (inside, { typeK, typeV, batch }) => (context) => sizes(inside, context, typeK, typeV)?.chat + work(context, Number(batch) || undefined)

// { [id]: { context, most, memory } }: the chosen size, the largest one the model can do, and memory(context), see memoryOf. Only for models where both sizes are known.
export async function bounds(settings) {
  const list = {}
  const models = settings ? await all(settings) : {}
  for (const { id, context, most } of await facts(settings)) if (context && most) list[id] = { context, most, memory: memoryOf((await head(models[id].model)).values, models[id]) }
  return list
}
// The size llama.cpp was told, see prepare().
export const size = async (id) => Number((await all(RUN))[id]?.context) || undefined

export const set = async (settings, id) => values(await one(settings, id))
export const plan = async (settings, id) => planOf(await one(settings, id))

const OTHERS = [...NAMES.level, ...NAMES.context, ...NAMES.checkpoints, ...NAMES.step, ...NAMES.save]
const without = (own) => Object.fromEntries(Object.entries(own).filter(([name]) => !OTHERS.includes(name))) // the lines of a model without its context, and without what llama.cpp does not count when it loads

// Is there enough memory to load this model? { need, vram, ram, missing } in bytes, missing is 0 if there is. Undefined if we cannot say.
//   need      all of it: the model with its part for pictures, the context, llama.cpp itself, and the checkpoints that come with the first questions. The chats it keeps in RAM later are not in it.
//   vram      what goes on the graphics card now. The rest has to go into RAM, so only RAM can be missing in the end
//   ram       the free RAM
// context: another size than the one in the settings
export async function room(settings, id, { program, env, context }) {
  const text = await readFile(settings, "utf8")
  const chosen = read(text)[id]
  const file = chosen && (await head(chosen.model).catch(() => undefined))
  if (!file) return
  const model = { ...chosen, ...(context && { context }) }
  const { mapping, ram: checkpoints = 0 } = await values(model)
  const { chat } = sizes(file.values, Number(model.context), model.typeK, model.typeV) ?? {}
  const free = os.freemem()
  if (free > file.bytes + chat + checkpoints + GB) return { missing: 0 } // even if nothing fits on the card. Then nobody has to wait for llama.cpp
  const all = await need({ program, env, model: model.model, own: { ...without(lines(text, id)), ...(model.context && { c: String(model.context) }) }, mapping })
  if (!all) return
  const ram = all.ram + checkpoints
  return { need: all.vram + ram, vram: all.vram, ram: free, missing: Math.max(0, ram - free) }
}

// The RAM a model needs with its size and with the next one, asked from llama.cpp once and kept, for growing(). Only right while no model is on the card.
export async function learnNeeds(settings, id, context, { program, env }) {
  const text = await readFile(settings, "utf8")
  const model = read(text)[id]
  const file = model && (await head(model.model).catch(() => undefined))
  if (!file || !context) return
  const { [id]: known, ...others } = readJson(NEEDS, {})
  const own = without(lines(text, id))
  const now = isDeepStrictEqual(known?.own, own) && known.card ? known : { own, sizes: {} }
  const next = above(file.values[`${file.values["general.architecture"]}.context_length`], context)
  const open = [context, next].filter((size) => size && !now.sizes[size])
  if (!open.length) return
  for (const size of open) {
    const asked = await need({ program, env, model: model.model, own: { ...own, c: String(size) }, mapping: MAPPED.test(model.loading) })
    if (!asked) continue
    now.sizes[size] = asked.ram
    now.card = asked.free
    now.rest ??= asked.all - (await filesOf(model)) - memoryOf(file.values, model)(size) || undefined
  }
  writeJson(NEEDS, { ...others, [id]: now })
}
// How much more RAM another size takes, in bytes. Undefined if llama.cpp was not asked yet.
export function growing(id, from, to) {
  const { [from]: now, [to]: then } = readJson(NEEDS, {})[id]?.sizes ?? {}
  return now && then ? Math.max(0, then - now) : undefined
}

const filesOf = async (model) => (await head(model.model)).bytes + (model.mmproj ? await head(model.mmproj).then((h) => h.bytes, () => 0) : 0)

// For a window: how much memory a model takes, with any context, at once and without starting anything. In bytes, undefined for a model we cannot calculate.
//   model     its file and the one for pictures
//   free      what a model can use now: VRAM without the reserve and free RAM, with what the loaded models give back. Undefined if that is not known
//   total     the same if everything else was closed
//   at(context, numbers)   numbers: { level } or { checkpoints, step }, like for change(). Without them: the chosen ones
//     memory  all of it, VRAM and RAM. Exact after llama.cpp was asked about this model, otherwise "about"
//     chat    the part of it for the context
//     missing RAM that is not free now for the part that does not fit on the card. Undefined if llama.cpp was not asked yet
//     never   true if that part is larger than all RAM of this PC
// loaded: { [id]: context } of the models that are loaded now
export async function memory(settings, id, loaded = {}) {
  const text = await readFile(settings, "utf8")
  const models = read(text)
  const needs = readJson(NEEDS, {})
  async function look(id) {
    const model = models[id]
    const file = model && (await head(model.model).catch(() => undefined))
    if (!file) return
    const own = without(lines(text, id))
    const asked = isDeepStrictEqual(needs[id]?.own, own) ? needs[id] : undefined
    const card = asked?.card ?? Object.values(needs).findLast((n) => n.card)?.card
    const [files, chat, plan] = [await filesOf(model), memoryOf(file.values, model), await planOf(model)]
    const room = card && card - reserve(own) - GAP
    // Without its checkpoints. What llama.cpp said about other sizes is the least and the most it can be
    const ram = (context) => {
      if (!asked?.sizes || asked.sizes[context]) return asked?.sizes?.[context]
      if (MAPPED.test(model.loading)) return // the part of the model does not count then, and nobody can say how much that is
      const said = Object.entries(asked.sizes)
      const of = (fits) => said.filter(([size]) => fits(Number(size))).map(([, ram]) => ram)
      return Math.min(Math.max(files + chat(context) + asked.rest - room, ITSELF, ...of((size) => size < context)), ...of((size) => size > context))
    }
    return { files, chat, room, ram, rest: asked?.rest ?? REST, checkpoints: (context, numbers = model) => chosen(plan, context, numbers)?.ram ?? 0 }
  }
  const one = await look(id)
  if (!one || Number.isNaN(one.chat(1))) return
  let ram = os.freemem()
  for (const [other, context] of Object.entries(loaded)) {
    const it = await look(other)
    ram += (it?.ram(context) ?? NaN) + (it?.checkpoints(context) ?? 0)
  }
  const { files, chat, room, rest, checkpoints } = one
  return {
    model: files,
    free: room + ram || undefined,
    total: room + os.totalmem() || undefined,
    at(context, numbers) {
      const kept = checkpoints(context, numbers)
      const inRam = one.ram(context) + kept
      return { memory: files + chat(context) + rest + kept, chat: chat(context), missing: Number.isNaN(inRam - ram) ? undefined : Math.max(0, inRam - ram), never: inRam > os.totalmem() }
    },
  }
}

// The largest chat any of these models can have, in bytes. 0 if none can be calculated.
export const largest = async (settings) => largestOf(await all(settings))
async function largestOf(models) {
  const saves = await Promise.all(Object.values(models).map(async (model) => (await values(model)).save ?? 0))
  return Math.max(0, ...saves)
}

// edits: { [id]: { context, mapping, level } } or { [id]: { context, mapping, checkpoints, step } }. A level keeps its name, so its numbers are always the ones for the context.
export async function change(settings, edits) {
  let text = await readFile(settings, "utf8")
  const models = read(text)
  for (const [id, { level, mapping, ...numbers }] of Object.entries(edits)) {
    for (const [name, value] of Object.entries(numbers)) if (!["context", "checkpoints", "step"].includes(name) || !(Number.isInteger(value) && value > 0)) throw new Error(`${id}: ${name} cannot be ${value}.`)
    const own = "checkpoints" in numbers || "step" in numbers
    if (level !== undefined && (own || !Object.hasOwn(LEVELS, level))) throw new Error(`${id}: level cannot be ${level}${own ? " together with numbers of one's own" : ""}.`)
    if (![undefined, true, false].includes(mapping)) throw new Error(`${id}: mapping cannot be ${mapping}.`)
    let more = {}
    if (level) more = { level: level === "balanced" ? null : level, checkpoints: null, step: null }
    else if (own && models[id]) {
      const { checkpoints, step } = await values(models[id]) // the number that was not touched stays what it was
      more = { level: null, checkpoints, step }
    }
    text = write(text, id, { ...more, ...numbers, ...(mapping !== undefined && { loading: mapping ? "auto" : "none" }) })
  }
  const [before, after, { folder, limit }] = await Promise.all([largestOf(models), largestOf(read(text)), saved(settings)])
  if (folder && limit && after > before && after > limit * GB) throw new Error(`A long chat would take ${say(after)}, but saved chats only have ${say(limit * GB)}. It would not be saved.`)
  await replace(settings, text)
}

// The first line of RUN. It hashes the exact settings text RUN was made from, so saves in the same millisecond never get lost.
const mark = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16)
const title = (settings, raw) => `; Written new at every start from ${settings} (${mark(raw)}). Change that file, not this one.\n`
// Somebody saved other values since llama.cpp was told them. The next question brings them along, see renew() in llama.js
export async function outdated(settings) {
  const [raw, told] = await Promise.all([readFile(settings, "utf8"), readFile(RUN, "utf8").catch(() => undefined)])
  return told !== undefined && !told.startsWith(title(settings, raw))
}
// Writes the file llama.cpp is started with, and gives back where it is. larger: { [id]: context }, for chats that got more room, see llama-full.js
export async function prepare(settings, larger = {}) {
  const raw = await readFile(settings, "utf8")
  let text = raw
  for (const [id, chosen] of Object.entries(read(text))) {
    const more = larger[id] && !(larger[id] <= Number(chosen.context)) && { context: larger[id] } // somebody may have chosen even more since then
    const model = { ...chosen, ...more }
    const { checkpoints, step, save } = await values(model)
    text = write(text, id, { ...more, ...(model.loading === undefined && { loading: "none" }), ...(checkpoints !== undefined && { checkpoints, step }), ...(save !== undefined && { save: Math.round(save / MB) }) })
  }
  await replace(RUN, title(settings, raw) + text)
  return RUN
}
