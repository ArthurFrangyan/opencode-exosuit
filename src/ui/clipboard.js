// Copies a text, the same way OpenCode does it: to the clipboard of this PC, and to the terminal, which also reaches the person over SSH.
// Ends with an error if neither works.
import { createClipboard, createHostClipboard, createRendererClipboardAdapter } from "@opentui/core"

export async function copy(context, text) {
  const clipboard = createClipboard({ host: createHostClipboard(), terminal: createRendererClipboardAdapter(context.renderer) })
  try {
    const { host, terminal } = await clipboard.writeText(text, { destination: "all-available", selection: "clipboard" })
    if (host.status !== "written" && terminal.status !== "attempted") throw host.error ?? new Error("this terminal does not allow it")
  } finally {
    await clipboard.dispose()
  }
}
