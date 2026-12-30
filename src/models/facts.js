// What is known about the models in Ollama: from Ollama itself and from measurements. What nobody told us stays empty, nothing is guessed.
import { isDeepStrictEqual } from "node:util"
import { show, tags } from "../ollama.js"

const CHANGED = /ablit|uncensor|decensor/i // the makers of versions that refuse less write one of these words into the file
export const refusesLess = (words) => CHANGED.test(words)
export const full = (name) => (name.includes(":", name.lastIndexOf("/") + 1) ? name : `${name}:latest`)

const given = ({ parameters = "" }) => Number(/^num_ctx\s+(\d+)/m.exec(parameters)?.[1]) || undefined

// "qwen3.5:4b-48k" is no model of its own. This package makes such an entry for each context size, see context-size/settings.js, and every OpenCode with the same
// Ollama finds it. It has the files, the instructions and the template of the model before its size. If one of them is different, somebody made it for another reason, and it stays a model.
//   all     what Ollama says about each model, by name. Gives back the name of the model it belongs to
const ENTRY = /^(.+)-(\d+)k(?::latest)?$/
export function sizeOf(name, all) {
  const [, base, k] = ENTRY.exec(name) ?? []
  const [one, other] = [all[name], base && all[full(base)]]
  const inside = ({ modelfile = "", system, template }) => [modelfile.match(/^(FROM|ADAPTER) .+$/gm), system, template]
  return one?.modelfile && other && given(one) === k * 1024 && isDeepStrictEqual(inside(one), inside(other)) ? full(base) : undefined
}

export function describe(tag, info = {}) {
  const inside = info.model_info ?? {}
  const words = [tag.name, ...["finetune", "basename", "base_model.0.name", "tags"].map((key) => inside[`general.${key}`])].flat().join(" ")
  const set = given(info)
  return {
    online: Boolean(tag.remote_host ?? info.remote_host), // Ollama also passes on to its own service
    bytes: tag.size,
    packing: tag.details?.quantization_level,
    params: inside["general.parameter_count"],
    permissive: refusesLess(words),
    has: info.capabilities ?? tag.capabilities, // what this version really has: vision, audio, tools, thinking. An older Ollama does not say it
    context: info.serving_context_length ?? set, // what Ollama really gives it, not what it was made for
    file: /^FROM .*(sha256[-:]\w+)/m.exec(info.modelfile ?? "")?.[1],
    path: /^FROM (.*sha256-\w+)/m.exec(info.modelfile ?? "")?.[1], // where that file is, on the PC of Ollama
  }
}

// All models in Ollama, by name.
export async function look() {
  const all = await Promise.all((await tags()).map(async (tag) => [tag, await show(tag.name)]))
  const infos = Object.fromEntries(all.map(([tag, info]) => [full(tag.name), info]))
  return Object.fromEntries(all.map(([tag, info]) => [full(tag.name), { ...describe(tag, info), sizeOf: sizeOf(full(tag.name), infos) }]))
}
