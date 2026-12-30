/** @jsxImportSource @opentui/solid */
// The window for choosing a folder: one that was found, the normal window of the system, or a path that is typed or pasted.
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from "solid-js"
import { wrap } from "../models/details.js"
import { cut, top } from "../models/list.js"
import { pickFolder } from "../start/pick.js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { flow } from "../ui/keys.js"
import { hush, tell } from "../ui/message.js"
import { brief, fitting, into, missing, tail, tidy, whole } from "./typed.js"

const HELD = 500 // milliseconds. A key that is held down comes again faster than this
const ROWS = 6
const AROUND = 12 // lines around the list of folders
const EXAMPLE = process.platform === "win32" ? "D:\\Programs" : "/opt/programs"
const PICK = { pick: true, folder: "Choose a folder ..." } // opens the window of the system

//   shortcuts()   [{ folder, tag }], seen as long as nothing is typed        fresh   a new folder is fine too
//   take(folder, signal, text)   throws a sentence for the person. Then the window stays, with the same text. signal: the person went away, nothing may happen any more
function Choose(props) {
  const theme = themeOf(props.context)
  const width = useRoom("large")
  const size = useTerminalDimensions()
  const [text, setText] = createSignal(props.text ?? "")
  const [list, setList] = createSignal([])
  const [at, setAt] = createSignal(0)
  const [busy, setBusy] = createSignal(false)
  const stop = new AbortController()
  let input
  let here = true
  let erased = 0
  let moved = false // the person points at something. Then it stays pointed at, also when more is found
  let reading // the list for what stands there now
  onCleanup(() => ((here = false), stop.abort()))
  onMount(() => setTimeout(() => here && input?.focus(), 1))
  createEffect(
    on([text, props.shortcuts], ([now, shortcuts], before) => {
      const mine = (reading = fitting(now, { shortcuts, fresh: props.fresh }).then((all) => {
        if (mine !== reading || !here) return
        const pointed = moved && before?.[0] === now ? list()[at()]?.folder : undefined
        setList(now.trim() ? all : [...all, PICK])
        setAt(Math.max(0, all.findIndex((one) => one.folder === pointed)))
      }))
    }),
  )
  const rows = () => Math.max(3, Math.min(ROWS, size().height - AROUND - about().length))
  const about = () => wrap(props.about, width())
  let first = 0
  const seen = createMemo(() => ((first = top(first, at(), rows(), list().length)), list().slice(first, first + rows()).map((one, i) => ({ ...one, i: first + i }))))
  const step = (by) => list().length && ((moved = true), setAt((at() + by + list().length) % list().length))
  const write = (now) => (hush(), (moved = false), setText(now))
  const open = (one = list()[at()]) => {
    if (!one || busy() || one.pick || one.tag === "new") return
    input.value = into(one.folder)
    input.cursorOffset = input.value.length
    write(input.value)
  }
  const right = () => (input.cursorOffset < input.value.length ? void input.cursorOffset++ : open())
  const enter = async () => {
    if (busy()) return
    setBusy("Looking into it …")
    try {
      await reading // somebody pastes and presses enter at once
      let folder = list()[at()]?.folder
      if (list()[at()]?.pick) {
        setBusy("The window for choosing is open. It may be behind this one.")
        folder = await pickFolder(props.title, stop.signal)
        if (!folder) return here && setBusy(false)
        setBusy("Looking into it …")
      }
      if (!folder) throw new Error(whole(tidy(text())) ? `There is no folder ${(await missing(tidy(text()))) ?? tidy(text())}` : `Write the whole path, for example ${EXAMPLE}`)
      await props.take(folder, stop.signal, text())
    } catch (error) {
      if (here) tell(props.context, brief(error.message, width() - 2), "warning") // 2: the sign before it
    }
    if (here) setBusy(false)
  }
  const erase = () => {
    const held = Date.now() - erased < HELD
    erased = Date.now()
    if (!held) props.back()
  }
  props.context.keymap.layer(() => ({
    mode: "global",
    priority: 100,
    commands: [
      { bind: "up", run: () => step(-1) },
      { bind: "down", run: () => step(1) },
      { bind: "right", run: right },
      { bind: "return", run: () => void enter() },
      { bind: "escape", run: () => props.back() },
      ...(text() ? [] : [{ bind: "backspace", run: erase }]),
    ],
  }))
  const Row = (p) => {
    const active = () => p.of.i === at()
    const tag = () => (p.of.tag ? `  ${p.of.tag}` : "")
    const room = () => width() - 2 - tag().length
    return (
      <text height={1} wrapMode="none" fg={active() ? theme.text.base : theme.text.muted} onMouseUp={() => (!active() ? setAt(p.of.i) : p.of.pick ? void enter() : open(p.of))}>
        <span style={{ fg: theme.text.formfield.focused }}>{active() ? "┃ " : "  "}</span>
        {(p.of.pick ? p.of.folder : tail(p.of.folder, room())).padEnd(room())}
        <span style={{ fg: theme.text.muted }}>{tag()}</span>
      </text>
    )
  }
  const none = () => (whole(tidy(text())) ? "No folder begins like this" : text().trim() ? `Write the whole path, for example ${EXAMPLE}` : "")
  const keys = () => flow([{ does: "Pick", key: "↑/↓" }, { does: "Look inside", key: "→", off: !list()[at()] || list()[at()].pick }, { does: props.verb, key: "enter" }], width())
  return (
    <Frame context={props.context} title={cut(props.title, width() - 4)} back={() => props.back()} keys={keys()} messages={2}>
      <box marginTop={1}>
        <input
          ref={(r) => (input = r)}
          value={props.text ?? ""}
          onInput={(now) => {
            if (now === text()) return
            if (now.length < text().length) erased = Date.now()
            write(now)
          }}
          placeholder="Paste or type a path, or pick one below"
          placeholderColor={theme.text.muted}
          focusedBackgroundColor={theme.background.formfield.focused}
          focusedTextColor={theme.text.formfield.base}
          cursorColor={theme.text.base}
        />
      </box>
      <box marginTop={1} height={rows()} onMouseScroll={(e) => e.scroll && step(e.scroll.direction === "up" ? -1 : 1)}>
        <Show when={list().length} fallback={<text wrapMode="none" fg={theme.text.muted}>{`  ${cut(none(), width() - 2)}`}</text>}>
          <For each={seen()}>{(one) => <Row of={one} />}</For>
        </Show>
      </box>
      <box marginTop={1} height={about().length}>
        <For each={busy() ? [busy()] : about()}>{(one) => <text height={1} wrapMode="none" fg={theme.text.muted}>{one}</text>}</For>
      </box>
    </Frame>
  )
}

export function openChoose(context, props) {
  context.ui.dialog.show(() => <Choose context={context} {...props} />)
  context.ui.dialog.set({ size: "large", centered: true })
}
