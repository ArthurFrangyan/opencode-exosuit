// Adds the command /online with switches for everything in OpenCode that uses the internet.
import { online, save } from "./settings.js"
import { listOf } from "../ui/list.js"

// back: where esc leads, if it was opened from another window
export function openOnline(context, back) {
  const open = async (current) => {
    const now = online()
    const word = (name) => (now[name] ? "on" : "off")
    const any = now.models || now.web || now.update
    const value = await listOf(context, {
      title: "What may use the internet?",
      current,
      options: [
        { title: any ? "Switch everything off" : "Switch everything on", value: "all" },
        { title: `Online AI models: ${word("models")}`, value: "models", description: "Your chat leaves this PC" },
        { title: `Web search and websites: ${word("web")}`, value: "web", description: "What you search for" },
        { title: `Check for updates: ${word("update")}`, value: "update", description: "New versions" },
      ],
    }, "Switch")
    if (!value) return back?.()
    save(value === "all" ? { models: !any, web: !any, update: !any } : { [value]: !now[value] })
    return open(value)
  }
  return open("all")
}

export default {
  id: "online",
  setup(context) {
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "online.choose", title: "Online services", group: "System", palette: true, slash: { name: "online" }, run: () => openOnline(context) }],
    }))
  },
}
