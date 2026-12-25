// The three permission levels. The menu for choosing one is in tui.tsx.
// Rules with "deny" in opencode.json always stay blocked, whatever the level is.
import { readJson, SETTINGS } from "../home.js"
import { level } from "./level.js"
import { reading } from "./looking.js"

const HARMLESS = ["note", "plan", "mark", "part", "recall", "question"] // the AI's own notes and its questions to the user

// cmd.exe reads quotes differently and starts programs from the project folder, so nothing is free there.
// OpenCode only takes it when somebody chose it or when there is no PowerShell.
const oldShell = () => {
  try {
    return /(^|[\\/])cmd(\.exe)?$/i.test(readJson(SETTINGS, {}).shell ?? process.env.SHELL ?? "")
  } catch {
    return true // the settings cannot be read, so ask
  }
}

export default {
  id: "permission-levels",
  async setup(ctx) {
    const commands = new Map() // the complete command of each call. The permission question only has parts of it
    await ctx.tool.hook("execute.before", (event) => void (event.tool === "shell" && commands.set(event.id, event.input)))
    await ctx.tool.hook("execute.after", (event) => void commands.delete(event.id))
    await ctx.permission.hook("evaluate", async (event) => {
      if (HARMLESS.includes(event.action) || event.effect === "deny") return
      const now = level()
      if (now === "ask") event.effect = "ask"
      else if (now === "all") event.effect = "allow"
      else if (event.action === "shell" && commands.has(event.source?.id) && !oldShell()) {
        const { free, reason } = await reading(commands.get(event.source.id), event.resources, ctx.location.directory)
        if (free) event.effect = "allow"
        else if (reason && event.effect === "ask") event.message = reason
      }
    })
  },
}
