// Writes settings into opencode.json, always with a backup.
//   plan, apply   set up this PC. Only fills in what is missing. What someone chose before stays as it is and is named
//   use           a setting the user picked from the list. It replaces the values of this one model
//   work          values the user changed with the sliders
//   start, save   the other way round: makes a new setting, in a file that can be shared
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { config, saveConfig } from "../config.js"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { extras, setSize } from "../context-size/settings.js"
import { backup, FOLDER, HOME, NOTEBOOK, PACKAGE, readJson, SETTINGS, writeJson } from "../home.js"
import { installed, OLLAMA } from "../ollama.js"
import { bestFor, card, clean, foreign, measured, OWN as SHELF, recommend, settings, TESTED } from "../settings.js"
import { short } from "./form.js"
import { fill, STARTERS, starters } from "./variants.js"

const rule = (effect) => (action, resource = "*") => ({ action, resource, effect })
const [allow, ask, deny] = ["allow", "ask", "deny"].map(rule)
const OWN = ["note", "show", "recall", "part", "mark", "plan"].map((tool) => allow(tool)) // our own tools, they change nothing in the project
const notebook = NOTEBOOK.replaceAll("\\", "/")
// Every tool costs tokens, even if it is never used. So everything is off, except what a small model can handle.
const PERMISSIONS = [deny("*"), ask("webfetch"), ask("websearch"), allow("read"), ...OWN, allow("glob"), allow("grep"), ask("edit"), allow("question"), ask("external_directory"), allow("external_directory", notebook), ask("shell"), ask("read", "*.env"), ask("read", "*.env.*"), allow("read", "*.env.example")]
const COMPACTION = { auto: true, background: false, keep: { tokens: 0 }, buffer: 6000 }
const CAREFUL = 16 // thousands of tokens, for a card nobody has measured yet
const OUTPUT = { max_lines: 300, max_bytes: 12000 }
const FILES = [["build.md", "agents"], ["plan.md", "agents"], ["remember.md", "commands"]]

// What would change. Nothing is written here.
export async function plan() {
  const here = await installed()
  const settings = readJson(SETTINGS, {})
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
  fill(settings.providers, "ollama", OLLAMA, "Ollama on this PC")
  settings.providers.ollama.models ??= {}
  const list = settings.providers.ollama.models
  const sizes = []
  const known = here.map(bestFor).filter(Boolean)
  for (const { setting, fits } of known) {
    const { limit, ...values } = clean(setting.opencode)
    if (list[setting.model] === undefined) {
      const own = measured(setting.model)
      const k = own ? recommend(own) : fits ? setting.context : CAREFUL
      sizes.push([setting.model, k])
      changes.push(`${values.name ?? setting.model}: "${setting.name}" by ${setting.by}, ${k}k context`)
      list[setting.model] = { ...values, limit: { context: CAREFUL * 1024, output: limit?.output ?? 4096 } }
    } else for (const [key, value] of Object.entries(values)) if (key !== "name") fill(list[setting.model], key, value, `${values.name ?? setting.model}: ${key}`)
  }
  // Without this, OpenCode starts with the first model of its list, and that is an online one.
  const [first] = known.toSorted((a, b) => b.fits - a.fits || TESTED.indexOf(a.setting.tested) - TESTED.indexOf(b.setting.tested))
  if (settings.model !== undefined) kept.push("The model for new chats")
  else if (first) {
    settings.model = `ollama/${first.setting.model}`
    changes.push(`New chats start with ${first.setting.opencode?.name ?? first.setting.model} on this PC, not with an online model`)
  }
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
    const isNew = !existsSync(path.join(FOLDER, folder, name))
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
      const now = readJson(SETTINGS) // a half finished model goes out again, so the next "Set up this PC" finishes it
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

// Variants that came with an earlier shared setting are replaced. Everything else was made by the user and always stays.
function mix(model, before = [], wanted = []) {
  const shared = [...STARTERS, ...settings().filter((s) => s.model === model && !s.own).flatMap((s) => clean(s.opencode).variants ?? [])]
  const mine = before.filter((v) => !shared.some((s) => isDeepStrictEqual(s, v)))
  return [...wanted.filter((v) => !mine.some((m) => m.id === v.id)), ...mine]
}

// Writes the values of one model. Gives back the names of variants that are new for this person.
async function write(model, values, context) {
  if (!(await installed()).includes(model)) throw new Error(`This setting needs another model. Run this first: ollama pull ${model}`)
  const file = readJson(SETTINGS, {})
  backup()
  file.providers ??= {}
  file.providers.ollama ??= structuredClone(OLLAMA)
  const list = (file.providers.ollama.models ??= {})
  const before = list[model]
  const { limit, ...wanted } = clean(values)
  // The values of the last setting go. What no setting can contain was written by the user and stays.
  const { body, settings: how, ...rest } = before ?? {}
  const own = foreign({ body, settings: how })
  for (const [key, one] of Object.entries(own)) wanted[key] = { ...one, ...wanted[key] }
  const variants = mix(model, before?.variants, wanted.variants)
  // The two ready ones come only once. Who deletes them does not get them back
  wanted.variants = variants.length || before?.variants || wanted.variants ? variants : starters(wanted.body?.temperature)
  list[model] = { ...rest, ...wanted, limit: { context: CAREFUL * 1024, output: 4096, ...before?.limit, ...limit } }
  writeJson(SETTINGS, file)
  if (!before?.modelID || before.limit?.context !== context * 1024 || !isDeepStrictEqual(extras(before), extras(list[model]))) await setSize(model, context)
  return wanted.variants.map((v) => v.id).filter((id) => !before?.variants?.some((v) => v.id === id))
}

export async function use(setting) {
  const news = await write(setting.model, setting.opencode, setting.context)
  saveConfig({ setting: setting.id })
  return news
}

// The working setting: every change is used right away and survives a restart, but no saved setting is touched.
export const work = (model, { context, ...values }) => write(model, fill(start(model).opencode, values), context)

// The saved setting a model came from, and if the values were changed since then.
export function origin(model, now) {
  const setting = settings().find((s) => s.id === config().setting && s.model === model)
  if (!setting) return
  const { body, settings: how } = clean(setting.opencode)
  return { setting, changed: now.context !== setting.context || now.temperature !== body?.temperature || now.thinking !== how?.reasoningEffort }
}

// The models in Ollama, without the small entries that only stand for a context size.
export async function choices() {
  const list = Object.entries(readJson(SETTINGS, {}).providers?.ollama?.models ?? {})
  const entries = list.flatMap(([id, m]) => [m.disabled && id, m.modelID !== id && m.modelID])
  return (await installed()).filter((name) => !entries.includes(name))
}

// The local models that are set up.
export const models = () => Object.entries(readJson(SETTINGS, {}).providers?.ollama?.models ?? {}).filter(([, m]) => m.limit?.context && !m.disabled).map(([id]) => id)

// Changes the entry of one model.
export function change(model, how) {
  const file = readJson(SETTINGS)
  backup()
  how(file.providers.ollama.models[model])
  writeJson(SETTINGS, file)
}

// What a new setting starts with: what this model uses now, or the best shared setting, or careful values.
export function start(model) {
  const entry = readJson(SETTINGS, {}).providers?.ollama?.models?.[model]
  const best = entry ? undefined : bestFor(model)?.setting
  const opencode = clean(entry ?? best?.opencode)
  const now = entry?.limit?.context
  return { model, context: now ? Math.round(now / 1024) : (best?.context ?? CAREFUL), temperature: opencode.body?.temperature, thinking: opencode.settings?.reasoningEffort, opencode }
}

// Two people may use the same name, one person may not.
export const taken = (name) => settings().some((s) => s.own && short(s.name) === short(name))

// Only the values of the model and the size of the card. No path, no address, no key.
// `old` is an own setting that gets the new values. Its results are left out, they belong to the values before.
export function save({ name, by, model, memory, context, opencode, old, ...values }) {
  if (!old && taken(name)) throw new Error(`You already have a setting called "${name}".`)
  const here = card()
  const speed = measured(model)
  const id = old ? old.id.slice("my/".length) : `${short(by)}-${short(name)}`
  const file = path.join(SHELF, `${id}.json`)
  const filled = fill(opencode, values)
  const one = { name, by, model, ...(here.known && { card: here.name }), memory, context, tested: "a little", notes: old?.notes ?? "", opencode: { ...filled, variants: filled.variants ?? starters(filled.body?.temperature) }, ...(speed && { speed }) }
  writeJson(file, one)
  saveConfig({ name: by, ...(!here.known && { memory }) })
  return { file, setting: { ...one, id: `my/${id}`, own: true } }
}
