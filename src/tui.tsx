// Everything that is seen on the screen: the menus and the to-do list at the side.
import { config } from "./config.js"
import contextSize from "./context-size/tui.tsx"
import online from "./online/tui.js"
import permissions from "./permissions/tui.tsx"
import sessionNotes from "./session-notes/tui.tsx"
import setup from "./setup/tui.tsx"

const PARTS = { "session-notes": sessionNotes, permissions, "context-size": contextSize, online }

export default {
  id: "opencode-exosuit",
  setup(context) {
    const { parts } = config()
    setup.setup(context) // /exosuit is always there, otherwise nobody could switch a part on again
    for (const [name, part] of Object.entries(PARTS)) if (parts[name]) part.setup(context)
  },
}
