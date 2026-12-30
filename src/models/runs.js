// The same model file can be there for llama.cpp and for Ollama. Then /models shows the model once, and its line "Runs on" says which of the two runs it. llama.cpp does, as long as nobody chose Ollama.
//   exosuit.json: runs   { [name in llama.cpp]: { on: "ollama" or "llama", ollama: its name there } }, for every model somebody has switched
// OpenCode knows them as two models. So its settings go along to the other one, and what was seen in the window is what counts there.
import { statSync } from "node:fs"
import { functionsOf, keepFunctions } from "../cards/kept.js"
import { config, saveConfig } from "../config.js"
import { setSize } from "../context-size/settings.js"
import { follow } from "../guards/settings.js"
import { backup, readJson, SETTINGS, writeJson } from "../home.js"
import { installed, OLLAMA as PROVIDER } from "../ollama.js"
import { letIn } from "../online/settings.js"
import { LLAMA, OLLAMA } from "../setup/place.js"
import { variants } from "../setup/variants.js"
import { full } from "./facts.js"
import { copyOwn } from "./files.js"
import { read as readLlama, write as writeLlama } from "./llama.js"
import { followOriginal } from "./originals.js"
import { RUNNERS } from "./where.js"

const chosen = () => config().runs ?? {}
export const running = () => Object.fromEntries(Object.entries(chosen()).map(([id, { on }]) => [id, on]))

// Two names on the disk for one file. An equal name or size would only be a guess.
function place(file) {
  try {
    const { dev, ino } = statSync(file, { bigint: true })
    return `${dev}/${ino}`
  } catch {} // not on this PC
}

// { [name in llama.cpp]: name in Ollama }.   llama, ollama: what is known about their models, by name. As long as Ollama does not answer, only those that somebody switched are known
export function pairsOf(llama, ollama) {
  const known = Object.fromEntries(Object.entries(chosen()).map(([id, { ollama }]) => [id, ollama]))
  if (!ollama) return known
  const listed = readJson(SETTINGS, {}).providers?.[OLLAMA]?.models ?? {}
  const there = {}
  for (const [name, f] of Object.entries(ollama)) if (f.path && !f.sizeOf) (there[place(f.path)] ??= []).push(name)
  const best = (id, names = []) => names.find((n) => n === known[id]) ?? names.find((n) => listed[n] && !listed[n].disabled) ?? names.toSorted((a, b) => a.length - b.length)[0]
  return Object.fromEntries(Object.entries(llama ?? {}).flatMap(([id, f]) => {
    const name = !f.missing && best(id, there[place(f.file)])
    return name ? [[id, name]] : []
  }))
}

const inLlama = (pairs, { providerID, modelID }) => (providerID === LLAMA ? modelID : providerID === OLLAMA ? Object.keys(pairs).find((id) => pairs[id] === full(modelID)) : undefined)
// The same model in the other program: { providerID, modelID }. Undefined if only one of them has it
export function twinOf(pairs, value) {
  const id = inLlama(pairs, value)
  if (!id || !pairs[id]) return
  return value.providerID === LLAMA ? { providerID: OLLAMA, modelID: pairs[id] } : { providerID: LLAMA, modelID: id }
}
// Which of the two stands for the model.   on: { [name in llama.cpp]: "ollama" or "llama" }
export function homeOf(pairs, on, value) {
  const twin = value && twinOf(pairs, value)
  return twin && (on[inLlama(pairs, value)] ?? LLAMA) !== value.providerID ? twin : value
}

//   twin     the other program has it too        awake   Ollama answers
export function runsLine({ value, twin, awake }) {
  const alone = value.providerID === OLLAMA ? "llama.cpp does not have this model." : awake ? "Ollama does not have this model." : "Ollama is not running, so there is no other choice now."
  return {
    key: "runs", name: "Runs on", scope: "model", steps: twin ? [LLAMA, OLLAMA] : undefined, show: (on) => RUNNERS[on],
    notes: (on) => [!twin ? alone : on === LLAMA ? "Ollama can run it too, with the same file." : "The same file, nothing to download. Full chats can not grow there, and are read again after a break."],
  }
}

// Everything that is set for the model goes to its twin. What only one of the programs knows stays as it was there: Ollama's own entry for the size, and how long it stays loaded.
async function carry(from, to) {
  const others = to.providerID === OLLAMA && !readJson(SETTINGS).providers[OLLAMA] ? (await installed()).filter((name) => name !== to.modelID) : []
  const { base, list } = variants(from.modelID) // also what is not written down yet, because it is what the maker recommends
  const { modelID, disabled, ...entry } = { ...base, variants: list }
  const file = readJson(SETTINGS)
  const { models } = (file.providers[to.providerID] = { ...(to.providerID === OLLAMA && { ...PROVIDER, name: RUNNERS[OLLAMA] }), models: {}, ...file.providers[to.providerID] })
  // Somebody who only used llama.cpp asked for this one model. OpenCode would list all others of Ollama too
  for (const name of others) models[name] = { disabled: true }
  const before = models[to.modelID] ?? {}
  const body = Object.fromEntries(Object.entries({ ...entry.body, keep_alive: before.body?.keep_alive }).filter(([, value]) => value !== undefined))
  models[to.modelID] = { ...entry, body, ...(before.modelID && { modelID: before.modelID }), limit: { ...entry.limit, context: before.limit?.context ?? entry.limit.context } }
  backup()
  writeJson(SETTINGS, file)
  letIn(to.providerID)
  const context = Math.round(entry.limit.context / 1024)
  if (to.providerID === OLLAMA) await setSize(to.modelID, context)
  else {
    const now = readLlama(to.modelID)
    await writeLlama(to.modelID, now, { ...now, context })
  }
  keepFunctions(to.modelID, functionsOf(from.modelID))
  follow(from.modelID, to.modelID)
  copyOwn(from.modelID, to.modelID)
  followOriginal(from.modelID, to.modelID)
}

// After the values of the model were saved. value: the one the window shows, on: where it runs from now on. If something fails, it goes on running where it ran before.
export async function run(pairs, value, on) {
  const twin = twinOf(pairs, value)
  if (!twin) return
  const id = inLlama(pairs, value)
  const before = chosen()[id]?.on ?? LLAMA
  const remember = (on) => saveConfig({ runs: { ...chosen(), [id]: { on, ollama: pairs[id] } } })
  if (before !== on) remember(before) // that they are one model, because its name comes from there
  if (on !== value.providerID) await carry(value, twin)
  if (before !== on) remember(on)
}
