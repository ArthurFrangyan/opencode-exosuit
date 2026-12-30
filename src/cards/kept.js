// The functions of each model, kept in exosuit.json. Not in OpenCode's settings: without this package nothing of it is left over.
//   functions.models    { "qwen3.5:4b": { helpers: "off" } }
//   functions.skills    the skills the AI may choose from, by their names. Missing: nobody decided yet
//   functions.opened    true if skills were allowed from here. Then all other models still do not get them
import { backup, readJson, SETTINGS, writeJson } from "../home.js"
import { config, saveConfig } from "../config.js"
import { entryOf } from "../setup/place.js"
import { cleanFunctions, given } from "./functions.js"

const all = () => config().functions ?? {}
const keep = (change) => saveConfig({ functions: { ...all(), ...change } })

export const functionsOf = (model) => given(all().models?.[model], entryOf(model))
export const chosenSkills = () => (Array.isArray(all().skills) ? all().skills.filter((x) => typeof x === "string") : undefined)
export const opened = () => all().opened === true
export const keepSkills = (skills) => keep({ skills })

export function keepFunctions(model, functions) {
  const { [model]: _, ...others } = all().models ?? {}
  const now = cleanFunctions(functions)
  if (!now && !_) return
  const models = now ? { ...others, [model]: now } : others
  keep({ models })
  if (opened() && !Object.values(models).some((f) => f?.skills === "ai")) closeSkills() // the last model that needed the line
}

// The skills that did not come with OpenCode or from its own folders, but from other AI programs.
export const origin = (file = "") => {
  const place = file.replaceAll("\\", "/")
  if (/\/\.claude\//.test(place)) return "Claude"
  if (/\/\.agents\//.test(place)) return ".agents"
}
// What the AI may choose from. As long as nobody decided, that is everything except the skills of other programs: nobody asked for them here.
export const forAI = (skills, chosen = chosenSkills()) => skills.filter((s) => s.description && s.autoinvoke !== false && (chosen ? chosen.includes(s.id) : !origin(s.path)))
export const skillTokens = (s) => Math.round((`${s.id}${s.name}${s.description}`.length + 90) / 4.5) // its lines in the instructions

// One line in opencode.json that lets the modes use skills. Only when the person asked for it, and always with a backup.
const LINE = { action: "skill", resource: "*", effect: "allow" }
const isLine = (rule) => Object.entries(LINE).every(([key, value]) => rule?.[key] === value)
export function openSkills() {
  const file = readJson(SETTINGS, {})
  backup()
  writeJson(SETTINGS, { ...file, permissions: [...(file.permissions ?? []), LINE] })
  keep({ opened: true })
}
export function closeSkills() {
  const file = readJson(SETTINGS, {})
  const at = (file.permissions ?? []).findLastIndex(isLine)
  if (at >= 0) {
    backup()
    writeJson(SETTINGS, { ...file, permissions: file.permissions.toSpliced(at, 1) })
  }
  keep({ opened: undefined })
}
