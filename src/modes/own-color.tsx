/** @jsxImportSource @opentui/solid */
// The window "Own color": three sliders that show the real colors, and the code for people who have one.
import { createSignal, For } from "solid-js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { flow } from "../ui/keys.js"
import { CELLS, cellOf, contrast, SLIDERS, toCode, toSliders, valueAt } from "./color.js"

const ALL = Array.from({ length: CELLS }, (_, i) => i)
const hex = (c) => `#${[c.r, c.g, c.b].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("")}`

function OwnColor(props) {
  const theme = themeOf(props.context)
  const [at, setAt] = createSignal(0)
  const [code, setCode] = createSignal(props.code) // stays exactly as typed until a slider is moved
  const [now, setNow] = createSignal(toSliders(props.code))
  const slide = (slider, cell) => {
    if (cell < 0 || cell >= CELLS) return
    setNow({ ...now(), [slider.key]: valueAt(slider, cell) })
    setCode(toCode(now()))
  }
  const step = (by) => slide(SLIDERS[at()], cellOf(SLIDERS[at()], now()[SLIDERS[at()].key]) + by)
  props.context.keymap.layer(() => ({
    mode: "global",
    priority: 100,
    commands: [
      { bind: "up", run: () => setAt((at() + SLIDERS.length - 1) % SLIDERS.length) },
      { bind: "down", run: () => setAt((at() + 1) % SLIDERS.length) },
      { bind: "left", run: () => step(-1) },
      { bind: "right", run: () => step(1) },
      { bind: "c", run: () => props.type(code()) },
      { bind: "return", run: () => props.take(code()) },
      { bind: "escape,backspace", run: () => props.back() },
    ],
  }))
  const readable = () => contrast(code(), hex(theme.background.base)) >= 3
  const room = useRoom()
  const keys = () => flow([{ does: "Line", key: "↑/↓" }, { does: "Change", key: "←/→" }, { does: "Take it", key: "enter" }, { does: "Type or paste a code", key: "c" }], room())
  return (
    <Frame context={props.context} title={`Own color for ${props.name}`} back={() => props.back()} keys={keys()}>
      <box flexDirection="row" marginTop={1} paddingLeft={2}>
        <box width={8} height={2} backgroundColor={code()} />
        <box paddingLeft={2}>
          <text fg={theme.text.muted}>
            <span style={{ fg: code() }}>
              <b>{props.name}</b>
            </span>
            {" · this is how it will look"}
          </text>
          <text fg={theme.text.base}>{code()}</text>
        </box>
      </box>
      <box marginTop={1}>
        <For each={SLIDERS}>
          {(slider, i) => (
            <box flexDirection="row">
              <text fg={i() === at() ? theme.text.base : theme.text.muted} onMouseUp={() => setAt(i())}>{`${i() === at() ? "›" : " "} ${slider.name.padEnd(12)}`}</text>
              <For each={ALL}>
                {(cell) => {
                  const here = () => toCode({ ...now(), [slider.key]: valueAt(slider, cell) })
                  const chosen = () => cellOf(slider, now()[slider.key]) === cell
                  return (
                    <text bg={here()} fg={contrast(here(), "#000000") > 7 ? "#000000" : "#FFFFFF"} onMouseUp={() => (setAt(i()), slide(slider, cell))}>
                      {chosen() ? "●" : " "}
                    </text>
                  )
                }}
              </For>
            </box>
          )}
        </For>
      </box>
      <box marginTop={1} paddingLeft={2}>
        <text fg={theme.text.base}>{readable() ? " " : "Hard to read on your background."}</text>
      </box>
    </Frame>
  )
}

export const showOwnColor = (context, props) => context.ui.dialog.show(() => <OwnColor context={context} {...props} />)
