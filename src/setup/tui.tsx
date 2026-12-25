/** @jsxImportSource @opentui/solid */
// Adds the command /exosuit: choose or create a setting, variants, set up this PC, measure the card, switch parts on and off.
import { createSignal, For } from "solid-js"
import { config, PARTS, saveConfig } from "../config.js"
import { measure } from "../measure.js"
import { about, address, installed, levelName } from "../ollama.js"
import { bestFor, card, settings } from "../settings.js"
import { contextLine, temperatureLine, thinkingLine } from "../values/lines.js"
import { Values } from "../values/screen.tsx"
import { arrange, FEW } from "./choose.js"
import { ask, form, newName, numberFrom } from "./form.js"
import { apply, models, plan, save, start, taken, origin, use as use_, work } from "./settings.js"
import { exists, explain, removeVariant, saveVariant, variants } from "./variants.js"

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
      const id = await context.ui.dialog.select({
        title: "Choose a setting",
        placeholder: "Type a model, a card, 6gb, a name ...",
        current: config().setting,
        get options() {
          return arrange(all, favorites(), here)
        },
        actions: [
          { bind: "ctrl+n", title: "new setting", selection: "none", onTrigger: careful(values) },
          ...(all.length > FEW ? [{ bind: "ctrl+f", title: (o) => (favorites().includes(o?.value) ? "unfavorite" : "favorite"), onTrigger: mark }] : []),
        ],
      })
      if (!id) return
      const setting = all.find((s) => s.id === id)
      const news = await use_(setting)
      toast(`${setting.model} now uses "${setting.name}" with ${setting.context}k context.${news.length ? ` New variants: ${news.join(", ")}. See /exosuit, Variants.` : ""}`)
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
      const model = await pick("For which model?", await installed())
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
        await work(model, v)
        toast("In use from your next message on, also after a restart.")
      })
      const keep = careful(async (v) => {
        const here = card()
        const name = await ask(context, { title: "Name of your setting", placeholder: "for example: Fast on a laptop" }, newName(taken))
        const by = name && (config().name ?? (await ask(context, { title: "Your name or nickname (asked only once)" }, newName(() => false))))
        const memory = by && (here.known ? here.memory : (config().memory ?? (await ask(context, { title: "GB of your graphics card, 0 if you have none" }, numberFrom(0, 1024)))))
        if (memory === undefined || !by) return toast("Not saved.", "info")
        const { file, setting } = save({ ...now, ...v, name, by, memory })
        await use_(setting)
        toast(`"${name}" is saved and in use. To share it, send this file: ${file}`, "success", 20000)
      })
      context.ui.dialog.show(() => <Values context={context} title={`Values of ${now.opencode.name ?? model}`} about={named} lines={lines} values={{ context: now.context, temperature: now.temperature, thinking: now.thinking }} use={use} save={keep} />)
    }

    const variant = async (current) => {
      const model = typeof current === "string" ? current : await pick("Variants of which model?", models())
      if (!model) return
      const { base, list } = variants(model)
      const remove = async (id) => {
        if (id === "default" || id === "+") return
        if (await context.ui.dialog.confirm({ title: `Delete the variant "${id}"?`, message: explain(list.find((v) => v.id === id)), label: "Delete" })) removeVariant(model, id)
        return variant(model)
      }
      const id = await context.ui.dialog.select({
        title: `Variants of ${base.name ?? model}`,
        placeholder: "Enter changes one, /variants switches",
        options: [{ title: "Default", value: "default", description: explain(base, true) }, ...list.map((v) => ({ title: v.id, value: v.id, description: explain(v) })), { title: "+ New variant", value: "+" }],
        actions: [{ bind: "ctrl+d", title: "delete", onTrigger: careful(remove) }],
      })
      if (!id) return
      if (id === "default") return toast('"Default" is your working setting. "Change values" changes it.', "info")
      const old = list.find((v) => v.id === id)
      const values = { name: old?.id, temperature: old?.body?.temperature, thinking: old?.settings?.reasoningEffort }
      const { levels } = await about(model)
      const done = await form(context, old ? `Variant "${id}"` : "New variant", values, [
        { key: "name", title: "Name", show: (v) => v.name, ask: (v) => ask(context, { title: "Name of the variant", placeholder: "for example: strict", value: v.name }, newName(exists(model, old?.id))) },
        { key: "temperature", title: "Temperature", show: (v) => (v.temperature === undefined ? "like Default" : String(v.temperature)), ask: (v) => ask(context, { title: "Temperature: 0 is strict, 1 is creative", value: v.temperature === undefined ? "" : String(v.temperature) }, numberFrom(0, 2)) },
        { key: "thinking", title: "Thinking", hidden: () => !levels.length, show: (v) => (v.thinking === undefined ? "like Default" : levelName(levels, v.thinking)), ask: (v) => select("Thinking", levels, v.thinking) },
      ])
      if (!done) return
      const { id: name } = saveVariant(model, done, old?.id)
      toast(`Saved. /variants switches to "${name}".`)
      return variant(model)
    }

    const run = async () => {
      const id = await select("Which model should be measured?", (await installed()).map((name) => ({ title: name, value: name })))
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
