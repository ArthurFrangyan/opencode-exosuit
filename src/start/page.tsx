/** @jsxImportSource @opentui/solid */
// One page of /exosuit: lines with a name and how it is right now, and below them what the active line is for. All pages are this one, only their lines are different.
//   { key, name, value }       notes   sentences for the person       path   a folder or file, seen as a whole below the lines
//   enter   { does, run }      turn(by)   left and right change the value, `count` which one of how many it is
//   more    [{ does, key, run }]   other keys of this line            gap    an empty line above it
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, createSignal, For, Show } from "solid-js"
import { folded } from "../folders/typed.js"
import { wrap } from "../models/details.js"
import { cut, top } from "../models/list.js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { flow } from "../ui/keys.js"

const AROUND = 8 // lines around the list: edges, title, the two that say if there is more, message
const WORDS = 4 // the most lines for the sentences in a low window

function Page(props) {
  const theme = themeOf(props.context)
  const width = useRoom("large")
  const size = useTerminalDimensions()
  const all = createMemo(() => props.lines())
  const [key, setKey] = createSignal(props.at)
  const at = () => Math.max(0, all().findIndex((l) => l.key === key()))
  const line = () => all()[at()]
  const go = (by) => setKey(all()[(at() + by + all().length) % all().length].key)
  const turn = (by) => line().turn?.(by)
  const others = createMemo(() => [...new Map(all().flatMap((l) => l.more ?? []).map((k) => [k.key, k])).values()])
  props.context.keymap.layer(() => ({
    mode: "global",
    priority: 100,
    commands: [
      { bind: "up", run: () => go(-1) },
      { bind: "down", run: () => go(1) },
      ...(line().turn ? [{ bind: "left", run: () => turn(-1) }, { bind: "right", run: () => turn(1) }] : []),
      { bind: "return", run: () => void line().enter?.run() },
      ...(line().more ?? []).map((k) => ({ bind: k.key === "del" ? "delete" : k.key, run: () => void k.run() })),
      { bind: "escape,backspace", run: () => props.back() },
    ],
  }))
  // Every key keeps its place, also on a line where it does nothing
  const word = () => Math.max(...all().map((l) => l.enter?.does.length ?? 0))
  const keys = () => {
    const { enter, turn, more = [] } = line()
    const does = enter?.does ?? ""
    return flow([
      { does: "Line", key: "↑/↓" },
      ...(all().some((l) => l.turn) ? [{ does: "Change", key: "←/→", off: !turn }] : []),
      ...(word() ? [{ does, key: "enter".padEnd(word() + 5 - does.length), off: !enter }] : []),
      ...others().map((k) => ({ ...k, does: more.find((m) => m.key === k.key)?.does ?? k.does, off: !more.some((m) => m.key === k.key) })),
    ], width())
  }
  const said = (l) => [...(l.path ? folded(l.path, width()).map((text) => ({ text, path: true })) : []), ...(l.notes ?? []).filter(Boolean).flatMap((note) => wrap(note, width())).map((text) => ({ text }))]
  const rows = createMemo(() => all().flatMap((l) => [...(l.gap ? [{}] : []), l]))
  const low = () => size().height - AROUND - keys().length
  const tallest = (l) => Math.max(said(l).length, ...(l.allNotes ?? []).map((notes) => said({ ...l, notes }).length))
  // Always the same height, for whichever line. In a low window the list gets less, never the words
  const words = () => Math.min(Math.max(...all().map(tallest)), low() > rows().length + WORDS ? Infinity : WORDS)
  const height = () => Math.max(3, Math.min(rows().length, low() - words()))
  const count = (list) => list.filter((l) => l.key).length
  let first = 0
  const seen = createMemo(() => ((first = top(first, rows().indexOf(line()), height(), rows().length)), { above: count(rows().slice(0, first)), list: rows().slice(first, first + height()), below: count(rows().slice(first + height())) }))
  const hidden = (sign, n) => <text height={1} fg={theme.text.muted}>{n ? `  ${sign} ${n} more` : " "}</text>
  const names = () => Math.max(...all().filter((l) => l.value).map((l) => l.name.length)) + 3
  const Row = (p) => {
    const l = p.of
    const on = () => l === line()
    const value = () => {
      const text = cut(l.value ?? "", width() - names() - (l.turn ? 6 : 4) - (l.count ? l.count.length + 3 : 0))
      return on() && l.turn ? `‹ ${text} ›` : `  ${text}`
    }
    return (
      <text height={1} wrapMode="none" fg={on() ? theme.text.base : theme.text.muted} onMouseUp={() => (on() ? void l.enter?.run() : setKey(l.key))}>
        <span style={{ fg: theme.text.formfield.focused }}>{on() ? "┃ " : "  "}</span>
        {`${l.name.padEnd(names())}${value()}`}
        <span style={{ fg: theme.text.muted }}>{l.count ? `   ${l.count}` : ""}</span>
      </text>
    )
  }
  return (
    <Frame context={props.context} title={props.title} back={() => props.back()} keys={keys()} messages={2}>
      {hidden("↑", seen().above)}
      <box height={height()} onMouseScroll={(e) => e.scroll && go(e.scroll.direction === "up" ? -1 : 1)}>
        <For each={seen().list}>{(l) => (l.key ? <Row of={l} /> : <text height={1}> </text>)}</For>
      </box>
      {hidden("↓", seen().below)}
      <box height={words()}>
        <For each={said(line()).slice(0, words())}>{(one) => <text height={1} wrapMode="none" fg={one.path ? theme.text.base : theme.text.muted}>{one.text || " "}</text>}</For>
      </box>
    </Frame>
  )
}

// lines(): read again whenever a signal in it changes.   at: the line to begin with.   back(): where esc leads
export function openPage(context, props) {
  context.ui.dialog.show(() => <Page context={context} {...props} />, props.closed)
  context.ui.dialog.set({ size: "large", centered: true })
}
