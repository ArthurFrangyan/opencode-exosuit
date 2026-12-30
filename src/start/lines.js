// What stands on the pages of /exosuit: the names, how everything is right now, and what each thing is for. What a line does stands in index.tsx, see page.tsx for the shape of a line.
import path from "node:path"
import { USUAL } from "../home.js"
import { above } from "../folders/typed.js"
import { gigabytes } from "../models/list.js"

const several = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const same = (a, b) => path.relative(a, b) === ""
const WAIT = "…"
const LITTLE = 1e6 // bytes. Nobody needs to know more about less than that

// ---- The first page ----

//   model    { name, variant }, undefined if there is none      modes   their names      notes   { on, chats }
//   jobs     from work()        state   the programs, see programs()      storage   { models, own } in bytes, undefined while nobody knows     missing   how many things are not set up
export function start({ model, modes, notes, jobs, state, storage, missing }) {
  const off = jobs.filter((j) => j.state === "off").length
  const bad = jobs.filter((j) => j.state !== "ready" && j.state !== "off")
  const ready = jobs.length - bad.length - off
  const runs = [state.llama?.on && "llama.cpp runs", state.ollama?.on && "Ollama runs", state.comfy.on && "ComfyUI runs"].filter(Boolean)
  const asleep = !runs.length && (state.llama || state.ollama) && "nothing runs"
  const waits = [state.llama, state.ollama].some((p) => p && p.on === undefined)
  return [
    ...(missing ? [{ key: "setUp", name: "Set up", value: `${several(missing, "thing")} missing`, notes: ["Shows first what would be added. Nothing of yours is changed, and there is a backup."] }] : []),
    { key: "ai", gap: Boolean(missing), name: "AI model", value: model ? [model.name, model.variant].filter(Boolean).join(", ") : "none yet", notes: ["Which AI answers, how freely it writes, and how much it can keep in mind."] },
    ...(modes.length ? [{ key: "modes", name: "Modes", value: modes.join(", "), notes: ["What the AI may do without asking you. Shift+Tab changes it in a chat. Here: color, order, hide one."] }] : []),
    { key: "notes", name: "Notes", value: `${notes.on ? "on" : "off"}${notes.chats ? `, ${several(notes.chats, "chat")}` : ""}`, notes: ["What the AI remembers: notes of long chats, your earlier chats, and facts you told it."] },
    { key: "work", name: "Workflows", value: jobs.length ? [ready && `${ready} ready`, bad.length && `${bad.length} ${bad.every((j) => j.state === "comfyui") ? `${bad.length === 1 ? "needs" : "need"} ComfyUI` : "not ready"}`, off && `${off} off`].filter(Boolean).join(", ") : "none yet", notes: ["Jobs the AI can start for you, for example a picture or a sound. Each one says what it needs."] },
    { key: "programs", name: "Programs", value: waits ? WAIT : [...runs, asleep, !state.comfy.how && "ComfyUI not connected"].filter(Boolean).join(", "), notes: ["What works for OpenCode on this PC. llama.cpp and Ollama run the AI, ComfyUI runs workflows."] },
    { key: "storage", name: "Storage", value: storage.models === undefined ? WAIT : [storage.models && `${gigabytes(storage.models)} of models`, storage.own > LITTLE && `${gigabytes(storage.own)} of notes`].filter(Boolean).join(", ") || "nothing yet", notes: ["Where everything is on your drives, and how much room it takes."] },
    { key: "help", name: "Help", value: "every command, and what it does", notes: ["Everything this plugin adds to OpenCode, in one list. Each part can be switched off."] },
  ]
}

// ---- Notes ----

export const notes = ({ long, earlier, facts, chats }) => [
  { key: "long", name: "Long chats", value: long ? "on" : "off", notes: ["While a chat gets long, notes are written about it, so nothing important is lost when it is shortened. It counts when OpenCode is opened again."] },
  ...(earlier === undefined ? [] : [{ key: "earlier", name: "Earlier chats", value: earlier ? "on" : "off", notes: ["May the AI look into your earlier chats of the same project, if a question needs it?"] }]),
  { key: "facts", gap: true, name: "Facts about you", value: facts ? several(facts, "fact") : "none yet", notes: ["The AI reads them in every chat. /remember adds one, for example: /remember I use Windows"] },
  { key: "chats", name: "Saved notes", value: chats ? several(chats, "chat") : "none yet", notes: ["One folder for each chat, with its notes and its plan. You can read them, and delete the ones you do not need."] },
]

// ---- Workflows ----

const NEEDS = { comfyui: "ComfyUI does the work. It opens by itself for this.", card: "It has a program of its own that uses the graphics card. The AI waits until it is done.", nothing: "It has a program of its own, and does not need the graphics card." }
const minutes = (seconds) => (seconds < 90 ? several(Math.max(1, Math.round(seconds)), "second") : several(Math.round(seconds / 60), "minute"))
const noteFor = (state, wrong, needs) =>
  state === "off" ? "Switched off. The AI does not see this workflow." : state === "wrong" ? `${wrong[0]}.`.replace(/^./, (c) => c.toUpperCase()) : state === "comfyui" ? "ComfyUI is not connected yet, see Programs." : NEEDS[needs]
// all: from workflow/list.js      kept(w): how its last runs went        comfy: ComfyUI is connected
export const work = (all, kept, comfy) =>
  all.map((w) => {
    const info = kept(w)
    const off = Boolean(info.off)
    const activeState = w.wrong.length ? "wrong" : w.needs === "comfyui" && !comfy ? "comfyui" : "ready"
    const last = info.runs.at(-1)
    return { ...w, off, activeState, state: off ? "off" : activeState, last }
  })
export const workflows = (jobs) => [
  ...jobs.map(({ name, about, needs, state, activeState = state, wrong, last }) => {
    const lastNote = last && (last.ok ? `The last time it took ${minutes(last.seconds)}.` : "The last time it failed.")
    return {
      key: name, name, value: { ready: "ready", comfyui: "needs ComfyUI", wrong: "has a mistake", off: "off" }[state],
      notes: [about, noteFor(state, wrong, needs), lastNote],
      allNotes: [[about, noteFor(activeState, wrong, needs), lastNote], [about, noteFor("off", wrong, needs), lastNote]],
    }
  }),
  { key: "+", gap: jobs.length > 0, name: "+ New workflow", value: "", notes: ["Any AI can write one for you. Enter copies what it has to know, then paste it into a chat and say what the workflow should do."] },
]
// What an AI has to know to write one
export const recipe = (folder) => `Please write a workflow for my program opencode-exosuit. First ask me what it should do.

A workflow is a folder with a file "workflow.md" in it, and with the program it starts. My workflows are in: ${folder}
The name of the folder is the name of the workflow. Example of a workflow.md:

about:  makes one picture from any text
run:    python make.py --prompt {prompt} --folder {project}/pictures
needs:  comfyui
fields:
  prompt: what is seen in the picture, in English

Everything after the first empty line is for the AI: how to fill in the fields well.

Rules:
- run: one program with its options, started in the folder of the workflow. No .bat or .cmd file. {project} is the folder that is open in OpenCode. Every other {word} has to stand under "fields:".
- needs: "comfyui" if ComfyUI has to be open, "card" if the program puts a model on the graphics card itself, otherwise "nothing".
- limit: minutes it may take. Leave it out if there is no limit.
- The program writes the whole path of each finished file on a line of its own, and how far it is, for example "3 of 10".
`

// ---- Programs ----

// How ComfyUI is opened, in words. The names of its start files say nothing to most people. It uses the graphics card if nobody forbids it.
// Two that would be called the same keep their file name
const way = ({ name = "", options = [] }) => {
  const has = (...some) => some.some((option) => options.includes(option))
  if (has("--cpu") || /cpu/i.test(name)) return "Processor, much slower"
  return `Graphics card${has("--lowvram", "--novram") ? ", saves memory" : has("--fast") || /fast/i.test(name) ? ", fast mode" : ""}`
}
export function wayOf(start, starts = [start]) {
  const said = way(start)
  return starts.filter((s) => way(s) === said).length > 1 ? (start.name ?? "the way it is open now") : said
}

const WHO = { llama: "llama.cpp", ollama: "Ollama", comfyui: "ComfyUI", script: "workflow" }
const running = (p, words) => (p.on === undefined ? WAIT : !p.on ? "not running" : p.model ? `runs, ${p.name ?? p.model}` : words)
//   llama, ollama   { on, model, folder }, undefined: not used. on: undefined as long as nobody knows
//   comfy           { how, here, found, looking, on, moved, auto }: how: connected(), here: its place with the ways to open it, found: the ones on this PC, moved: our files go to another place first
//   card            { has, moving, waiting }, undefined if controller is off or omitted
export function programs({ llama, ollama, comfy, card }) {
  const { how, here, found = [], looking, moved } = comfy
  const there = how && !how.gone
  const folder = how && path.dirname(how.nodes)
  const [one] = found
  const list = []
  if (llama) list.push({ key: "llama", name: "llama.cpp", value: running(llama, "runs, no model loaded"), path: llama.folder, notes: ["It runs your AI. OpenCode opens it with your first question, and closes it when OpenCode is closed."] })
  if (ollama) list.push({ key: "ollama", name: "Ollama", value: running(ollama, "runs, no model loaded"), notes: ["It can run an AI too. Other programs may use it as well, so OpenCode never closes it."] })
  if (moved) list.push({ key: "comfy", name: "ComfyUI", value: how ? "connected" : "not connected", path: folder, notes: ["Open OpenCode again before you change this."] })
  else if (there) list.push({ key: "comfy", name: "ComfyUI", value: `connected${comfy.on ? ", runs" : ""}`, path: folder, notes: [how.waits ? "Open it once the way you always do. After that OpenCode opens it by itself." : "OpenCode opens it by itself when a workflow needs it."] })
  else {
    const at = one && found.length === 1 ? one.folder : how ? folder : undefined
    const foundNote = "It runs workflows, for example for pictures and videos. Connect it, then OpenCode opens it by itself when a workflow needs it."
    list.push({
      key: "comfy", name: "ComfyUI", value: one ? (found.length > 1 ? `${found.length} found, not connected` : "found, not connected") : looking ? "looking for it …" : how ? "not there any more" : "not found", path: at,
      notes: [one ? foundNote : looking ? "Looking on this PC. You can also show where it is." : "It runs workflows, for example for pictures and videos, and is free: comfy.org. If you have it, show where it is."],
      ...(!at && { allNotes: [["x", foundNote]] }),
    })
  }
  if (!moved && there && !how.waits && comfy.auto !== undefined) {
    const autoNotes = [
      ["OpenCode opens ComfyUI by itself when a workflow or command needs it. Enter opens or closes it now."],
      ["OpenCode will not open ComfyUI by itself. Enter opens or closes it here by hand."],
    ]
    list.push({ key: "auto", name: "  Auto-start", value: comfy.auto ? "on" : "off", notes: autoNotes[comfy.auto ? 0 : 1], allNotes: autoNotes })
  }
  if (!moved && there && here?.starts.length) {
    const { starts } = here
    const start = starts[comfy.at ?? 0]
    list.push({ key: "way", name: "  Works on", value: wayOf(start, starts), count: starts.length > 1 ? `${(comfy.at ?? 0) + 1}/${starts.length}` : "", notes: [[start.name && `It is opened with ${start.name}.`, start.options.length && `Options: ${start.options.join(" ")}`].filter(Boolean).join(" ") || "The way it was open when it was connected."] })
  }
  if (card !== undefined) {
    const holder = card.has && (WHO[card.has] ?? card.has)
    const waitCount = card.waiting?.length ?? 0
    const cardValue = card.moving ? "changing hands …" : holder ? `${holder}${waitCount ? `, ${waitCount} waiting` : ""}` : waitCount ? `${waitCount} waiting` : "free"
    const cardNotes = [
      ["No program holds the turn lock right now. Enter clears it if something ever gets stuck."],
      ["Clears a stuck turn lock if a program crashed or hung. Running programs stay open."],
    ]
    list.push({ key: "card", name: "Graphics card", value: cardValue, notes: cardNotes[holder || waitCount || card.moving ? 1 : 0], allNotes: cardNotes })
  }
  list.push({ key: "end", gap: true, name: "End everything ...", value: "", notes: ["Closes OpenCode and every program it opened. You are asked first."] })
  return list
}

// ---- Storage ----

const count = (p) => (p.off ? "Ollama is not running" : p.away ? "on another PC" : p.count === undefined ? WAIT : p.count ? [`${p.count}`, gigabytes(p.bytes)].filter(Boolean).join(", ") : "none yet")
const free = (bytes) => bytes && `${gigabytes(bytes)} are free on this drive.`
//   llama, ollama   { count, bytes, folders, free }, undefined: not used      own   { folder, now, size, free, fixed }
export function storage({ llama, ollama, own }) {
  const list = []
  const all = llama?.folders?.length ? above(llama.folders) : undefined
  if (llama) list.push({ key: "llama", name: "Models for llama.cpp", value: count(llama), path: all, notes: [llama.folders?.length > 1 && !all ? "They are on different drives." : "", free(llama.free)] })
  if (ollama) list.push({ key: "ollama", name: "Models for Ollama", value: count(ollama), path: ollama.folder, notes: [ollama.off ? "Only Ollama knows where they are. Open it to see it." : free(ollama.free)] })
  const stays = same(own.folder, own.now)
  list.push({
    key: "own", name: "Notes and choices", value: `${own.size > LITTLE ? gigabytes(own.size) : "less than 1 MB"}${same(own.folder, USUAL) ? ", with OpenCode" : ""}`, path: own.folder,
    notes: [stays ? "Notes of your chats, facts about you, what you chose here, your workflows, and backups." : `It counts when OpenCode is opened again. Until then they are in ${own.now}`, own.fixed ? "The variable EXOSUIT_HOME decides this place." : stays && free(own.free)],
  })
  return list
}

// ---- Help ----

//   [key, name, part, what it is for]
const HELP = [
  ["models", "/models", "models", "Which AI answers, its variants, how much it can keep in mind, and everything else about it."],
  ["variants", "/variants", "variants", "How the AI answers: right away, or after thinking. In a chat, ctrl+t does the same."],
  ["context", "/context", "context-size", "How much the AI can keep in mind at once, and how much memory that takes."],
  ["guards", "/guards", "guards", "They stop the AI when it goes round in circles, and check the files it changed."],
  ["history", "/history", "history", "May the AI look into your earlier chats?"],
  ["online", "/online", "online", "Which parts of OpenCode may use the internet, for example AI services."],
  ["remember", "/remember", undefined, "Keeps a fact about you for every chat, for example: /remember I use Windows"],
  ["shutdown", "/shutdown", undefined, "Closes OpenCode and every program it opened. You are asked first."],
  ["modes", "Shift+Tab", "modes", "Changes what the AI may do without asking you: Manual, Accept-Edits, Auto or Plan."],
  ["session-notes", "Long chats", "session-notes", "Notes are written while a chat gets long, so nothing important is lost when it is shortened."],
  ["look-first", "Looks first", "look-first", "The AI searches in your files before it answers, and guesses less."],
  ["functions", "Functions", "functions", "Each AI only gets the functions it can handle. You choose them in /models, under More."],
  ["show", "Opens files", "show", "The AI can open a picture or a document for you."],
  ["workflow", "Workflows", "workflow", "The AI can start your workflows, for example one that makes a picture."],
  ["controller", "Taking turns", "controller", "The AI and ComfyUI take turns, so each has the whole graphics card. /shutdown needs this too."],
]
const FIRST = "session-notes" // what has no command and no key begins here
//   parts   what is switched on      about   { version, licence, page, folder }
export const help = (parts, about) => [
  ...HELP.map(([key, name, part, note]) => ({ key, gap: key === FIRST, name, value: part ? (parts[part] ? "on" : "off") : "always on", part, notes: [note] })),
  { key: "about", gap: true, name: "About", value: `opencode-exosuit ${about.version}`, path: about.page, notes: [`Free and open, licence ${about.licence}. It makes small AI models on your own PC more useful in OpenCode. Every change of OpenCode's settings has a backup.`] },
]
