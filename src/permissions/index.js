// The three permission levels. The menu for choosing one is in tui.tsx.
// Rules with "deny" in opencode.json always stay blocked, whatever the level is.
import { level } from "./level.js"
import { reading } from "./looking.js"

const HARMLESS = ["note", "plan", "mark", "part", "recall", "question"] // the AI's own notes and its questions to the user

export default {
  id: "permission-levels",
  async setup(ctx) {
    const commands = new Map() // the complete command of each call. The permission question only has parts of it
    await ctx.tool.hook("execute.before", (event) => void (event.tool === "shell" && commands.set(event.id, event.input)))
    await ctx.tool.hook("execute.after", (event) => void commands.delete(event.id))
    await ctx.permission.hook("evaluate", async (event) => {
      if (HARMLESS.includes(event.action)) return
      const now = level()
      if (now === "ask") event.effect = "ask"
      else if (now === "all") event.effect = "allow"
      else if (event.action === "shell" && commands.has(event.source?.id)) {
        const { free, reason } = await reading(commands.get(event.source.id), event.resources, ctx.location.directory)
        if (free) event.effect = "allow"
        else if (reason && event.effect === "ask") event.message = reason
      }
    })
  },
}
