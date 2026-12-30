/** @jsxImportSource @opentui/solid */
// Adds the command /exosuit, see src/start, and the window that shows what would be set up.
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import { config } from "../config.js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { flow } from "../ui/keys.js"
import { wrap } from "../models/details.js"
import { openStart } from "../start/index.tsx"
import { lastVariant } from "../models/remembered.js"
import { openModels } from "../models/tui.js"
import { LOCAL } from "./place.js"
import { apply, models, plan } from "./settings.js"
import { meant, named } from "./variants.js"
import { helpers } from "./variants-window.tsx"
import shutdown from "../shutdown/tui.tsx"

const AROUND = 6 // lines around the list: edges, title, the one that says how much is left, message, the empty one

// Everything that will be changed. The list can be longer than the screen, so only the list moves, and the keys are always there.
function Changes(props) {
  const theme = themeOf(props.context)
  const size = useTerminalDimensions()
  const room = useRoom()
  const [first, setFirst] = createSignal(0)
  const part = (title, list) => (list.length ? [{ text: "" }, { text: title, title: true }, ...list.flatMap((text) => wrap(text, room() - 4).map((line, i) => ({ text: `${i ? "    " : "  "}${line}` })))] : [])
  const lines = createMemo(() => [...part("This will be added:", props.plan.changes), ...part("You already have your own, it stays:", props.plan.kept)])
  const keys = () => flow([{ does: "Do it, with a backup", key: "enter" }, ...(lines().length > height() ? [{ does: "Read on", key: "↑/↓" }] : [])], room())
  const height = createMemo(() => Math.max(3, Math.min(lines().length, size().height - AROUND - 1)))
  const last = () => Math.max(0, lines().length - height())
  const at = () => Math.min(first(), last())
  const move = (by) => setFirst(Math.max(0, Math.min(last(), at() + by)))
  props.context.keymap.layer(() => ({
    mode: "global",
    priority: 100,
    commands: [
      { bind: "return", run: () => props.yes() },
      { bind: "escape,backspace", run: () => props.back() },
      { bind: "up", run: () => move(-1) },
      { bind: "down", run: () => move(1) },
      { bind: "pageup", run: () => move(1 - height()) },
      { bind: "pagedown", run: () => move(height() - 1) },
    ],
  }))
  const left = () => last() - at()
  return (
    <Frame context={props.context} title="Set up this PC" back={() => props.back()} keys={keys()}>
      <box height={height()} onMouseScroll={(e) => e.scroll && move(e.scroll.direction === "up" ? -1 : 1)}>
        <For each={lines().slice(at(), at() + height())}>{(line) => <text height={1} wrapMode="none" fg={line.title ? theme.text.base : theme.text.muted}>{line.text || " "}</text>}</For>
      </box>
      <Show when={last()}>
        <text height={1} fg={theme.text.base}>{left() ? `  ↓ ${left()} more ${left() === 1 ? "line" : "lines"}` : " "}</text>
      </Show>
    </Frame>
  )
}

export default {
  id: "opencode-exosuit",
  setup(context) {
    const { toast, careful } = helpers(context)

    const setUp = async (back) => {
      const wanted = await plan()
      if (!wanted.changes.length) {
        await context.ui.dialog.alert({ title: "Set up this PC", message: "Everything is set up already." })
        return back()
      }
      const yes = careful(async () => {
        context.ui.dialog.clear()
        const backup = await apply(wanted)
        toast(`Done.${backup ? ` Your old settings: ${backup}` : ""} Restart OpenCode once.`, "success", 15000)
      })
      context.ui.dialog.show(() => <Changes context={context} plan={wanted} yes={yes} back={back} />)
      context.ui.dialog.set({ size: "medium", centered: true }) // from the top it would begin at a quarter of the screen, and a low one would not show the keys
    }

    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "exosuit.open", title: "Exosuit", group: "System", palette: true, slash: { name: "exosuit" }, run: careful(() => openStart(context, { careful, setUp })) }],
    }))
    shutdown.setup(context)
    if (!config().parts.variants) return

    // The model of this chat, if it is one of the local ones. All others keep OpenCode's own list.
    const local = () => {
      const now = context.ui.model.current()
      return LOCAL.includes(now?.providerID) && models(now.providerID).includes(now.modelID) ? now : undefined
    }
    // OpenCode shows no variant if nothing was chosen yet, and also if the chosen one is gone, for example because it has another name now.
    // Then this chooses the one that is meant, otherwise the default. So its name is always seen below the chat, and an old chat goes on as before.
    const chosen = ({ providerID, modelID }) => {
      const route = context.ui.router.current()
      const chat = route.type === "session" ? context.data.session.get(route.sessionID)?.model : undefined
      return chat?.providerID === providerID && chat.id === modelID ? chat.variant : lastVariant(providerID, modelID)
    }
    createEffect(() => {
      const now = local()
      if (!now || now.variant) return
      const { list, mark } = named(now.modelID)
      const before = chosen(now)
      const id = list.some((v) => v.id === before) ? mark : meant(now.modelID, before) // it still exists: then ctrl+t went on from the last one, and the first one comes
      if (context.ui.model.variant.list().includes(id)) context.ui.model.variant.set(id)
    })
    // The same name as OpenCode's own command, so /variants opens this list, also if the model of an old chat is gone: then another one can be chosen there. `false` goes on to OpenCode's.
    context.keymap.layer(() => ({
      mode: "global",
      priority: 100,
      commands: [{ id: "variant.list", title: "Switch model variant", group: "Agent", palette: true, slash: { name: "variants", aliases: ["thinking", "effort"] }, run: () => (LOCAL.includes(context.ui.model.current()?.providerID) ? openModels({ line: "variant" }) : false) }],
    }))
  },
}
