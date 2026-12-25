/** @jsxImportSource @opentui/solid */
// Shows the to-do list of a big task at the side of the screen, like OpenCode's own to-do box.
import { createSignal, For, onCleanup, Show } from "solid-js"
import { read } from "./chat.js"

const ROWS = 12

function Todo(props) {
  const [points, setPoints] = createSignal([])
  const look = async () => {
    const list = (await read(props.sessionID).catch(() => undefined))?.turns.findLast((t) => t.plan?.ready)?.plan.points ?? []
    if (JSON.stringify(list) !== JSON.stringify(points())) setPoints(list)
  }
  void look()
  const timer = setInterval(look, 1000)
  onCleanup(() => clearInterval(timer))

  const theme = props.context.theme
  const done = () => points().filter((p) => p.done).length
  const now = () => points().findIndex((p) => !p.done)
  const from = () => Math.max(0, Math.min(now() < 0 ? points().length : now() - 3, points().length - ROWS))
  const shown = () => points().slice(from(), from() + ROWS).map((p, i) => ({ ...p, number: from() + i }))
  return (
    <Show when={points().length > 0}>
      <box>
        <text fg={theme.text.base}>
          <b>To-do</b> {done()} of {points().length}
        </text>
        <For each={shown()}>
          {(p) => (
            <box flexDirection="row">
              <text flexShrink={0} fg={p.number === now() ? theme.text.feedback.warning.base : theme.text.muted}>
                {p.done ? "[✓] " : p.number === now() ? "[•] " : "[ ] "}
              </text>
              <text flexGrow={1} wrapMode="word" fg={p.number === now() ? theme.text.feedback.warning.base : theme.text.muted}>
                {p.text}
              </text>
            </box>
          )}
        </For>
      </box>
    </Show>
  )
}

export default {
  id: "session-notes-todo",
  setup(context) {
    context.ui.slot({ append: "sidebar.content", render: (props) => <Todo context={context} sessionID={props.sessionID} /> })
  },
}
