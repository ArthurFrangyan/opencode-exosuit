// Another place for our own files. It counts when OpenCode is opened again: until then everything goes on in the old one, and the old one is never deleted.
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import { backup, FOLDER, HOME, homeNow, isOurs, readJson, SETTINGS, USUAL, writeJson } from "../home.js"

const RUNNING = ["card.json", "llama.json", "llama-run.ini", "llama.log"] // only true for the programs that run right now
const COMFYUI = "comfyui.json" // how ComfyUI is opened. Only one folder may have it: the other one would belong to another OpenCode
// What the person set, and what was measured on this PC. It always comes along: without it nobody knows where llama.cpp is, and no model answers.
const CHOICES = ["exosuit.json", "my-card.json", "guards.json", "llama-choices.json", "llama-needs.json", "llama-speed.json", "llama-chats.json", "models", "settings", "workflows"]
const REMEMBER = path.join(FOLDER, "commands", "remember.md")
const slashes = (file) => file.replaceAll("\\", "/")
const same = (a, b) => path.relative(a, b) === ""
const inside = (folder, other) => !path.relative(other, folder).startsWith("..") && !path.isAbsolute(path.relative(other, folder))

// Files of ours that are there from before
export const used = (folder) => existsSync(path.join(folder, "exosuit.json")) || existsSync(path.join(folder, "INDEX.md"))

export function sizeOf(folder) {
  try {
    return readdirSync(folder, { recursive: true, withFileTypes: true }).reduce((sum, one) => sum + (one.isFile() ? (statSync(path.join(one.parentPath, one.name), { throwIfNoEntry: false })?.size ?? 0) : 0), 0)
  } catch {
    return 0 // not there yet
  }
}

// Can our files be there? Throws a sentence for the person.
export function check(folder) {
  if (process.env.EXOSUIT_HOME) throw new Error("The variable EXOSUIT_HOME decides this place, so it can not be changed here.")
  if (!readJson(SETTINGS, {}).plugins?.some(isOurs)) throw new Error(`This package does not stand in ${path.basename(SETTINGS)}, so its place can not be written down.`)
  if (same(folder, HOME)) return
  if (inside(folder, HOME) || inside(HOME, folder)) throw new Error("One of the two folders would be inside of the other. Choose a folder beside it.")
  const news = !existsSync(folder) && !existsSync(path.dirname(folder)) ? path.dirname(folder) : undefined
  if (news) throw new Error(`There is no folder ${news}`)
  try {
    mkdirSync(folder, { recursive: true })
    rmdirSync(mkdtempSync(path.join(folder, "test-")))
  } catch {
    throw new Error(`Nothing can be written into ${folder}`)
  }
}

// copy: the notebook, the notes of the chats and the backups come along too. What is already there is never written over. ComfyUI stays connected in any case.
export function moveTo(folder, { copy = false } = {}) {
  check(folder)
  const before = homeNow()
  if (same(folder, before)) return
  const along = (file) => {
    const [name] = path.relative(HOME, file).split(path.sep)
    return !name || (copy ? ![...RUNNING, COMFYUI].includes(name) : CHOICES.includes(name))
  }
  if (!same(folder, HOME)) cpSync(HOME, folder, { recursive: true, force: false, filter: along }) // back to where it is now: everything is there
  if (existsSync(path.join(before, COMFYUI)) && !existsSync(path.join(folder, COMFYUI))) {
    copyFileSync(path.join(before, COMFYUI), path.join(folder, COMFYUI))
    rmSync(path.join(before, COMFYUI))
  }
  const [from, to] = [before, folder].map((home) => slashes(path.join(home, "INDEX.md")))
  if (!existsSync(to)) writeFileSync(to, "# Notebook\n\nFacts about the user. `/remember` adds a line.\n\n")
  const settings = readJson(SETTINGS)
  backup()
  settings.plugins = settings.plugins.map((entry) => {
    if (!isOurs(entry)) return entry
    const { package: name, options: { home, ...options } = {}, ...rest } = typeof entry === "string" ? { package: entry } : entry
    const all = { ...options, ...(!same(folder, USUAL) && { home: slashes(folder) }) }
    return Object.keys(all).length ? { package: name, ...rest, options: all } : Object.keys(rest).length ? { package: name, ...rest } : name
  })
  if (settings.instructions) settings.instructions = settings.instructions.map((file) => (slashes(file) === from ? to : file))
  writeJson(SETTINGS, settings)
  // The command /remember says where the notebook is
  if (existsSync(REMEMBER)) writeFileSync(REMEMBER, readFileSync(REMEMBER, "utf8").replaceAll(from, to))
}
