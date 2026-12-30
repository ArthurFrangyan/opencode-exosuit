// The modes are the files in the folder "agents": Manual, Accept edits, Auto, Plan. OpenCode itself switches them with Shift+Tab, and their rules say what is free.
// In Auto, everything that would ask goes through auto.js first.
// Opening a file with passwords or keys asks the user (rules in opencode.json). A text search has no such rule in OpenCode,
// so its hits in these files are taken out here.
import { mkdirSync, watch } from "node:fs"
import path from "node:path"
import { HOME } from "../home.js"
import { load } from "../session-notes/chat.js"
import { check } from "./auto.js"
import { modes, ours } from "./list.js"
import { secret } from "./secret.js"

export function withoutSecrets(text) {
  let hide = false
  let hidden = 0
  const kept = text.split("\n").filter((line) => {
    const file = line.match(/^(\S.*):\s*$/)?.[1] // a line with a file name, the hits follow below it
    if (file) hide = secret(path.basename(file.replaceAll("\\", "/")))
    if (hide && /^\s+Line \d+:/.test(line)) hidden++
    return !hide
  })
  if (!hidden) return text
  return kept.join("\n").replace(/^Found (\d+)/, (_, n) => `Found ${Math.max(0, n - hidden)}`) + `\n(${hidden} more in files with passwords or keys. They are not shown.)`
}

export default {
  id: "modes",
  async setup(ctx) {
    // OpenCode shows modes in the order they were added, and the start mode first. So all are added again here, in the chosen order.
    // After that OpenCode fills them from their files. Ours start empty. The user's own keep what they had: a small plan.md with only a color
    // still needs OpenCode's rules for Plan.
    await ctx.agent.transform((editor) => {
      for (const { id } of modes()) {
        const before = ours(id) ? {} : { ...editor.get(id) }
        editor.remove(id)
        editor.update(id, (mode) => void Object.assign(mode, before))
      }
    })
    let seen = modes().map((m) => m.id).join()
    mkdirSync(HOME, { recursive: true })
    const watcher = watch(HOME, (_, name) => {
      const now = name === "exosuit.json" && modes().map((m) => m.id).join()
      if (now && now !== seen) (seen = now), void ctx.agent.reload()
    })
    const project = ctx.location?.directory ?? "."
    const calls = new Map() // the complete input of each shell call. The permission question only has parts of it
    const ask = async (model, prompt) => {
      const answer = await ctx.experimental.generate.text({ model: model && { providerID: model.providerID, id: model.id }, prompt }) // without a variant, so it does not think for a minute
      return (answer?.data ?? answer)?.text ?? ""
    }
    await ctx.tool.hook("execute.before", (event) => void (event.tool === "shell" && calls.set(event.id, event.input)))
    await ctx.permission.hook("evaluate", async (event) => {
      if (event.agent !== "auto" || event.effect !== "ask" || !ours("auto")) return
      try {
        const chat = await load(event.sessionID)
        const { command, workdir } = calls.get(event.source?.id) ?? {}
        if (event.action === "shell" && !command) return
        const { free, why } = await check({ action: event.action, command }, chat.turns, path.resolve(project, workdir ?? "."), (prompt) => ask(chat.model, prompt), project)
        if (free) event.effect = "allow"
        else event.message = why
      } catch {} // then the user is asked
    })
    await ctx.tool.hook("execute.after", (event) => void calls.delete(event.id))
    await ctx.tool.hook("execute.after", (event) => {
      if (event.tool !== "grep" || !Array.isArray(event.result?.content)) return
      event.result = { ...event.result, content: event.result.content.map((c) => (c.type === "text" ? { ...c, text: withoutSecrets(c.text) } : c)) }
    })
    return () => watcher.close()
  },
}
