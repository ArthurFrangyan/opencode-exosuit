// Asks a model the questions in samples/ and counts the right answers.
//   node tools/try-model.mjs qwen3.5:4b
//   --samples facts,tools   only these files         --times 3         ask everything three times
//   --temperature 0.7       another temperature      --context 16      context in thousands of tokens
//   --thinking              let the model think
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import { HOME } from "../src/home.js"
import { bestFor } from "../src/settings.js"
import { right } from "./mark.mjs"

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const json = (...file) => JSON.parse(readFileSync(path.join(ROOT, ...file), "utf8"))
const names = (folder) => readdirSync(path.join(ROOT, folder)).filter((f) => f.endsWith(".json"))
const string = { type: "string" }
const { values: wish, positionals } = parseArgs({ allowPositionals: true, options: { samples: string, temperature: string, times: string, context: string, thinking: { type: "boolean" } } })
const model = positionals[0]
if (!model) throw new Error("Which model? For example: node tools/try-model.mjs qwen3.5:4b")

const known = bestFor(model)?.setting.opencode?.body ?? {} // the values of the setting that fits this PC best
const options = { ...known, num_ctx: Number(wish.context ?? 32) * 1024, num_predict: 4096 }
if (wish.temperature !== undefined) options.temperature = Number(wish.temperature)

function load(name) {
  const sample = json("samples", `${name}.json`)
  if (!sample.same) return sample
  const line = (i) => `Shelf ${i} holds ${(i * 7) % 90} blue boxes and ${(i * 13) % 80} red boxes.`
  const other = json("samples", sample.same)
  const half = Array.from({ length: sample.lines }, (_, i) => line(i))
  return { ...other, text: `${half.slice(0, sample.lines / 2).join("\n")}\n\n${other.text}\n\n${half.slice(sample.lines / 2).join("\n")}` }
}

async function ask({ text, rule, tools }, q) {
  const content = [text, rule, q.ask, tools ? "" : "End with one last line: Answer: <the short answer>"].filter(Boolean).join("\n\n")
  const body = { model, stream: false, options, messages: [{ role: "user", content }], tools }
  const send = (more) => fetch(new URL("/api/chat", process.env.OLLAMA_URL || "http://127.0.0.1:11434"), { method: "POST", body: JSON.stringify({ ...body, ...more }) })
  let answer = await send({ think: Boolean(wish.thinking) })
  if (answer.status === 400 && !wish.thinking) answer = await send({}) // some models do not know the setting "think"
  if (!answer.ok) throw new Error(`Ollama said: ${(await answer.text()).slice(0, 200)}`)
  return (await answer.json()).message
}

const table = {}
const all = []
for (const name of wish.samples?.split(",") ?? names("samples").map((f) => f.slice(0, -5))) {
  const sample = load(name)
  const begin = Date.now()
  let good = 0
  let count = 0
  for (let i = 0; i < Number(wish.times ?? 1); i++) for (const q of sample.questions) {
    const message = await ask(sample, q)
    const ok = right(q, message)
    good += ok
    count++
    all.push(`${ok ? "right" : "WRONG"} | ${name} | ${q.ask}\n  expected: ${q.answer ?? (q.tool.join(" or ") || "no tool")}\n  said: ${(message.tool_calls?.map((c) => `${c.function.name} ${JSON.stringify(c.function.arguments)}`).join(", ") || message.content || "(nothing)").trim().replace(/\n+/g, "\n        ")}\n`)
    process.stdout.write(ok ? "." : "x")
  }
  table[name] = { right: `${good} of ${count}`, seconds: Math.round((Date.now() - begin) / 1000) }
}
const file = path.join(HOME, "answers", `${model.replace(/[^\w.-]/g, "_")}_${new Date().toISOString().replace(/[:.]/g, "-")}.txt`)
mkdirSync(path.dirname(file), { recursive: true })
writeFileSync(file, all.join("\n"))
console.log()
console.table(table)
const tried = [`temperature ${options.temperature ?? "of the model"}`, wish.thinking ? "thinking" : "no thinking", `${wish.context ?? 32}k context`].join(", ")
console.log(`For "results" in your setting:\n${JSON.stringify({ tried, result: Object.entries(table).map(([n, t]) => `${n} ${t.right}`).join(", ") })}\n\nPlease read the answers before you share the numbers: ${file}`)
