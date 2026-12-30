// Adds the command /context. The size of the context is one line of the model, so it opens /models there.
import { openModels } from "../models/tui.js"
import { tell } from "../ui/message.js"

export default {
  id: "context-size",
  setup(context) {
    const open = () => openModels({ line: "context" }) === false && tell(context, "There is no local model yet. /models adds one.", "info")
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{ id: "context-size.choose", title: "Context size", group: "Model", palette: true, slash: { name: "context" }, run: () => void open() }],
    }))
  },
}
