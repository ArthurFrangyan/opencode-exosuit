// The recommended settings. Rule: only fill in what is missing. What someone chose before stays as it is and is named.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { setSize } from "../context-size/settings.js"
import { FOLDER, HOME, NOTEBOOK, PACKAGE, readJson, SETTINGS, writeJson } from "../home.js"
import { numbers, recommend } from "../profiles.js"

const OLLAMA = { name: "Ollama (this PC)", package: "@ai-sdk/openai-compatible", settings: { baseURL: "http://127.0.0.1:11434/v1", apiKey: "local" } }
const rule = (effect) => (action, resource = "*") => ({ action, resource, effect })
const [allow, ask, deny] = ["allow", "ask", "deny"].map(rule)
const OWN = ["note", "show", "recall", "part", "mark", "plan"].map((tool) => allow(tool)) // our own tools, they change nothing in the project
const notebook = NOTEBOOK.replaceAll("\\", "/")
// Every tool costs tokens, even if it is never used. So everything is off, except what a small model can handle.
const PERMISSIONS = [deny("*"), ask("webfetch"), ask("websearch"), allow("read"), ...OWN, allow("glob"), allow("grep"), ask("edit"), allow("question"), ask("external_directory"), allow("external_directory", notebook), ask("shell"), ask("read", "*.env"), ask("read", "*.env.*"), allow("read", "*.env.example")]
const COMPACTION = { auto: true, background: false, keep: { tokens: 0 }, buffer: 6000 }
const OUTPUT = { max_lines: 300, max_bytes: 12000 }
const FILES = [["build.md", "agents"], ["plan.md", "agents"], ["remember.md", "commands"]]

export const known = () => readdirSync(path.join(PACKAGE, "models")).filter((f) => f.endsWith(".json")).map((f) => readJson(path.join(PACKAGE, "models", f)))
export const address = () => readJson(SETTINGS, {}).providers?.ollama?.settings?.baseURL ?? OLLAMA.settings.baseURL

export async function installed() {
  const answer = await fetch(new URL("/api/tags", address())).catch(() => undefined)
  if (!answer?.ok) throw new Error("Ollama is not running. Start it and try again.")
  return (await answer.json()).models.map((m) => m.name)
}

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
  for (const model of known().filter((m) => here.includes(m.id))) {
    const isNew = list[model.id] === undefined
    if (isNew) {
      const from = numbers(model.id)
      const k = from ? recommend(from.sizes) : 16
      sizes.push([model.id, k])
      changes.push(`${model.name}: settings from our tests, ${k}k context`)
      list[model.id] = structuredClone(model.opencode)
    } else for (const [key, value] of Object.entries(model.opencode)) if (key !== "name" && key !== "limit") fill(list[model.id], key, value, `${model.name}: ${key}`)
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
  return { settings, sizes, files, changes, kept, unknown: here.filter((name) => !known().some((m) => m.id === name)) }
}

export async function apply({ settings, sizes, files }) {
  let backup
  if (existsSync(SETTINGS)) {
    backup = path.join(HOME, "backups", `opencode_${new Date().toISOString().replace(/[:.]/g, "-")}.json`)
    mkdirSync(path.dirname(backup), { recursive: true })
    copyFileSync(SETTINGS, backup)
  }
  mkdirSync(HOME, { recursive: true })
  if (!existsSync(NOTEBOOK)) writeFileSync(NOTEBOOK, "# Notebook\n\nFacts about the user. `/remember` adds a line.\n\n")
  for (const [name, folder] of files) {
    mkdirSync(path.join(FOLDER, folder), { recursive: true })
    writeFileSync(path.join(FOLDER, folder, name), readFileSync(path.join(PACKAGE, "setup-files", name), "utf8").replaceAll("{{NOTEBOOK}}", notebook))
  }
  writeJson(SETTINGS, settings)
  for (const [id, k] of sizes) await setSize(id, k)
  return backup
}
