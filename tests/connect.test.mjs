import assert from "node:assert/strict"
import { existsSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import http from "node:http"
import path from "node:path"
import { test } from "node:test"
import { freePort, home, project } from "./fake.mjs"

const folder = home()
process.env.APPDATA = path.join(folder, "appdata") // the lists of the desktop apps, so that the ones of this PC do not count
const { comfyui } = await import("../src/engines/comfyui.js")
const { connect, connected, disconnect, find, place, read, renew } = await import("../src/engines/comfyui-connect.js")
const { config } = await import("../src/config.js")

const HOME = process.env.EXOSUIT_HOME
const HOW = path.join(HOME, "comfyui.json")
const only = { skip: process.platform !== "win32" && "start files with .bat are only for Windows" }
const COMFY = { "main.py": "", "comfy/x.py": "", "custom_nodes/x.py": "" }
const inside = (name, files) => Object.fromEntries(Object.entries(files).map(([file, text]) => [`${name}/${file}`, text]))

// Like the portable ComfyUI: Python and the start files are beside it
function portable(name, files) {
  const root = path.join(folder, name)
  project(root, { "python_embeded/python.exe": "", ...inside("ComfyUI", COMFY), ...files })
  return root
}
const old = (file) => utimesSync(file, new Date(2020, 1, 1), new Date(2020, 1, 1))
const look = async (name, ports = []) => (await find({ folders: [path.join(folder, name)], ports })).sort((a, b) => a.folder.localeCompare(b.folder))

// An open ComfyUI, as far as we ask it
async function open({ argv, nodes }) {
  const port = await freePort()
  const server = http.createServer((request, answer) => {
    const said = { "/system_stats": { system: { argv } }, "/queue": { queue_running: [], queue_pending: [] }, ...(nodes && { "/internal/folder_paths": { custom_nodes: [nodes] } }) }[request.url]
    answer.writeHead(said ? 200 : 404).end(JSON.stringify(said ?? {}))
  })
  await new Promise((done) => server.listen(port, "127.0.0.1", done))
  return { port, close: () => (server.closeAllConnections(), new Promise((done) => server.close(done))) }
}

test("a start file is understood, or nobody guesses", only, () => {
  const root = portable("read", { "venv/Scripts/python.exe": "" })
  const file = path.join(root, "start.bat")
  const say = (text) => (writeFileSync(file, text.replaceAll("\n", "\r\n")), read(file))

  const plain = say("@echo off\n.\\python_embeded\\python.exe -s ComfyUI\\main.py --windows-standalone-build --lowvram\necho If you see this, a | b\npause")
  assert.deepEqual([plain.name, plain.command, plain.options, plain.folder, plain.env], ["start.bat", [path.join(root, "python_embeded", "python.exe"), "-s", "ComfyUI\\main.py", "--windows-standalone-build", "--lowvram"], ["--windows-standalone-build", "--lowvram"], root, {}])

  const rich = say('@echo off\nrem mine\nset "HF_HOME=D:\\my files"\nset MORE=--port 8190\ncd /d "%~dp0ComfyUI"\ncall ..\\venv\\Scripts\\activate.bat\npython main.py %MORE% ^\n  --output-directory "D:\\my pictures" %*')
  assert.deepEqual([rich.command, rich.folder, rich.env], [[path.join(root, "venv", "Scripts", "python.exe"), "main.py", "--port", "8190", "--output-directory", "D:\\my pictures"], path.join(root, "ComfyUI"), { HF_HOME: "D:\\my files", MORE: "--port 8190" }])

  for (const text of [
    "git pull\n.\\python_embeded\\python.exe ComfyUI\\main.py",
    "if exist x (\n.\\python_embeded\\python.exe ComfyUI\\main.py\n)",
    ".\\python_embeded\\python.exe ComfyUI\\main.py > log.txt",
    "call conda activate comfy\npython ComfyUI\\main.py",
    ".\\gone\\python.exe ComfyUI\\main.py",
    "echo nothing here",
  ]) assert.equal(say(text), undefined, text)
})

test("every ComfyUI is found, with the ways to open it, and nothing is written", only, async () => {
  const START = ".\\python_embeded\\python.exe -s ComfyUI\\main.py"
  const one = portable("disk/a/portable", { "run_nvidia_gpu.bat": `${START}\r\npause`, "mine.bat": `${START} --lowvram`, "other.bat": "echo hello", "without.bat": `${START} --disable-all-custom-nodes` })
  old(path.join(one, "run_nvidia_gpu.bat"))
  portable("disk/b", { "update.bat": `git pull\r\n${START}` })
  project(path.join(folder, "disk/c/own"), { ...COMFY, ".venv/Scripts/python.exe": "" })
  project(path.join(folder, "disk/no"), { "main.py": "", "comfy/x.py": "" })
  project(path.join(folder, "disk/node_modules/hidden"), COMFY)
  project(path.join(folder, "disk/app/resources"), { "app.asar": "", ...inside("ComfyUI", COMFY) })
  const heard = []
  const places = (await find({ folders: [path.join(folder, "disk")], ports: [], hear: (now) => heard.push(now.length) })).sort((a, b) => a.folder.localeCompare(b.folder))
  assert.deepEqual(heard, [1, 2, 3])
  assert.deepEqual(places.map((p) => path.relative(folder, p.folder)), ["disk\\a\\portable\\ComfyUI", "disk\\b\\ComfyUI", "disk\\c\\own"])
  const [a, b, c] = places
  assert.deepEqual(a.starts.map((s) => [s.name, s.options]), [["mine.bat", ["--lowvram"]], ["run_nvidia_gpu.bat", []]], "the one that was changed last is first, and one that switches our file off is left out")
  assert.deepEqual(b.starts, [], "it updates first, so its start is not known")
  assert.deepEqual(c.starts, [{ name: "main.py", command: [path.join(c.folder, ".venv", "Scripts", "python.exe"), "main.py"], options: [], folder: c.folder, env: {} }])
  assert.ok(!existsSync(HOW) && !existsSync(path.join(a.nodes, "exosuit")))
  await assert.rejects(find({ folders: [path.join(folder, "disk")], ports: [], signal: AbortSignal.abort() }), { name: "AbortError" })
})

test("an open ComfyUI says itself where it is, and with which start file it was opened", only, async () => {
  const root = portable("on", { "a.bat": ".\\python_embeded\\python.exe -s ComfyUI\\main.py --lowvram", "b.bat": ".\\python_embeded\\python.exe -s ComfyUI\\main.py" })
  old(path.join(root, "b.bat"))
  const nodes = path.join(root, "ComfyUI", "custom_nodes")
  const like = await open({ argv: ["ComfyUI\\main.py", "--disable-auto-launch"], nodes })
  const [known] = await look("on", [like.port])
  await like.close()
  assert.deepEqual([known.open, known.starts.map((s) => [s.name, s.now])], [true, [["b.bat", true], ["a.bat", undefined]]])

  // ComfyUI does not promise the question for its folders
  const without = await open({ argv: [path.join(root, "ComfyUI", "main.py")] })
  assert.equal((await find({ folders: [], ports: [without.port] }))[0].nodes, nodes)
  await without.close()
})

test("an open ComfyUI is known, also with options of no start file and where we do not look", only, async () => {
  const root = portable("away", { "a.bat": ".\\python_embeded\\python.exe -s ComfyUI\\main.py --lowvram" })
  const nodes = path.join(root, "ComfyUI", "custom_nodes")
  const other = await open({ argv: ["ComfyUI\\main.py", "--cpu"], nodes })
  const [place] = await find({ folders: [], ports: [other.port] })
  await other.close()
  assert.deepEqual([place.open, place.nodes, place.starts.length], [true, nodes, 2])
  const [start] = place.starts
  assert.deepEqual([start.now, start.name, start.options, start.folder, start.command.at(-2)], [true, undefined, ["--cpu"], root, "ComfyUI\\main.py"])
  assert.equal(start.command[0].toLowerCase(), process.execPath.toLowerCase(), "the program that has this port")
})

test("the desktop apps are found through their own lists, and their start is left to them", async () => {
  if (process.platform !== "win32") return
  const base = path.join(folder, "documents/ComfyUI")
  project(base, { "custom_nodes/x.py": "", ".venv/Scripts/python.exe": "" })
  const build = path.join(folder, "builds/one")
  project(build, { ...inside("ComfyUI", COMFY), "start.bat": "python ComfyUI\\main.py" })
  project(process.env.APPDATA, { "ComfyUI/config.json": JSON.stringify({ basePath: base }), "Comfy Desktop/installations.json": JSON.stringify([{ id: "cloud" }, { installPath: build }, { installPath: path.join(folder, "gone") }]) })
  const places = await find({ folders: [path.join(folder, "builds")], ports: [] })
  rmSync(process.env.APPDATA, { recursive: true })
  assert.deepEqual(places, [base, path.join(build, "ComfyUI")].map((root) => ({ folder: root, nodes: path.join(root, "custom_nodes"), open: false, starts: [] })))
})

test("connecting writes our file, the start and the part, and says what has to be opened again", () => {
  const root = path.join(folder, "connect")
  project(root, { ...COMFY, "python.exe": "" })
  const place = { folder: root, nodes: path.join(root, "custom_nodes"), open: true }
  const start = { name: "a.bat", command: [path.join(root, "python.exe"), "main.py", "--lowvram"], options: ["--lowvram"], folder: root, env: { A: "1" } }
  assert.deepEqual([connected(), config().parts.controller], [undefined, false])
  assert.deepEqual(connect(place, start), { comfyui: true, opencode: true })
  const file = path.join(place.nodes, "exosuit", "__init__.py")
  assert.match(readFileSync(file, "utf8"), /opencode-exosuit/)
  assert.equal(readFileSync(path.join(place.nodes, "exosuit", "home.txt"), "utf8"), HOME)
  assert.deepEqual(JSON.parse(readFileSync(HOW, "utf8")), { command: start.command, folder: root, env: { A: "1" }, nodes: place.nodes, chosen: true })
  assert.equal(config().parts.controller, true)
  assert.deepEqual(connected(), { nodes: place.nodes, command: start.command, folder: root, options: ["--lowvram"], env: { A: "1" }, gone: false, waits: false })
  assert.deepEqual(connect(place, start), { comfyui: false, opencode: false }, "nothing is new")

  writeFileSync(file, '"""opencode-exosuit, an older one"""')
  assert.deepEqual(connect(place), { comfyui: true, opencode: false })
  assert.deepEqual(connected().options, ["--lowvram"], "without a start the one from before stays")

  rmSync(path.join(root, "main.py"))
  assert.equal(connected().gone, true)
  const other = { nodes: path.join(folder, "other"), open: false }
  project(other.nodes, { "exosuit/__init__.py": "# of somebody else" })
  assert.throws(() => connect(other), /already called "exosuit"/)
  assert.equal(readFileSync(path.join(other.nodes, "exosuit", "__init__.py"), "utf8"), "# of somebody else")
})

// A ComfyUI with our file in it
function one(name) {
  const root = path.join(folder, name)
  project(root, { ...COMFY, "python.exe": "" })
  const nodes = path.join(root, "custom_nodes")
  const ours = path.join(nodes, "exosuit")
  return { root, nodes, ours, file: path.join(ours, "__init__.py"), home: path.join(ours, "home.txt"), start: { command: [path.join(root, "python.exe"), "main.py"], folder: root, env: {} } }
}

test("a chosen folder: the ComfyUI in it or a little below it, or a sentence why not", async () => {
  const away = path.join(folder, "chosen")
  project(away, { ...inside("nvidia/portable/ComfyUI", COMFY), ...inside("two/a", COMFY), ...inside("two/b", COMFY), "empty/x.txt": "", "deep/a/b/c/x.txt": "" })
  const comfy = path.join(away, "nvidia", "portable", "ComfyUI")
  for (const chosen of [comfy, path.dirname(comfy), path.join(away, "nvidia"), `${comfy}${path.sep}`]) {
    const { folder: root, nodes, open: on, starts } = await place(chosen, { ports: [] })
    assert.equal(path.relative(root, comfy), "", chosen)
    assert.deepEqual([path.relative(nodes, path.join(comfy, "custom_nodes")), on, starts], ["", false, []])
  }
  const says = (name, what) => assert.rejects(place(path.join(away, name), { ports: [] }), (error) => error.message === what.replace("*", path.join(away, name)))
  await says("empty", "There is no ComfyUI in *")
  await says("gone", "There is no folder *")
  await says("empty/x.txt", "There is no folder *")
  await says("two", "There is more than one ComfyUI in *. Choose the folder of one of them")
  // Another one that is open somewhere else does not count
  const on = await open({ argv: [path.join(comfy, "main.py")] })
  await assert.rejects(place(path.join(away, "empty"), { ports: [on.port] }), /There is no ComfyUI in/)
  assert.equal((await place(comfy, { ports: [on.port] })).open, true)
  await on.close()
})

test("disconnecting takes out only what is from us", () => {
  const a = one("out")
  connect(a, a.start)
  project(a.ours, { "__pycache__/__init__.cpython-313.pyc": "" })
  disconnect()
  assert.deepEqual([existsSync(a.ours), existsSync(a.nodes), existsSync(HOW), connected()], [false, true, false, undefined])
  disconnect() // twice is no error

  connect(a, a.start)
  project(a.ours, { "mine.txt": "of the person" })
  disconnect()
  assert.deepEqual([existsSync(a.file), existsSync(a.home), existsSync(path.join(a.ours, "mine.txt"))], [false, false, true])

  connect(a, a.start)
  writeFileSync(a.file, "# of somebody else")
  assert.equal(connected(), undefined, "our file is not there any more")
  disconnect()
  assert.equal(readFileSync(a.file, "utf8"), "# of somebody else")
})

test("only one ComfyUI is connected. One without a known start waits until the person opens it", async () => {
  const [a, b] = [one("first"), one("second")]
  connect(a, a.start)
  connect(b)
  assert.deepEqual([existsSync(a.ours), existsSync(b.file)], [false, true])
  assert.deepEqual(connected(), { nodes: b.nodes, command: undefined, folder: undefined, options: undefined, env: undefined, gone: false, waits: true })
  await assert.rejects(comfyui.start(), /does not know yet how to open it.*open it once the way they always do.*only the user can change that/)
  rmSync(b.root, { recursive: true })
  assert.equal(connected().gone, true)
  disconnect()
})

test("our file is renewed before ComfyUI is opened, and knows where our files are now", () => {
  const a = one("renew")
  connect(a, a.start)
  const now = readFileSync(a.file, "utf8")
  const older = () => writeFileSync(a.file, '# opencode-exosuit, an older one')
  const seen = () => [readFileSync(a.file, "utf8") === now, readFileSync(a.home, "utf8")]
  older()
  renew()
  assert.deepEqual(seen(), [true, HOME])

  const before = path.join(folder, "before")
  project(before, { "x.txt": "" })
  writeFileSync(a.home, before)
  renew()
  assert.deepEqual(seen(), [true, HOME], "our files were moved")

  // Ours is only a copy of the folder of another OpenCode
  project(before, { "comfyui.json": "{}" })
  writeFileSync(a.home, before)
  older()
  renew()
  assert.deepEqual(seen(), [false, before])
  disconnect()
  assert.deepEqual([existsSync(a.file), existsSync(HOW)], [true, false])

  connect(a, a.start)
  rmSync(a.ours, { recursive: true })
  renew()
  assert.equal(existsSync(a.ours), false, "somebody took it out, so nobody puts it back")
  disconnect()
})

test("the AI is told what is wrong, and that only the user can change it", async () => {
  const USER = /Nothing was started, and only the user can change that.*do not try to open ComfyUI yourself/
  const says = async (what) => {
    const error = await comfyui.start().then(() => assert.fail("it was started"), (e) => e)
    assert.match(error.message, what)
    assert.match(error.message, USER)
  }
  rmSync(HOW, { force: true })
  await says(/not connected to OpenCode yet/)
  const a = one("says")
  connect(a, a.start)
  rmSync(a.ours, { recursive: true })
  await says(/not connected to OpenCode yet/)
  connect(a, { ...a.start, command: [path.join(folder, "gone", "python.exe"), "main.py"] })
  await says(/not in its old place any more/)

  const on = await open({ argv: [] })
  connect(a, { ...a.start, command: [process.execPath, "main.py", "--port", String(on.port)] })
  await comfyui.start() // our file may say its first word in a moment
  comfyui.silent = 0
  await says(/opened before it was connected/)
  await on.close()
})
