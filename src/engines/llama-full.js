// A chat that gets full. If nobody chose anything it is shortened by OpenCode as always, and nothing here is needed.
// If somebody chose more room, the model is loaded again with the next size, but only when a question really does not fit any more: a larger size writes slower.
// OpenCode then gets the larger size as its limit, in memory only. What stands in its settings and in the ones of llama.cpp stays what the user chose.
//   grow      the setting "When full" in exosuit.json: { [model]: tokens }, up to where it may grow. Missing: it is shortened
//   CHATS     { [chat]: { model, used, usual, size, next, more, grown, grows, shortened } }. used: tokens in the chat. usual: the context somebody chose for the model. size: what it has now, next: the step above it, undefined if the model can not do more. more: the memory `next` takes more, in bytes.
//             grown: the size it got, if it is not the usual one. grows: the size that is being loaded. shortened: when
//   CHOICES   { [chat]: { [size]: "grow" or "shorten", now } }, what somebody chose for this chat at this size. It wins over the setting. now: when somebody wanted it shortened at once
import { statSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { config } from "../config.js"
import { HOME, readJson, SETTINGS, writeJson } from "../home.js"
import { growing } from "./llama-models.js"
import { above } from "./llama-sizes.js"
import { answersOf } from "./llama-speed.js"

const CHATS = path.join(HOME, "llama-chats.json")
const CHOICES = path.join(HOME, "llama-choices.json")
const KEPT = 100 // chats
const ANSWER = 4096 // tokens for an answer, if OpenCode does not say how long it may get
const NEAR = 0.8 // of the room until it is full. The rest is enough for 9 of 10 steps (3,000 tokens), with 32k also for the largest one that was seen (7,000)
const LOOK = 1000 // ms

const chats = () => readJson(CHATS, {})
const newest = (all) => Object.fromEntries(Object.entries(all).slice(-KEPT))
const put = (id, change) => {
  const { [id]: before, ...others } = chats()
  writeJson(CHATS, newest({ ...others, [id]: { ...before, ...change } }))
}

const choice = (chat, model, size, next) => (!next ? "shorten" : (readJson(CHOICES, {})[chat]?.[size] ?? (config().grow?.[model] >= next ? "grow" : "shorten")))
// Somebody chose exactly this size for this chat, and was told what is missing for it.
const wanted = (chat, most, to) => Object.entries(readJson(CHOICES, {})[chat] ?? {}).some(([size, what]) => what === "grow" && above(most, Number(size)) === to)
// The size this chat had last, if it is more than the usual one: { size, chosen }. chosen: somebody wanted it, not only the setting.
export function kept(chat, model, { context, most }) {
  const { [chat]: { model: last, grown } = {} } = chats()
  return last === model && grown > context ? { size: grown, chosen: wanted(chat, most, grown) } : undefined
}
// Up to where this chat may grow without asking again.
function top(chat, model, most, size) {
  for (let next = above(most, size); choice(chat, model, size, next) === "grow"; next = above(most, size)) size = next
  return size
}
// OpenCode shortens a chat when less than this is free. Its own values, if the settings do not say it.
const free = (size) => readJson(SETTINGS, {}).compaction?.buffer ?? Math.max(size < 32000 ? 0 : 16000, size * 0.15)

const middle = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)]
// Tokens a second with this size, from the last real answers. Only those under the same power as the newest one.
function speed(model, size) {
  const all = answersOf(model)
  return middle(all.filter((a) => a.context === size && a.power === all.at(-1).power).map((a) => a.write))
}

// For the window. The chats that are nearly full, or get more room or are shortened right now:
//   { id, chat, model, state: "near", "grows" or "shortens", used, size, next, now, then, will, limit, more, missing }, see src/notices/full.js
//   limit     up to where the setting lets it grow, undefined if there is no such setting or it is not above the usual context
//   more      how much more memory the next size takes, VRAM and RAM together, the same number as in /models. In bytes, undefined if we cannot calculate it
//   missing   how much RAM is not free now for its part in RAM. Undefined if llama.cpp was not asked yet
export function look() {
  const list = []
  const choices = readJson(CHOICES, {})
  for (const [chat, { model, used, usual, size, next, more, grows, shortened = 0 }] of Object.entries(chats())) {
    const state = grows ? "grows" : choices[chat]?.now > shortened ? "shortens" : "near"
    if (!size || (!grows && !(used >= NEAR * (size - free(size))))) continue
    const limit = config().grow?.[model]
    const inRam = next && growing(model, size, next)
    const missing = inRam === undefined ? undefined : Math.max(0, inRam - os.freemem()) // what the size of now takes becomes free when the next one is loaded
    const will = missing > 0 && !choices[chat]?.[size] ? "shorten" : choice(chat, model, size, next) // the setting alone does not take RAM that is missing
    list.push({ id: `${chat}/${size}`, chat, model, state, used, size, next: grows ?? next, now: speed(model, size), then: next && speed(model, next), will, limit: limit > usual ? limit : undefined, more, missing })
  }
  return list
}
// what: "grow", "shorten", or "now" after OpenCode was asked to shorten it. OpenCode finishes the step it is on first.
export function choose(id, what) {
  if (!["grow", "shorten", "now"].includes(what)) throw new Error(`A full chat can not ${what}.`)
  const [chat, size] = id.split("/")
  const { [chat]: before, ...others } = readJson(CHOICES, {})
  writeJson(CHOICES, newest({ ...others, [chat]: { ...before, ...(what === "now" ? { now: Date.now() } : { [size]: what }) } }))
}

// llama.cpp says it like this, OpenCode knows it: it shortens the chat and asks again by itself.
const tooLong = (tokens, size) =>
  Response.json({ error: { code: 400, type: "exceed_context_size_error", message: `request (${tokens} tokens) exceeds the available context size (${size} tokens), try increasing it`, n_prompt_tokens: tokens, n_ctx: size } }, { status: 400 })

// `engine`: what llama.js can do
//   mine(url), settings() -> its settings file, bounds() -> { [model]: { context, most, memory(context) } }
//   size(model)                       the size it is loaded with, or would be
//   resize(model, context, { question, anyway })  false if that did not work. With a question it is loaded at once, anyway: also if RAM is missing
//   count(question)                   its tokens, undefined if llama.cpp does not take it
export function full(engine) {
  let bounds = {}
  const last = new Map() // model -> the chat that asked last
  const told = new Set() // chats that were told "too long" and have not asked again

  const sizeOf = (chat, model) => Math.max(bounds[model].context, chat?.model === model ? (chat.grown ?? 0) : 0)
  function update(id, change) {
    const now = { ...chats()[id], ...change }
    if (!bounds[now.model]) return
    const { context, most, memory } = bounds[now.model]
    const size = sizeOf(now, now.model)
    const next = above(most, size)
    put(id, { ...change, usual: context, size, next, more: (next && memory(next) - memory(size)) || undefined })
  }

  // The answer to a question that does not fit. Undefined: it may go to llama.cpp.
  async function before({ sessionID: chat, model: { id: model }, request }, working) {
    if (!bounds[model]) return
    const all = chats()
    const { most } = bounds[model]
    const usual = sizeOf(all[chat], model)
    let size = await engine.size(model)
    let failed = false
    const question = () => request.clone().text()
    async function grow(to) {
      update(chat, { grows: to })
      try {
        failed = !(await engine.resize(model, to, { question: await question(), anyway: wanted(chat, most, to) }))
        if (!failed) size = to
      } finally {
        update(chat, { grows: undefined, ...(size === to && { grown: to }) })
      }
    }
    const needed = [...working].some((id) => id !== chat && all[id]?.model === model && sizeOf(all[id], model) >= size) // by another chat that works right now
    if (usual > size) await grow(usual)
    else if (usual < size && !needed && (await engine.resize(model, usual))) size = usual
    if (limits(working)[model] <= size) return void told.delete(chat) // OpenCode knows this size and looks after it

    const text = await question()
    const tokens = await engine.count(text)
    if (!tokens) return // the question itself will show what is wrong
    const answer = JSON.parse(text).max_tokens ?? ANSWER
    const fits = (room) => tokens + Math.min(answer, room / 4) <= room
    const upTo = top(chat, model, most, usual)
    for (let next = above(most, size); !fits(size) && !failed && next <= upTo; next = above(most, next)) if (fits(next)) await grow(next)
    if (fits(size)) return void told.delete(chat)
    if (told.delete(chat)) return // it was shortened and is still long: a short answer is left, or llama.cpp refuses it
    told.add(chat)
    return tooLong(tokens, size)
  }

  // What OpenCode may believe: the size up to which nothing is shortened. The setting counts, and the chats that are in use.
  function limits(working) {
    const all = chats()
    const of = ([model, { context, most }]) => {
      const used = [...new Set([...working, last.get(model)])].filter((id) => all[id]?.model === model)
      return [model, Math.max(top(undefined, model, most, context), ...used.map((id) => top(id, model, most, sizeOf(all[id], model))))]
    }
    return Object.fromEntries(Object.entries(bounds).map(of))
  }

  const quiet = (error) => console.error(`opencode-exosuit: ${error.message}`) // the question goes on as if we were not here
  let turn = Promise.resolve() // one after the other, two chats must not change the size at the same moment
  // provider: its name in opencode.json. working: the chats in which the AI works. Gives back { event, end }
  return async function setup(ctx, { provider, working }) {
    let now = {} // { [model]: context }, only the ones that are larger than usual
    let change // what we have changed in OpenCode's list of models
    const begun = new Set() // chats with a new message, and no step since then
    const believed = async () => (await ctx.model.list()).data.every((m) => m.providerID !== provider || !(m.limit.context < now[m.id]))
    let first = Promise.resolve()
    const refresh = () => (first = first.catch(() => {}).then(tell)) // one after the other
    async function tell() {
      const next = Object.fromEntries(Object.entries(limits(working)).filter(([id, context]) => context > bounds[id].context))
      if (isDeepStrictEqual(next, now) && (!change || (await believed()))) return
      now = next
      const before = change
      // OpenCode applies all changes in the order they came in, and its own settings file is one of them. So this one has to be new each time, and not from the start: the last one counts.
      change = Object.keys(now).length ? await ctx.model.transform((editor) => editor.list(provider).forEach(({ id }) => now[id] && editor.update(provider, id, (m) => void (m.limit.context = now[id])))) : undefined
      await before?.dispose()
    }
    let seen
    async function look() {
      const times = [path.join(HOME, "exosuit.json"), CHOICES, SETTINGS, engine.settings()].map((file) => file && statSync(file, { throwIfNoEntry: false })?.mtimeMs).join()
      if (times === seen) return
      seen = times
      const chosen = Object.keys(readJson(CHOICES, {})).at(-1) // somebody has just chosen something for this chat, so it is in use
      if (chats()[chosen]) last.set(chats()[chosen].model, chosen)
      bounds = await engine.bounds()
      for (const id of Object.keys(chats())) update(id, {}) // the usual size may be another one now
      await refresh()
    }
    await look().catch(quiet)
    const again = async () => {
      await look()
      if (change) await refresh() // OpenCode may have read its settings again, or was not ready yet
    }
    const clock = setInterval(() => void again().catch(quiet), LOOK)
    clock.unref()

    await ctx.session.hook("prompt", async ({ sessionID: chat }) => {
      const model = chats()[chat]?.model
      if (model) last.set(model, chat)
      await refresh().catch(quiet) // before OpenCode reads how much room this chat has
    })
    await ctx.session.hook("http.request", async (event) => {
      if (event.kind !== "primary" || !engine.mine(event.request.url)) return
      const { sessionID: chat, model } = event
      try {
        await look()
        if (chats()[chat]?.model !== model.id) update(chat, { model: model.id, used: undefined, grown: undefined })
        last.set(model.id, chat)
        turn = turn.catch(() => {}).then(() => before(event, working))
        const answer = await turn
        if (answer) event.response = answer
        await refresh()
      } catch (error) {
        quiet(error)
      }
    })
    return {
      event({ type, data }) {
        const chat = data?.sessionID
        if (type === "session.execution.started") begun.add(chat)
        if (!["session.step.ended", "session.compaction.ended", "session.compaction.failed"].includes(type)) return
        const before = chats()[chat]
        if (!before) return
        if (type === "session.compaction.failed") return update(chat, { shortened: Date.now() })
        if (type === "session.compaction.ended") return update(chat, { shortened: Date.now(), used: undefined, grown: undefined }) // the usual size is enough again
        const { input = 0, output = 0, reasoning = 0, cache: { read = 0, write = 0 } = {} } = data.tokens ?? {}
        const used = input + output + reasoning + read + write
        update(chat, { used: begun.delete(chat) ? used : Math.max(used, before.used ?? 0) }) // some steps see only a part of the chat, for example the ones that write our notes
      },
      end: () => clearInterval(clock),
    }
  }
}
