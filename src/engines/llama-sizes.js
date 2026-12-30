// How much room a chat takes, calculated from the head of the model file. Compared with what llama.cpp says for Qwen 3.5, Gemma 4, Ministral 3 and Phi 4: the same.
import { contextSteps } from "../values/scale.js"

const BYTES = { f32: 4, f16: 2, bf16: 2, q8_0: 34 / 32, q5_1: 24 / 32, q5_0: 22 / 32, q4_1: 20 / 32, q4_0: 18 / 32 } // for one number
const OTHER = /^(ssm|rwkv|wkv|shortconv)\.|lora_rank|shared_kv_layers|full_attention_interval|sliding_window_pattern/ // these chats are not stored in the normal way

// { chat, each } in bytes: a chat that fills the context, and one checkpoint. `each` is missing if the model needs none: then every token can be taken back.
// Undefined for a model we have no calculation for. Nothing is guessed.
export function sizes(values, context, typeK = "f16", typeV = "f16") {
  const arch = values["general.architecture"]
  const of = (name) => values[`${arch}.${name}`]
  const [k, v] = [BYTES[typeK], BYTES[typeV]]
  const [layers, heads] = [of("block_count"), of("attention.head_count")]
  const shared = of("attention.head_count_kv") ?? heads
  if (![k, v, layers, heads, shared, context].every((n) => n > 0)) return
  const one = of("embedding_length") / heads
  // Layers that keep something for each token
  const tokens = (count, cells, swa = "") => count * cells * shared * ((of(`attention.key_length${swa}`) ?? one) * k + (of(`attention.value_length${swa}`) ?? one) * v)
  const window = of("attention.sliding_window")
  if (arch === "qwen35") {
    const full = Math.floor(layers / of("full_attention_interval"))
    const [inner, state] = [of("ssm.inner_size"), of("ssm.state_size")]
    const each = (layers - full) * 4 * (inner * state + (of("ssm.conv_kernel") - 1) * (inner + 2 * of("ssm.group_count") * state)) // the state of the other layers, always the same size
    return each > 0 ? { chat: tokens(full, context) + each, each } : undefined
  }
  if (arch === "gemma4") {
    const own = of("attention.sliding_window_pattern")?.slice(0, layers - (of("attention.shared_kv_layers") ?? 0))
    if (!own || !window) return
    const each = tokens(own.filter(Boolean).length, Math.min(window, context), "_swa") // these layers only keep the last tokens
    return { chat: tokens(own.filter((x) => !x).length, context) + each, each }
  }
  if (Object.keys(values).some((name) => name.startsWith(`${arch}.`) && OTHER.test(name.slice(arch.length + 1))) || window < context) return
  return { chat: tokens(layers, context) }
}

// What llama.cpp needs for its work besides the chat grows with the context too, in bytes. Measured with b13494 (CUDA) for 11 models: 7 KB for each token of the context, and a table with 4 bytes for each
// token of the context and of the batch. Together with the chat, RAM and VRAM in one number: 48 MB beside what llama.cpp says on average, 196 MB of 14 GB at most. RAM alone: 108 and 450 MB, because it moves
// whole layers. So it is good for "about", not for a decision.
export const work = (context, batch = 512) => context * (7 * 1024 + 4 * batch)

// The next larger size, in tokens, up to what the model can do. Undefined if there is none.
export const above = (most, size) => contextSteps(Math.floor(most / 1024)).find((k) => k * 1024 > size) * 1024 || undefined

// A size for people: MB below 1 GB
export const say = (bytes) => (bytes < 1024 ** 3 ? `${Math.round(bytes / 1024 ** 2)} MB` : `${(bytes / 1024 ** 3).toFixed(1)} GB`)
