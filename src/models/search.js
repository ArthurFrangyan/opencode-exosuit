// Finds models to download. Hugging Face has an official search for programs. ollama.com has none, there only an exact name can be looked up.
//   search   the models for some words, the most downloaded ones first
//   sizes    the same model in several sizes: smaller ones are faster, bigger ones more exact
import { ahead, get, locate } from "./download.js"

const MANY = 50
const HUB = "https://huggingface.co/api/models"

// "Qwen3.5-4B" has 4 billion parameters. In the usual packing each one takes about 0.65 bytes. An "E4B" is about twice as big as its name says.
export function weightOf(name) {
  const [, small, times, billions] = /(?:^|[^a-z\d.])(e)?(?:(\d+)x)?(\d+(?:\.\d+)?)b(?![a-z\d])/i.exec(name) ?? []
  return billions ? Number(billions) * (times ? Number(times) : 1) * (small ? 2 : 1) * 0.65e9 : undefined
}

export async function search(text) {
  const url = new URL(HUB)
  for (const [key, value] of [["search", text], ["filter", "gguf"], ["sort", "downloads"], ["direction", "-1"], ["limit", MANY], ["expand[]", "downloads"], ["expand[]", "gated"]]) url.searchParams.append(key, value)
  const answer = await get(url)
  if (!answer.ok) throw new Error(`huggingface.co has a problem (${answer.status}). Try it again later.`)
  const all = await answer.json()
  // A gated one needs an account there, Ollama cannot download it.
  const list = all.filter((m) => !m.gated).map((m) => ({ id: `hf.co/${m.id}`, page: `huggingface.co/${m.id}`, downloads: m.downloads, weight: weightOf(m.id.split("/")[1]) }))
  return { list, more: all.length === MANY }
}

// One word may be the exact name of a model at ollama.com. Undefined if it is not.
export async function exact(text) {
  const from = /[\s/]/.test(text.trim()) ? undefined : locate(text)
  if (!from) return
  return ahead(from).then(({ weight }) => ({ id: from.id, page: from.page, weight }), () => undefined)
}

const USUAL = ["Q3_K_M", "Q4_K_M", "Q5_K_M", "Q6_K", "Q8_0"]
const FEW = 8
const PART = /mmproj|imatrix|^mtp|-\d{5}-of-\d{5}/i // no models of their own, or cut into pieces, which Ollama cannot join
const label = (file) => /((?:UD-)?I?Q\d\w*|B?F(?:16|32))\.gguf$/i.exec(file)?.[1]

export function pickSizes(files) {
  const all = files.filter((f) => f.type === "file" && /^[^/]+\.gguf$/i.test(f.path) && !PART.test(f.path)).map((f) => ({ id: label(f.path), bytes: f.size })).filter((f) => f.id)
  const usual = all.filter((f) => USUAL.includes(f.id.toUpperCase()))
  const list = (usual.length > 1 ? usual : all).toSorted((a, b) => a.bytes - b.bytes).slice(0, FEW)
  const mark = (list.find((f) => /^Q4_K_M$/i.test(f.id)) ?? list.find((f) => /Q4/i.test(f.id)) ?? list[0])?.id
  return { list, mark }
}
export async function sizes(repo) {
  const answer = await get(`${HUB}/${repo}/tree/main?recursive=true`)
  if (!answer.ok) throw new Error(`huggingface.co does not show the files of ${repo}.`)
  return pickSizes(await answer.json())
}
