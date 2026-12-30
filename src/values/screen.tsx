/** @jsxImportSource @opentui/solid */
// The sliders. Up and down choose a line, left and right change it, and a number can simply be typed.
//   lines   [{ key, name, steps, ends, show(value), notes(value), read(text), tidy(text), best }]. Without `read` nothing can be typed
//           source(value): one word behind the value that says where it comes from
//           open(values): the line has no slider, it opens another window
//   facts   (values) => lines that are always seen, for example if the model fits
//   more    [{ bind, title, run(values) }], more keys
//   wide    the window is a large one
//   at      the line that is active first, wrong: what went wrong before it was opened again
// `use` and `save` close the window themselves. If they fail, it stays open and says why, so nothing that was set gets lost.
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, createSignal, For, onMount } from "solid-js"
import { tallest } from "../models/details.js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { flow } from "../ui/keys.js"
import { bar, move } from "./scale.js"

const WIDTH = 18
const BAR = WIDTH + 12 // with both ends
const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "."]

export function Values(props) {
  const theme = themeOf(props.context)
  const room = useRoom(props.wide ? "large" : "medium")
  const leave = () => (props.back ? props.back() : props.context.ui.dialog.clear())
  const size = useTerminalDimensions()
  const [at, setAt] = createSignal(props.at ?? 0)
  const [values, setValues] = createSignal({ ...props.values })
  const [typed, setTyped] = createSignal("")
  const [wrong, setWrong] = createSignal(props.wrong ?? "")
  const use = props.verb ?? "Use it"
  const line = () => props.lines[at()]
  const held = (line) => values()[line.key] ?? line.unset // `unset`: what the model does if nothing is set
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
  const tell = async (run) => {
    try {
      await run(values())
    } catch (error) {
      setWrong(error.message)
    }
  }
  const done = (run) => () => (typed() ? take() : tell(line().open ?? run))
  const change = (by) => () => {
    if (!take()) return
    if (line().open) return by > 0 && tell(line().open)
    set(move(line().steps, held(line()), by))
  }
  const sources = props.lines.some((l) => l.source)
  const wide = () => size().width >= (sources ? 78 : 66)
  props.context.keymap.layer(() => ({
    mode: "global", // the window has its own input mode, "global" works there as well
    priority: 100,
    commands: [
      { bind: "up", run: () => take() && go(-1) },
      { bind: "down", run: () => take() && go(1) },
      { bind: "left", run: change(-1) },
      { bind: "right", run: change(1) },
      { bind: "home", run: () => line().steps && set(line().steps[0]) },
      { bind: "end", run: () => line().steps && set(line().steps.at(-1)) },
      { bind: "r", run: () => line().best !== undefined && set(line().best) },
      ...DIGITS.map((d) => ({ bind: d, run: () => type(typed() + d) })),
      { bind: "backspace", run: () => type(typed().slice(0, -1)) },
      { bind: "return", run: done(props.use) },
      ...(props.save ? [{ bind: "s", run: () => take() && tell(props.save) }] : []),
      ...(props.more ?? []).map(({ bind, run }) => ({ bind, run: () => take() && tell(run) })),
      { bind: "escape", run: () => (typed() ? clear() : leave()) },
    ],
  }))
  // In the middle, otherwise it would begin at a quarter of the screen, and in a low window the keys would be cut off.
  onMount(() => props.context.ui.dialog.set({ size: props.wide ? "large" : "medium", centered: true }))
  const Line = (p) => {
    const active = () => p.i() === at()
    const value = () => values()[p.line.key]
    const slider = () => (!wide() || p.line.open ? "" : `${p.line.ends[0].padStart(4)} ${bar(p.line.steps, held(p.line), WIDTH)} ${p.line.ends[1].padEnd(6)}`)
    const shown = () => (active() && typed() ? `${typed()}_` : p.line.show(value()))
    const word = () => (p.line.source && (wide() || !p.line.open) ? `${p.line.open ? "".padEnd(Math.max(1, (wide() ? BAR : 0) + 12 - shown().length)) : ""}${p.line.source(value(), values())}` : "")
    return (
      <text fg={active() ? theme.text.base : theme.text.muted} onMouseUp={() => take() && (clear(), setAt(p.i()))}>
        {`${active() ? "›" : " "} ${p.line.name.padEnd(12)}${slider()}${sources && !p.line.open ? shown().padEnd(12) : shown()}`}
        <span style={{ fg: theme.text.muted }}>{word()}</span>
      </text>
    )
  }
  // The window has the room for the longest text of any line and value, so it never changes its height.
  const each = (line) => (line.steps ?? [undefined]).concat(held(line))
  const notes = createMemo(() => tallest(props.lines.flatMap((l) => each(l).map((v) => l.notes(v))), room()))
  const facts = createMemo(() => tallest(props.lines.flatMap((l) => each(l).map((v) => (props.facts?.({ ...props.values, [l.key]: v }) ?? []).filter(Boolean))), room()))
  const roomy = () => size().height >= props.lines.length + facts() + notes() + keys().length + 8 // in a lower window no line is kept free, so that the keys are still seen
  const keys = () => [
    ...flow([...(props.lines.length > 1 ? [{ does: "Line", key: "↑/↓" }] : []), { does: "Change", key: "←/→", off: !!line().open }, { does: "Type", key: "0-9", off: !line().read }, { does: "Recommended", key: "r", off: line().best === undefined || line().best === held(line()) }], room()),
    ...flow([{ does: line().open ? "Open" : use, key: line().open ? "enter".padEnd(use.length + 1) : "enter" }, ...(props.save ? [{ does: "Save as my setting", key: "s" }] : []), ...(props.more ?? []).map((m) => ({ does: m.title, key: m.bind }))], room()),
  ]
  return (
    <Frame context={props.context} title={props.title} about={props.about?.(values())} back={leave} keys={keys()}>
      <box marginTop={1}>
        <For each={props.lines}>{(l, i) => <Line line={l} i={i} />}</For>
      </box>
      {props.facts ? (
        <box marginTop={1} minHeight={roomy() ? facts() : 1}>
          <For each={props.facts(values()).filter(Boolean)}>{(text) => <text wrapMode="word" fg={theme.text.base}>{text}</text>}</For>
        </box>
      ) : null}
      <box marginTop={1} minHeight={roomy() ? notes() : 1}>
        <For each={wrong() ? [wrong()] : typed() ? ["enter takes the number, esc forgets it"] : line().notes(values()[line().key])}>{(text) => <text wrapMode="word" fg={wrong() ? theme.text.feedback.warning.base : theme.text.muted}>{text}</text>}</For>
      </box>
    </Frame>
  )
}
