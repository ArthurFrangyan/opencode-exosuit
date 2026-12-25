// The settings people share: one file per setting in settings/. Your own are in ~/.opencode-exosuit/settings and look the same.
// Speeds belong to a graphics card, so a setting also says on which card it was measured.
import { spawnSync } from "node:child_process"
import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import { config } from "./config.js"
import { HOME, PACKAGE, readJson } from "./home.js"

export const MINE = path.join(HOME, "my-card.json")
export const OWN = path.join(HOME, "settings")
export const TESTED = ["a lot", "a little", "only speed"]

// The graphics card. Only NVIDIA cards are recognized so far, for others the GB can be in exosuit.json.
let found
export function card() {
  found ??= (spawnSync("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], { encoding: "utf8", timeout: 5000, windowsHide: true }).stdout ?? "").trim().split("\n")[0].split(", ")
  const [name, memory] = found
  if (name && Number(memory)) return { known: true, name, memory: Math.round(Number(memory) / 1024) }
  return { known: false, name: "unknown card", memory: config().memory ?? 0 }
}

// The name of a setting that got none from its author.
export const usual = ({ model, memory }) => `${model}, ${memory ? `${memory} GB` : "no graphics card"}`

function load(folder, own) {
  if (!existsSync(folder)) return []
  return readdirSync(folder).filter((f) => f.endsWith(".json")).flatMap((f) => {
    try {
      const one = readJson(path.join(folder, f))
      return one.model && one.context ? [{ ...one, name: one.name || usual(one), id: (own ? "my/" : "") + f.slice(0, -5), own }] : []
    } catch {
      return [] // one broken file must not hide all the others
    }
  })
}
export const settings = () => [...load(OWN, true), ...load(path.join(PACKAGE, "settings"), false)]

// Settings come from other people. Only these harmless values are used, so nobody can slip in another server address.
const NUMBERS = ["temperature", "top_p", "top_k", "min_p", "presence_penalty", "frequency_penalty", "repeat_penalty"]
const only = (from, keys, type) => Object.fromEntries(keys.filter((k) => typeof from?.[k] === type).map((k) => [k, from[k]]))
const filled = (value) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && (typeof v !== "object" || Array.isArray(v) || Object.keys(v).length)))
const how = (from) => ({ settings: only(from.settings, ["reasoningEffort"], "string"), body: only(from.body, NUMBERS, "number") })
const without = (from, keys) => Object.fromEntries(Object.entries(from ?? {}).filter(([k]) => !keys.includes(k)))
// The other way round: values of a model that no setting may contain.
export const foreign = (model) => filled({ settings: without(model.settings, ["reasoningEffort"]), body: without(model.body, NUMBERS) })
const words = (list) => (Array.isArray(list) ? list.filter((x) => typeof x === "string") : undefined)

export function clean(from = {}) {
  const can = from.capabilities
  return filled({
    ...only(from, ["name"], "string"),
    ...how(from),
    capabilities: can && filled({ ...only(can, ["tools"], "boolean"), input: words(can.input), output: words(can.output) }),
    limit: only(from.limit, ["output"], "number"),
    variants: from.variants?.filter((v) => typeof v.id === "string").map((v) => filled({ id: v.id, ...how(v) })),
  })
}

const speeds = (from = {}) => Object.fromEntries(Object.entries(from).map(([k, s]) => [k, only(s, ["total", "over", "read", "write"], "number")]))

// Only what belongs into a setting.
export const tidy = (s) =>
  filled({
    ...only(s, ["name", "by", "model", "card"], "string"),
    ...only(s, ["memory", "context"], "number"),
    ...only(s, ["tested", "notes"], "string"),
    opencode: clean(s.opencode),
    speed: speeds(s.speed),
    results: s.results?.map((r) => only(r, ["tried", "result"], "string")),
  })

// What is wrong with a setting, in simple words. For files from other people, here and in tools/check.mjs.
export function problems(s) {
  const wrong = []
  const text = (x, most) => typeof x === "string" && x.trim() && x.length <= most && !/\p{Cc}/u.test(x) // no signs that move the cursor
  for (const key of ["by", "model"]) if (!text(s[key], 80)) wrong.push(`"${key}" is missing or looks wrong`)
  for (const key of ["name", "card"]) if (s[key] !== undefined && !text(s[key], 80)) wrong.push(`"${key}" looks wrong. It may be left out`)
  if (text(s.model, 80) && !/^[\w.:/-]+$/.test(s.model)) wrong.push('"model" has to be a name from Ollama')
  if (s.notes && !text(s.notes, 1000)) wrong.push('"notes" is too long or has line breaks')
  const number = (x, least, most = Infinity) => typeof x === "number" && x >= least && x <= most
  if (!number(s.memory, 0)) wrong.push('"memory" has to be the GB of the card')
  if (!number(s.context, 1, 1024)) wrong.push('"context" is in thousands of tokens, for example 32')
  if (!TESTED.includes(s.tested)) wrong.push(`"tested" has to be one of: ${TESTED.join(", ")}`)
  const variants = s.opencode?.variants ?? []
  if (!Array.isArray(variants) || variants.some((v) => !text(v?.id, 40))) return [...wrong, "a variant has no good name"]
  for (const one of [s.opencode, ...variants]) if (one?.body?.temperature !== undefined && !number(one.body.temperature, 0, 2)) wrong.push("a temperature has to be from 0 to 2")
  for (const [k, one] of Object.entries(s.speed ?? {})) if (!/^\d+$/.test(k) || !(number(one?.read, 1) && number(one.write, 1)) || one.over > one.total) wrong.push(`the speed for "${k}" looks wrong`)
  if (s.results && !Array.isArray(s.results)) wrong.push('"results" has to be a list')
  else for (const r of s.results ?? []) if (!/\d/.test(r?.result ?? "")) wrong.push(`a result needs a number: ${r?.tried}`)
  return wrong
}

// The best setting for a model on this PC: same card first, then same memory, then the best tested one.
export function bestFor(model) {
  const here = card()
  const far = (s) => (s.memory !== here.memory || !here.memory ? 2 : here.known && s.card === here.name ? 0 : 1)
  const [setting] = settings().filter((s) => s.model === model).sort((a, b) => far(a) - far(b) || TESTED.indexOf(a.tested) - TESTED.indexOf(b.tested))
  return setting && { setting, fits: far(setting) < 2 }
}

export function measured(model) {
  try {
    return readJson(MINE, {}).models?.[model]
  } catch {}
}

// Which speeds count for a model, and how sure they are.
export function numbers(model) {
  const here = card()
  const own = measured(model)
  if (own) return { sizes: own, card: here.name, how: "measured" }
  const all = settings().filter((s) => s.model === model && s.speed)
  const pick = (test, how) => {
    const s = all.find(test)
    return s && { sizes: s.speed, card: s.card ?? `a card with ${s.memory} GB`, how }
  }
  const same = (s) => here.memory && s.memory === here.memory
  return pick((s) => same(s) && here.known && s.card === here.name, "same card") ?? pick(same, "same memory") ?? pick((s) => s.id === config().setting, "chosen")
}

// The biggest size that still writes almost as fast as the fastest one.
export function recommend(sizes) {
  const fastest = Math.max(...Object.values(sizes).map((s) => s.write))
  return Math.max(...Object.entries(sizes).filter(([, s]) => s.write >= fastest * 0.85).map(([k]) => Number(k)))
}
