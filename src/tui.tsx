// Everything that is seen on the screen: the menus and the to-do list at the side.
import { config } from "./config.js"
import contextSize from "./context-size/tui.js"
import controller from "./controller/tui.js"
import guards from "./guards/tui.js"
import history from "./history/tui.js"
import models from "./models/tui.js"
import modes from "./modes/tui.js"
import notices from "./notices/tui.js"
import online from "./online/tui.js"
import sessionNotes from "./session-notes/tui.tsx"
import setup from "./setup/tui.tsx"
import { staying } from "./ui/stay.js"

const PARTS = { "session-notes": sessionNotes, models, modes, guards, history, "context-size": contextSize, online, controller }

export default {
  id: "opencode-exosuit",
  setup(opencode) {
    const context = staying(opencode)
    const { parts } = config()
    setup.setup(context) // /exosuit is always there, otherwise nobody could switch a part on again
    for (const [name, part] of Object.entries(PARTS)) if (parts[name]) part.setup(context)
    notices.setup(context)
  },
}
