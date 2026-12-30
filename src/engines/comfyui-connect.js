// Finds ComfyUI on this PC and connects it with OpenCode, so that nobody has to copy a file or open ComfyUI first.
//   find({ hear, signal })   every ComfyUI there is, as a list of places. hear(places) each time there is one more. Only reads
//   place(folder, { signal }) the one in this folder, or in one of the two levels below it. If there is none, it throws a sentence for the person
//   connect(place, start)    writes our file into ComfyUI and remembers how it is opened. Gives back what has to be opened again before it works: { comfyui, opencode }
//                            Only one ComfyUI is connected, so our file leaves the one from before
//   connected()              { nodes, command, folder, options, env, gone, waits }. gone: ComfyUI is not there any more, waits: we do not know how it is opened until the person opens it once.
//                            Undefined: not connected, or somebody took our file out
//   renew()                  before ComfyUI is opened: puts the file of this version into it, and where our files are now
//   disconnect()             takes our file out again and forgets how it is opened. A ComfyUI that is open goes on with it until it is closed
// A place: { folder, nodes, open, starts }
//   folder   where its main.py is
//   nodes    its folder for add-ons
//   open     it is open right now
//   starts   how it can be opened: [{ name, now, command, options, folder, env }]. The one it is open with (`now`) comes first, then the start file that was changed last.
//            Empty: we cannot say it. Then it is enough to connect it: our file remembers it the next time the person opens ComfyUI.
import { execFile } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { readdir } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { isDeepStrictEqual, promisify } from "node:util"
import { config, saveConfig } from "../config.js"
import { HOME, PACKAGE, readJson, writeJson } from "../home.js"

const WINDOWS = process.platform === "win32"
const HOW = path.join(HOME, "comfyui.json")
const OURS = path.join(PACKAGE, "extras", "comfyui", "exosuit", "__init__.py")
const PORTS = [8188, 8000] // the usual one, and the one of the older desktop app
const LEVELS = 6 // Downloads/ComfyUI_windows_portable_nvidia/ComfyUI_windows_portable/ComfyUI of a user is the sixth folder below C:
const AT_ONCE = 64 // folders that are read at the same time
const SKIP = /^(windows|programdata|winsxs|recovery|system volume information|node_modules|site-packages|__pycache__|\.git|\$.*)$/i
const run = promisify(execFile)
const same = (a, b) => path.relative(a, b) === ""
const has = (names) => ["main.py", "comfy", "custom_nodes"].every((name) => names.has(name))
const powershell = async (script) => (await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}`], { windowsHide: true, timeout: 15000 })).stdout
const after = (options, name) => (options.includes(name) ? options[options.indexOf(name) + 1] : undefined)

// How a start file opens ComfyUI. Undefined if it does something we do not understand: then nobody guesses.
export function read(file) {
  const here = path.dirname(file)
  const env = {}
  let folder = here
  let python // the one of an environment that was switched on
  for (const raw of readFileSync(file, "utf8").replace(/\^\r?\n/g, " ").split(/\r?\n/)) {
    const line = raw.trim().replace(/^@/, "").replace(/%~dp0/gi, `${here}\\`).replace(/%\*|%\d/g, "").replace(/%(\w+)%/g, (_, name) => env[name.toUpperCase()] ?? process.env[name] ?? "").trim()
    if (!line || /^(:|(rem|echo|title|color|cls|chcp|setlocal|endlocal|pause)\b)/i.test(line)) continue
    const set = line.match(/^set\s+"?(\w+)=([^"]*)"?$/i)
    const into = line.match(/^(?:cd|chdir|pushd)\s+(?:\/d\s+)?"?([^"]+)"?$/i)
    const on = line.match(/^(?:call\s+)?"?([^"]*)[\\/]activate(?:\.bat)?"?$/i)
    if (set) env[set[1].toUpperCase()] = set[2]
    else if (into) folder = path.resolve(folder, into[1])
    else if (on) python = path.resolve(folder, on[1], "python.exe")
    else {
      const words = (line.match(/(?:"[^"]*"|[^\s"])+/g) ?? []).map((word) => word.replaceAll('"', ""))
      const at = words.findIndex((word) => /(^|[\\/])main\.py$/i.test(word))
      if (at < 1 || /[&|<>!]/.test(line.replace(/"[^"]*"/g, "")) || !words.slice(1, at).every((word) => word.startsWith("-"))) return
      const [own] = words
      const program = /[\\/]/.test(own) ? path.resolve(folder, /\.exe$/i.test(own) ? own : `${own}.exe`) : (python ?? own)
      if (path.isAbsolute(program) && !existsSync(program)) return
      return { name: path.basename(file), command: [program, ...words.slice(1)], options: words.slice(at + 1), folder, env, main: path.resolve(folder, words[at]) }
    }
  }
}

function startsOf(root) {
  const around = [root, path.dirname(root)]
  const files = WINDOWS ? around.flatMap((folder) => readdirSync(folder).filter((name) => /\.(bat|cmd)$/i.test(name)).map((name) => path.join(folder, name))) : []
  const about = files.map((file) => ({ file, ...statSync(file) })).filter(({ file, size }) => size < 65536 && /main\.py/i.test(readFileSync(file, "utf8")))
  const known = about.sort((a, b) => b.mtimeMs - a.mtimeMs).map(({ file }) => read(file)).filter((start) => start && same(path.dirname(start.main), root) && !start.options.includes("--disable-all-custom-nodes")) // with that our file would not run
  if (about.length) return known.map(({ main, ...start }) => start)
  // No start file, but an environment of its own: this is how the makers of ComfyUI say to open it
  const python = around.flatMap((folder) => ["venv", ".venv"].map((name) => path.join(folder, name, WINDOWS ? "Scripts/python.exe" : "bin/python"))).find((file) => existsSync(file))
  return python ? [{ name: "main.py", command: [python, "main.py"], options: [], folder: root, env: {} }] : []
}

// A ComfyUI that is open says itself where it is and with which options, whatever opened it. Undefined if none is at this port.
async function openAt(port) {
  const ask = (where) => fetch(`http://127.0.0.1:${port}${where}`, { signal: AbortSignal.timeout(2000) }).then((answer) => (answer.ok ? answer.json() : undefined)).catch(() => undefined)
  const argv = (await ask("/system_stats"))?.system?.argv
  if (!Array.isArray(argv) || !argv.length) return
  const [script, ...options] = argv
  const base = after(options, "--base-directory") ?? (path.isAbsolute(script) ? path.dirname(script) : undefined)
  const nodes = [...((await ask("/internal/folder_paths"))?.custom_nodes ?? []), ...(base ? [path.join(base, "custom_nodes")] : [])].find((folder) => existsSync(folder)) // the first question is not promised by ComfyUI, so there is a second way
  if (!nodes) return
  const main = path.isAbsolute(script) ? script : path.join(path.dirname(nodes), "main.py")
  const end = path.normalize(script)
  const folder = !path.isAbsolute(script) && main.endsWith(end) ? main.slice(0, -end.length - 1) : path.dirname(main)
  // Asking Windows for its program takes seconds, so only if no start file opens it like this
  async function start() {
    const { exe, line = "" } = await programAt(port).catch(() => ({}))
    const before = line.slice(0, Math.max(line.indexOf(script), 0)).match(/(?<=\s)-\w+(?=\s)/g) ?? [] // the options of Python itself
    return exe && { command: [exe, ...before, ...argv], options, folder, env: {} }
  }
  return { nodes, options, root: path.dirname(main), start }
}

async function programAt(port) {
  if (!WINDOWS) return {}
  return JSON.parse(await powershell(`$id = (Get-NetTCPConnection -State Listen -LocalPort ${port} | Select-Object -First 1).OwningProcess; Get-CimInstance Win32_Process -Filter "ProcessId=$id" | Select-Object @{n='exe';e={$_.ExecutablePath}}, @{n='line';e={$_.CommandLine}} | ConvertTo-Json -Compress`))
}

// The desktop apps of ComfyUI write down where they put it. They open it with many options of their own, so `starts` stays empty.
function apps() {
  const data = { win32: process.env.APPDATA, darwin: path.join(os.homedir(), "Library", "Application Support") }[process.platform] ?? path.join(os.homedir(), ".config")
  const list = (...where) => {
    try {
      return readJson(path.join(data ?? "", ...where), undefined)
    } catch {} // not there
  }
  const older = list("ComfyUI", "config.json")?.basePath
  const newer = list("Comfy Desktop", "installations.json")
  return [...(older ? [older] : []), ...(Array.isArray(newer) ? newer : []).filter((one) => one.installPath).map((one) => path.join(one.installPath, "ComfyUI"))].filter((folder) => existsSync(path.join(folder, "custom_nodes")))
}

// Where to look. No drives in the network and no sticks: that could take minutes.
async function drives() {
  if (!WINDOWS) return [os.homedir(), "/opt"]
  const names = await powershell("[IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq 'Fixed' -and $_.IsReady } | ForEach-Object Name").catch(() => "")
  return names.split(/\r?\n/).filter(Boolean).length ? names.split(/\r?\n/).filter(Boolean) : [`${process.env.SystemDrive ?? "C:"}\\`]
}

// Reads only the names of folders, level by level, so what lies near the top is found first.
async function search(folders, levels, found, signal) {
  for (let level = 0, now = folders; level <= levels && now.length; level++) {
    const next = []
    for (let i = 0; i < now.length; i += AT_ONCE) {
      signal?.throwIfAborted()
      await Promise.all(now.slice(i, i + AT_ONCE).map(async (folder) => {
        const list = await readdir(folder, { withFileTypes: true }).catch(() => []) // some may not be read
        if (has(new Set(list.map((one) => one.name)))) return found(folder)
        for (const one of list) if (one.isDirectory() && !SKIP.test(one.name)) next.push(path.join(folder, one.name))
      }))
    }
    now = next
  }
}

// `wanted(root)`: false for one that does not count
export async function find({ hear = () => {}, signal, folders, ports = PORTS, levels = LEVELS, wanted = () => true } = {}) {
  const places = []
  const seen = []
  const open = Promise.all(ports.map(openAt)).then((all) => all.filter(Boolean))
  const plain = (options) => options.filter((option) => option !== "--disable-auto-launch") // that one is from us
  async function add(root, nodes, app) {
    const on = (await open).find((one) => same(one.nodes, nodes))
    if (!wanted(root) || seen.some((one) => same(one, nodes))) return
    seen.push(nodes)
    const starts = app ? [] : startsOf(root)
    if (on) {
      const at = starts.findIndex((start) => isDeepStrictEqual(plain(start.options), plain(on.options)))
      const start = at >= 0 ? starts.splice(at, 1)[0] : await on.start()
      if (start) starts.unshift({ ...start, now: true })
    }
    places.push({ folder: root, nodes, open: !!on, starts })
    hear([...places])
  }
  const known = apps()
  for (const root of known) await add(root, path.join(root, "custom_nodes"), true)
  await Promise.all([
    open.then((all) => Promise.all(all.map((one) => add(one.root, one.nodes, false)))),
    (async () => {
      const waits = []
      await search(folders ?? (await drives()), levels, (root) => existsSync(path.join(root, "..", "app.asar")) || waits.push(add(root, path.join(root, "custom_nodes"), false)), signal) // beside app.asar lies the program of the older desktop app, its add-ons are somewhere else
      await Promise.all(waits)
    })(),
  ])
  return places
}

export async function place(folder, { signal, ports } = {}) {
  if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`There is no folder ${folder}`)
  const below = (root) => !/^\.\.([\\/]|$)/.test(path.relative(folder, root)) && !path.isAbsolute(path.relative(folder, root))
  const places = await find({ folders: [folder], levels: 2, wanted: below, signal, ports })
  const roots = new Set(places.map((one) => one.folder))
  if (!roots.size) throw new Error(`There is no ComfyUI in ${folder}`)
  if (roots.size > 1) throw new Error(`There is more than one ComfyUI in ${folder}. Choose the folder of one of them`)
  return places.find((one) => one.open) ?? places[0]
}

const text = (file) => {
  try {
    return readFileSync(file, "utf8")
  } catch {} // it is not there
}

function remembered() {
  const how = readJson(HOW, null)
  return how?.command || how?.nodes ? how : undefined
}
const mainOf = ({ command, folder }) => path.resolve(folder, command.find((word) => /(^|[\\/])main\.py$/i.test(word)) ?? "")
const optionsOf = ({ command }) => command.slice(command.findIndex((word) => /(^|[\\/])main\.py$/i.test(word)) + 1)
const nodesOf = (how) => how.nodes ?? path.join(after(optionsOf(how), "--base-directory") ?? path.dirname(mainOf(how)), "custom_nodes")
const isOurs = (folder) => !!text(path.join(folder, "__init__.py"))?.includes("opencode-exosuit")
// True: it belongs to another OpenCode, and ours is only a copy of its folder. If that one has nothing about ComfyUI any more, our files were moved
function ofAnother(folder) {
  const home = text(path.join(folder, "home.txt"))?.trim()
  return !!home && !same(home, HOME) && existsSync(path.join(home, path.basename(HOW)))
}

function write(folder) {
  try {
    mkdirSync(folder, { recursive: true })
    copyFileSync(OURS, path.join(folder, "__init__.py"))
    writeFileSync(path.join(folder, "home.txt"), HOME)
  } catch (error) {
    throw said(error, folder)
  }
}
const said = (error, folder) => new Error(["EPERM", "EACCES", "EROFS", "EBUSY"].includes(error.code) ? `Windows or another program does not let us write into ${folder}` : error.message)

// Only what is from us. Something of the person in the same folder stays, and then the folder too
function takeOut(nodes) {
  const folder = path.join(nodes, "exosuit")
  if (!isOurs(folder) || ofAnother(folder)) return
  const cache = path.join(folder, "__pycache__")
  try {
    const made = existsSync(cache) ? readdirSync(cache).filter((name) => /^__init__\..*\.pyc$/.test(name)).map((name) => path.join(cache, name)) : []
    for (const file of [...made, path.join(folder, "home.txt"), path.join(folder, "__init__.py")]) rmSync(file, { force: true })
    for (const one of [cache, folder]) if (existsSync(one) && !readdirSync(one).length) rmdirSync(one)
  } catch (error) {
    throw said(error, folder)
  }
}

export function connect({ nodes, open }, start) {
  const folder = path.join(nodes, "exosuit")
  const how = remembered()
  const last = how && nodesOf(how)
  const before = text(path.join(folder, "__init__.py"))
  if (before !== undefined && !before.includes("opencode-exosuit")) throw new Error(`Another add-on is already called "exosuit": ${folder}`)
  write(folder)
  if (start) writeJson(HOW, { command: start.command, folder: start.folder, env: start.env, nodes, chosen: true })
  else if (!last || !same(last, nodes)) writeJson(HOW, { nodes }) // our file adds the rest when the person opens it
  if (last && !same(last, nodes)) {
    try {
      takeOut(last)
    } catch {} // the new one is connected, that counts
  }
  const { parts } = config()
  if (!parts.controller) saveConfig({ parts: { ...parts, controller: true } })
  return { comfyui: !!open && before !== readFileSync(OURS, "utf8"), opencode: !parts.controller }
}

export function connected() {
  const how = remembered()
  if (!how) return
  const nodes = nodesOf(how)
  const { command, folder, env } = how
  const gone = !existsSync(nodes) || (!!command && (!existsSync(mainOf(how)) || (path.isAbsolute(command[0]) && !existsSync(command[0]))))
  if (!gone && !isOurs(path.join(nodes, "exosuit"))) return
  return { nodes, command, folder, options: command && optionsOf(how), env, gone, waits: !command }
}

export function renew() {
  const how = remembered()
  if (!how) return
  const folder = path.join(nodesOf(how), "exosuit")
  if (!isOurs(folder) || ofAnother(folder)) return
  if (text(path.join(folder, "__init__.py")) === text(OURS) && text(path.join(folder, "home.txt"))?.trim() === HOME) return
  try {
    write(folder)
  } catch {} // the one from before works too
}

export function disconnect() {
  const how = remembered()
  if (how) takeOut(nodesOf(how))
  rmSync(HOW, { force: true })
}
