/** @jsxImportSource @opentui/solid */
// Adds the command /exosuit: set up this PC, choose the graphics card, measure it, switch parts on and off.
import { For } from "solid-js"
import { config, PARTS, saveConfig } from "../config.js"
import { measure } from "../measure.js"
import { card, MINE, profiles } from "../profiles.js"
import { address, apply, installed, plan } from "./settings.js"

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
    const careful = (run) => async () => {
      try {
        await run()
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
      const here = card()
      const options = [
        { title: "Automatic", value: "auto", description: `Your card: ${here.name}${here.memory ? `, ${here.memory} GB` : ""}` },
        ...profiles().map((p) => ({ title: p.id === "my-card" ? "My own measurement" : `${p.card}, ${p.memory} GB`, value: p.id, description: Object.keys(p.models).join(", ") })),
      ]
      const value = await select("Whose numbers should be used?", options, config().profile)
      if (value) saveConfig({ profile: value })
    }

    const run = async () => {
      const id = await select("Which model should be measured?", (await installed()).map((name) => ({ title: name, value: name })))
      if (!id) return
      await measure(address(), id, { tell: (text) => toast(`${text} Please do not use the AI now.`, "info", 60000) })
      toast(`Done. /context uses the new numbers now. To help others, share this file: ${MINE}`, "success", 20000)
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
        { title: "Set up this PC", value: "setUp", description: "Shows everything first" },
        { title: "Graphics card", value: "choose", description: "Whose speed numbers are used" },
        { title: "Measure my card", value: "run", description: "Takes a few minutes" },
        { title: "Parts", value: "parts", description: "Switch parts on and off" },
      ])
      if (todo) await { setUp, choose, run, parts }[todo]()
    }
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "exosuit.open", title: "Exosuit", group: "System", palette: true, slash: { name: "exosuit" }, run: careful(open) }],
    }))
  },
}
