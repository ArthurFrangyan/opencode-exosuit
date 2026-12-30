// OpenCode 2.6.7 gives a package no way to choose a model, only its own list can. So we use the same object as that list.
// If another version does not have it like this, nothing is found and OpenCode's own list opens, as without this package.
export function chooser(owner) {
  const all = owner?.context ?? {}
  return Object.getOwnPropertySymbols(all).map((key) => all[key]?.model).find((m) => ["set", "favorite", "recent", "toggleFavorite"].every((name) => typeof m?.[name] === "function"))
}
