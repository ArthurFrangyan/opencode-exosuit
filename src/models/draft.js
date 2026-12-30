// What somebody changes on the right side of /models. It stays a draft until ctrl+s writes it. Enter uses the model without it, and it still waits the next time the window opens, see unsaved().
// Going to another line, variant or model and back loses nothing.
//   row()                  the model that is pointed at           chosen()   its variant, NEW for a new one. taken(row) all names
//   read(row, id)          the values as they are, see values.js
//   pages(row, id, kit)    the lines, see pages.js. kit: what learn(row) found out, undefined until then
//   origin(row, id)        the first values of what was changed, see originals.js
//   there(id)              is this model in the list? What waits for one that is gone can not be saved, so nobody is told about it
//   learn(row)             asks Ollama about the model            turn(by)   goes to another variant        deeper(row)   if it has the pages behind "More ..."
import { isDeepStrictEqual } from "node:util"
import { createMemo, createSignal } from "solid-js"
import { short } from "../setup/form.js"
import { NEW } from "../setup/variant-view.js"
import { fitting } from "../setup/four.js"
import { moved } from "./pages.js"
import { NEVER, OF_VARIANT } from "./originals.js"
import { drafted, noted, saved, waits } from "./values.js"

export const idOf = ({ value }) => `${value.providerID}/${value.modelID}`
// A new variant waits to be saved too, also with the same values as the one it comes from
const open = (draft) => waits(draft) || NEW in (draft?.variants ?? {})
const without = ({ [NEW]: _, ...variants }) => variants
const lose = (draft, variant) => {
  const { [variant]: _, ...variants } = draft?.variants ?? {}
  return { ...draft, variants }
}
// What waits, for all models, after this variant was deleted. Otherwise its change would wait for ever
export const deleted = (drafts, one, variant) => ({ ...drafts, [idOf(one)]: lose(drafts?.[idOf(one)], variant) })

// What stays for the next time the window opens, when enter went on without saving. It is not written anywhere, so it is gone when OpenCode is closed.
// Which variant is shown then is decided as always. Only a new one that has not been saved is in no list, so it is remembered
export function unsaved({ drafts = {}, picks = {}, sources = {} }) {
  const waiting = Object.keys(drafts).filter((id) => open(drafts[id]))
  const fresh = waiting.filter((id) => NEW in (drafts[id].variants ?? {}))
  const only = (ids, all) => Object.fromEntries(ids.filter((id) => id in all).map((id) => [id, all[id]]))
  return { drafts: only(waiting, drafts), picks: only(fresh.filter((id) => picks[id] === NEW), picks), sources: only(fresh, sources) }
}
// The same after "Runs on" was saved: the model has the name of the other program now, and what waits for it goes along.   home({ providerID, modelID })   which of the two stands for the model
export const along = (left, home) =>
  Object.fromEntries(Object.entries(left).map(([what, all]) => [what, Object.fromEntries(Object.entries(all).map(([id, one]) => {
    const [providerID, ...name] = id.split("/")
    return [idOf({ value: home({ providerID, modelID: name.join("/") }) }), one]
  }))]))

export function drafter({ row, chosen, taken, read, origin, pages, learn, turn, deeper, there = () => true, start = {} }) {
  const FIRST = { page: "main", at: undefined, from: [], typed: "", wrong: "", writing: undefined } // writing: a text is being typed, this is what it was before
  const [place, setPlace] = createSignal(FIRST)
  const [all, setAll] = createSignal(start) // { [model]: its draft, see values.js, and the name of a new variant }
  const [kits, setKits] = createSignal({})
  const [turns, setTurns] = createSignal(0) // counts up when something was written
  const put = (more) => setPlace({ ...place(), ...more })
  const mine = () => all()[idOf(row())] ?? {}
  // The page stays for the next model too, like the line. One that has no such page shows its first one
  const page = () => (row() && deeper(row()) ? place().page : "main")
  const here = () => (page() === place().page ? {} : { page: "main", from: [] })

  const before = createMemo(() => (turns(), row() && read(row(), chosen())))
  const now = createMemo(() => before() && drafted(before(), mine(), chosen()))
  const only = (values, keys) => Object.fromEntries(keys.filter((key) => key in values).map((key) => [key, values[key]]))
  const first = createMemo(() => before() && { ...before(), ...origin(row(), chosen()), ...(chosen() === NEW && only(now(), OF_VARIANT)) }) // what was never changed is its own original, and so is all of a new variant
  const lined = createMemo(() => before() && pages(row(), chosen(), kits()[idOf(row())]))
  const items = (width) => lined()?.(page(), now(), width) ?? []
  // Worked out once for each change. Every piece of text on the screen asks for the active line
  const lines = createMemo(() => items().filter((l) => l.key))
  // A model that does not have the line shows its first one, but the line is remembered: the next model that has it is on it again
  const line = createMemo(() => lines().find((l) => l.key === place().at) ?? (page() === "main" ? undefined : lines().find((l) => l.steps)) ?? lines()[0])

  const keep = (draft, id = idOf(row())) => setAll({ ...all(), [id]: draft })
  const change = (values) => {
    keep(noted(mine(), chosen(), before(), values))
    put({ typed: "", wrong: "" })
  }
  const set = (value) => change(line().set(now(), value, before(), first()))
  // The original of the line in use, and back again to what somebody made of it. The line Variant stands for everything that belongs to the variant
  const [away, setAway] = createSignal({}) // { [model, variant and line]: the values that were taken back }
  const spot = () => `${idOf(row())} ${chosen()} ${line().key}`
  const keysHere = () => (!line() ? [] : line().key === "variant" ? OF_VARIANT : (line().of ?? [line().key]).filter((key) => !NEVER.includes(key)))
  const changedHere = () => Boolean(now()) && !isDeepStrictEqual(only(now(), keysHere()), only(first(), keysHere()))
  // "original": it can be shown. "mine": it is shown now, and the change can come back
  const turned = () => (!now() || !keysHere().length ? undefined : changedHere() ? "original" : away()[spot()] ? "mine" : undefined)
  const flip = () => {
    const to = turned()
    if (!to) return
    const back = away()[spot()]
    setAway({ ...away(), [spot()]: to === "original" ? only(now(), keysHere()) : undefined })
    change({ ...now(), ...(to === "original" ? only(first(), keysHere()) : back) })
  }
  // A typed number is taken over before anything else happens with it. False if it makes no sense.
  const take = () => {
    if (!place().typed) return true
    const { value, wrong } = line().read(place().typed)
    if (wrong) return put({ wrong }), false
    set(value)
    return true
  }
  // What a new variant is called: as somebody typed it, otherwise by what it is like. It starts with the values of the default, `usual` is its temperature. { wrong }: the typed name can not be used
  const naming = (one, typed, values, usual) => {
    const used = (name) => taken(one).some((id) => short(id) === short(name)) || short(name) === "default"
    const free = (name, i = 1) => (used(i > 1 ? `${name} ${i}` : name) ? free(name, i + 1) : i > 1 ? `${name} ${i}` : name)
    if (!typed?.trim()) return { name: free(fitting(values, usual)) }
    if (!short(typed)) return { wrong: "Please use letters or numbers." }
    return used(typed) ? { wrong: `"${typed.trim()}" already exists.` } : { name: typed.trim() }
  }
  const go = (page, at, from = []) => setPlace({ ...FIRST, page, at, from })

  return {
    now,
    before,
    first,
    turned,
    flip,
    // Is something of the variant different from its original?
    own: () => Boolean(now()) && OF_VARIANT.some((key) => !isDeepStrictEqual(now()[key], first()[key])),
    // Does a change that waits belong to the variant, or only to the model?
    varied: () => Boolean(before()) && OF_VARIANT.some((key) => !isDeepStrictEqual(before()[key], now()[key])),
    // A new variant begins with what the one it comes from is like right now
    copy: (from) => keep({ ...mine(), name: undefined, variants: { ...mine().variants, [NEW]: { ...mine().variants?.[from] } } }),
    // It was saved as a variant of its own, so the one it came from does not wait any more
    drop: (one, variant) => keep(lose(all()[idOf(one)], variant), idOf(one)),
    items,
    line,
    page,
    at: () => line()?.key,
    typed: () => place().typed,
    wrong: () => place().wrong,
    writing: () => place().writing !== undefined,
    begin: () => put({ writing: line().get(now()) ?? "", wrong: "" }),
    end: () => put({ writing: undefined }), // the text stays
    // Is something different with the model and the variant that are chosen? And anywhere?
    changed: () => Boolean(before()) && !isDeepStrictEqual(before(), now()),
    waiting: () => Object.entries(all()).some(([id, draft]) => there(id) && open(draft)),
    // The same without what is seen right now
    others: () => Object.entries(all()).some(([id, draft]) => (row() && id === idOf(row()) ? Object.entries(draft.variants ?? {}).some(([v, values]) => v !== (chosen() ?? "") && (v === NEW || Object.keys(values).length)) : there(id) && open(draft))),
    waits: (one) => open(all()[idOf(one)]),
    all,
    name: () => mine().name ?? "",
    setName: (name) => (keep({ ...mine(), name }), put({ wrong: "" })),
    // What a new variant is called if nobody types a name
    fitting: () => naming(row(), "", now(), before()?.temperature).name,
    // What it is called. Undefined if the typed name can not be used, then the reason is shown
    called: () => {
      const { name, wrong } = naming(row(), mine().name, now(), before()?.temperature)
      if (wrong) go("main", "variant"), put({ wrong })
      return name
    },
    // Ollama is asked once for each model. Without an answer the lines stay as they are.
    learn: async () => {
      const [one, id] = [row(), idOf(row())]
      if (kits()[id]) return
      const kit = await learn(one).catch(() => undefined)
      if (kit) setKits({ ...kits(), [id]: kit })
    },
    // What is chosen was written. Changes of other variants still wait.
    written: () => {
      const left = saved(mine(), chosen())
      keep(chosen() === NEW ? { ...left, variants: without(left.variants) } : left)
      setTurns(turns() + 1)
    },
    // Saves everything that waits, one variant after the other: save(row, id, before, now, name). usual(row): the variant, if only the model itself was changed. only: just this variant.
    // Gives back { good: [row], bad: [{ row, why }] }. What could not be saved still waits, and so does what somebody changes meanwhile.
    saveAll: async (rows, usual, save, only) => {
      const [good, bad] = [[], []]
      for (const one of rows) {
        const id = idOf(one)
        const { variants = {} } = all()[id] ?? {}
        if (!open(all()[id])) continue
        const changed = Object.keys(variants).filter((v) => v === NEW || Object.keys(variants[v]).length)
        try {
          for (const v of only !== undefined ? [only] : changed.length ? changed : [usual(one) ?? ""]) {
            const then = all()[id]
            const before = read(one, v || undefined)
            const now = drafted(before, then, v)
            const { name, wrong } = v === NEW ? naming(one, then.name, now, before.temperature) : {}
            if (wrong) throw new Error(wrong)
            await save(one, v || undefined, before, now, name)
            const left = saved(all()[id], v, then)
            keep(v === NEW ? { ...left, variants: without(left.variants), name: undefined } : left, id)
            setTurns(turns() + 1)
          }
          good.push(one)
        } catch (error) {
          bad.push({ row: one, why: error.message })
        }
      }
      return { good, bad }
    },
    home: () => setPlace(FIRST),
    go,
    step: (by) => {
      if (!take()) return
      const keys = lines().map((l) => l.key)
      put({ ...here(), at: keys[(keys.indexOf(line().key) + by + keys.length) % keys.length], wrong: "", writing: undefined })
    },
    move: (by) => {
      if (!take()) return
      put({ ...here(), at: line().key }) // from now on this one is remembered
      line().key === "variant" ? turn(by) : line().steps && set(moved(line(), now(), by))
    },
    // Another model is next. The line stays, whichever it is.
    // False if a typed number makes no sense, then the reason is shown. `anyway`: the number is forgotten
    leave: (anyway) => {
      if (!take() && !anyway) return false
      put({ typed: "", wrong: "", writing: undefined })
      return true
    },
    write: set, // the text of a line for typing
    type: (text) => put({ typed: (line().tidy?.(text) ?? text).slice(0, 7), wrong: "" }),
    point: (at) => take() && put({ ...here(), at, wrong: "", writing: undefined }),
    take,
    open: () => go(line().opens, undefined, [...(page() === "main" ? [] : place().from), [page(), line().key]]),
    // One step back. False if there is none, then the list is next
    back: () => {
      if (place().typed || place().wrong) return put({ typed: "", wrong: "" }), true
      if (place().writing !== undefined) return set(place().writing), put({ writing: undefined }), true
      const last = page() !== "main" && place().from.at(-1)
      if (last) go(...last, place().from.slice(0, -1))
      return Boolean(last)
    },
  }
}
