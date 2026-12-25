// Adds the command /permissions with a menu for the three levels.
import { level, setLevel } from "./level.js"

const options = [
  { title: "Ask everything", value: "ask", description: "Asks before every step" },
  { title: "Reading is free", value: "read", description: "Asks before changes, commands, web" },
  { title: "Allow everything", value: "all", description: "Asks nothing until the next start" },
]

export default {
  id: "permission-levels",
  setup(context) {
    if (level() === "all") setLevel("read") // never stays on by accident
    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "permission-levels.choose",
          title: "Permission level",
          group: "Permissions",
          palette: true,
          slash: { name: "permissions" },
          run: async () => {
            const value = await context.ui.dialog.select({ title: "What may the AI do without asking?", current: level(), options })
            if (!value) return
            setLevel(value)
            context.ui.toast.show({ message: `Permission level: ${options.find((o) => o.value === value).title}`, variant: value === "all" ? "warning" : "success" })
          },
        },
      ],
    }))
  },
}
