// The list of modes: which ones there are, their order, their colors, and which ones Shift+Tab leaves out.
// Color and "hidden" are lines in the file of the mode (folder "agents"), so OpenCode reads them itself.
// OpenCode has no order for modes, so that one is in our own file exosuit.json, and index.js brings them into it.
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { config, saveConfig } from "../config.js"
import { backup, FOLDER, readJson, SETTINGS, writeJson } from "../home.js"

export const STANDARD = { manual: "#5F90EA", "accept-edits": "#9F80E3", auto: "#BA8C2F", plan: "#36A086" }
// Calm colors, about equally bright, readable on dark and light. No red, that looks like an error. Any other color can be typed.
export const COLORS = {
  blue: "#5F90EA", sky: "#329BCF", turquoise: "#35A0A0", green: "#36A086", leaf: "#69A041", yellow: "#BA8C2F",
  orange: "#D17D3C", pink: "#D56FAB", violet: "#BC76D4", purple: "#9F80E3", gray: "#8D929A",
}
const OLD = { build: "manual" } // the hidden old name of Manual. It gets the same color and is never in the list

const file = (id) => path.join(FOLDER, "agents", `${id}.md`)
const LINES = { color: /^color:.*$/m, hidden: /^hidden:.*\r?\n/m }
const head = (text) => text.match(/^---\r?\n[\s\S]*?\r?\n---/)?.[0] // the settings at the top. The text below is never touched

export const title = (id) => id.replace(/(^|-)[a-z]/g, (x) => x.toUpperCase())
export const nameOf = (color) => Object.keys(COLORS).find((n) => COLORS[n] === color) ?? color
export const tidy = (text) => (/^#?[0-9a-f]{6}$/i.test(text) ? `#${text.replace("#", "").toUpperCase()}` : undefined)

// One mode, or undefined if there is no such file or it is no mode.
export function read(id) {
  try {
    const top = head(readFileSync(file(id), "utf8"))
    if (!top || /^mode:\s*subagent\s*$/m.test(top) || /^disabled:\s*true\s*$/m.test(top)) return
    return { id, color: tidy(top.match(LINES.color)?.[0].replace(/^color:|["'\s]/g, "") ?? "") ?? "", hidden: /^hidden:\s*true\s*$/m.test(top) }
  } catch {}
}

// Is this mode made by us? Someone may have had an own mode with the same name before, for example "auto". That one works as it did without us.
export function ours(id) {
  try {
    return /^# opencode-exosuit /m.test(head(readFileSync(file(id), "utf8")))
  } catch {
    return false
  }
}

const inOrder = (list, first) => [...first.filter((id) => list.includes(id)), ...list.filter((id) => !first.includes(id))]

// All modes, hidden ones too. The chosen order first, then ours, then the user's own by their names.
export function modes() {
  let files = []
  try {
    files = readdirSync(path.join(FOLDER, "agents")).filter((name) => name.endsWith(".md")).map((name) => name.slice(0, -3)).sort()
  } catch {} // no folder yet
  const all = files.map(read).filter((m) => m && !(m.hidden && OLD[m.id]))
  const saved = config().modes
  const ids = inOrder(inOrder(all.map((m) => m.id), Object.keys(STANDARD)), Array.isArray(saved) ? saved : [])
  return ids.map((id) => all.find((m) => m.id === id))
}

// Everything as it was at the beginning. The user's own modes keep their color.
export const standard = (list) => inOrder(list.map((m) => m.id).sort(), Object.keys(STANDARD)).map((id) => ({ id, color: STANDARD[id] ?? list.find((m) => m.id === id).color, hidden: false }))

function write(id, { color, hidden }) {
  const text = readFileSync(file(id), "utf8")
  const top = head(text)
  const add = (to, line) => to.replace(/^---(\r?\n)/, `---$1${line}$1`)
  const line = `color: "${color}"`
  let next = !color ? top : LINES.color.test(top) ? top.replace(LINES.color, line) : add(top, line)
  if (hidden !== undefined) next = next.replace(LINES.hidden, "")
  if (hidden) next = add(next, "hidden: true")
  if (next !== top) writeFileSync(file(id), next + text.slice(top.length))
}

// Saves the whole list. The first visible mode is the one new chats start in. Gives back if anything was changed.
export function save(list) {
  const before = modes()
  const first = list.find((m) => !m.hidden)
  if (!first) throw new Error("One mode has to stay visible.")
  for (const m of list) {
    const old = before.find((b) => b.id === m.id)
    if (old.color !== m.color || old.hidden !== m.hidden) write(m.id, m)
    for (const [name, now] of Object.entries(OLD)) if (now === m.id && read(name)?.hidden) write(name, { color: m.color })
  }
  const ids = list.map((m) => m.id)
  const moved = ids.join() !== before.map((m) => m.id).join()
  if (moved) saveConfig({ modes: ids })
  const settings = readJson(SETTINGS, {})
  const start = settings.default_agent !== first.id
  if (start) {
    backup()
    writeJson(SETTINGS, { ...settings, default_agent: first.id })
  }
  return moved || start || list.some((m) => JSON.stringify(m) !== JSON.stringify(before.find((b) => b.id === m.id)))
}
