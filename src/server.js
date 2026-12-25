// Everything that runs inside the OpenCode server. Each part can be switched off in exosuit.json.
import { config } from "./config.js"
import lookFirst from "./look-first/index.js"
import permissions from "./permissions/index.js"
import sessionNotes from "./session-notes/index.js"
import show from "./show/index.js"

const PARTS = { "session-notes": sessionNotes, "look-first": lookFirst, permissions, show }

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
