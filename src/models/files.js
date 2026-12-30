// The files about the models: what each one can do, one file for each. The shared ones are in models/, your own in ~/.opencode-exosuit/models.
// Your own file only needs what is different. It counts more than the shared one.
import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { HOME, PACKAGE, readJson, writeJson } from "../home.js"
import { checked, isDay, NUMBERS } from "../settings.js"
import { short } from "../setup/form.js"
import { FOUR, thinks } from "../setup/four.js"
import { ABILITIES, TOOLS, WORKS } from "./abilities.js"
import { full } from "./facts.js"
import { words } from "./names.js"

const OWN = path.join(HOME, "models")
const own = (id) => path.join(OWN, `${short(id)}.json`)

function load(folder) {
  if (!existsSync(folder)) return []
  return readdirSync(folder).filter((f) => f.endsWith(".json")).flatMap((f) => {
    try {
      const one = readJson(path.join(folder, f))
      return typeof one?.model === "string" ? [one] : []
    } catch {
      return [] // one broken file must not hide the list
    }
  })
}

// The models somebody has tried and written down.
export const shared = () => load(path.join(PACKAGE, "models"))

// The file of the usual version also fits a changed one: "Qwen3.5-4B-Coder" has all the words of "qwen3.5:4b".
function base(id) {
  const all = shared()
  const fits = all.filter((one) => words(one.model).every((w) => words(id).includes(w)))
  return all.find((one) => full(one.model) === full(id)) ?? fits.toSorted((a, b) => words(b.model).length - words(a.model).length)[0]
}

// Everything that is known about one model, or undefined. `others`: what was tried without your own corrections. `usual` is the name of the version the file was written for, if it is another one.
export function card(id) {
  const [given, own] = [base(id), load(OWN).find((one) => full(one.model) === full(id))]
  if (!given && !own) return
  const usual = given && full(given.model) !== full(id) ? given.model : undefined
  const tried = Object.fromEntries(Object.entries(given?.tried ?? {}).map(([key, t]) => [key, usual ? { ...t, note: [t.note, `seen with ${usual}`].filter(Boolean).join(", ") } : t]))
  const found = checked(id) // the check in /exosuit, on this PC
  if (found) tried.tools = { works: found.right === 0 ? "no" : found.right / found.of >= 0.8 ? "good" : "partly", note: `${found.right} of ${found.of} tries right on this PC` }
  return { ...given, ...own, model: id, usual, own: Boolean(own), others: tried, tried: { ...tried, ...own?.tried } }
}

// Where a model was downloaded, if it got another name in Ollama after that. Its real name is only known from here.
export const fromOf = (id) => load(OWN).find((one) => full(one.model) === full(id))?.from

// The same checksum is the same file, whatever it is called here. `packages` holds the files that were compared with the ones at their address.
const bare = (file = "") => file.replace(/^sha256[-:]/, "")
const proven = (file) => file && [...load(OWN), ...shared()].map((one) => one.packages?.[bare(file)]).find(Boolean)
// The address a model really comes from. Undefined: nobody knows.
export const originOf = (id, file) => fromOf(id) ?? (id.includes("/") ? id : proven(file))
// After a download the address is certain, so it is written down.
export const remember = (id, file, address) => file && keep(id, { packages: { ...readJson(own(id), {}).packages, [bare(file)]: address } })

// What the person wrote down about a model. Only for this one, never for its changed versions.
export const noteOf = (id) => load(OWN).find((one) => full(one.model) === full(id))?.note ?? ""

// Writes into your own file. `undefined` takes a value away, so the shared one counts again.
export function keep(id, { tried = {}, ...change }) {
  const before = readJson(own(id), { model: id })
  const all = Object.fromEntries(Object.entries({ ...before.tried, ...tried }).filter(([, t]) => t))
  writeJson(own(id), { ...before, ...change, tried: Object.keys(all).length ? all : undefined })
}

// Note and corrections, for the same model under another name.
export function copyOwn(from, to) {
  const { note, tried } = load(OWN).find((one) => full(one.model) === full(from)) ?? {}
  if (existsSync(own(to)) || note || tried) writeJson(own(to), { ...readJson(own(to), { model: to }), note, tried })
}

// The first variant is the default, the others only say what is different. One that says nothing new is not needed.
function same(variants) {
  const all = FOUR.filter((id) => variants[id]).map((id) => (({ note, from, ...body }) => ({ id, body }))(variants[id]))
  if (!all.length) return []
  const list = all.map(({ id, body }) => ({ id, body: { ...all[0].body, ...body } }))
  const twins = list.flatMap((v, i) => list.slice(0, i).filter((o) => thinks(o.id) === thinks(v.id) && isDeepStrictEqual(o.body, v.body)).map((o) => `"variants": ${v.id} is the same as ${o.id}, so it can be left out`))
  return [all[0].body.temperature === undefined && `"variants": ${all[0].id} is the default and needs a temperature`, ...twins]
}

// For tools/check.mjs: what is wrong in a shared file.
export function problems(one) {
  const { model, maker, for: use, about, can, variants = {}, tried = {}, packages = {}, sources, ...rest } = one
  const text = { model, maker, for: use, about }
  return [
    ...Object.keys(text).filter((key) => typeof text[key] !== "string" || !text[key]).map((key) => `"${key}" is missing`),
    use?.length > 30 && `"for" has ${use.length} letters. One to three words are enough, the sentence belongs into "about"`,
    ...(Array.isArray(can) ? can.filter((key) => !ABILITIES[key]).map((key) => `"can" has an unknown ability: ${key}`) : ['"can" has to be a list of abilities, see src/models/abilities.js']),
    ...Object.entries(variants).flatMap(([name, { note, from, ...values }]) => [!FOUR.includes(name) && `"variants" has an unknown name: ${name}. There are ${FOUR.join(", ")}`, note !== undefined && typeof note !== "string" && `"variants", ${name}: "note" has to be a text`, !["maker", "example"].includes(from) && `"variants", ${name}: "from" has to be "maker" or "example". Values that nobody recommends do not belong here`, ...Object.entries(values).filter(([key, value]) => !NUMBERS.includes(key) || typeof value !== "number").map(([key]) => `"variants", ${name}: ${key} is not a number that can be set`)]),
    ...same(variants),
    ...Object.entries(tried).flatMap(([key, t]) => [!ABILITIES[key] && !TOOLS[key] && `"tried" has an unknown name: ${key}`, !WORKS[t?.works] && `"tried", ${key}: "works" has to be ${Object.keys(WORKS).join(", ")}`, !t?.note && `"tried", ${key}: "note" is missing. What did you see?`, !isDay(t?.date) && `"tried", ${key}: "date" is missing, for example 2026-12-31`]),
    ...Object.entries(packages).filter(([sum, address]) => !/^[0-9a-f]{64}$/.test(sum) || !/^(ollama\.com|hf\.co)\/[^/]+\/[^/]+$/.test(address)).map(([sum]) => `"packages", ${sum}: it needs the checksum of the file, and an address like "ollama.com/library/qwen3.5:4b"`),
    !sources?.length && '"sources" is missing: where does it say what the model was made for?',
    ...Object.keys(rest).map((key) => `"${key}" is not known`),
  ].filter(Boolean)
}
