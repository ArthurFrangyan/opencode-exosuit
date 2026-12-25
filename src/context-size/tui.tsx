/** @jsxImportSource @opentui/solid */
// Adds the command /context: a slider for how much the model can keep in mind at once.
import { createSignal, For, Show } from "solid-js"
import { best, facts, steps, why } from "./sizes.js"
import { look, setSize } from "./settings.js"

function Slider(props) {
  const theme = props.context.theme
  const list = steps(props.id)
  const nearest = list.reduce((a, b) => (Math.abs(b - props.now) < Math.abs(a - props.now) ? b : a))
  const [at, setAt] = createSignal(list.indexOf(nearest))
  const chosen = () => list[at()]
  const move = (by) => setAt(Math.max(0, Math.min(list.length - 1, at() + by)))
  props.context.keymap.layer(() => ({
    mode: "global", // the window has its own input mode, "global" works there as well
    priority: 100,
    commands: [
      { bind: "left", run: () => move(-1) },
      { bind: "right", run: () => move(1) },
      { bind: "r", run: () => setAt(list.indexOf(best(props.id))) },
      { bind: "return", run: () => props.save(chosen()) },
    ],
  }))
  return (
    <box paddingLeft={2} paddingRight={2} paddingBottom={1}>
      <text fg={theme.text.base}>
        <b>Context size</b> of {props.name}
      </text>
      <box flexDirection="row" marginTop={1}>
        <For each={list}>
          {(k, i) => (
            <text fg={i() <= at() ? theme.text.feedback.warning.base : theme.text.muted} onMouseUp={() => setAt(i())}>
              {i() === 0 ? "" : i() <= at() ? "━━━━━━" : "──────"}
              {i() === at() ? "●" : i() < at() ? "━" : "○"}
            </text>
          )}
        </For>
      </box>
      <box flexDirection="row">
        <For each={list}>
          {(k, i) => (
            <text fg={i() === at() ? theme.text.base : theme.text.muted} onMouseUp={() => setAt(i())}>
              {`${k}k`.padEnd(7)}
            </text>
          )}
        </For>
      </box>
      <text marginTop={1} fg={theme.text.base}>
        {chosen()}k{chosen() === best(props.id) ? " (recommended)" : ""}
        {chosen() === props.now ? " (in use)" : ""}
      </text>
      <For each={facts(props.id, chosen())}>{(line) => <text wrapMode="word" fg={theme.text.muted}>{line}</text>}</For>
      <text marginTop={1} wrapMode="word" fg={theme.text.base}>
        Why {best(props.id)}k: {why(props.id)}
      </text>
      <text marginTop={1} fg={theme.text.muted}>
        ←/→ change   r recommended   enter save   esc cancel
      </text>
    </box>
  )
}

export default {
  id: "context-size",
  setup(context) {
    const toast = (message, variant) => context.ui.toast.show({ message, variant, duration: 6000 })
    const open = () => {
      const model = context.ui.model.current()
      const id = model?.modelID ?? model?.id
      const found = model && look(model.providerID, id)
      if (!found) return toast("The context size can only be changed for the local models.", "warning")
      const save = async (k) => {
        context.ui.dialog.clear()
        if (k === found.now) return
        try {
          await setSize(id, k)
          toast(`Context size: ${k}k, from your next message on. The first answer takes longer, the model is loaded again.`, "success")
        } catch (error) {
          toast(`Nothing was changed. ${error.message}`, "error")
        }
      }
      context.ui.dialog.show(() => <Slider context={context} id={id} name={found.name} now={found.now} save={save} />)
    }
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "context-size.choose", title: "Context size", group: "Model", palette: true, slash: { name: "context" }, run: open }],
    }))
  },
}
