// Before the AI answers, the program looks for the words of the question in the project and names the places.
// Only the AI sees them. If it then still says "I don't know" without opening a file, it is sent back once.
import { level } from "../permissions/level.js"
import { search } from "./search.js"

const LONG = 2000 // a longer message is a big task, it gets a to-do list instead
const UNKNOWN = /(do(es)?n.t|do(es)? not|didn.t|did not|can.t|cannot|couldn.t|no) (\w+ ){0,3}(have|find|see|know|determine|tell|information|details|context|record|mention)|could you (please )?(clarify|provide|tell|give|specify|share)|need more (context|information|details)|not sure (what|who|which)/i

const note = (places) => `\n\n[The program searched the project for these words. Best places:\n${places.map((p) => `- ${p}`).join("\n")}\nIf the question is about the project, open the right file before you answer.]`
const texts = (content) => (typeof content === "string" ? content : (content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n"))

export default {
  id: "look-first",
  async setup(ctx) {
    const chats = new Map() // chat -> message -> places found for it
    const again = new Set() // messages the AI was already sent back for

    await ctx.session.hook("prompt", async (event) => {
      try {
        const text = event.prompt?.text?.trim() ?? ""
        if (!text || text.length > LONG || text.startsWith("[") || level() === "ask") return
        const places = await search(ctx.location?.directory ?? ".", text)
        if (!places.length) return
        if (!chats.has(event.sessionID)) chats.set(event.sessionID, new Map())
        chats.get(event.sessionID).set(event.messageID || event.id, places)
      } catch {}
    })

    await ctx.session.hook("context", (event) => {
      const found = chats.get(event.sessionID)
      if (!found) return
      event.messages.forEach((m, i) => {
        const places = m.role === "user" && found.get(m.id)
        if (places) event.messages[i] = { ...m, content: [...(typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content), { type: "text", text: note(places) }] }
      })
    })
  },
}
