// With /history on, the program looks into the earlier chats of this project whenever the user asks something.
// This is not `recall`: that one only searches the older part of the current chat.
import { search } from "./search.js"
import { on } from "./state.js"

export default {
  id: "history",
  async setup(ctx) {
    const added = new Map() // message id -> what was found for it. It stays with its message, so the beginning of the chat never changes.
    await ctx.session.hook("prompt", async (event) => {
      try {
        const text = event.prompt?.text?.trim()
        const id = event.messageID || event.id
        if (!on() || !text || !id || added.has(id)) return
        const found = await search(text, { directory: ctx.location?.directory ?? ".", sessionID: event.sessionID })
        if (found) added.set(id, found)
      } catch {}
    })
    await ctx.session.hook("context", async (event) => {
      try {
        event.messages.forEach((m, i) => {
          const more = m.role === "user" && added.get(m.id)
          if (more) event.messages[i] = { ...m, content: [...(Array.isArray(m.content) ? m.content : [{ type: "text", text: String(m.content) }]), { type: "text", text: more }] }
        })
      } catch {}
    })
  },
}
