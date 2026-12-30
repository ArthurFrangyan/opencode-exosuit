// Everything that can be set for one local model and one of its variants, read and written as one flat object. Nothing is written before the person saves.
//   of the variant   thinking, cap, temperature
//   of the model     context (thousands of tokens), output (longest answer in tokens), functions, steps, text, files (the guards), keep, and the numbers in MORE
//   note             the person's own words about the model
//   tried            corrections of what works: { pictures: "good" }. null: the usual value counts again
// undefined means that nothing is set: then the model itself or Ollama decides.
import { isDeepStrictEqual } from "node:util"
import { facts } from "../cards/facts.js"
import { keepFunctions } from "../cards/kept.js"
import { setSize } from "../context-size/settings.js"
import { saveFor, settings as guards, SWITCHES } from "../guards/settings.js"
import { tags } from "../ollama.js"
import { short } from "../setup/form.js"
import { change, start, work } from "../setup/settings.js"
import { LLAMA, placeOf } from "../setup/place.js"
import { named, saveVariant, setVariant, variants, variantValues } from "../setup/variants.js"
import { keep as keepCard, noteOf } from "./files.js"
import { forgetOriginal, noteOriginal, OF_VARIANT, originalOf } from "./originals.js"

export const MORE = ["top_p", "top_k", "min_p", "presence_penalty", "frequency_penalty", "repeat_penalty"]
const IN_OLLAMA = ["context", "top_k", "min_p", "repeat_penalty"] // Ollama only takes these from its own entry of the model, see context-size/settings.js
const OUTPUT = 4096

// Changes that are not saved yet, for one model: { model: {}, variants: { [id]: {} } }. What counts for one variant only stays with it. "": a model without variants
export const drafted = (before, draft, id = "") => ({ ...before, ...draft?.model, ...draft?.variants?.[id] })
export const waits = (draft) => [draft?.model, ...Object.values(draft?.variants ?? {})].some((v) => Object.keys(v ?? {}).length)
export function noted(draft, id = "", before, now) {
  const some = (mine) => Object.fromEntries(Object.entries(now).filter(([key, value]) => OF_VARIANT.includes(key) === mine && !isDeepStrictEqual(before[key], value)))
  return { ...draft, model: some(false), variants: { ...draft?.variants, [id]: some(true) } }
}
// The model and one variant were saved, the way they were `then`. What was changed after that still waits
const newer = (now = {}, then = {}) => Object.fromEntries(Object.entries(now).filter(([key, value]) => !isDeepStrictEqual(value, then[key])))
export const saved = (draft, id = "", then = draft) => ({ ...draft, model: newer(draft?.model, then?.model), variants: { ...draft?.variants, [id]: newer(draft?.variants?.[id], then?.variants?.[id]) } })

export function read(model, variant) {
  const { context, temperature, thinking, functions } = start(model)
  const { base } = variants(model)
  const { thinking: cap, ...switches } = guards(model, variant)
  return {
    ...(base.limit ? variantValues(model, variant) : { temperature, thinking }), // a model that was never set up starts with what others recommend
    cap,
    context,
    output: base.limit?.output || OUTPUT,
    functions,
    ...switches,
    keep: base.body?.keep_alive,
    ...Object.fromEntries(MORE.map((key) => [key, base.body?.[key]])),
    note: noteOf(model),
    tried: {},
  }
}

export const keepNote = (model, note) => keepCard(model, { note: note.trim() || undefined })

// The variant has its first values again. Gives back how to undo that.
function original(model, variant) {
  const first = Object.fromEntries(Object.entries(originalOf(model, variant)).filter(([key]) => OF_VARIANT.includes(key)))
  if (!Object.keys(first).length) return () => {}
  const changed = read(model, variant)
  const set = ({ cap, temperature, thinking }) => {
    setVariant(model, variant, { temperature, thinking })
    if ("cap" in first) saveFor(model, variant, { thinking: cap })
  }
  set({ ...changed, ...first })
  forgetOriginal(model, variant)
  return () => {
    set(changed)
    noteOriginal(model, variant, { ...changed, ...first }, changed)
  }
}

// Writes what is different from `before`. `name`: it is saved as a variant of its own with this name, and `variant`, where it comes from, is the original again. Gives back the id of the variant.
export async function write(model, variant, before, now, name) {
  const differs = (...keys) => keys.some((key) => !isDeepStrictEqual(before[key], now[key]))
  const own = placeOf(model) !== LLAMA && differs(...IN_OLLAMA) // llama.cpp takes them from every question
  if (own) await tags() // before anything is written: is Ollama there at all?
  const { context, temperature, thinking, functions, cap, steps, text, files } = now
  const known = start(model).known
  if (!known) {
    const { tools, levels } = await facts(model)
    await work(model, { context, temperature, thinking, functions, levels: tools === undefined ? undefined : levels })
  }
  const id = name !== undefined ? short(name) : known ? variant : named(model).mark
  if (name !== undefined) {
    const undo = original(model, variant) // first, otherwise the new one could be the same as the changed one
    try {
      saveVariant(model, id, { temperature, thinking }, variant)
    } catch (error) {
      undo() // the changed values are nowhere else
      throw error
    }
  } else if (known && differs("temperature", "thinking")) setVariant(model, id, { temperature, thinking })
  if (differs("output", "keep", ...MORE))
    change(model, (m) => {
      m.limit = { ...m.limit, output: now.output }
      m.body = Object.fromEntries(Object.entries({ ...m.body, keep_alive: now.keep, ...Object.fromEntries(MORE.map((key) => [key, now[key]])) }).filter(([, value]) => value !== undefined))
    })
  if (own) await setSize(model, context)
  if (differs("functions")) keepFunctions(model, functions)
  if (differs("cap", ...SWITCHES) || (name !== undefined && cap !== guards(model, id).thinking)) saveFor(model, id, { thinking: cap, steps, text, files })
  if (differs("note")) keepNote(model, now.note)
  noteOriginal(model, id, name === undefined ? before : { ...before, thinking, cap, temperature }, now)
  if (differs("tried")) keepCard(model, { tried: Object.fromEntries(Object.entries(now.tried).map(([key, works]) => [key, works ? { works, note: "you said so" } : undefined])) })
  return id
}
