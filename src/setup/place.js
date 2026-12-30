// Where a model on this PC stands in opencode.json: under Ollama or under llama.cpp. Their names look different ("qwen3.5:4b", "Qwen3.5-4B-Q4_K_M"), so the name of a model is enough to find it.
import { readJson, SETTINGS } from "../home.js"

export const [OLLAMA, LLAMA] = ["ollama", "llama"]
export const LOCAL = [OLLAMA, LLAMA]

export const placeOf = (id, file = readJson(SETTINGS, {})) => (file.providers?.[LLAMA]?.models?.[id] ? LLAMA : OLLAMA)
export const entryOf = (id, file = readJson(SETTINGS, {})) => file.providers?.[placeOf(id, file)]?.models?.[id]
