/** @jsxImportSource @opentui/solid */
// Ollama does not answer. Instead of only saying so: try again, or say where it runs.
import { backup, readJson, SETTINGS, writeJson } from "../home.js"
import { address, OLLAMA } from "../ollama.js"
import { ask } from "../setup/form.js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { flow } from "../ui/keys.js"
import { tell } from "../ui/message.js"

// "192.168.1.5" is enough, the rest is always the same.
export function readAddress(text) {
  try {
    const url = new URL(/^https?:\/\//.test(text) ? text : `http://${text}`)
    if (!url.port && url.protocol === "http:") url.port = "11434"
    return `${url.origin}/v1`
  } catch {
    return { again: "This is no address. For example: 192.168.1.5" }
  }
}

function keep(baseURL) {
  const file = readJson(SETTINGS, {})
  backup()
  file.providers ??= {}
  file.providers.ollama ??= structuredClone(OLLAMA)
  file.providers.ollama.settings = { ...file.providers.ollama.settings, baseURL }
  writeJson(SETTINGS, file)
}

function NoAnswer(props) {
  const theme = themeOf(props.context)
  const room = useRoom()
  props.context.keymap.layer(() => ({ mode: "global", priority: 100, commands: [{ bind: "return", run: () => props.again() }, { bind: "a", run: () => props.other() }, { bind: "backspace", run: () => props.context.ui.dialog.clear() }] }))
  return (
    <Frame context={props.context} title="Ollama does not answer" back={() => props.context.ui.dialog.clear()} keys={flow([{ does: "Try again", key: "enter" }, { does: "It runs somewhere else", key: "a" }], room())}>
      <text marginTop={1} wrapMode="word" fg={theme.text.base}>{`Asked at ${new URL(address()).origin}`}</text>
      <text wrapMode="word" fg={theme.text.muted}>Start Ollama, then press enter. Is it not installed yet? It is free: ollama.com/download</text>
    </Frame>
  )
}

export function noAnswer(context, again) {
  const other = async () => {
    const found = await ask(context, { title: "Where does Ollama run?", placeholder: "for example: 192.168.1.5" }, readAddress)
    if (!found) return noAnswer(context, again)
    const answer = await fetch(new URL("/api/tags", found), { signal: AbortSignal.timeout(5000) }).catch(() => undefined)
    if (!answer?.ok) {
      tell(context, `Nothing answered at ${new URL(found).origin}. The address stays as it was.`, "warning", 10000)
      return noAnswer(context, again)
    }
    keep(found)
    tell(context, "Found. Restart OpenCode once, so chats use it too.", "success", 12000)
    return again()
  }
  context.ui.dialog.show(() => <NoAnswer context={context} again={again} other={other} />)
}
