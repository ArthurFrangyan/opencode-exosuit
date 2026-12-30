// Three guards against going round in circles: the same step, the same text, and thinking without an end.
// A fourth one tells the AI where its change landed, and at once when it has broken the file.
// And the title of a chat is asked for without thinking, see title.js.
// Each one can be switched off with /guards, see tui.js, or for one model in /models. Only local models are watched.
import path from "node:path"
import { watched } from "./reply.js"
import { Steps, steps } from "./repeats.js"
import { look } from "../context-size/settings.js"
import { LOCAL as PLACES } from "../setup/place.js"
import { named } from "../setup/variants.js"
import { repaired } from "./breaks.js"
import { Files } from "./broken.js"
import { cut } from "./room.js"
import { settings } from "./settings.js"
import { withoutThinking } from "./title.js"

const HINT = 3, END = 5 // the same step for the 3rd time gets a hint, the 5th time is the last one
const CHANGES = ["edit", "write"]
const LOCAL = ["127.0.0.1", "localhost", "[::1]"]

export default {
  id: "guards",
  async setup(ctx) {
    const over = new Map() // chats without tools until the next message of the user -> steps they still tried
    const sent = new Map() // chat -> the request that is on its way
    const files = new Files()
    const place = (input) => path.resolve(ctx.location?.directory ?? ".", String(input?.path))
    const sizes = new Map() // chat with a local model -> its context, in thousands of tokens
    const who = new Map() // chat -> the model and variant that answer in it
    // Each model and variant can have own values. Without a chosen variant it is the default.
    const rules = (model) => (PLACES.includes(model?.providerID) ? settings(model.id, !model.variant || model.variant === "default" ? named(model.id).mark : model.variant) : settings())

    // Only repeats inside one run count. A new message starts from zero, and so does a task that is sent again on
    // purpose, for example by a to-do list or a command like /loop.
    const again = ({ sessionID }) => {
      steps.delete(sessionID)
      over.delete(sessionID)
    }
    await ctx.session.hook("prompt", again)
    void (async () => {
      for await (const event of ctx.event.subscribe({ types: ["session.execution.succeeded"] })) again(event.data ?? event.properties ?? {})
    })()
    await ctx.session.hook("compaction", (event) => void steps.get(event.sessionID)?.shortened())

    await ctx.tool.hook("execute.before", async (event) => {
      if (sizes.get(event.sessionID)) event.input = repaired(event.tool, event.input, ctx.location?.directory ?? ".")
      if (!rules(who.get(event.sessionID)).steps) return
      if (over.has(event.sessionID)) {
        over.set(event.sessionID, over.get(event.sessionID) + 1)
        if (over.get(event.sessionID) >= 3) await ctx.session.interrupt({ sessionID: event.sessionID, resume: false }) // it does not listen
        throw new Error("Not done: there are no tools until the next message of the user. Answer in text.")
      }
      if (!steps.has(event.sessionID)) steps.set(event.sessionID, new Steps())
      const times = steps.get(event.sessionID).add(event.tool, event.input)
      if (times < HINT) return
      if (times >= END) over.set(event.sessionID, 0)
      if (steps.get(event.sessionID).circles) throw new Error("Not done: each time you do this, the chat gets too long and starts again. Open a file in parts with `offset` and `limit` 100, or search in it with `grep`.")
      throw new Error(`Not done: this is exactly the same step for the ${times === 3 ? "3rd" : `${times}th`} time, and the result would be the same. Use the result you already have, or try something else.`)
    })
    // On its own, because the guard above may stop a step or be switched off.
    await ctx.tool.hook("execute.before", (event) => {
      if (sizes.get(event.sessionID) && rules(who.get(event.sessionID)).files && CHANGES.includes(event.tool)) files.before(event.id, place(event.input))
    })

    await ctx.tool.hook("execute.after", (event) => {
      const k = sizes.get(event.sessionID)
      if (event.status !== "completed" || !k) return
      const { content } = event.result ?? {}
      if (CHANGES.includes(event.tool)) {
        const text = rules(who.get(event.sessionID)).files && files.after(event.id, place(event.input), event.input)
        if (text) event.result = { ...event.result, content: [...(Array.isArray(content) ? content : content ? [{ type: "text", text: content }] : []), { type: "text", text }] }
        return
      }
      if (event.tool !== "read") return
      const page = (text) => {
        const short = cut(text, k, place(event.input))
        if (short.next) steps.get(event.sessionID)?.page(event.input, short.next - (event.input?.offset ?? 1))
        return short.text
      }
      if (typeof content === "string") event.result = { ...event.result, content: page(content) }
      else if (Array.isArray(content)) event.result = { ...event.result, content: content.map((c) => (c.type === "text" ? { ...c, text: page(c.text) } : c)) }
    })

    await ctx.session.hook("context", (event) => {
      who.set(event.sessionID, event.model)
      sizes.set(event.sessionID, event.model && look(event.model.providerID, event.model.id)?.now)
      if (!over.has(event.sessionID)) return
      for (const name of Object.keys(event.tools)) delete event.tools[name]
      event.system.push({ type: "text", text: "You repeated the same step 5 times, so there are no tools until the next message of the user. Tell the user in a few sentences what you found out, what is still missing, and what they could do." })
    })

    await ctx.session.hook("http.request", async (event) => {
      const local = LOCAL.includes(new URL(event.request.url).hostname)
      if (event.kind === "title" && local) event.request = await withoutThinking(event.request).catch(() => event.request)
      if (event.kind !== "primary") return // the title of a chat is asked for at the same time
      sent.delete(event.sessionID)
      if (!local) return
      try {
        const headers = Object.fromEntries(event.request.headers)
        delete headers["content-length"] // the second request has another length
        sent.set(event.sessionID, { url: event.request.url, headers, body: JSON.parse(await event.request.clone().text()) })
      } catch {} // not a request this guard understands
    })

    await ctx.session.hook("http.response", (event) => {
      if (event.kind !== "primary") return
      const request = sent.get(event.sessionID)
      sent.delete(event.sessionID)
      const { thinking: cap, text } = rules(event.model)
      if (!request?.body?.stream || !event.response.ok || !event.response.body || !(cap || text)) return
      event.response = watched(event.response, { ...request, cap, text })
    })
  },
}
