// The settings file of llama.cpp: one block for each model, and [*] for all. Only the lines we change are touched, notes and everything else stay.
const COMMON = "*"
// llama.cpp takes several names for the same thing. The level is a note for us, it skips lines with ";"
export const NAMES = {
  level: ["; exosuit-level"],
  model: ["model", "m", "LLAMA_ARG_MODEL"],
  mmproj: ["mmproj", "mm", "LLAMA_ARG_MMPROJ"],
  context: ["c", "ctx-size", "LLAMA_ARG_CTX_SIZE"],
  checkpoints: ["ctx-checkpoints", "ctxcp", "swa-checkpoints", "LLAMA_ARG_CTX_CHECKPOINTS"],
  step: ["checkpoint-min-step", "cms", "LLAMA_ARG_CHECKPOINT_MIN_SPACING_NT"],
  save: ["cache-ram", "cram", "LLAMA_ARG_CACHE_RAM"],
  loading: ["load-mode", "lm", "LLAMA_ARG_LOAD_MODE"],
  typeK: ["cache-type-k", "ctk", "LLAMA_ARG_CACHE_TYPE_K"],
  typeV: ["cache-type-v", "ctv", "LLAMA_ARG_CACHE_TYPE_V"],
  batch: ["ubatch-size", "ub", "LLAMA_ARG_UBATCH"],
}
const BLOCK = /^\s*\[(.+)\]\s*$/
const LINE = /^\s*((?:; )?[\w-]+)\s*=\s*(.*?)\s*$/
const which = (line) => {
  const name = LINE.exec(line)?.[1]
  return name && Object.keys(NAMES).find((key) => NAMES[key].includes(name))
}

// { [id]: { model, context, ... } }: what counts for each model, its own block first, then [*].
export function read(text) {
  const blocks = { [COMMON]: {} }
  let now = {}
  for (const line of text.split(/\r?\n/)) {
    const id = BLOCK.exec(line)?.[1]
    if (id) now = blocks[id] ??= {}
    else if (which(line)) now[which(line)] = LINE.exec(line)[2]
  }
  const { [COMMON]: common, ...models } = blocks
  return Object.fromEntries(Object.entries(models).map(([id, own]) => [id, { ...common, ...own }]))
}

// All lines that count for one model, with the names they have in the file.
export function lines(text, id) {
  const blocks = { [COMMON]: {}, [id]: {} }
  let now = {}
  for (const line of text.split(/\r?\n/)) {
    const block = BLOCK.exec(line)?.[1]
    const [, name, value] = LINE.exec(line) ?? []
    if (block) now = blocks[block] ?? {}
    else if (name) now[name] = value
  }
  return { ...blocks[COMMON], ...blocks[id] }
}

// Sets values in the block of one model. null takes a line out, then [*] or the start value counts.
export function write(text, id, values) {
  const end = text.includes("\r\n") ? "\r\n" : "\n"
  const lines = text.split(/\r?\n/)
  const from = lines.findIndex((line) => BLOCK.exec(line)?.[1] === id)
  if (from < 0) throw new Error(`llama.cpp has no model "${id}".`)
  const next = lines.findIndex((line, i) => i > from && BLOCK.test(line))
  let to = next < 0 ? lines.length : next
  while (to > from + 1 && !lines[to - 1].trim()) to-- // the empty lines stay behind the block
  const block = lines.slice(from, to)
  for (const [key, value] of Object.entries(values)) {
    const at = block.findIndex((line) => which(line) === key)
    const line = value === null ? [] : [`${NAMES[key][0]} = ${value}`]
    if (at < 0) block.push(...line)
    else block.splice(at, 1, ...line)
  }
  return [...lines.slice(0, from), ...block, ...lines.slice(to)].join(end)
}
