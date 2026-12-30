// Adds a local model. Ollama does the download itself, here is only what a person wants to know before, and what makes the model ready after it.
//   locate    where a name or a link leads. Only ollama.com and huggingface.co
//   ahead     its size, from the same small file Ollama reads first. Nothing is downloaded for that
//   download  starts it. Only one at a time
//   prepare   a careful context and the four variants for the new model
import { existsSync, statfsSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { facts } from "../cards/facts.js"
import { elsewhere } from "../cards/hardware.js"
import { suggest } from "../cards/suggest.js"
import { address, show, tags } from "../ollama.js"
import { describe } from "./facts.js"
import { remember } from "./files.js"
import { start, work } from "../setup/settings.js"

const MANIFEST = "application/vnd.docker.distribution.manifest.v2+json"
const WAIT = 10000 // milliseconds

// People copy names, commands and links. All of them are understood.
export function locate(text) {
  const id = text.trim().replace(/^ollama\s+(run|pull)\s+/i, "").replace(/^https?:\/\/(www\.)?/i, "").replace(/[?#].*$/, "")
    .replace(/^(huggingface\.co|hf\.co)\//i, "hf.co/").replace(/^(registry\.)?ollama\.(com|ai)\/(library\/)?/i, "").replace(/\/(tree|blob|resolve)\/.*$/, "").replace(/\/+$/, "")
  if (!/^\w[\w.-]*(\/\w[\w.-]*){0,2}(:\w[\w.-]*)?$/.test(id)) return
  const [where, tag = "latest"] = id.split(":")
  const parts = where.split("/")
  const hf = parts[0] === "hf.co"
  if (hf ? parts.length !== 3 : parts.length > 2) return
  const repo = hf ? parts.slice(1).join("/") : parts.length === 1 ? `library/${where}` : where
  return { id: `${where}:${tag}`, hf, repo, tag, page: hf ? `huggingface.co/${repo}` : `ollama.com/${repo}` }
}

export async function get(url, options) {
  const answer = await fetch(url, { ...options, signal: AbortSignal.timeout(WAIT) }).catch(() => undefined)
  if (!answer) throw new Error(`${new URL(url).host} does not answer. Is this PC online?`)
  return answer
}
const registry = ({ hf, repo }, rest) => `https://${hf ? "hf.co" : "registry.ollama.ai"}/v2/${repo}/${rest}`

// { bytes, weight, licence }. `weight` is the part that has to fit on the graphics card, without the part for pictures.
export async function ahead(from) {
  const answer = await get(registry(from, `manifests/${from.tag}`), { headers: { Accept: MANIFEST } })
  if ([400, 401, 403, 404].includes(answer.status)) throw new Error(`There is no "${from.id}" for Ollama at ${from.page.split("/")[0]}.`)
  const { layers = [] } = answer.ok ? await answer.json() : {}
  const size = (kind) => layers.filter((l) => !kind || l.mediaType?.endsWith(`.${kind}`)).reduce((sum, l) => sum + l.size, 0)
  if (!answer.ok) throw new Error(`${from.page.split("/")[0]} has a problem (${answer.status}). Try it again later.`)
  if (!size("model")) throw new Error(`"${from.id}" has no file to download. It only runs on an online service.`)
  return { bytes: size(), weight: size("model"), licence: layers.find((l) => l.mediaType?.endsWith(".license"))?.digest }
}

export function licenceName(text) {
  if (/apache license\s+version 2\.0/i.test(text)) return "Apache 2.0"
  if (/\bMIT License\b|permission is hereby granted, free of charge/i.test(text)) return "MIT"
  return text.split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 80)
}

// Undefined: it does not say one.
export async function licence(from, digest) {
  if (digest) return licenceName(await (await get(registry(from, `blobs/${digest}`))).text())
  if (!from.hf) return
  const said = (await (await get(`https://huggingface.co/api/models/${from.repo}`)).json()).cardData?.license
  return said === "apache-2.0" ? "Apache 2.0" : said === "mit" ? "MIT" : said
}

// Where Ollama keeps its models, and how much room is there. An installed model tells the folder, otherwise it is Ollama's usual one.
export async function place() {
  if (elsewhere(address())) return {}
  const [first] = (await tags()).filter((m) => !m.remote_host)
  const said = first && /^FROM (.+)[\\/]blobs[\\/]sha256/m.exec((await show(first.name)).modelfile ?? "")?.[1]
  const folder = said ?? process.env.OLLAMA_MODELS ?? path.join(os.homedir(), ".ollama", "models")
  let there = folder
  while (!existsSync(there) && path.dirname(there) !== there) there = path.dirname(there)
  try {
    const { bavail, bsize } = statfsSync(there)
    return { folder, free: bavail * bsize }
  } catch {
    return { folder }
  }
}

// OpenCode loads this package again when the settings change. The download goes on meanwhile, so it is kept outside of the package.
const box = (globalThis[Symbol.for("opencode-exosuit.download")] ??= { now: undefined, failed: undefined, hear: new Set() })
export const running = () => box.now
export const failed = () => box.failed // the last one that stopped, and why: { one, why }
export const forget = () => ((box.failed = undefined), tell(undefined))
export const listen = (hear) => (box.hear.add(hear), () => box.hear.delete(hear))
const tell = (now) => {
  box.now = now
  for (const hear of box.hear) hear(now)
}

async function* answers(where, body, signal) {
  const answer = await fetch(new URL(where, address()), { method: "POST", body: JSON.stringify(body), signal })
  if (!answer.ok) throw new Error((await answer.json().catch(() => ({}))).error ?? `Ollama answers with ${answer.status}`)
  const words = new TextDecoder()
  let text = ""
  for await (const piece of answer.body) {
    text += words.decode(piece, { stream: true })
    const lines = text.split("\n")
    text = lines.pop()
    for (const line of lines) if (line.trim()) yield JSON.parse(line)
  }
  if (text.trim()) yield JSON.parse(text)
}
// Ollama keeps the full address as the name of the model, so its maker's name is never lost. Gives back false if the person stopped it. What is already there stays, so the next try goes on from there.
export async function download(one) {
  const { id, name, bytes } = one
  if (box.now) throw new Error(`${box.now.name} is still being downloaded. One at a time.`)
  const stop = new AbortController()
  box.failed = undefined
  const about = { id, name, stop: () => stop.abort() }
  const parts = {}
  let percent = 0
  let done = false
  tell({ ...about, percent })
  try {
    for await (const { error, digest, completed, status } of answers("/api/pull", { model: id }, stop.signal)) {
      if (error) throw new Error(error)
      if (digest) parts[digest] = completed ?? parts[digest] ?? 0
      const now = Math.min(99, Math.floor((Object.values(parts).reduce((a, b) => a + b, 0) / bytes) * 100)) // 100 only when it is really ready
      if (now > percent) tell({ ...about, percent: (percent = now) })
      done ||= status === "success"
    }
    if (!done) throw new Error("Ollama stopped in the middle")
    return true
  } catch (error) {
    if (stop.signal.aborted) return false
    box.failed = { one, why: error.message }
    throw error
  } finally {
    tell(undefined)
  }
}

// What a new model starts with: what its maker recommends, otherwise its own numbers.
export async function prepare(id) {
  const known = await facts(id)
  const { page, tag, hf } = locate(id)
  if (!hf) remember(id, describe({ name: id }, await show(id)).file, `${page}:${tag}`) // an address in the name is enough
  const levels = known.tools === undefined ? undefined : known.levels // undefined: Ollama did not say anything
  const { temperature = known.temperature, thinking, functions } = start(id, levels)
  await work(id, { context: suggest(id, known).context.value, temperature, thinking, functions, levels })
}
