// Where a model runs, in one word. It is seen above each group in the list of models, and as the name of the provider below the chat.
// This is the only place to change these words.
export const PLACE = { local: "Local", network: "My network", online: "Online", unknown: "Local address" }
// Behind the name of a model that Ollama only passes on to its own service. Below the chat it would look like a local one.
export const AWAY = ` (${PLACE.online.toLowerCase()})`

// Programs that run a model themselves. Any other one on this PC may only pass the text on to a service, so it does not count as local.
export const RUNNERS = { ollama: "Ollama", llama: "llama.cpp", lmstudio: "LM Studio", vllm: "vLLM" }

export function place(provider) {
  let host = ""
  try {
    host = new URL(provider?.settings?.baseURL).hostname
  } catch {} // no address: a service that OpenCode knows by itself
  if (/^(localhost|127\.[\d.]+|\[::1\]|0\.0\.0\.0)$/.test(host)) return RUNNERS[provider.id] ? "local" : "unknown"
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local$/.test(host) ? "network" : "online"
}
