// The three permission levels. The menu for choosing one is in tui.js.
// Rules with "deny" in opencode.json always stay blocked, whatever the level is.
import { level } from "./level.js"
import { onlyLooks } from "./looking.js"

const HARMLESS = ["note", "plan", "mark", "part", "recall", "question"] // the AI's own notes and its questions to the user

export default {
  id: "permission-levels",
  async setup(ctx) {
    await ctx.permission.hook("evaluate", (event) => {
      if (HARMLESS.includes(event.action)) return
      const now = level()
      if (now === "ask") event.effect = "ask"
      else if (now === "all") event.effect = "allow"
      else if (event.action === "shell" && event.resources.length && event.resources.every((command) => onlyLooks(command, ctx.location.directory))) event.effect = "allow"
    })
  },
}
