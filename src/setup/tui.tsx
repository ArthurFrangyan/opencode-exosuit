/** @jsxImportSource @opentui/solid */
// Adds the command /exosuit: choose or create a setting, variants, set up this PC, measure the card, switch parts on and off.
import path from "node:path"
import { createSignal, For } from "solid-js"
import { config, PARTS, saveConfig } from "../config.js"
import { PACKAGE, readJson } from "../home.js"
import { measure } from "../measure.js"
import { about, address, installed } from "../ollama.js"
import { bestFor, card, settings, usual } from "../settings.js"
import { contextLine, temperatureLine, thinkingLine } from "../values/lines.js"
import { Values } from "../values/screen.tsx"
import { arrange, FEW } from "./choose.js"
import { ask, newName, numberFrom, short } from "./form.js"
import { apply, choices, models, plan, save, start, taken, origin, use as use_, work } from "./settings.js"
import { add, read, remove, share } from "./share.js"
import { exists, explain, removeVariant, saveVariant, variants, variantValues } from "./variants.js"

function Changes(props) {
  const theme = props.context.theme
  props.context.keymap.layer(() => ({ mode: "global", priority: 100, commands: [{ bind: "return", run: () => props.yes() }] }))
  const Lines = (p) => (
    <box marginTop={1}>
      <text fg={theme.text.base}>{p.title}</text>
      <For each={p.list}>{(line) => <text wrapMode="word" fg={theme.text.muted}>{`  ${line}`}</text>}</For>
    </box>
  )
  return (
    <box paddingLeft={2} paddingRight={2} paddingBottom={1}>
      <text fg={theme.text.base}>
        <b>Set up this PC</b>
      </text>
      <Lines title="This will be added:" list={props.plan.changes} />
      {props.plan.kept.length ? <Lines title="You already have your own, it stays:" list={props.plan.kept} /> : null}
      <text marginTop={1} fg={theme.text.muted}>enter do it (with a backup)   esc cancel</text>
    </box>
  )
}

export default {
  id: "opencode-exosuit",
  setup(context) {
    const toast = (message, variant = "success", duration = 8000) => context.ui.toast.show({ message, variant, duration })
    const select = (title, options, current) => context.ui.dialog.select({ title, options, current })
    const careful = (run) => async (...what) => {
      try {
        await run(...what)
      } catch (error) {
        toast(error.message, "error")
      }
    }

    const announce = (news) => (news.length ? ` New variants: ${news.join(", ")}. /exosuit, Variants explains them.` : "")

    const setUp = async () => {
      const wanted = await plan()
      if (!wanted.changes.length) return toast("Everything is set up already.")
      const yes = careful(async () => {
        context.ui.dialog.clear()
        const backup = await apply(wanted)
        toast(`Done.${backup ? ` Your old settings: ${backup}` : ""} Restart OpenCode once.`, "success", 15000)
      })
      context.ui.dialog.show(() => <Changes context={context} plan={wanted} yes={yes} />)
    }

    const choose = async () => {
      const all = settings()
      const here = await installed().catch(() => undefined) // without Ollama the list still opens
      const [favorites, setFavorites] = createSignal(config().favorites)
      const mark = (id) => {
        setFavorites(favorites().includes(id) ? favorites().filter((x) => x !== id) : [...favorites(), id])
        saveConfig({ favorites: favorites() })
      }
      const chosen = context.ui.dialog.select({
        title: "Choose a setting",
        placeholder: "Type a model, a card, 6gb, a name ...",
        current: config().setting,
        get options() {
          return arrange(all, favorites(), here, config().name)
        },
        actions: [
          { bind: "ctrl+n", title: "new", selection: "none", onTrigger: careful(values) },
          { bind: "ctrl+o", title: "import", selection: "none", onTrigger: careful(bring) },
          ...(all.some((s) => s.own) ? [{ bind: "ctrl+e", title: "share", onTrigger: careful((id) => give(own(id))) }, { bind: "ctrl+d", title: "delete", onTrigger: careful((id) => drop(own(id))) }] : []),
          ...(all.length > FEW ? [{ bind: "ctrl+f", title: (o) => (favorites().includes(o?.value) ? "unfavorite" : "favorite"), onTrigger: mark }] : []),
        ],
      })
      context.ui.dialog.set({ size: "large" }) // so the keys at the bottom fit into one line
      const id = await chosen
      if (!id) return
      const setting = all.find((s) => s.id === id)
      const news = await use_(setting)
      toast(`${setting.model} now uses "${setting.name}" with ${setting.context}k context.${announce(news)}`)
    }

    const own = (id) => {
      const setting = settings().find((s) => s.id === id)
      if (!setting?.own) throw new Error("This one came with the package. Only your own settings can be shared or deleted.")
      return setting
    }

    // A setting from somebody else. It is shown first, and it is only used when the person chooses it in the list.
    const bring = async () => {
      const setting = await ask(context, { title: "Add a setting", placeholder: "Paste its text, or where the file is" }, (text) => {
        try {
          return read(text)
        } catch (error) {
          return { again: error.message }
        }
      })
      if (!setting) return
      const { opencode: values, ...one } = setting
      const about = [`${one.model}, ${one.context}k context, ${explain(values)}`, `Made by ${one.by} on: ${one.card ? `${one.card}, ` : ""}${one.memory ? `${one.memory} GB` : "no graphics card"}`, one.notes, values.variants && `Variants: ${values.variants.map((v) => v.id).join(", ")}`]
      if (!(await context.ui.dialog.confirm({ title: `Add "${one.name}"?`, message: about.filter(Boolean).join("\n"), label: { confirm: "Add" } }))) return
      const name = taken(one.name) ? await ask(context, { title: `You already have a "${one.name}". Another name?`, value: newName(taken)(one.name).value }, newName(taken)) : one.name
      if (!name) return
      add({ ...setting, name })
      toast(`"${name}" is in your list now. Choose it to use it.`)
      return choose()
    }

    const give = async (setting) => {
      const notes = await context.ui.dialog.prompt({ title: "What is it good for? Others will read this", placeholder: "for example: fast answers on an old laptop", value: setting.notes })
      if (notes === undefined) return choose()
      const file = share(setting, notes.trim())
      const page = readJson(path.join(PACKAGE, "package.json")).repository.url.replace(/^git\+|\.git$/g, "")
      await context.ui.dialog.alert({
        title: `"${setting.name}" is ready to share`,
        message: `The file: ${file}\n\nOnly the name, the model, your card and the values are in it.\n\nTo share it with everyone, open this page and paste the file there:\n${page}/issues/new/choose\n\nOr put it into the folder "settings" and open a pull request.`,
      })
    }

    const drop = async (setting) => {
      if (await context.ui.dialog.confirm({ title: `Delete "${setting.name}"?`, message: "The model keeps its values. Only the saved setting goes, a copy stays in the backups.", label: { confirm: "Delete" } })) remove(setting)
      return choose()
    }

    // The model of this chat, if it is a local one. Otherwise the person chooses.
    const pick = async (title, list) => {
      const now = context.ui.model.current()
      const id = now?.modelID ?? now?.id
      if (now?.providerID === "ollama" && list.includes(id)) return id
      return list.length === 1 ? list[0] : select(title, list.map((id) => ({ title: id, value: id })))
    }
    // The sliders for the working setting. "s" keeps the values as an own setting.
    const values = async () => {
      const model = await pick("For which model?", await choices())
      if (!model) return
      const [now, can] = [start(model), await about(model)]
      const from = origin(model, now)?.setting
      const lines = [contextLine(model, can), temperatureLine(can.temperature, from ? from.opencode?.body?.temperature : bestFor(model)?.setting.opencode?.body?.temperature), ...(can.levels.length ? [thinkingLine(can.levels)] : [])]
      const named = (v) => {
        const found = origin(model, v)
        return found ? `Setting: ${found.setting.name}${found.changed ? " (changed)" : ""}` : "Setting: not saved yet"
      }
      const use = careful(async (v) => {
        context.ui.dialog.clear()
        const news = await work(model, v)
        toast(`In use from your next message on, also after a restart.${announce(news)}`)
      })
      const keep = careful(async (v) => {
        const here = card()
        const mine = from?.own && from.by === config().name && (await select(`Save where?`, [{ title: `Update "${from.name}"`, value: "old" }, { title: "Save as a new one", value: "new" }]))
        if (mine === undefined && from?.own && from.by === config().name) return
        if (mine === "old") {
          save({ ...now, ...v, name: from.name, by: from.by, memory: from.memory, old: from })
          await work(model, v)
          return toast(`"${from.name}" has the new values, and they are in use.`)
        }
        const by = config().name ?? (await ask(context, { title: "Your name, best the one from GitHub (asked only once)" }, newName(() => false)))
        const memory = by && (here.known ? here.memory : (config().memory ?? (await ask(context, { title: "GB of your graphics card, 0 if you have none" }, numberFrom(0, 1024)))))
        if (memory === undefined || !by) return toast("Not saved.", "info")
        const free = usual({ model, memory })
        const empty = taken(free) ? newName(taken)(free).value : free
        const name = await ask(context, { title: "A name for it, if you want one", placeholder: `Enter takes: ${empty}`, empty }, newName(taken))
        if (!name) return toast("Not saved.", "info")
        const { setting } = save({ ...now, ...v, name, by, memory })
        await use_(setting)
        toast(`"${name}" is saved and in use. To share it: /exosuit, Choose a setting, ctrl+e`, "success", 20000)
      })
      context.ui.dialog.show(() => <Values context={context} title={`Values of ${now.opencode.name ?? model}`} about={named} lines={lines} values={{ context: now.context, temperature: now.temperature, thinking: now.thinking }} use={use} save={keep} />)
    }

    const variant = async (known) => {
      const model = known ?? (await pick("Variants of which model?", models()))
      if (!model) return
      const { base, list } = variants(model)
      const remove = async (id) => {
        if (id === "default" || id === "+") return
        if (await context.ui.dialog.confirm({ title: `Delete the variant "${id}"?`, message: explain(list.find((v) => v.id === id), base), label: { confirm: "Delete" } })) removeVariant(model, id)
        return variant(model)
      }
      const id = await context.ui.dialog.select({
        title: `Variants of ${base.name ?? model}`,
        placeholder: "Enter changes one, /variants switches",
        options: [{ title: "Default", value: "default", description: explain(base) }, ...list.map((v) => ({ title: v.id, value: v.id, description: explain(v, base) })), { title: "+ New variant", value: "+" }],
        actions: [{ bind: "ctrl+d", title: "delete", onTrigger: careful(remove) }],
      })
      if (!id) return
      if (id === "default") return values()
      const name = id === "+" ? await ask(context, { title: "Name of the variant", placeholder: "for example: strict" }, newName(exists(model))) : id
      if (!name) return variant(model)
      const can = await about(model)
      const lines = [temperatureLine(can.temperature), ...(can.levels.length ? [thinkingLine(can.levels)] : [])]
      const keep = careful(async (v) => {
        saveVariant(model, id === "+" ? short(name) : id, v)
        context.ui.dialog.clear()
        toast(`Saved. /variants switches to "${id === "+" ? short(name) : id}".`)
      })
      context.ui.dialog.show(() => <Values context={context} title={`Variant "${name}"`} about={() => `Default: ${explain(base)}`} lines={lines} values={variantValues(model, id)} use={keep} verb="save it" />)
    }

    const run = async () => {
      const id = await select("Which model should be measured?", (await choices()).map((name) => ({ title: name, value: name })))
      if (!id) return
      await measure(address(), id, { tell: (text) => toast(`${text} Please do not use the AI now.`, "info", 60000) })
      toast("Done. /context uses the new numbers now. New settings take them along.", "success", 20000)
    }

    const parts = async (current) => {
      const now = config().parts
      const value = await select("Which parts should run? (after a restart)", Object.entries(PARTS).map(([name, text]) => ({ title: `${name}: ${now[name] ? "on" : "off"}`, value: name, description: text })), current)
      if (!value) return
      saveConfig({ parts: { ...now, [value]: !now[value] } })
      return parts(value)
    }

    const open = async () => {
      const todo = await select("opencode-exosuit", [
        { title: "Choose a setting", value: "choose", description: "Made and tested by others" },
        { title: "Change values", value: "values", description: "Context, temperature, thinking" },
        { title: "Variants", value: "variant", description: "What they do, and your own" },
        { title: "Set up this PC", value: "setUp", description: "Shows everything first" },
        { title: "Measure my card", value: "run", description: "Takes a few minutes" },
        { title: "Parts", value: "parts", description: "Switch parts on and off" },
      ])
      if (todo) await { choose, values, variant, setUp, run, parts }[todo]()
    }
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "exosuit.open", title: "Exosuit", group: "System", palette: true, slash: { name: "exosuit" }, run: careful(open) }],
    }))
  },
}
