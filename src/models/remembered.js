// What OpenCode remembers about models: the last used ones, favorites, and the variant that was used last with each. If this file is different one day, nothing is known.
import path from "node:path"
import { readJson, STATE } from "../home.js"

export const remembered = () => {
  try {
    return readJson(path.join(STATE, "model.json"), {}) ?? {}
  } catch {
    return {}
  }
}

export const lastVariant = (provider, model) => remembered().variant?.[`${provider}/${model}`]
