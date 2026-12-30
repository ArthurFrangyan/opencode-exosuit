// Writes everything that was changed for one model and one of its variants. It does not wait for anything: an answer that is just written goes on with the old values, and the next question has the new ones.
// If something is refused, nothing has changed. Gives back the id of the variant.
//   name         it is saved as a variant of its own with this name
//   functions()  asks the person first, if a question is needed for that      writing()   from here on files are written that OpenCode reads too
import { tags } from "../ollama.js"
import { LLAMA, OLLAMA } from "../setup/place.js"
import { named } from "../setup/variants.js"
import { write as writeLlama } from "./llama.js"
import { write } from "./values.js"

export const DEFAULT = "default" // OpenCode's word for a model without a variant
export const real = (model, id) => (id === undefined || id === DEFAULT ? named(model).mark : id)

export async function save({ providerID, modelID }, id, before, now, { name, functions = () => now.functions, writing = () => {} } = {}) {
  if (now.runs === OLLAMA && before.runs !== OLLAMA) await tags() // is it there at all? Before anything is written
  const allowed = await functions()
  if (providerID === LLAMA) await writeLlama(modelID, before, now)
  writing()
  try {
    return await write(modelID, real(modelID, id), before, { ...now, functions: allowed }, name)
  } catch (error) {
    if (providerID === LLAMA) await writeLlama(modelID, now, before)
    throw error
  }
}
