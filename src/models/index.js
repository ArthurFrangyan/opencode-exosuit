// OpenCode finds the models in Ollama by itself. A downloaded model is then called "hf.co/somebody/Model-GGUF:Q4_K_M". Here it gets the name its maker
// wrote, "Model Q4_K_M". OpenCode also believes in the longest context it was made for. Ollama gives it much less and cuts off the beginning of a long chat without a word.
// It also believes that every model can see pictures, those of llama.cpp too. All this is put right in memory only: what stands in opencode.json always counts more, and without this package everything is as before.
import { statSync } from "node:fs"
import { clear } from "../cards/index.js"
import { NOTHING } from "../cards/functions.js"
import { config } from "../config.js"
import { letIn, online } from "../online/settings.js"
import { full, look } from "./facts.js"
import { LLAMA, look as lookLlama, titleOf } from "./llama.js"
import { joined } from "./names.js"
import { nameOf, titles } from "./title.js"
import { AWAY } from "./where.js"

// Without this OpenCode sends pictures to a model that can not see, and the chat ends with an error.
function only(m, has) {
  if (!has || !m.capabilities) return
  if (!has.includes("vision")) m.capabilities.input = m.capabilities.input.filter((kind) => kind !== "image")
  if (!has.includes("tools")) m.capabilities.tools = false
}

export default {
  id: "models",
  async setup(ctx) {
    try {
      letIn()
    } catch {} // the settings can not be read or written now
    let facts = {}
    let llama = {}
    await ctx.model.transform((editor) => {
      const ids = editor.list("ollama").filter((m) => m.name === m.id).map((m) => m.id) // the others have a name from the person
      const all = titles(ids, (id) => facts[full(id)])
      for (const id of ids) {
        const f = facts[full(id)]
        editor.update("ollama", id, (m) => {
          m.name = joined(all[id]) + (f?.online ? AWAY : "")
          if (f?.context < m.limit.context) m.limit.context = f.context
          only(m, f?.has)
          if (f?.online && !online().models) m.enabled = false // /online switches all of them off, also the ones behind Ollama
        })
      }
      for (const { id } of editor.list(LLAMA)) {
        const f = llama[id]
        editor.update(LLAMA, id, (m) => {
          if (m.name === m.id) m.name = f && !f.missing ? joined(titleOf(f)) : nameOf(id)
          if (f?.context < m.limit.context) m.limit.context = f.context
          only(m, f?.has)
        })
      }
    })
    const refresh = async () => {
      const now = await look().catch(() => facts) // Ollama is off: what was known stays
      if (JSON.stringify(now) === JSON.stringify(facts)) return
      facts = now
      await ctx.model.reload()
    }
    // The files of llama.cpp are only read again when its settings file has changed
    let seen
    const refreshLlama = async () => {
      const file = config().llama?.settings
      const time = file && statSync(file, { throwIfNoEntry: false })?.mtimeMs
      if (!time || time === seen) return
      seen = time
      llama = await lookLlama()
      await ctx.model.reload()
    }
    // OpenCode sends its functions to every model. Ollama answers that with an error if this one was not made for them, and the chat ends.
    const talks = async (event) => {
      const has = event.model?.providerID === "ollama" && facts[full(event.model.id)]?.has
      if (has && event.tools && !has.includes("tools")) clear(event, NOTHING)
    }
    await ctx.session.hook("context", talks)
    await ctx.session.hook("compaction", talks)
    const stop = new AbortController()
    void (async () => {
      try {
        const both = () => Promise.all([refresh(), refreshLlama().catch(() => {})])
        await both()
        for await (const _ of ctx.event.subscribe({ types: ["model.updated"], signal: stop.signal })) await both() // OpenCode has found other models
      } catch {}
    })()
    return () => stop.abort()
  },
}
