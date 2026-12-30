// The question about a model that a person can paste into any AI. It only has public facts: nothing about this PC, no folders and no chats.
//   gather     the facts, from Ollama and from the page of the model
//   question   the text
import { show } from "../ollama.js"
import { price } from "./details.js"
import { licenceName, locate } from "./download.js"

const PATIENCE = 5000 // milliseconds. Without the page the question is still good
const list = (value) => [value].flat().filter((v) => typeof v === "string")

// What the page at huggingface.co says. Empty if it does not answer, or if the model is not from there.
async function page(from) {
  if (!from?.hf) return {}
  try {
    const answer = await fetch(`https://huggingface.co/api/models/${from.repo}`, { signal: AbortSignal.timeout(PATIENCE) })
    const { cardData = {}, createdAt } = answer.ok ? await answer.json() : {}
    return { made: list(cardData?.base_model).join(", "), licence: list(cardData?.license)[0], since: createdAt?.slice(0, 10), tags: list(cardData?.tags).join(", ") }
  } catch {
    return {}
  }
}

//   row     one model, see list.js        address   where it was downloaded. Undefined: nobody knows, then no page is asked, and the question says it
export async function gather(row, address) {
  if (row.inside && !row.ollama)
    return [["Name", row.written.name], ["Quantization", row.written.packing], ["Packed by", row.written.by], ["Parameters", row.f.params && `${(row.f.params / 1e9).toFixed(1)} billion`], ["Longest chat", row.f.most && `${row.f.most.toLocaleString("en")} tokens`]]
  if (!row.ollama || row.at === "online") {
    return [["Name", row.name], ["Service", row.by], ["Longest chat", row.context && `${row.context.toLocaleString("en")} tokens`], ["Price", row.price && `${price(row.price)}${price(row.price) === "free" ? "" : " for a million tokens"}`]]
  }
  const from = address && locate(address)
  const [{ model_info: inside = {}, license }, said] = await Promise.all([show(row.id), page(from)])
  const longest = Object.entries(inside).find(([key]) => /^[^.]+\.context_length$/.test(key))?.[1]
  const count = inside["general.parameter_count"]
  return [
    ["Name", row.written.name],
    ["Quantization", row.written.packing],
    ["Packed by", row.written.by],
    ["Made from", said.made || inside["general.base_model.0.name"]],
    ["Parameters", count && `${(count / 1e9).toFixed(1)} billion`],
    ["Longest chat", longest && `${longest.toLocaleString("en")} tokens`],
    ["Licence", said.licence ?? inside["general.license"] ?? (license && licenceName(license))],
    ["Online since", said.since],
    ["Maker's tags", said.tags || list(inside["general.tags"]).join(", ")],
    ["Page", from && `https://${from.page}`],
  ]
}

const clear = (text) => String(text).replace(/\s+/g, " ").trim().slice(0, 300) // a page can say anything, here it stays one short line
export function question(facts) {
  const local = facts.some(([name]) => name === "Quantization")
  const asks = [
    "Explain every part of the name, one by one.",
    local && "What was changed compared to the original model?",
    "What is it good at, and what can it not do?",
    "Say where each answer comes from: the facts above, the page, or your own knowledge. If you don't know something, say so. Don't guess.",
  ].filter(Boolean)
  return ["Explain this AI model to me in plain words.", "", ...facts.map(([name, value]) => `${name}: ${value ? clear(value) : "not stated"}`), "", ...asks.map((text, i) => `${i + 1}. ${text}`)].join("\n")
}
