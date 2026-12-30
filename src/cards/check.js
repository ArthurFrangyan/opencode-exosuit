// "Check this model": one size instead of all, and five small tasks that need a function. It takes about half a minute.
// That a model has "tools" in its list says little: Phi-4 Mini has it, and with Ollama it never used one.
import { readJson, writeJson } from "../home.js"
import { measure } from "../measure.js"
import { post, quick } from "../ollama.js"
import { MINE } from "../settings.js"

const text = (about) => ({ type: "string", description: about })
const tool = (name, description, key, about) => ({ type: "function", function: { name, description, parameters: { type: "object", properties: { [key]: text(about) }, required: [key] } } })
const TOOLS = [tool("read", "Opens a file and shows its text", "path", "The file"), tool("search", "Finds a word in all files of the project", "word", "The word")]
const TASKS = [
  ["What stands in the first line of notes.txt?", "read", /notes\.txt/],
  ["Which color is set in settings.json?", "read", /settings\.json/],
  ["In which files does the word dragon stand?", "search", /dragon/i],
  ["Open docs/plan.md and tell me the next step.", "read", /plan\.md/],
  ["Find every place with the word TODO.", "search", /todo/i],
]

export async function uses(base, model, { context, thinks }) {
  let right = 0
  for (const [content, name, inside] of TASKS) {
    const messages = [{ role: "system", content: "You work with the files of the user. Use the functions. Never guess what is in a file." }, { role: "user", content }]
    // With all the thinking in front of it, a model needs room before it can ask for a function.
    const answer = await post(base, "/api/chat", { model, stream: false, ...(thinks !== undefined && { think: thinks }), tools: TOOLS, messages, options: { num_ctx: context * 1024, num_predict: thinks ? 1500 : 300, temperature: 0.2 } }).catch((error) => {
      if (error.status === 400 && /tools/.test(error.message)) return // Ollama refuses it for this model
      throw error
    })
    const call = answer?.message?.tool_calls?.[0]?.function
    if (call?.name === name && inside.test(JSON.stringify(call.arguments ?? ""))) right++
  }
  return { right, of: TASKS.length }
}

// Models that somebody uses at the moment. They would have to leave the graphics card for this.
export async function busy(base, model) {
  const list = (await quick("/api/ps", { base }))?.models ?? []
  return list.map((m) => m.name).filter((name) => name !== model && !name?.startsWith(`${model}-`))
}

export async function check(base, model, { context, thinks }, tell = () => {}) {
  tell("How much memory, how fast?")
  const speed = await measure(base, model, { sizes: [context], more: true })
  tell("Does it use functions?")
  const functions = await uses(base, model, { context, thinks })
  const all = readJson(MINE, {})
  writeJson(MINE, { ...all, functions: { ...all.functions, [model]: functions } })
  return { speed: speed[context], functions }
}
