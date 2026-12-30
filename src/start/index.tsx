// /exosuit: how everything is, and the way to each thing. What stands on the lines comes from lines.js, how it looks from page.tsx, what is true right now from state.js.
import { createSignal } from "solid-js"
import { readFileSync } from "node:fs"
import path from "node:path"
import { config, saveConfig } from "../config.js"
import { clearTurn, controlComfy, unloadProgram } from "../controller/manual.js"
import { connected, disconnect, find, place } from "../engines/comfyui-connect.js"
import { check, moveTo, used } from "../folders/move.js"
import { files, programs as inUse, use } from "../folders/places.js"
import { openChoose } from "../folders/screen.tsx"
import { tail } from "../folders/typed.js"
import { openGuards } from "../guards/tui.js"
import { save as saveHistory } from "../history/state.js"
import { openHistory } from "../history/tui.js"
import { HOME, homeNow, PACKAGE, USUAL } from "../home.js"
import { gigabytes } from "../models/list.js"
import { openModels } from "../models/tui.js"
import { openModes } from "../modes/tui.js"
import { openOnline } from "../online/tui.js"
import { open as openFile } from "../show/index.js"
import { openShutdown } from "../shutdown/tui.tsx"
import { copy } from "../ui/clipboard.js"
import { listOf } from "../ui/list.js"
import { hush, tell } from "../ui/message.js"
import { keep } from "../workflow/list.js"
import { help, notes, programs, recipe, start, storage, workflows } from "./lines.js"
import { openPage } from "./page.tsx"
import { CHATS, missing, models, NOTEBOOK, quick, runs, wayAt, WORKFLOWS } from "./state.js"

const TWICE = 400 // milliseconds. An enter that comes so soon after the first one belongs to it, it must not answer the next question
const AGAIN = "It counts when OpenCode is opened again."

const about = () => {
  const { version, license, repository } = JSON.parse(readFileSync(path.join(PACKAGE, "package.json"), "utf8"))
  return { version, licence: license, page: repository.url.replace(/^git\+|\.git$/g, "") }
}

//   careful      shows what went wrong        setUp(back)   the window with everything that would be added
export async function openStart(context, { careful, setUp }) {
  const todo = await missing()
  const uses = inUse()
  const how = connected()
  const [state, setState] = createSignal({ ...quick(context), runs: { llama: uses.llama, ollama: uses.ollama, comfy: {} }, models: {}, comfy: { how, auto: config().comfyui?.start !== false, looking: (!how || how.gone) && homeNow() === HOME } })
  const more = (part) => setState((now) => ({ ...now, ...part }))
  const comfy = (part) => setState((now) => ({ ...now, comfy: { ...now.comfy, ...part } }))
  const say = (text, variant, duration) => tell(context, text, variant, duration)
  const safe = (run) => (...what) => {
    hush()
    try {
      return run(...what)
    } catch (error) {
      say(error.message, "warning")
    }
  }

  // Each page: its lines, and what they do. `at`: the line somebody comes back to
  const page = (title, lines, does, back) => {
    const show = (at) => {
      more(quick(context))
      openPage(context, { title, at, back: safe(back), lines: () => lines().map((l) => ({ ...l, ...does[l.key]?.(l, show) })) })
    }
    return show
  }
  const enter = (does, run) => ({ enter: { does, run: safe(run) } })
  const folder = (where) => (where ? enter("Show folder", () => void openFile(where).catch((error) => say(error.message, "warning"))) : {})
  const inside = (name) => (_, show) => folder(path.join(WORKFLOWS, name))

  // ---- The first page ----

  const known = () => ({
    ...state(),
    notes: { on: state().notes.long, chats: state().notes.chats },
    state: { ...state().runs, comfy: { ...state().runs.comfy, how: state().comfy.how && !state().comfy.how.gone } },
    storage: { models: state().models.done ? [state().models.llama, state().models.ollama].reduce((sum, p) => sum + (p?.bytes ?? 0), 0) : undefined, own: state().own.size },
    missing: todo,
  })
  const to = (run) => (l, show) => enter("Open", () => run(() => show(l.key)))
  const model = (line) => (back) => {
    if (openModels({ line, leave: back }) !== false) return
    context.ui.dialog.clear()
    context.keymap.dispatch("model.list") // no local model yet: the list of OpenCode itself
  }
  const first = page("Exosuit", () => start(known()), {
    setUp: to((back) => void careful(setUp)(back)),
    ai: to(model()),
    modes: to((back) => openModes(context, back)),
    notes: to(() => noted()),
    work: to(() => work()),
    programs: to(() => ran()),
    storage: to(() => stored()),
    help: to(() => helped()),
  }, () => (stop?.abort(), context.ui.dialog.clear()))

  // ---- Notes ----

  const part = (name) => () => {
    saveConfig({ parts: { ...state().parts, [name]: !state().parts[name] } })
    more(quick(context))
    say(AGAIN, "info")
  }
  const noted = page("Notes", () => notes(state().notes), {
    long: () => ({ turn: safe(part("session-notes")) }),
    earlier: () => ({ turn: safe(() => (saveHistory(!state().notes.earlier), more(quick(context)))) }),
    facts: () => (state().notes.facts ? enter("Open", () => void openFile(NOTEBOOK).catch((error) => say(error.message, "warning"))) : {}),
    chats: () => (state().notes.chats ? folder(CHATS) : {}),
  }, () => first("notes"))

  // ---- Workflows ----

  const jobs = () => workflows(state().jobs)
  const toggleWorkflow = (name) => (l, show) => ({
    ...inside(name)(l, show),
    turn: safe(() => {
      const w = state().jobs.find((j) => j.name === name)
      if (!w) return
      keep(w, { off: !w.off })
      more(quick(context))
    }),
  })
  const work = page("Workflows", jobs, new Proxy({}, { get: (_, name) => (name === "+" ? () => enter("Copy", () => void copy(context, recipe(WORKFLOWS)).then(() => say("Copied. Paste it into a chat with any AI."), (error) => say(`It could not be copied: ${error.message}`, "warning"))) : toggleWorkflow(name)) }), () => first("work"))

  // ---- Programs ----

  let stop
  let looked = false
  const search = async () => {
    stop?.abort()
    const { signal } = (stop = new AbortController())
    looked = true
    comfy({ looking: true, found: [] })
    const hear = (found) => signal.aborted || comfy({ found: [...found] })
    await find({ hear, signal }).then(hear, () => {})
    if (!signal.aborted) comfy({ looking: false })
  }
  // The ways to open the connected one. Only its own folder is read
  const ways = async () => {
    const now = connected()
    comfy({ how: now, here: undefined })
    if (now && !now.gone) await place(path.dirname(now.nodes)).then((here) => comfy({ here, at: wayAt(here, now) }), () => {})
  }
  const connect = (one, start) => {
    const said = use(one, start)
    const now = connected()
    more(quick(context))
    comfy({ how: now, here: one, at: wayAt(one, now) })
    return said
  }
  // It can be connected again at any time, so nobody is asked first
  const off = () => {
    disconnect()
    more(quick(context))
    comfy({ how: connected(), here: undefined })
    say("ComfyUI is disconnected. It works as before, and so does everything in it.")
    if (!looked) void search()
  }
  const forComfy = (text) => {
    if (!looked) void search()
    const now = state().comfy.how
    const mine = now && !now.gone ? path.dirname(now.nodes) : undefined
    openChoose(context, {
      title: "Where is ComfyUI?",
      about: "OpenCode puts two small files into it, so that it can open ComfyUI by itself.",
      verb: "Connect",
      text,
      shortcuts: () => (state().comfy.found ?? []).map((one) => ({ folder: one.folder, tag: one.folder === mine ? "connected" : "found here" })),
      back: () => ran("comfy"),
      take: async (folder, signal) => {
        const found = await place(folder, { signal })
        signal.throwIfAborted() // esc while it was looking: nothing is connected
        const said = connect(found)
        ran("comfy")
        say(said, "success", 20000)
      },
    })
  }
  const moved = () => homeNow() !== HOME // the connection went to the new place already
  const unload = (id, label, isOn) => ({
    does: "Unload",
    key: "ctrl+u",
    run: safe(() => {
      if (!isOn()) return say(`${label} is not running.`, "info")
      say(`Unloading ${label} …`, "info")
      void unloadProgram(id).then(
        () => runs().then((now) => (more({ runs: now }), say(`${label} unloaded from the graphics card.`, "success"))),
        (error) => say(error.message, "warning"),
      )
    }),
  })
  const comfyDoes = () => {
    const { how, found = [], looking } = state().comfy
    if (moved()) return {}
    const other = { does: "Other folder", key: "ctrl+e", run: safe(() => forComfy()) }
    if (how && !how.gone) return { ...folder(path.dirname(how.nodes)), more: [unload("comfyui", "ComfyUI", () => state().runs.comfy?.on), other, { does: "Disconnect", key: "del", run: safe(off) }] }
    const again = looking ? [] : [{ does: "Search again", key: "ctrl+r", run: () => void search() }]
    if (found.length === 1) return { ...enter("Connect", () => say(connect(found[0]), "success", 20000)), more: [other, ...again] }
    return { ...enter("Choose folder", () => forComfy()), more: again }
  }
  const ran = page("Programs", () => programs({ ...state().runs, comfy: { ...state().comfy, on: state().runs.comfy.on, auto: state().parts.controller ? state().comfy.auto : undefined, moved: moved() }, card: state().parts.controller ? (state().runs.card ?? {}) : undefined }), {
    llama: (l) => ({ ...folder(l.path), more: [unload("llama", "llama.cpp", () => state().runs.llama?.on)] }),
    ollama: () => ({ more: [unload("ollama", "Ollama", () => state().runs.ollama?.on)] }),
    comfy: comfyDoes,
    auto: () => ({
      turn: safe(() => {
        const next = !(config().comfyui?.start !== false)
        saveConfig({ comfyui: { ...config().comfyui, start: next } })
        comfy({ auto: next })
      }),
      ...enter(state().runs.comfy?.on ? "Stop" : "Start", () => {
        const stopping = Boolean(state().runs.comfy?.on)
        say(stopping ? "Stopping ComfyUI …" : "Starting ComfyUI …", "info")
        void controlComfy(stopping ? "stop" : "start").then(
          (res) => runs().then((now) => {
            more({ runs: now })
            if (stopping) say(res.closed ? "ComfyUI stopped." : `ComfyUI did not stop: ${res.reason ?? "still open"}.`, res.closed ? "success" : "warning")
            else say(res.open ? "ComfyUI is open." : "ComfyUI is starting in the background …", res.open ? "success" : "info")
          }),
          (error) => say(error.message, "warning"),
        )
      }),
    }),
    way: () => {
      const { here, at } = state().comfy
      return here.starts.length > 1 ? { turn: safe((by) => void connect(here, here.starts[(at + by + here.starts.length) % here.starts.length])) } : {}
    },
    card: () => enter("Reset", () => {
      void clearTurn().then(
        () => runs().then((now) => (more({ runs: now }), say("Graphics card turn lock cleared.", "success"))),
        (error) => say(error.message, "warning"),
      )
    }),
    end: to((back) => void openShutdown(context, back)),
  }, () => first("programs"))

  // ---- Storage ----

  const forFiles = (text) => {
    const now = homeNow()
    openChoose(context, {
      title: "Where should your notes and choices be?",
      about: "Another drive or folder, also a new one. The ones you have now are never deleted.",
      verb: "Use this folder",
      fresh: true,
      text,
      shortcuts: () => [...(now === USUAL ? [] : [{ folder: now, tag: "now" }]), { folder: USUAL, tag: now === USUAL ? "now, with OpenCode" : "with OpenCode" }],
      back: () => stored("own"),
      take: async (folder, signal, typed) => {
        if (folder === homeNow()) return stored("own")
        check(folder)
        const there = used(folder)
        const { size } = files()
        if (!there && size) await new Promise((done) => setTimeout(done, TWICE))
        if (signal.aborted) return
        const what = there || !size ? "leave" : await listOf(context, {
          title: `To ${tail(folder, 44)}`, // it can be another one than somebody thought they had typed
          options: [
            { title: "Without my notes", value: "leave", description: "They stay in the old folder" },
            { title: "With my notes", value: "copy", description: `${size > 1e6 ? `${gigabytes(size)}, the` : "The"} old ones stay too` },
          ],
        })
        if (!what) return forFiles(typed)
        moveTo(folder, { copy: what === "copy" })
        stored("own")
        say(`${there ? "Files of ours are there from before, they are used again. " : size ? (what === "copy" ? "Your notes are copied. " : "Your notes stay in the old folder. ") : ""}Open OpenCode again, then it counts.`, "success", 20000)
      },
    })
  }
  const stored = page("Storage", () => storage({ llama: state().models.done ? state().models.llama : uses.llama, ollama: state().models.done ? state().models.ollama : uses.ollama, own: state().own }), {
    llama: (l) => folder(l.path),
    ollama: (l) => folder(l.path),
    own: (l) => ({ ...folder(l.path), more: state().own.fixed ? [] : [{ does: "Other folder", key: "ctrl+e", run: safe(() => forFiles()) }] }),
  }, () => first("storage"))

  // ---- Help ----

  const opens = {
    models: model(),
    variants: model("variant"),
    context: model("context"),
    guards: (back) => openGuards(context, back),
    history: (back) => openHistory(context, back),
    online: (back) => openOnline(context, back),
    shutdown: (back) => void openShutdown(context, back),
    modes: (back) => openModes(context, back),
  }
  const does = (l, show) => ({
    ...(l.part && { turn: safe(part(l.part)) }),
    ...(opens[l.key] && l.value !== "off" && to(opens[l.key])(l, show)),
  })
  const helped = page("Help", () => help(state().parts, about()), new Proxy({}, { get: () => does }), () => first("help"))

  first()
  void runs().then((now) => more({ runs: now }))
  void models().then((now) => more({ models: { ...now, done: true } }))
  if (moved()) return // the connection counts for the new place
  if (state().comfy.looking) void search()
  else void ways()
}
