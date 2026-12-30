// Writes settings into opencode.json, always with a backup.
//   plan, apply   set up this PC. Only fills in what is missing. What someone chose before stays as it is and is named
//   use           a setting the user picked from the list. It replaces the values of this one model
//   work          values the user changed with the sliders
//   start, save   the other way round: makes a new setting, in a file that can be shared
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { given, onlyTalks } from "../cards/functions.js"
import { functionsOf, keepFunctions } from "../cards/kept.js"
import { pc, usable } from "../cards/facts.js"
import { config, saveConfig } from "../config.js"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { extras, setSize } from "../context-size/settings.js"
import { backup, FOLDER, HOME, NOTEBOOK, PACKAGE, readJson, SETTINGS, writeJson } from "../home.js"
import { look } from "../models/facts.js"
import { ours } from "../models/names.js"
import { nameOf } from "../models/title.js"
import { installed, OLLAMA } from "../ollama.js"
import { online } from "../online/settings.js"
import { bestFor, card, clean, foreign, lastMeasured, measured, OWN as SHELF, plain, rank, recommend, settings } from "../settings.js"
import { short } from "./form.js"
import { forgetOriginal } from "../models/originals.js"
import { entryOf, LLAMA, placeOf } from "./place.js"
import { fill, first, following, mix, ready, valued } from "./variants.js"

const rule = (effect) => (action, resource = "*") => ({ action, resource, effect })
const [allow, ask, deny] = ["allow", "ask", "deny"].map(rule)
const OWN = ["note", "show", "recall", "part", "mark", "plan"].map((tool) => allow(tool)) // our own tools, they change nothing in the project
const notebook = NOTEBOOK.replaceAll("\\", "/")
// Files with passwords or keys, they ask in every mode.
const KEYS = ["*id_rsa", "*id_dsa", "*id_ecdsa", "*id_ed25519", "*.pem", "*.key", "*.pfx", "*.p12", "*.ppk", "*.kdbx", "*.npmrc", "*.pypirc", "*.netrc", "*.git-credentials"].map((name) => ask("read", name))
// Every tool costs tokens, even if it is never used. So everything is off, except what a small model can handle.
const PERMISSIONS = [deny("*"), ask("webfetch"), ask("websearch"), allow("read"), ...OWN, allow("glob"), allow("grep"), ask("edit"), allow("question"), ask("external_directory"), allow("external_directory", notebook), ask("shell"), ask("read", "*.env"), ask("read", "*.env.*"), allow("read", "*.env.example"), ...KEYS]
const COMPACTION = { auto: true, background: false, keep: { tokens: 0 }, buffer: 6000 }
const CAREFUL = 16 // thousands of tokens, for a card nobody has measured yet
const OUTPUT = { max_lines: 300, max_bytes: 12000 }
// "build" is the old name of Manual. It is hidden, and only there for chats that were started with it.
const FILES = [...["manual", "accept-edits", "auto", "plan", "build"].map((mode) => [`${mode}.md`, "agents"]), ["remember.md", "commands"]]

// What a person reads about parts of an entry. One line for a model, not one for each word of OpenCode
const meaningOf = (values) => [values.capabilities && "what it can do", Object.keys(values).some((key) => key !== "capabilities") && "its values"].filter(Boolean).join(", ")

// What would change. Nothing is written here.
export async function plan() {
  const settings = readJson(SETTINGS, {})
  const llama = Boolean(settings.providers?.[LLAMA]) // then Ollama does not have to be there or run, and only its models that somebody uses already are looked after
  const alone = llama && !settings.providers.ollama
  const uses = (id) => settings.providers.ollama.models?.[id] && !settings.providers.ollama.models[id].disabled
  const here = alone ? [] : llama ? (await installed().catch(() => [])).filter(uses) : await installed()
  const changes = []
  const kept = []
  const fill = (target, key, value, text) => {
    if (target[key] === undefined) {
      target[key] = structuredClone(value)
      changes.push(text)
    } else if (JSON.stringify(target[key]) !== JSON.stringify(value)) kept.push(text)
  }
  if (settings.provider) kept.push('your older "provider" entry')
  settings.providers ??= {}
  if (!alone) {
    fill(settings.providers, "ollama", OLLAMA, "Ollama on this PC")
    settings.providers.ollama.models ??= {}
  }
  const list = settings.providers.ollama?.models ?? {}
  // Without the short names from earlier every model shows the full one of its maker.
  const old = Object.entries(list).filter(([id, m]) => m.name && ours(id, m.name))
  if (old.length) changes.push(`Full names of the models, no longer short ones such as "${old[0][1].name}"`)
  for (const [, m] of old) delete m.name
  const sizes = []
  const known = here.map(bestFor).filter(Boolean)
  for (const { setting, fits } of known) {
    const { limit, ...values } = filled(setting.model, clean(setting.opencode))
    if (list[setting.model] === undefined) {
      const own = measured(setting.model)
      const k = own ? recommend(own) : fits ? setting.context : CAREFUL
      sizes.push([setting.model, k])
      changes.push(`${nameOf(setting.model)}: "${setting.name}" by ${setting.by}, ${k}k context`)
      list[setting.model] = { ...values, limit: { context: CAREFUL * 1024, output: limit?.output ?? 4096 } }
    } else {
      const added = {}
      const stays = {}
      for (const [key, value] of Object.entries(values)) {
        const own = list[setting.model][key]
        if (own === undefined) added[key] = list[setting.model][key] = structuredClone(value)
        else if (JSON.stringify(own) !== JSON.stringify(value)) stays[key] = own
      }
      for (const [to, some] of [[changes, added], [kept, stays]]) if (Object.keys(some).length) to.push(`${nameOf(setting.model)}: ${meaningOf(some)}`)
    }
  }
  // Without this, OpenCode starts with the first model of its list, and that is an online one. With online models switched off it is
  // not needed, and OpenCode starts with the model that was used last.
  const speed = ({ setting: { context, speed } }) => speed?.[context]?.write ?? 0
  const works = ({ setting: { functions, opencode } }) => !onlyTalks(given(functions, opencode))
  const [first] = known.toSorted((a, b) => b.fits - a.fits || rank(a.setting) - rank(b.setting) || works(b) - works(a) || speed(b) - speed(a))
  if (settings.model !== undefined) kept.push("The model for new chats")
  else if (first && online().models) {
    settings.model = `ollama/${first.setting.model}`
    changes.push(`New chats start with ${nameOf(first.setting.model)} on this PC, not with an online model`)
  }
  fill(settings, "default_agent", "manual", "New chats start in the mode Manual, which asks before every change")
  fill(settings, "compaction", COMPACTION, "Long chats are shortened later")
  fill(settings, "tool_output", OUTPUT, "Long results are cut, so they do not fill the chat")
  if (!settings.permissions) fill(settings, "permissions", PERMISSIONS, "Reading is free, changes and commands ask first")
  else {
    const missing = OWN.filter((r) => !settings.permissions.some((p) => p.action === r.action))
    if (missing.length) {
      settings.permissions.push(...missing)
      changes.push("Your permissions stay, only our own note tools are added")
    }
  }
  if (!settings.instructions?.includes(notebook)) {
    settings.instructions = [...(settings.instructions ?? []), notebook]
    changes.push("A notebook with facts about you, read in every chat")
  }
  const files = FILES.filter(([name, folder]) => {
    // Modes can also be written into opencode.json. Then the file would mix with them.
    const isNew = !existsSync(path.join(FOLDER, folder, name)) && !(folder === "agents" && [settings.agents, settings.agent].some((own) => own?.[name.slice(0, -3)]))
    ;(isNew ? changes : kept).push(`${folder}/${name}`)
    return isNew
  })
  return { settings, sizes, files, changes, kept }
}

export async function apply({ settings, sizes, files }) {
  const old = backup()
  mkdirSync(HOME, { recursive: true })
  if (!existsSync(NOTEBOOK)) writeFileSync(NOTEBOOK, "# Notebook\n\nFacts about the user. `/remember` adds a line.\n\n")
  for (const [name, folder] of files) {
    mkdirSync(path.join(FOLDER, folder), { recursive: true })
    writeFileSync(path.join(FOLDER, folder, name), readFileSync(path.join(PACKAGE, "setup-files", name), "utf8").replaceAll("{{NOTEBOOK}}", notebook))
  }
  writeJson(SETTINGS, settings)
  for (const [i, [id, k]] of sizes.entries()) {
    try {
      await setSize(id, k)
    } catch (error) {
      const now = readJson(SETTINGS) // a half finished model goes out again, so the next "Set up" finishes it
      for (const [other] of sizes.slice(i)) {
        delete now.providers.ollama.models[other]
        if (now.model === `ollama/${other}`) delete now.model
      }
      writeJson(SETTINGS, now)
      throw error
    }
  }
  return old
}

// A setting that says nothing about the temperature or the thinking gets what is known about the model.
function filled(model, values = {}, levels) {
  const { body, settings: how } = first(model, levels)
  return { ...values, ...(values.body?.temperature === undefined && body && { body: { ...body, ...values.body } }), ...(values.settings?.reasoningEffort === undefined && how && { settings: { ...how, ...values.settings } }) }
}

// Writes the values of one model. Gives back the names of variants that are new for this person. `levels`: what Ollama says about its thinking, if it was asked.
async function write(model, values, context, levels) {
  if (!(await installed()).includes(model)) throw new Error(`This setting needs another model. Add it first, with ctrl+a in /models or in a terminal: ollama pull ${model}`)
  const file = readJson(SETTINGS, {})
  backup()
  file.providers ??= {}
  file.providers.ollama ??= structuredClone(OLLAMA)
  const list = (file.providers.ollama.models ??= {})
  const before = list[model]
  const { limit, ...wanted } = clean(values)
  // The values of the last setting go. What no setting can contain was written by the user and stays.
  const { body, settings: how, name, ...rest } = before ?? {}
  if (name && !ours(model, name)) rest.name = name
  const own = foreign({ body, settings: how })
  for (const [key, one] of Object.entries(own)) wanted[key] = { ...one, ...wanted[key] }
  wanted.variants = mix(model, before, wanted.variants ?? ready(model, wanted, levels), wanted)
  list[model] = { ...rest, ...wanted, limit: { context: CAREFUL * 1024, output: 4096, ...before?.limit, ...limit } }
  writeJson(SETTINGS, file)
  if (!before?.modelID || before.limit?.context !== context * 1024 || !isDeepStrictEqual(extras(before), extras(list[model]))) await setSize(model, context)
  return wanted.variants.map((v) => v.id).filter((id) => !before?.variants?.some((v) => v.id === id))
}

// A setting with everything it leaves out: what is known about the model, and the four variants.
export function whole(setting, levels) {
  const opencode = filled(setting.model, clean(setting.opencode), levels)
  return { ...setting, opencode: { ...opencode, variants: opencode.variants ?? ready(setting.model, opencode, levels) } }
}

export async function use(setting) {
  const news = await write(setting.model, whole(setting).opencode, setting.context)
  forgetOriginal(setting.model) // a shared setting is an original itself
  saveConfig({ setting: setting.id })
  keepFunctions(setting.model, setting.functions)
  return news
}

// The working setting: every change is used right away and survives a restart, but no saved setting is touched.
export async function work(model, { context, functions, levels, ...values }) {
  const { known, opencode } = start(model, levels)
  const now = fill(opencode, values)
  const news = await write(model, known ? { ...now, variants: following(model, now) } : now, context, levels) // who deleted a variant does not get it back
  keepFunctions(model, functions)
  return news
}

// The saved setting a model came from, and if the values were changed since then.
export function origin(model, now) {
  const setting = settings().find((s) => s.id === config().setting && s.model === model)
  if (!setting) return
  const { body, settings: how } = whole(setting).opencode
  return { setting, changed: now.context !== setting.context || now.temperature !== body?.temperature || now.thinking !== how?.reasoningEffort }
}

// The models on this PC, without the small entries that only stand for a context size, and without those that can not chat.
export async function choices() {
  const list = Object.entries(readJson(SETTINGS, {}).providers?.ollama?.models ?? {})
  const entries = list.flatMap(([id, m]) => [m.disabled && id, m.modelID !== id && m.modelID])
  return usable(Object.entries(await look()).filter(([id, f]) => !entries.includes(id) && !f.sizeOf && !f.online).map(([id]) => id))
}

// The local models that are set up, in Ollama or in llama.cpp.
export const models = (at = "ollama") => Object.entries(readJson(SETTINGS, {}).providers?.[at]?.models ?? {}).filter(([, m]) => m.limit?.context && !m.disabled).map(([id]) => id)

// Changes the entry of one model.
export function change(model, how) {
  const file = readJson(SETTINGS)
  backup()
  const entry = entryOf(model, file)
  how(Object.assign(entry, valued(model, entry)))
  writeJson(SETTINGS, file)
}

// What a new setting starts with: what this model uses now, or the best shared setting, or careful values.
// What the person wrote counts more than our values.
const over = (ours, { body, settings: how, ...own }) => ({ ...ours, ...own, ...(body && { body: { ...ours?.body, ...body } }), ...(how && { settings: { ...ours?.settings, ...how } }) })
export function start(model, levels) {
  const entry = valued(model, entryOf(model))
  const known = Boolean(entry) && (Boolean(entry.limit?.context) || placeOf(model) === LLAMA) // an entry somebody wrote by hand can be empty, or have only a name
  const best = known ? undefined : bestFor(model)?.setting
  const opencode = known ? clean(entry) : filled(model, over(clean(best?.opencode), clean(entry ?? {})), levels)
  const now = entry?.limit?.context
  return { model, known, context: now ? Math.round(now / 1024) : (best?.context ?? CAREFUL), temperature: opencode.body?.temperature, thinking: opencode.settings?.reasoningEffort, functions: known ? functionsOf(model) : best?.functions, opencode }
}

// Two people may use the same name, one person may not.
export const taken = (name) => settings().some((s) => s.own && short(s.name) === short(name))

// Only the values of the model and the size of the card. No path, no address, no key.
// `by` and `memory` may be missing. They are only needed for sharing, and that asks for them.
// `old` is an own setting that gets the new values. Its results are left out, they belong to the values before.
export function save({ name, by, model, memory, context, functions, opencode, old, ...values }) {
  if (!old && taken(name)) throw new Error(`You already have a setting called "${name}".`)
  const here = pc()
  const speed = here.elsewhere ? undefined : measured(model)
  const base = by ? `${short(by)}-${short(name)}` : short(name)
  const place = (id) => path.join(SHELF, `${id}.json`)
  let id = old ? old.id.slice("my/".length) : base
  for (let n = 2; !old && existsSync(place(id)); n++) id = `${base}-${n}` // a setting from somebody else may have this file name
  const file = place(id)
  const all = fill(opencode, values)
  const one = { name, by, model, ...(here.known && { card: here.name }), memory, context, notes: old?.notes ?? "", ...(functions && { functions }), opencode: { ...all, variants: all.variants ?? ready(model, all) }, ...(speed && { measured: lastMeasured(model), speed: plain(speed) }) }
  writeJson(file, one)
  if (by) saveConfig({ name: by })
  return { file, setting: { ...one, id: `my/${id}`, own: true } }
}
