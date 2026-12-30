// The modes of one chat. OpenCode has one list for all chats, so what a chat hides stays in that list and Shift+Tab goes past it (switch.js).
// What is different in a chat: { hidden: [names], order: [names] }. Without it, the chat is like all others. This file has no screen in it.
const ids = (list) => list.map((m) => m.id)
const by = (list, id) => list.find((m) => m.id === id)

// The list as it is in a chat. What is hidden in all chats is hidden here too.
export function inChat(base, own) {
  const first = (own?.order ?? []).filter((id) => by(base, id))
  const list = [...first.map((id) => by(base, id)), ...base.filter((m) => !first.includes(m.id))].map((m) => ({ ...m, hidden: !!m.hidden || !!own?.hidden?.includes(m.id) }))
  return list.some((m) => !m.hidden) ? list : base // one always has to be there
}

// What has to be kept for this chat. Nothing, if it is like all others.
export function onlyHere(wanted, base) {
  const hidden = ids(wanted.filter((m) => m.hidden && !by(base, m.id).hidden))
  const moved = ids(wanted).join() !== ids(base).join()
  if (hidden.length || moved) return { ...(hidden.length && { hidden }), ...(moved && { order: ids(wanted) }) }
}

// The list for all chats, with what was changed just now. What was different in this chat before is not part of it.
export function forAll(wanted, before, base, onlyColors = false) {
  const moved = !onlyColors && ids(wanted).join() !== ids(before).join()
  return (moved ? wanted : base).map(({ id }) => {
    const [now, was, all] = [wanted, before, base].map((list) => by(list, id))
    return { id, color: now.color === was.color ? all.color : now.color, hidden: onlyColors || now.hidden === was.hidden ? all.hidden : now.hidden }
  })
}

// The mode after this one, or before it. From a hidden mode it goes to the first or the last.
export function next(list, from, by) {
  const at = list.indexOf(from)
  return at < 0 ? list.at(by > 0 ? 0 : -1) : list[(at + by + list.length) % list.length]
}

// OpenCode can only go one mode further. This is how many times it has to, until it is there.
export function steps(list, from, to) {
  const at = list.indexOf(from)
  return at < 0 ? list.indexOf(to) + 1 : (list.indexOf(to) - at + list.length) % list.length
}
