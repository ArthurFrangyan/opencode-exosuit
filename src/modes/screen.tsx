/** @jsxImportSource @opentui/solid */
// The window "Modes": color, order and hiding in one list. Nothing is saved before enter, and in a chat that asks where it should count.
import { createSignal, For, onMount } from "solid-js"
import { tallest } from "../models/details.js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { flow } from "../ui/keys.js"
import { COLORS, nameOf, standard, title } from "./list.js"

const LIST = Object.values(COLORS)
const FREE = ["accept-edits", "auto"] // these change files without asking
const FREELY = "New chats change files without asking."
const STANDARD = "Everything is back to standard. Enter saves it."

function Modes(props) {
  const theme = themeOf(props.context)
  const [at, setAt] = createSignal(props.at)
  const [list, setList] = createSignal(props.list)
  const [note, setNote] = createSignal("")
  const now = () => list()[at()]
  const visible = () => list().filter((m) => !m.hidden)
  const change = (how) => (setNote(""), setList(list().map((m, i) => (i === at() ? { ...m, ...how } : m))))
  const go = (to) => (setNote(""), setAt((to + list().length) % list().length))
  const turn = (by) => {
    const i = LIST.indexOf(now().color)
    change({ color: LIST[i < 0 ? (by > 0 ? 0 : LIST.length - 1) : (i + by + LIST.length) % LIST.length] })
  }
  const move = (by) => {
    const to = at() + by
    if (to < 0 || to >= list().length) return
    const next = [...list()]
    ;[next[at()], next[to]] = [next[to], next[at()]]
    setNote("")
    setList(next)
    setAt(to)
  }
  const hide = () => (!now().hidden && visible().length === 1 ? setNote("One mode has to stay visible.") : change({ hidden: !now().hidden }))
  props.context.keymap.layer(() => ({
    mode: "global", // the window has its own input mode, "global" works there as well
    priority: 100,
    commands: [
      { bind: "up", run: () => go(at() - 1) },
      { bind: "down", run: () => go(at() + 1) },
      { bind: "left", run: () => turn(-1) },
      { bind: "right", run: () => turn(1) },
      { bind: "shift+up", run: () => move(-1) },
      { bind: "shift+down", run: () => move(1) },
      { bind: "h", run: hide },
      { bind: "o", run: () => props.own(list(), at()) },
      { bind: "r", run: () => (setNote(STANDARD), setList(standard(list())), setAt(0)) },
      { bind: "return", run: () => props.save(list(), at()) },
      { bind: "escape,backspace", run: () => props.back() },
    ],
  }))
  onMount(() => props.context.ui.dialog.set({ size: "medium", centered: true })) // so a low window shows all of it
  const number = (m) => (m.hidden ? "–" : `${visible().indexOf(m) + 1}`)
  const about = (m) => (m.hidden ? "hidden" : m === visible()[0] && !props.only ? "first in new chats" : "")
  const twin = () => visible().find((m) => m !== now() && !now().hidden && m.color === now().color)
  const here = () => {
    const { hidden = [], order } = props.only ?? {}
    const all = [...hidden.map((id) => `${title(id)} hidden`), ...(order ? ["order"] : [])]
    return all.length ? `Only in this chat: ${all.join(", ")}.` : " "
  }
  // One line that says what matters most right now.
  const hint = () => {
    const [first] = visible()
    if (note()) return note()
    if (FREE.includes(first.id) && !props.only) return FREELY
    return twin() ? `The same color as ${title(twin().id)}.` : here()
  }
  const names = (list) => list.map((m) => title(m.id)).join(" → ")
  const round = () => (visible().length < 2 ? "only one mode" : names(visible()))
  const room = useRoom()
  // Room for the longest text, so the window never changes its height.
  const least = (...texts) => tallest(texts, room() - 2)
  const keys = () => flow([{ does: "Mode", key: "↑/↓" }, { does: "Color", key: "←/→" }, { does: "Move", key: "shift+↑/↓" }, { does: now().hidden ? "Show" : "Hide", key: "h" }, { does: "Save", key: "enter" }, { does: "Own color", key: "o" }, { does: "Standard", key: "r" }], room())
  return (
    <Frame context={props.context} title="Modes" back={() => props.back()} keys={keys()}>
      <box marginTop={1}>
        <For each={list()}>
          {(m, i) => (
            <text fg={i() === at() ? theme.text.base : theme.text.muted} onMouseUp={() => go(i())}>
              {`${i() === at() ? "›" : " "} ${number(m)}  `}
              <span style={{ fg: m.color || theme.text.muted }}>███</span>
              {`  ${title(m.id).padEnd(14)}${(m.color ? nameOf(m.color) : "no color").padEnd(11)}${about(m)}`}
            </text>
          )}
        </For>
      </box>
      <box marginTop={1} paddingLeft={2} minHeight={least(`Shift+Tab: ${names(list())}`)}>
        <text wrapMode="word" fg={theme.text.muted}>{`Shift+Tab: ${round()}`}</text>
      </box>
      <box flexDirection="row" marginTop={1} paddingLeft={2}>
        <For each={LIST}>
          {(color) => (
            <box width={4} onMouseUp={() => change({ color })}>
              <box width={3} height={2} backgroundColor={color} />
              <text fg={theme.text.base}>{color === now().color ? " ▲" : " "}</text>
            </box>
          )}
        </For>
      </box>
      <box marginTop={1} paddingLeft={2} minHeight={least(FREELY, STANDARD, here())}>
        <text wrapMode="word" fg={theme.text.base}>{hint()}</text>
      </box>
    </Frame>
  )
}

export const show = (context, props) => context.ui.dialog.show(() => <Modes context={context} {...props} />)
