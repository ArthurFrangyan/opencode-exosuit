// The pages of /exosuit: what stands on them for a new person, for somebody who has everything, and while something is not known yet.
import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { home } from "./fake.mjs"

home()
const { help, notes, programs, recipe, start, storage, wayOf, work, workflows } = await import("../src/start/lines.js")
const { wrap } = await import("../src/models/details.js")
const { read } = await import("../src/workflow/list.js")

const see = (lines) => Object.fromEntries(lines.map((l) => [l.name.trim(), l.value]))
const JOB = { name: "picture", about: "makes a picture", needs: "comfyui", wrong: [] }
const GIB = 1024 ** 3

test("the start page says how everything is, and what is missing", () => {
  const all = { model: { name: "Qwen3.5-4B Q4_K_M", variant: "Direct" }, modes: ["Manual", "Plan"], notes: { on: true, chats: 12 }, jobs: work([JOB, { ...JOB, name: "sound", needs: "nothing" }], () => ({ runs: [] }), false), state: { llama: { on: true }, comfy: {} }, storage: { models: 28 * GIB, own: 12 * 1024 ** 2 }, missing: 0 }
  assert.deepEqual(see(start(all)), { "AI model": "Qwen3.5-4B Q4_K_M, Direct", Modes: "Manual, Plan", Notes: "on, 12 chats", Workflows: "1 ready, 1 needs ComfyUI", Programs: "llama.cpp runs, ComfyUI not connected", Storage: "28.0 GB of models, 12 MB of notes", Help: "every command, and what it does" })
  const fresh = { modes: [], notes: { on: true, chats: 0 }, jobs: [], state: { ollama: { on: false }, comfy: {} }, storage: { models: 0, own: 300 }, missing: 1 }
  assert.deepEqual(see(start(fresh)), { "Set up": "1 thing missing", "AI model": "none yet", Notes: "on", Workflows: "none yet", Programs: "nothing runs, ComfyUI not connected", Storage: "nothing yet", Help: "every command, and what it does" })
  for (const l of start({ ...all, missing: 1 })) assert.ok(wrap(l.notes[0], 54).length <= 2, `${l.name}: a narrow and low window has room for two lines`)
  const waits = see(start({ ...all, state: { llama: {}, comfy: {} }, storage: {} }))
  assert.deepEqual([waits.Programs, waits.Storage], ["…", "…"], "not known yet")
})

test("notes: what is switched off as a part is not offered", () => {
  assert.deepEqual(see(notes({ long: true, earlier: false, facts: 1, chats: 0 })), { "Long chats": "on", "Earlier chats": "off", "Facts about you": "1 fact", "Saved notes": "none yet" })
  assert.ok(!("Earlier chats" in see(notes({ long: true, facts: 0, chats: 0 }))))
})

test("workflows: each one says what is missing, and how long it took", () => {
  const jobs = (comfy, run) => workflows(work([JOB], () => ({ runs: run ? [run] : [] }), comfy))[0]
  assert.equal(jobs(false).value, "needs ComfyUI")
  assert.equal(jobs(true).value, "ready")
  assert.match(jobs(true, { ok: true, seconds: 180 }).notes.join(" "), /took 3 minutes/)
  assert.match(jobs(true, { ok: false }).notes.join(" "), /failed/)
  assert.equal(workflows(work([{ ...JOB, wrong: ['the line "run:" is missing'] }], () => ({ runs: [] }), true))[0].notes[1], 'The line "run:" is missing.')
})

test("workflows: switching one off shows off, keeps allNotes for fixed height, and updates the start page", () => {
  const oneOff = work([JOB], () => ({ runs: [], off: true }), true)
  const [row] = workflows(oneOff)
  assert.equal(row.value, "off")
  assert.equal(row.notes[1], "Switched off. The AI does not see this workflow.")
  assert.equal(row.allNotes.length, 2)
  assert.equal(row.allNotes[0][1], "ComfyUI does the work. It opens by itself for this.")
  assert.equal(row.allNotes[1][1], "Switched off. The AI does not see this workflow.")
  const base = { modes: [], notes: { on: true, chats: 0 }, state: { ollama: { on: false }, comfy: { how: true } }, storage: { models: 0, own: 0 }, missing: 0 }
  assert.equal(see(start({ ...base, jobs: oneOff })).Workflows, "1 off")
  const mixed = work([JOB, { ...JOB, name: "sound", needs: "nothing" }], (w) => ({ runs: [], off: w.name === "picture" }), true)
  assert.equal(see(start({ ...base, jobs: mixed })).Workflows, "1 ready, 1 off")
})

test("the example for an AI that writes a workflow is one that works", () => {
  const example = /about:[^]*?English\n/.exec(recipe("D:\\mine"))[0]
  assert.deepEqual(read(`${example}\nmore`).wrong, [])
})

test("programs: ComfyUI in every state, and its ways to open in words", () => {
  const [gpu, cpu] = [{ name: "run_nvidia_gpu.bat", options: [], command: [] }, { name: "run_cpu.bat", options: ["--cpu"], command: [] }]
  const how = { nodes: path.join("D:", "ComfyUI", "custom_nodes") }
  const comfy = (now) => see(programs({ ollama: { on: true }, comfy: now }))
  assert.equal(comfy({ looking: true }).ComfyUI, "looking for it …")
  assert.equal(comfy({}).ComfyUI, "not found")
  assert.equal(comfy({ found: [{ folder: "D:/ComfyUI" }] }).ComfyUI, "found, not connected")
  assert.equal(comfy({ how: { ...how, gone: true } }).ComfyUI, "not there any more")
  assert.deepEqual(comfy({ how, here: { starts: [gpu, cpu] }, at: 1 }), { Ollama: "runs, no model loaded", ComfyUI: "connected", "Works on": "Processor, much slower", "End everything ...": "" })
  assert.equal(wayOf(gpu), "Graphics card")
  assert.equal(wayOf(gpu, [gpu, { ...gpu, name: "run_nvidia_gpu_2.bat" }]), "run_nvidia_gpu.bat", "two that would be called the same")
  assert.equal(wayOf({ name: "run_my_card.bat", options: ["--windows-standalone-build", "--lowvram"] }), "Graphics card, saves memory", "a file with a name of its own")
  assert.equal(wayOf({ options: ["--listen"] }, [gpu, { options: ["--listen"] }]), "the way it is open now")
  assert.equal(see(programs({ llama: { on: true, model: "a", name: "Qwen3.5-4B Q4_K_M" }, comfy: {} }))["llama.cpp"], "runs, Qwen3.5-4B Q4_K_M")

  const manualOn = programs({ ollama: { on: true }, comfy: { how, on: true, auto: true }, card: { has: "comfyui", waiting: ["llama"] } })
  assert.deepEqual(see(manualOn), { Ollama: "runs, no model loaded", ComfyUI: "connected, runs", "Auto-start": "on", "Graphics card": "ComfyUI, 1 waiting", "End everything ...": "" })
  assert.equal(manualOn.find((l) => l.key === "auto").allNotes.length, 2)
  assert.equal(manualOn.find((l) => l.key === "card").allNotes.length, 2)
  const manualOff = programs({ ollama: { on: true }, comfy: { how, on: false, auto: false }, card: {} })
  assert.equal(see(manualOff)["Auto-start"], "off")
  assert.equal(see(manualOff)["Graphics card"], "free")
})

test("storage: how many models, how large, and where", () => {
  const own = { folder: "D:/a", now: "D:/a", size: 5 }
  assert.deepEqual(see(storage({ llama: { count: 6, bytes: 28 * GIB, folders: [path.normalize("D:/gguf")] }, ollama: { off: true }, own })), { "Models for llama.cpp": "6, 28.0 GB", "Models for Ollama": "Ollama is not running", "Notes and choices": "less than 1 MB" })
  assert.equal(see(storage({ ollama: {}, own }))["Models for Ollama"], "…")
  assert.deepEqual([3, 187.4, 1750.2].map((n) => storage({ own: { ...own, free: n * GIB } })[0].notes[1]), ["3.0 GB are free on this drive.", "187 GB are free on this drive.", "1.7 TB are free on this drive."])
  assert.match(storage({ own: { ...own, folder: "E:/b" } })[0].notes[0], /when OpenCode is opened again/)
})

test("help: every part of the plugin has a line", async () => {
  const { PARTS } = await import("../src/config.js")
  const parts = Object.fromEntries(Object.keys(PARTS).map((name) => [name, name !== "controller"]))
  const lines = help(parts, { version: "1.2.3", licence: "MIT", page: "https://example.com" })
  assert.deepEqual(lines.map((l) => l.part).filter(Boolean).toSorted(), Object.keys(PARTS).toSorted())
  assert.equal(see(lines)["Taking turns"], "off")
  for (const l of lines) assert.ok(l.notes[0].length < 170, l.name)
})

test("a new ComfyUI is opened with the graphics card, not by accident with the processor", async () => {
  const { usual } = await import("../src/folders/places.js")
  const [cpu, gpu] = [{ name: "run_cpu.bat", options: ["--cpu"] }, { name: "run_nvidia_gpu.bat", options: [] }]
  assert.equal(usual([cpu, gpu]), gpu)
  assert.equal(usual([gpu, { ...cpu, now: true }]).name, cpu.name, "the way it is open now")
  assert.equal(usual([cpu]), cpu)
  assert.equal(usual([]), undefined, "nobody knows how it is opened")
})
