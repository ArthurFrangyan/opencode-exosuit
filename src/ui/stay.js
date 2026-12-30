// OpenCode has a few keys that work everywhere, also above a window: its list of projects (ctrl+o), its list of chats, a new chat.
// Pressed by accident, one of them would replace our window. shift+tab would change the mode of the chat behind it, and nobody would see that.
// While one of ours is open they do nothing.
import { createSignal } from "solid-js"

const EVERYWHERE = ["open.menu", "session.list", "session.new", "agent.cycle", "agent.cycle.reverse"]

// The same context, but every window opened with it holds these keys until it is closed.
// The window itself comes later and wins, so it can still use such a key for something of its own.
export function staying(context) {
  const { dialog } = context.ui
  const [windows, setWindows] = createSignal(0)
  context.keymap.layer(() => ({ mode: "global", enabled: () => windows() > 0, commands: EVERYWHERE.map((id) => ({ id, title: "Stay in this window", run() {} })) }))
  const hold = () => (setWindows((n) => n + 1), () => setWindows((n) => n - 1))
  const question = (name) => ({
    value(...what) {
      const end = hold()
      return dialog[name](...what).finally(end)
    },
  })
  const show = {
    value(render, closed, ...more) {
      const end = hold()
      return dialog.show(render, () => (end(), closed?.()), ...more)
    },
  }
  const held = Object.create(dialog, { show, ...Object.fromEntries(["select", "prompt", "confirm", "alert"].map((name) => [name, question(name)])) })
  return Object.create(context, { ui: { value: Object.create(context.ui, { dialog: { value: held } }) } })
}
