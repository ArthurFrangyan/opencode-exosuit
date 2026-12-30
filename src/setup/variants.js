// The variants of a model. OpenCode's own list shows only names, and "Default" for the model's own values.
// Here every variant has a name and shows its values. The default is the one with the same values as the model itself, and it is always the first.
import { isDeepStrictEqual } from "node:util"
import { backup, readJson, SETTINGS, writeJson } from "../home.js"
import { card } from "../models/files.js"
import { clean, settings } from "../settings.js"
import { short } from "./form.js"
import { feel } from "../values/scale.js"
import { FOUR, NONE, thinks } from "./four.js"
import { entryOf, LLAMA, LOCAL, placeOf } from "./place.js"
import { change, start } from "./settings.js"

const thinksIn = (one) => (one.settings?.reasoningEffort === undefined ? undefined : one.settings.reasoningEffort !== "none")

// Written from the real values, so it is always true, also for variants of other people. What a variant does not say comes from the model.
export function explain(one, base) {
  const { temperature = base?.body?.temperature, ...others } = one.body ?? {}
  const thinking = thinksIn(one) ?? (base && thinksIn(base))
  const text = []
  if (temperature !== undefined) text.push(`temperature ${temperature}`)
  if (base) text.push(...Object.entries(others).map(([key, value]) => `${key} ${value}`))
  if (thinking !== undefined) text.push(thinking ? "thinks first" : "no thinking")
  return text.join(", ") || "the model's own values"
}

// A model of llama.cpp is written into opencode.json by hand or by a setup. As long as nobody chose a value there, it gets the ones its maker recommends.
export function valued(model, one) {
  if (!one || one.settings || one.body || one.variants || placeOf(model) !== LLAMA) return one
  const { from, ...values } = first(model)
  return { ...one, ...values }
}
// A model that was not set up yet has the values it would start with.
const entry = (model) => valued(model, entryOf(model)) ?? start(model).opencode
export function variants(model) {
  const base = entry(model)
  return { base, list: today(model, base) }
}

// A model without variants in the settings gets the four here, only in memory. They are written with the next change of a variant.
const worked = new Map()
function today(model, base) {
  if (base.variants && !base.variants.some((v) => outdated(v, base))) return base.variants
  const key = JSON.stringify(base)
  if (worked.get(model)?.key !== key) worked.set(model, { key, list: mix(model, base, ready(model, base), base) })
  return worked.get(model).list
}
export const exists = (model) => (name) => short(name) === "default" || named(model).list.some((v) => short(v.id) === short(name))

// Has this variant the values of the model itself?
const isDefault = (one, base) => isDeepStrictEqual(whole(one, base), whole({}, base))
const whole = (one, base) => ({ body: { ...base.body, ...one.body }, settings: { ...base.settings, ...one.settings } })
const only = (values = {}, than = {}) => Object.fromEntries(Object.entries(values).filter(([key, value]) => !isDeepStrictEqual(value, than[key])))
const difference = ({ body, settings, ...one }, base) => {
  const now = { settings: only(settings, base.settings), body: only(body, base.body) }
  return { ...one, ...Object.fromEntries(Object.entries(now).filter(([, values]) => Object.keys(values).length)) }
}

// Can it think? Ollama knows it best, otherwise the file says it. Undefined: nobody knows.
const able = (model, levels) => (levels ? levels.length > 0 : card(model)?.can?.includes("thinking"))
const on = (levels) => levels?.find((l) => l.value !== NONE)?.value ?? "low"
const FOR_ALL = ["top_k", "min_p", "repeat_penalty"] // Ollama only takes these for the whole model, not for a variant. llama.cpp takes everything

// The variants of a model with the values its maker recommends, in the order of importance. One that would be the same as an earlier one is left out.
// Without a file about it a model keeps its own numbers, and only the thinking is different.
function possible(model, levels, can = able(model, levels)) {
  const all = card(model)?.variants ?? {}
  const said = FOUR.filter((id) => all[id]).map((id) => (({ note, from, ...body }) => ({ id, from, body }))(all[id]))
  const usual = said[0]?.body
  const may = (id) => (thinks(id) ? can : !can || !levels || levels.some((l) => l.value === NONE))
  const found = said.filter((v) => may(v.id))
  // A changed version can think although the usual one can not, or the other way round
  for (const id of FOUR.slice(0, 2)) if (may(id) && !found.some((v) => thinks(v.id) === thinks(id))) found.push({ id })
  const list = FOUR.flatMap((id) => found.filter((v) => v.id === id)).map((v) => ({ ...v, body: { ...usual, ...v.body } }))
  return list.filter((v, i) => !list.slice(0, i).some((o) => thinks(o.id) === thinks(v.id) && isDeepStrictEqual(o.body, v.body)))
}

// Where a value comes from.
export const FROM = { maker: "Its maker recommends it.", example: "Its maker uses it in the examples." }
export const adviceFor = (model, id, levels) => possible(model, levels).find((v) => v.id === id)?.body.temperature
// One sentence about the temperature of a variant: who recommends it, or what is different from the usual one.
export function heat(model, id, temperature, levels, usual = adviceFor(model, id, levels)) {
  const from = temperature === usual && temperature === adviceFor(model, id, levels) && possible(model, levels).find((v) => v.id === id)?.from
  return FROM[from] ?? `${feel(temperature, usual)}.`
}

// The values a model starts with, as long as nobody has chosen any. `levels`: what Ollama says about its thinking, undefined if it was not asked.
export function first(model, levels) {
  const [{ id, body, from }] = possible(model, levels)
  return { ...(Object.keys(body).length && { body }), ...(from && { from }), ...(able(model, levels) && { settings: { reasoningEffort: thinks(id) ? on(levels) : NONE } }) }
}

// The name for a model with these values: the one with the same temperature, otherwise the first one that thinks like it.
function fits(model, { body, settings }, levels) {
  const thinking = (settings?.reasoningEffort ?? (able(model, levels) ? on(levels) : NONE)) !== NONE
  const same = possible(model, levels).filter((v) => thinks(v.id) === thinking)
  return (same.find((v) => v.body.temperature === body?.temperature) ?? same[0])?.id ?? (thinking ? "thoughtful" : "direct")
}

// The variants for a model with these values, the default first.
export function ready(model, base = {}, levels) {
  const mark = fits(model, base, levels)
  const effort = base.settings?.reasoningEffort
  const can = able(model, levels) ?? effort !== undefined
  const whole = placeOf(model) === LLAMA ? [] : FOR_ALL
  const others = possible(model, levels, can).filter((v) => v.id !== mark)
  const made = others.map(({ id, body }) => {
    const own = Object.fromEntries(Object.entries(body).filter(([key]) => !whole.includes(key)))
    return difference({ id, body: own, settings: can ? { reasoningEffort: thinks(id) ? (effort && effort !== NONE ? effort : on(levels)) : NONE } : {} }, { body: {}, settings: {}, ...base })
  })
  return [{ id: mark }, ...made.filter((v) => !isDefault(v, base))]
}

// What the variants were called before. In old chats and settings they still have these names.
const BEFORE = { strict: { body: { temperature: 0.2 } }, creative: { body: { temperature: 0.7 } }, thinking: { settings: { reasoningEffort: "low" } }, quick: { settings: { reasoningEffort: NONE } } }
const NOW = { strict: "direct", quick: "direct", thinking: "thoughtful" }
// `base`: the model it belongs to. If one of its variants has a new name, the others were made after that. "creative" may still be right, or it means something else today, if the model thinks first.
const outdated = (one, base) => Boolean(BEFORE[one.id]) && !base.variants?.some((v) => FOUR.includes(v.id) && !BEFORE[v.id]) && isDeepStrictEqual({ id: one.id, ...BEFORE[one.id] }, one) && (one.id in NOW || thinksIn(whole(one, base)) === true)
// The name a variant has now. One that is gone is the default.
export function meant(model, id) {
  const { list, mark } = named(model)
  return [id, NOW[id]].find((name) => list.some((v) => v.id === name)) ?? mark
}

// Gives the variants of an earlier version of ours their names of today, once. This has to be written into the settings: OpenCode reads them after every plugin, so the old ones would come back.
export function renew() {
  const file = readJson(SETTINGS, {})
  const old = LOCAL.flatMap((at) => Object.entries(file.providers?.[at]?.models ?? {})).filter(([, m]) => m.variants?.some((v) => outdated(v, m)))
  if (!old.length) return
  for (const [id, m] of old) m.variants = today(id, m)
  backup()
  writeJson(SETTINGS, file)
}

// Variants that came from us or with an earlier shared setting are replaced. Everything else was made by the user and always stays.
export function mix(model, before, wanted, base) {
  const shared = [...(before ? ready(model, before) : []), ...settings().filter((s) => s.model === model && !s.own).flatMap((s) => clean(s.opencode).variants ?? [])]
  // A variant without values only names the values of the model itself, and these are just being replaced.
  // One with a name of ours that is the same as the default now is not needed any more either.
  const mine = (before?.variants ?? []).filter((v) => Object.keys(v).length > 1 && !outdated(v, before) && !(FOUR.includes(v.id) && isDefault(v, base)) && !shared.some((s) => isDeepStrictEqual(s, v)))
  const named = mine.some((v) => isDefault(v, base)) // one of the person's own is the default now, so it needs no second name
  const ours = wanted.filter((v) => mine.some((m) => m.id === v.id) || !(named && isDefault(v, base)))
  const all = [...ours.map((v) => mine.find((m) => m.id === v.id) ?? v), ...mine.filter((v) => !ours.some((o) => o.id === v.id))] // one with the same name stands at its place
  const place = (v) => (isDefault(v, base) ? -1 : FOUR.includes(v.id) ? FOUR.indexOf(v.id) : FOUR.length)
  return all.sort((a, b) => place(a) - place(b))
}

// The variants of a model whose default gets the values `now`. If it turns from direct to thoughtful, the names follow.
export function following(model, now) {
  const { list, mark } = named(model)
  const next = fits(model, now)
  if (!next || next === mark || (!FOUR.includes(mark) && variants(model).list.some((v) => v.id === mark))) return list
  return ready(model, now).filter((v) => v.id === next || list.some((o) => o.id === v.id))
}

// All variants with a name, the default first. `mark` is its name. If no variant has the values of the model itself, they get a name here.
export function named(model) {
  const { base, list } = variants(model)
  const same = list.find((v) => isDefault(v, base))
  if (same) return { base, list: [same, ...list.filter((v) => v !== same)], mark: same.id }
  const mark = [fits(model, base), "usual", "own-values"].find((name) => name && !list.some((v) => short(v.id) === name))
  return { base, mark, list: [{ id: mark }, ...list] }
}

// Puts the values of the sliders into the settings of a model. What has no slider stays as it is.
export function fill(one, { temperature, thinking }) {
  return clean({
    ...one,
    body: { ...one.body, ...(temperature !== undefined && { temperature }) },
    settings: { ...one.settings, ...(thinking !== undefined && { reasoningEffort: thinking }) },
  })
}

// What the sliders of a variant start with: its own values, and where it has none, the ones of the default.
export function variantValues(model, id) {
  const { base, list } = variants(model)
  const own = list.find((v) => v.id === id)
  return { temperature: own?.body?.temperature ?? base.body?.temperature, thinking: own?.settings?.reasoningEffort ?? base.settings?.reasoningEffort }
}

// What is written into the settings. The name of the default as well, otherwise it would get another one as soon as its values are different.
function written(model) {
  const { list, mark } = named(model)
  return list.filter((v) => v.id !== mark || FOUR.includes(mark) || variants(model).list.includes(v))
}

// Only what is different from the default is written down. So a variant for thinking follows when the default gets another temperature.
// from: a new one comes from this variant, and is like it in everything else too, for example in its top_p
export function saveVariant(model, id, { temperature, thinking }, from) {
  const { base, list } = variants(model)
  const before = list.find((v) => v.id === id)
  const body = { ...(before ?? list.find((v) => v.id === from))?.body }
  delete body.temperature
  if (temperature !== base.body?.temperature) body.temperature = temperature
  const settings = thinking === base.settings?.reasoningEffort ? {} : { reasoningEffort: thinking }
  const one = { id, ...(Object.keys(settings).length && { settings }), ...(Object.keys(body).length && { body }) }
  if (Object.keys(one).length === 1) throw new Error(`This is the same as "${named(model).mark}". Change something first.`)
  const now = written(model)
  change(model, (m) => (m.variants = before ? now.map((v) => (v.id === id ? one : v)) : [...now, one]))
}

// Changes this variant and no other one. If it is the default, the values of the model itself change, and the others write down what they had.
export function setVariant(model, id, values) {
  const { base, list, mark } = named(model)
  if (id !== mark) return saveVariant(model, id, values)
  const { temperature, thinking } = values
  const { temperature: _, ...body } = base.body ?? {}
  // without a value it is as the maker left it, also if somebody had set one. Not named at all: it stays
  const now = { body: "temperature" in values ? { ...body, ...(temperature !== undefined && { temperature }) } : { ...base.body }, settings: { ...base.settings, ...(thinking !== undefined && { reasoningEffort: thinking }) } }
  const all = list.map((v) => (v.id === mark ? { id: mark } : difference({ ...v, ...whole(v, base) }, now)))
  const twin = all.find((v) => v.id !== mark && Object.keys(v).length === 1)
  if (twin) throw new Error(`This is the same as "${twin.id}". Choose that one, or change something else.`)
  const names = written(model).map((v) => v.id)
  change(model, (m) => Object.assign(m, now, (names.length || m.variants) && { variants: all.filter((v) => names.includes(v.id)) }))
}

export function removeVariant(model, id) {
  const now = written(model).filter((v) => v.id !== id)
  change(model, (m) => (m.variants = now))
}
