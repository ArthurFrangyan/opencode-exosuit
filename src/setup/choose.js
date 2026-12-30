// How the list of settings looks. It should stay quiet when it is short, and quick to use when it is long.
import { words } from "../models/names.js"
import { madeBy } from "../cards/card.js"

export const FEW = 10 // up to here everything fits on one screen, and favorites would only be in the way
const GROUP = 3 // a heading above one or two lines looks silly

// `memory`: the GB of the own graphics card. Settings for bigger ones come later.
export function arrange(all, favorites, installed, me, memory) {
  const useful = all.length > FEW
  const marked = (s) => useful && favorites.includes(s.id)
  const missing = (s) => installed && !installed.includes(s.model)
  const bigger = (s) => !!memory && s.memory > memory
  const far = (s) => (memory && s.memory !== undefined ? Math.abs(s.memory - memory) : 0) // made on a card like this one comes first
  const sorted = all.toSorted((a, b) => marked(b) - marked(a) || missing(a) - missing(b) || bigger(a) - bigger(b) || far(a) - far(b) || a.name.localeCompare(b.name))
  const count = sorted.filter(marked).length
  const headings = count >= GROUP && all.length - count >= GROUP
  return sorted.map((s) => ({
    title: `${marked(s) ? "★ " : ""}${s.name}`,
    value: s.id,
    description: [s.model, s.memory && `${s.memory} GB`, ...(missing(s) ? [] : [`${s.context}k`, madeBy(s, me) && `by ${madeBy(s, me)}`])].filter(Boolean).join(", "),
    searchText: `${s.model} ${words(s.model).join(" ")} ${s.card ?? ""} ${s.memory}gb ${s.memory} gb ${s.context}k ${madeBy(s, me) ?? ""}`,
    footer: missing(s) ? "not downloaded" : bigger(s) ? "for a bigger card" : undefined,
    category: headings ? (marked(s) ? "Favorites" : "All others") : undefined,
  }))
}
