// Adds the command /history: may the program look into the earlier chats of this project?
import { tell } from "../ui/message.js"
import { on, save } from "./state.js"
import { listOf } from "../ui/list.js"

// back: where esc and enter lead, if it was opened from another window
export async function openHistory(context, back) {
  const value = await listOf(context, {
    title: "Look into earlier chats of this project?",
    current: on() ? "on" : "off",
    options: [
      { title: "On", value: "on", description: "With every question, at most two places" },
      { title: "Off", value: "off", description: "Only this chat" },
    ],
  })
  if (value) save(value === "on")
  back?.()
  if (value) tell(context, `Earlier chats: ${value}`)
}

export default {
  id: "history",
  setup(context) {
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "history.choose", title: "Earlier chats", group: "System", palette: true, slash: { name: "history" }, run: () => openHistory(context) }],
    }))
  },
}
