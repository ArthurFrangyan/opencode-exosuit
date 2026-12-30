// Everything that runs inside the OpenCode server. Each part can be switched off in exosuit.json.
import functions from "./cards/index.js"
import { config } from "./config.js"
import controller from "./controller/index.js"
import guards from "./guards/index.js"
import history from "./history/index.js"
import lookFirst from "./look-first/index.js"
import models from "./models/index.js"
import modes from "./modes/index.js"
import sessionNotes from "./session-notes/index.js"
import show from "./show/index.js"
import variants from "./variants/index.js"
import workflow from "./workflow/index.js"

const PARTS = { functions, guards, history, "look-first": lookFirst, models, modes, "session-notes": sessionNotes, show, variants, workflow, controller } // controller last: it waits only for what the others let through

export default {
  id: "opencode-exosuit",
  async setup(ctx) {
    const { parts } = config()
    const ends = []
    for (const [name, part] of Object.entries(PARTS)) {
      if (!parts[name]) continue
      try {
        ends.push(await part.setup(ctx))
      } catch (error) {
        console.error(`opencode-exosuit: ${name} did not start: ${error.message}`) // the other parts still work
      }
    }
    return () => ends.forEach((end) => end?.())
  },
}
