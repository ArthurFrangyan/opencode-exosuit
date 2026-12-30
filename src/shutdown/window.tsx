/** @jsxImportSource @opentui/solid */
// The window of /shutdown: what runs, and three choices at most. Nobody should end everything by accident, so it begins on "Go back",
// and there is no key that ends something directly.
//   asks     the question. What runs is asked again every few seconds
//   waits    for what is being done. esc stops the waiting, and nothing was closed
//   closes   a few seconds. There is no way back, so no key does anything. OpenCode closes a window with ctrl+c or a click beside it, then tui.tsx shows it again
import { createMemo, createSignal, For, onCleanup } from "solid-js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { flow, oneBar } from "../ui/keys.js"
import { tell } from "../ui/message.js"
import { wrap } from "../models/details.js"
import { choices, line } from "./words.js"

const AGAIN = 2000 // milliseconds
const CHOICES = 3 // their lines, also if there are only two. So nothing moves when something is done
const NOTES = 2

//   now              what it shows, see open(). It stays when the window is shown again
//   running, end     the same functions as in programs.js
//   back()           esc, or "Go back"               leave(results)   everything is ended
export const open = (list) => ({ list: createSignal(list), state: createSignal("asks"), steps: createSignal({}) })

export function Shutdown(props) {
  const theme = themeOf(props.context)
  const width = useRoom()
  const [list, setList] = props.now.list
  const [state, setState] = props.now.state
  const [steps, setSteps] = props.now.steps
  const [pointed, setPointed] = createSignal(0)
  let waiting
  let here = true

  const clock = setInterval(async () => {
    const now = state() !== "closes" && (await props.running().catch(() => undefined))
    if (!here || !now) return
    const known = new Set(list().map((p) => p.id))
    setList([...list().map((p) => now.find((n) => n.id === p.id) ?? { ...p, gone: true }), ...now.filter((n) => !known.has(n.id))]) // a program keeps its line
  }, AGAIN)
  onCleanup(() => ((here = false), clearInterval(clock), state() === "waits" && waiting.abort()))

  const all = createMemo(() => choices(list(), width()))
  const at = () => Math.min(pointed(), all().length - 1)
  const chosen = () => all()[at()]
  const step = (by) => state() === "asks" && setPointed((at() + by + all().length) % all().length)
  const run = async (wait) => {
    waiting = new AbortController()
    const { signal } = waiting
    setState(wait ? "waits" : "closes")
    try {
      props.leave(await props.end({ wait, signal, tell: (id, what) => (setState("closes"), setSteps({ ...steps(), [id]: what })) }))
    } catch (error) {
      if (!here && state() === "waits") return // the window was closed
      setSteps({})
      setPointed(0)
      setState("asks")
      if (!signal.aborted) tell(props.context, error.message, "warning")
    }
  }
  const enter = () => state() === "asks" && (chosen().id === "back" ? props.back() : void run(chosen().id === "wait"))
  const back = () => (state() === "asks" ? props.back() : state() === "waits" ? waiting.abort() : undefined)
  const key = (id, title, run) => ({ id, title, group: "Dialog", run })
  props.context.keymap.layer(() => ({
    mode: "global",
    priority: 100,
    commands: [
      key("dialog.select.prev", "Previous choice", () => step(-1)),
      key("dialog.select.next", "Next choice", () => step(1)),
      key("dialog.select.submit", "Do it", enter),
      { bind: "escape,backspace", title: "Back", run: back },
    ],
  }))
  // Otherwise OpenCode closes the window with the first ctrl+c, and itself with a second one at the same moment
  props.context.keymap.layer(() => ({ mode: "global", priority: 100, enabled: state() === "closes", commands: [{ bind: "ctrl+c", title: "Back", run: () => {} }] }))

  const keys = () => {
    if (state() === "closes") return [[{ text: " " }]]
    const does = state() === "asks" ? [{ does: "Choose", key: "↑/↓" }, { does: chosen().does, key: "enter" }] : []
    const esc = state() === "asks" ? "Back" : "Stop"
    return oneBar(does, width(), esc) ?? flow([...does, { does: esc, key: "esc" }], width())
  }
  const rows = () => (state() === "asks" ? all().map((one, i) => ({ text: one.text, on: i === at(), i })) : [{ text: state() === "waits" ? "Waiting until they are done …" : "Ending everything …" }])
  const note = () => (state() === "asks" ? chosen().note : state() === "waits" ? "Then everything ends by itself. New questions are not taken meanwhile." : "What was ended stands in the terminal afterwards.")
  const filled = (lines, many) => Array.from({ length: many }, (_, i) => lines[i])
  return (
    <Frame context={props.context} title={state() === "asks" ? "End everything?" : "End everything"} back={back} fixed={state() === "closes"} keys={keys()}>
      <box marginTop={1}>
        <For each={list()}>{(p) => <text wrapMode="none" height={1} fg={theme.text.base}>{line(p, width(), steps()[p.id])}</text>}</For>
      </box>
      <box marginTop={1}>
        <For each={filled(rows(), CHOICES)}>
          {(one) => (
            <text wrapMode="none" height={1} fg={one?.on ? theme.text.action.primary.focused : theme.text.base} bg={one?.on ? theme.background.action.primary.focused : undefined}
              onMouseUp={() => one?.i !== undefined && (one.on ? enter() : setPointed(one.i))}>
              <span style={{ fg: theme.text.formfield.focused }}>{one?.on ? "┃" : " "}</span>
              {` ${one?.text ?? ""}`.padEnd(width() - 1)}
            </text>
          )}
        </For>
      </box>
      <box marginTop={1}>
        <For each={filled(wrap(note(), width()), NOTES)}>{(text) => <text wrapMode="none" height={1} fg={theme.text.muted}>{text ?? " "}</text>}</For>
      </box>
    </Frame>
  )
}
