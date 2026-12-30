/** @jsxImportSource @opentui/solid */
// All cards: choose one, make a new one, add one from somebody else, share or delete an own one.
import path from "node:path"
import { createSignal } from "solid-js"
import { config, saveConfig } from "../config.js"
import { PACKAGE, readJson } from "../home.js"
import { installed } from "../ollama.js"
import { broken, settings, TESTED } from "../settings.js"
import { arrange, FEW } from "../setup/choose.js"
import { ask, newName, numberFrom } from "../setup/form.js"
import { tell } from "../ui/message.js"
import { choices, taken } from "../setup/settings.js"
import { add, read, remove, share } from "../setup/share.js"
import { openCard } from "./card.tsx"
import { pc } from "./facts.js"
import { look } from "./look.tsx"
import { listOf } from "../ui/list.js"

const [NEW, BROKEN] = ["+", "!"]

// `careful` shows what went wrong, `pick` asks for a model.
export function cards(context, { careful, pick }) {
  const toast = (message, variant, duration) => tell(context, message, variant, duration)

  //   back   where esc leads: to the menu of /exosuit
  //   say    what went wrong. It stands in the title, a message would be behind the window
  const choose = async ({ current = config().setting, back, say } = {}) => {
    const here = (more) => void careful(choose)({ back, ...more })
    let moved = false // a key opened another window, so this one was not left with esc
    const go = (run) => (...what) => ((moved = true), void careful(run)(...what))
    const mine = (run) => (id) => {
      const setting = settings().find((s) => s.id === id)
      return go(setting?.own ? () => run(setting, here) : () => choose({ current: id, back, say: "Only your own settings can be shared or deleted" }))()
    }
    const all = settings()
    const bad = broken()
    const list = await installed().catch(() => undefined) // without Ollama the list still opens
    const [favorites, setFavorites] = createSignal(config().favorites)
    const mark = (id) => {
      if (id === NEW || id === BROKEN) return
      setFavorites(favorites().includes(id) ? favorites().filter((x) => x !== id) : [...favorites(), id])
      saveConfig({ favorites: favorites() })
    }
    const chosen = listOf(context, {
      title: say ?? "Shared settings",
      placeholder: "Type a model, a card, 6gb, a name ...",
      current,
      get options() {
        const rows = arrange(all, favorites(), list, config().name, pc().memory)
        const category = rows.some((r) => r.category) ? "More" : undefined
        return [...rows, { title: "+ New setting", value: NEW, description: "Everything is filled in already", category }, ...(bad.length ? [{ title: bad.length === 1 ? "1 file cannot be read" : `${bad.length} files cannot be read`, value: BROKEN, description: "Shows which and why", category }] : [])]
      },
      actions: [
        { bind: "ctrl+o", title: "import", selection: "none", onTrigger: go(() => bring(here)) },
        ...(all.some((s) => s.own) ? [{ bind: "ctrl+e", title: "share", onTrigger: mine(give) }, { bind: "ctrl+d", title: "delete", onTrigger: mine(drop) }] : []),
        ...(all.length > FEW ? [{ bind: "ctrl+f", title: (o) => (favorites().includes(o?.value) ? "unfavorite" : "favorite"), onTrigger: mark }] : []),
      ],
    }, "Open")
    context.ui.dialog.set({ size: "large" }) // so the keys at the bottom fit into one line
    const id = await chosen
    if (moved) return
    if (!id) return back?.()
    if (id === NEW) return create(here)
    if (id === BROKEN) {
      await context.ui.dialog.alert({ title: "These files cannot be read", message: bad.map((b) => `${b.file}\n${b.why}`).join("\n\n") })
      return choose({ current: BROKEN, back })
    }
    return look(context, all.find((s) => s.id === id), { back: () => here({ current: id }) })
  }

  // For a new setting the model is always asked, the one of this chat is on top. Enter is enough.
  const create = async (back) => {
    const list = await choices()
    if (!list.length) return back({ say: "No model for a chat yet. ctrl+a in /models adds one" })
    const now = context.ui.model.current()
    const current = now?.providerID === "ollama" && list.includes(now.modelID) ? now.modelID : undefined
    const model = list.length === 1 ? list[0] : await listOf(context, { title: "For which model?", current, options: list.toSorted((a, b) => (b === current) - (a === current)).map((id) => ({ title: id, value: id })) })
    return model ? openCard(context, model, { fresh: true, back }) : back()
  }
  const values = async (known, { back, done } = {}) => {
    const model = known ?? (await pick("For which model?", await choices()))
    return model ? openCard(context, model, { back, done }) : back?.()
  }

  // A setting from somebody else. It is shown first, and it is only used when the person chooses it in the list.
  const bring = async (back) => {
    const setting = await ask(context, { title: "Add a setting", placeholder: "Paste its text, or where the file is" }, (text) => {
      try {
        return read(text)
      } catch (error) {
        return { again: error.message }
      }
    })
    if (!setting) return back()
    const put = careful(async () => {
      const name = taken(setting.name) ? await ask(context, { title: `You already have a "${setting.name}". Another name?`, value: newName(taken)(setting.name).value }, newName(taken)) : setting.name
      if (!name) return back()
      const id = add({ ...setting, name })
      toast(`"${name}" is in your list now. Choose it to use it.`)
      return back({ current: id })
    })
    return look(context, setting, { add: put, back: () => back() })
  }

  // Only what is still missing is asked, and only here: an own setting works without all of this.
  const give = async (setting, back) => {
    const one = { ...setting }
    one.by ??= config().name ?? (await ask(context, { title: "Your name, best the one from GitHub (asked only once)" }, newName(() => false)))
    if (!one.by) return back({ current: setting.id })
    one.memory ??= pc().memory ?? (await ask(context, { title: "How many GB has your graphics card? 0 if you have none", placeholder: "for example: 8" }, numberFrom(0, 1024)))
    if (one.memory === undefined) return back({ current: setting.id })
    one.tested ??= await listOf(context, { title: "How well did you try it?", options: [{ title: "A little", value: TESTED[1], description: "Some chats" }, { title: "A lot", value: TESTED[0], description: "Many tasks, or numbers" }, { title: "Only the speed", value: TESTED[2] }] })
    if (!one.tested) return back({ current: setting.id })
    const notes = await context.ui.dialog.prompt({ title: "What is it good for? Others will read this", placeholder: "for example: fast answers on an old laptop", value: one.notes })
    if (notes === undefined) return back({ current: setting.id })
    const file = share(one, notes.trim())
    saveConfig({ name: one.by })
    const page = readJson(path.join(PACKAGE, "package.json")).repository.url.replace(/^git\+|\.git$/g, "")
    await context.ui.dialog.alert({
      title: `"${setting.name}" is ready to share`,
      message: `The file: ${file}\n\nOnly your name, the model, your card, your notes and the values are in it.\n\nTo share it with everyone, open this page and paste the file there:\n${page}/issues/new/choose\n\nOr put it into the folder "settings" and open a pull request.`,
    })
    return back({ current: setting.id })
  }

  const drop = async (setting, back) => {
    if (!(await context.ui.dialog.confirm({ title: `Delete "${setting.name}"?`, message: "The model keeps its values. Only the saved setting goes, a copy stays in the backups.", label: { confirm: "Delete" } }))) return back({ current: setting.id })
    remove(setting)
    return back()
  }

  return { choose, values }
}
