// How the list of settings looks. It should stay quiet when it is short, and quick to use when it is long.
export const FEW = 10 // up to here everything fits on one screen, and favorites would only be in the way
const GROUP = 3 // a heading above one or two lines looks silly

export function arrange(all, favorites, installed, me) {
  const useful = all.length > FEW
  const marked = (s) => useful && favorites.includes(s.id)
  const missing = (s) => installed && !installed.includes(s.model)
  const sorted = all.toSorted((a, b) => marked(b) - marked(a) || missing(a) - missing(b) || a.name.localeCompare(b.name))
  const count = sorted.filter(marked).length
  const headings = count >= GROUP && all.length - count >= GROUP
  return sorted.map((s) => ({
    title: `${marked(s) ? "★ " : ""}${s.name}`,
    value: s.id,
    description: [s.model, s.memory && `${s.memory} GB`, ...(missing(s) ? [] : [`${s.context}k`, `by ${s.own && (!me || s.by === me) ? "you" : s.by}`])].filter(Boolean).join(", "),
    searchText: `${s.model} ${s.opencode?.name ?? ""} ${s.card ?? ""} ${s.memory}gb ${s.memory} gb ${s.context}k ${s.by}`,
    footer: missing(s) ? "not downloaded" : undefined,
    category: headings ? (marked(s) ? "Favorites" : "All others") : undefined,
  }))
}
