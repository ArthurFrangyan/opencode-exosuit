/** @jsxImportSource @opentui/solid */
// The frame of all our windows: title, content, one line for messages, and the keys. So all of them look and behave the same.
//   title, about   about stands below the title, in gray
//   back()         what esc does. The key itself belongs to the window, here it is only for the mouse
//   fixed          there is no way back at the moment, so esc is not shown
//   keys           lines from keys.js        press(id)   one of them was clicked, if it has an id
//   messages       how many lines a message may need, 1 if nothing is said. They are always there, so the window does not grow with a message
//   tight          a message needs one more than that: it takes the empty line at the lower edge
import { useTerminalDimensions } from "@opentui/solid"
import { For, onCleanup, onMount, Show } from "solid-js"
import { closed, message, opened, written } from "./message.js"

const EDGE = 4 // cells left and right of the text
const WIDTHS = { medium: 60, large: 88, xlarge: 116 } // OpenCode's own sizes

// How many cells a window of this size has for its text.
export const useRoom = (name = "medium") => {
  const size = useTerminalDimensions()
  return () => Math.min(WIDTHS[name], size().width - 2) - EDGE
}
export const themeOf = (context) => context.theme.surface?.("dialog") ?? context.theme

export function Frame(props) {
  const theme = themeOf(props.context)
  onMount(opened)
  onCleanup(closed)
  // No red, also not for problems. A sign says it as well.
  const color = (variant) => (variant === "success" ? theme.text.feedback?.success?.base : variant === "info" ? undefined : theme.text.feedback?.warning?.base) ?? theme.text.base
  return (
    <box paddingLeft={2} paddingRight={2} paddingBottom={props.tight ? 0 : 1}>
      <box flexDirection="row" justifyContent="space-between">
        <text fg={theme.text.base}>
          <b>{props.title}</b>
        </text>
        <text flexShrink={0} fg={theme.text.muted} onMouseUp={() => props.back()}>
          {props.fixed ? "   " : "esc"}
        </text>
      </box>
      <Show when={props.about}>
        <text wrapMode="word" fg={theme.text.muted}>{props.about}</text>
      </Show>
      {props.children}
      <text wrapMode="word" minHeight={props.messages ?? 1} fg={color(message()?.variant)}>{written() || " "}</text>
      <For each={props.keys}>
        {(line) => (
          <box height={1} flexDirection="row">
            <For each={line}>
              {(p) => (
                <text wrapMode="none" height={1} flexShrink={0} fg={p.quiet ? theme.text.muted : theme.text.base} onMouseUp={() => p.id && props.press?.(p.id)}>
                  {p.text}
                </text>
              )}
            </For>
          </box>
        )}
      </For>
    </box>
  )
}
