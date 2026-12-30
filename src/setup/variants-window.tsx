/** @jsxImportSource @opentui/solid */
// What the windows about models and their settings have in common, and what can be done with a variant. The variants themselves are a line of /models, see models/window.tsx.
import { cards } from "../cards/list.tsx"
import { noAnswer } from "../cards/no-answer.tsx"
import { saveFor, settings as guards } from "../guards/settings.js"
import { forgetOriginal } from "../models/originals.js"
import { nameOf } from "../models/title.js"
import { listOf } from "../ui/list.js"
import { tell } from "../ui/message.js"
import { explain, named, removeVariant } from "./variants.js"

// What all our windows need: messages, a list, `careful` shows what went wrong, `pick` takes the model of this chat or asks for one.
export function helpers(context) {
  const toast = (message, variant, duration) => tell(context, message, variant, duration)
  const select = (title, options, current, does) => listOf(context, { title, options, current }, does)
  const careful = (run) => async (...what) => {
    try {
      await run(...what)
    } catch (error) {
      if (error.code === "NO_OLLAMA") return noAnswer(context, () => void careful(run)(...what))
      toast(error.message, "warning")
    }
  }
  const pick = async (title, list) => {
    const now = context.ui.model.current()
    const id = now?.modelID ?? now?.id
    if (now?.providerID === "ollama" && list.includes(id)) return id
    return list.length === 1 ? list[0] : select(title, list.map((id) => ({ title: nameOf(id), value: id, searchText: id })))
  }
  return { toast, select, careful, pick, ...cards(context, { careful, pick }) }
}

// `back(id)` opens the window it came from, with this variant active.
export function variantActions(context, { toast }) {
  const remove = async (model, id, { back }) => {
    const { base, list, mark } = named(model)
    if (id === mark) return toast(`"${id}" is the default, it always stays.`, "info")
    const yes = await context.ui.dialog.confirm({ title: `Delete the variant "${id}"?`, message: explain(list.find((v) => v.id === id), base), label: { confirm: "Delete" } })
    if (yes) (removeVariant(model, id), forgetOriginal(model, id), saveFor(model, id, { thinking: guards().thinking }), toast(`"${id}" is deleted.`, "success")) // a new one with this name begins without them
    return back(yes ? mark : id)
  }
  return { remove }
}

// Switches the variant of the model in use. OpenCode needs a moment to read one that was just made.
export async function useVariant(context, id, still = () => true) {
  const { variant } = context.ui.model
  const fresh = !variant.list().includes(id)
  for (let i = 0; i < 100 && !variant.list().includes(id); i++) await new Promise((done) => setTimeout(done, 100))
  if (!still()) return // somebody chose something else meanwhile
  if (!variant.set(id)) tell(context, `"${id}" is saved, but OpenCode does not know it yet. /variants switches to it.`, "info")
  else if (fresh) tell(context, `"${id}" is saved and in use.`)
}
