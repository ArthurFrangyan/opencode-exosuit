/** @jsxImportSource @opentui/solid */
// Lines of text of which one can be active: the right side of /models, or the variants of a model.
//   lines   { text, tone, key, parts }, see right.js        active   the key of the line in use
//   point(key), pick(key)   the mouse is on a line, or it was clicked        turn(key, by)   a click on ‹ or ›        act(what)   a click on a line that is no option
import { For } from "solid-js"

export function Side(props) {
  const active = (l) => l.key !== undefined && l.key === props.active
  const color = (l, quiet) => (active(l) ? props.theme.text.action.primary.focused : quiet || l.tone === "quiet" ? props.theme.text.muted : props.theme.text.base)
  const back = (l) => (active(l) ? props.theme.background.action.primary.focused : undefined)
  const click = (l, by) => {
    if (l.act) props.act?.(l.act)
    else if (l.key) by ? props.turn?.(l.key, by) : props.pick?.(l.key)
  }
  const hover = (l) => l.key && !active(l) && props.point?.(l.key)
  const rest = (l) => ({ text: " ".repeat(Math.max(0, props.width - l.text.length)) })
  return (
    <box width={props.width} flexShrink={0}>
      <For each={props.lines}>
        {(l) => (
          <box height={1} flexDirection="row">
            {[...(l.parts ?? [{ text: l.text }]), rest(l)].map((p) => (
              <text wrapMode="none" height={1} flexShrink={0} fg={color(l, p.quiet)} bg={back(l)} onMouseMove={() => hover(l)} onMouseUp={() => click(l, p.by)}>
                {l.tone === "strong" || l.tone === "head" ? <b>{p.text}</b> : p.text}
              </text>
            ))}
          </box>
        )}
      </For>
    </box>
  )
}
