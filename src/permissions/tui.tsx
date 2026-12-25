/** @jsxImportSource @opentui/solid */
// Adds the command /permissions with a menu for the three levels, and shows why a harmless-looking command is asked about.
import { Show } from "solid-js"
import { level, setLevel } from "./level.js"

const options = [
  { title: "Ask everything", value: "ask", description: "Asks before every step" },
  { title: "Reading is free", value: "read", description: "Asks before changes, commands, web" },
  { title: "Allow everything", value: "all", description: "Asks nothing until the next start" },
]

// OpenCode keeps the reason with its question, but does not show it. So it gets a line above the question.
function Reason(props) {
  const reason = () => props.context.data.session.permission.list(props.sessionID)?.[0]?.message
  return (
    <Show when={reason()}>
      <text wrapMode="word" fg={props.context.theme.text.feedback.warning.base}>
        {reason()}
      </text>
    </Show>
  )
}

export default {
  id: "permission-levels",
  setup(context) {
    context.ui.slot({ append: "session.composer.top", render: (props) => <Reason context={context} sessionID={props.sessionID} /> })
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
