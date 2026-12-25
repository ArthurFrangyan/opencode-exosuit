/** @jsxImportSource @opentui/solid */
// The sliders. Up and down choose a line, left and right change it, and a number can simply be typed.
//   lines   [{ key, name, steps, ends, show(value), notes(value), read(text), tidy(text), best }]. Without `read` nothing can be typed
import { useTerminalDimensions } from "@opentui/solid"
import { createSignal, For } from "solid-js"
import { bar, move } from "./scale.js"

const WIDTH = 18
const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "."]

export function Values(props) {
  const theme = props.context.theme
  const size = useTerminalDimensions()
  const [at, setAt] = createSignal(0)
  const [values, setValues] = createSignal({ ...props.values })
  const [typed, setTyped] = createSignal("")
  const [wrong, setWrong] = createSignal("")
  const line = () => props.lines[at()]
  const clear = () => (setTyped(""), setWrong(""))
  const set = (value) => (setValues({ ...values(), [line().key]: value }), clear())
  const go = (by) => (clear(), setAt((at() + by + props.lines.length) % props.lines.length))
  const type = (text) => line().read && (setWrong(""), setTyped((line().tidy?.(text) ?? text).slice(0, 7)))
  // A typed number is taken over before anything else happens with it. False if it makes no sense.
  const take = () => {
    if (!typed()) return true
    const { value, wrong } = line().read(typed())
    if (wrong) return setWrong(wrong), false
    set(value)
    return true
  }
  const done = (run) => () => (typed() ? take() : run(values()))
  props.context.keymap.layer(() => ({
    mode: "global", // the window has its own input mode, "global" works there as well
    priority: 100,
    commands: [
      { bind: "up", run: () => take() && go(-1) },
      { bind: "down", run: () => take() && go(1) },
      { bind: "left", run: () => take() && set(move(line().steps, values()[line().key], -1)) },
      { bind: "right", run: () => take() && set(move(line().steps, values()[line().key], 1)) },
      { bind: "home", run: () => set(line().steps[0]) },
      { bind: "end", run: () => set(line().steps.at(-1)) },
      { bind: "r", run: () => line().best !== undefined && set(line().best) },
      ...DIGITS.map((d) => ({ bind: d, run: () => type(typed() + d) })),
      { bind: "backspace", run: () => type(typed().slice(0, -1)) },
      { bind: "return", run: done(props.use) },
      ...(props.save ? [{ bind: "s", run: () => take() && props.save(values()) }] : []),
      { bind: "escape", run: () => (typed() ? clear() : props.context.ui.dialog.clear()) },
    ],
  }))
  const Line = (p) => {
    const active = () => p.i() === at()
    const value = () => values()[p.line.key]
    const slider = () => (size().width < 66 ? "" : `${p.line.ends[0].padStart(4)} ${bar(p.line.steps, value(), WIDTH)} ${p.line.ends[1].padEnd(6)}`)
    return (
      <text fg={active() ? theme.text.base : theme.text.muted} onMouseUp={() => take() && (clear(), setAt(p.i()))}>
        {`${active() ? "›" : " "} ${p.line.name.padEnd(12)}${slider()}${active() && typed() ? `${typed()}_` : p.line.show(value())}`}
      </text>
    )
  }
  return (
    <box paddingLeft={2} paddingRight={2} paddingBottom={1}>
      <text fg={theme.text.base}>
        <b>{props.title}</b>
      </text>
      {props.about ? <text fg={theme.text.muted}>{props.about(values())}</text> : null}
      <box marginTop={1}>
        <For each={props.lines}>{(l, i) => <Line line={l} i={i} />}</For>
      </box>
      <box marginTop={1}>
        <For each={wrong() ? [wrong()] : typed() ? ["enter takes the number, esc forgets it"] : line().notes(values()[line().key])}>{(text) => <text wrapMode="word" fg={wrong() ? theme.text.feedback.warning.base : theme.text.muted}>{text}</text>}</For>
      </box>
      <text marginTop={1} wrapMode="word" fg={theme.text.muted}>
        {`${props.lines.length > 1 ? "↑/↓ line   " : ""}←/→ change${line().read ? "   0-9 type" : ""}${line().best === undefined ? "" : "   r recommended"}`}
      </text>
      <text wrapMode="word" fg={theme.text.muted}>{`enter ${props.verb ?? "use it"}${props.save ? "   s save as my setting" : ""}   esc cancel`}</text>
    </box>
  )
}
