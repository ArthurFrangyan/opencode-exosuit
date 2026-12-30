// Takes the built-in functions out of a request that the card of this model has switched off. All other models keep everything.
import { removed } from "./functions.js"
import { LOCAL } from "../setup/place.js"
import { chosenSkills, forAI, functionsOf, opened } from "./kept.js"

const SKILLS = "core/skill-guidance" // OpenCode's name for the list of skills in the instructions
const ONE = /  <skill>\n    <id>(.*?)<\/id>\n[\s\S]*?  <\/skill>\n?/g
const LIST = /Skills provide specialized instructions[\s\S]*?<\/available_skills>\s*/
const WORK = ["read", "glob", "grep", "edit", "write", "patch", "shell", "webfetch", "websearch", "question", "subagent", "execute", "skill"]

// The list of skills, but only with these.
export const onlySkills = (text, ids) => text.replace(ONE, (all, id) => (ids.includes(id) ? all : ""))

// `skills`: the ids the AI may choose from, if it may choose at all.
export function clear(event, functions, skills = []) {
  const { tools, guides } = removed(functions)
  // OpenCode tells which part of the instructions is what. Without that nothing is changed.
  for (const part of event.system ?? []) {
    for (const { key, text } of part.metadata?.experimental?.instructions ?? []) {
      const now = guides.has(key) ? "" : key === SKILLS && functions.skills ? onlySkills(text, skills) : text
      if (now !== text) part.text = part.text.replace(text, () => now).replace(/\n{3,}/g, "\n\n")
    }
  }
  // Skills that were allowed in the middle of a chat come as a message of their own. It has no mark, only the same words.
  if (functions.skills)
    event.messages = event.messages?.flatMap((m) => {
      if (m.role !== "system") return [m]
      const content = (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content).map((p) => ({ ...p, text: (functions.skills === "ai" ? onlySkills(p.text, skills) : p.text.replace(LIST, "")).trim() }))
      return content.some((p) => p.text) ? [{ ...m, content }] : []
    })
  for (const name of tools) delete event.tools[name]
  // Nothing left to work with: then our own tools, such as the one for notes, only confuse a model that can only talk.
  if (tools.size && !WORK.some((name) => event.tools[name])) for (const name of Object.keys(event.tools)) delete event.tools[name]
}

export default {
  id: "functions",
  async setup(ctx) {
    const run = async (event) => {
      if (!event.model || !event.tools) return
      const own = LOCAL.includes(event.model.providerID) ? functionsOf(event.model.id) : undefined
      // Skills were allowed from our menu for one model. For all others nothing should change.
      const functions = opened() && own?.skills === undefined ? { ...own, skills: "hand" } : own
      if (!functions) return
      if (functions.skills !== "ai" || !event.tools.skill) return clear(event, functions)
      const list = await ctx.skill.list()
      const skills = forAI(list.data ?? list, chosenSkills()).map((s) => s.id)
      clear(event, skills.length ? functions : { ...functions, skills: "hand" }, skills)
    }
    // A long chat is shortened with the same request, otherwise Ollama would have to read everything again.
    await ctx.session.hook("context", run)
    await ctx.session.hook("compaction", run)
  },
}
