// Adds the command /online with switches for everything in OpenCode that uses the internet.
import { online, save } from "./settings.js"

export default {
  id: "online",
  setup(context) {
    const open = async (current) => {
      const now = online()
      const word = (name) => (now[name] ? "on" : "off")
      const any = now.models || now.web || now.update
      const value = await context.ui.dialog.select({
        title: "What may use the internet?",
        current,
        options: [
          { title: any ? "Switch everything off" : "Switch everything on", value: "all" },
          { title: `Online AI models: ${word("models")}`, value: "models", description: "Your chat leaves this PC" },
          { title: `Web search and websites: ${word("web")}`, value: "web", description: "What you search for" },
          { title: `Check for updates: ${word("update")}`, value: "update", description: "New versions" },
        ],
      })
      if (!value) return
      save(value === "all" ? { models: !any, web: !any, update: !any } : { [value]: !now[value] })
      return open(value)
    }
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "online.choose", title: "Online services", group: "System", palette: true, slash: { name: "online" }, run: () => open("all") }],
    }))
  },
}
