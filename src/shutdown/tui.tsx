/** @jsxImportSource @opentui/solid */
// Adds the command /shutdown. It only opens a window, and so does the last line of /exosuit. There is no key for it.
import { writeSync } from "node:fs"
import { open, Shutdown } from "./window.tsx"
import { atLast, end, running } from "./programs.js"
import { result } from "./words.js"
import { tell } from "../ui/message.js"

// `back`: where esc leads to, if the window was opened from another one
export async function openShutdown(context, back = () => context.ui.dialog.clear()) {
  const list = await running().catch((error) => tell(context, error.message, "warning"))
  if (!list) return
  const now = open(list)
  const [state] = now.state
  let over = false
  const leave = (results) => {
    over = true
    // OpenCode writes its own last words, then its program ends. Ours come after them.
    process.once("exit", () => writeSync(1, `\n${result(atLast(results))}\n`))
    context.ui.dialog.clear()
    context.keymap.dispatch("app.exit")
  }
  function show() {
    // Closed while everything ends: it would look as if that was stopped. First OpenCode gives the cursor back to its line, 1 ms after closing
    const again = () => state() === "closes" && !over && setTimeout(show, 5)
    context.ui.dialog.show(() => <Shutdown context={context} now={now} running={running} end={end} back={back} leave={leave} />, again)
    context.ui.dialog.set({ size: "medium", centered: true })
  }
  show()
}

export default {
  id: "shutdown",
  setup(context) {
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "shutdown.open", title: "End everything", group: "System", palette: true, slash: { name: "shutdown" }, run: () => void openShutdown(context) }],
    }))
  },
}
