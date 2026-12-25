/** @jsxImportSource @opentui/solid */
// Adds the command /context: a slider for how much the model can keep in mind at once.
import { about } from "../ollama.js"
import { contextLine } from "../values/lines.js"
import { Values } from "../values/screen.tsx"
import { look, setSize } from "./settings.js"

export default {
  id: "context-size",
  setup(context) {
    const toast = (message, variant) => context.ui.toast.show({ message, variant, duration: 6000 })
    const open = async () => {
      const model = context.ui.model.current()
      const id = model?.modelID ?? model?.id
      const found = model && look(model.providerID, id)
      if (!found) return toast("The context size can only be changed for the local models.", "warning")
      const line = contextLine(id, await about(id))
      const use = async ({ context: k }) => {
        context.ui.dialog.clear()
        if (k === found.now) return
        try {
          await setSize(id, k)
          toast(`Context size: ${k}k, from your next message on. The first answer takes longer, the model is loaded again.`, "success")
        } catch (error) {
          toast(`Nothing was changed. ${error.message}`, "error")
        }
      }
      context.ui.dialog.show(() => <Values context={context} title={`Context size of ${found.name}`} lines={[line]} values={{ context: found.now }} use={use} />)
    }
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "context-size.choose", title: "Context size", group: "Model", palette: true, slash: { name: "context" }, run: open }],
    }))
  },
}
