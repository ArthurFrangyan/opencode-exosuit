/** @jsxImportSource @opentui/solid */
// The window of /models. Everything about a model is in one place, and every key has one job:
//   tab, shift+tab    which model. The list on the left begins with the last used ones, so tab and enter is the model from before, like alt+tab
//   up, down          which option of it. They stand on the right: what it can use, the lines that can be changed, and a few words about the one in use (right.js, pages.js).
//                     The bright line is always the one that they move
//   left, right       change this option. The switch ‹ › stands around its value
//   ctrl+t            the next variant from every option, the same as in the chat
//   ctrl+r            shows the original of this option, and again what somebody made of it
//   ctrl+s            saves what is seen. The window stays, and so does the model in use. What is changed waits until then (draft.js)
//   ctrl+n            saves the variant the way it is seen as one of its own. The one it comes from is the original again. The window stays too
//   enter             uses this model in the chat and closes the window. It never saves a change: it says that there is one, and only a second enter goes on without it
//                     On "Speed" it measures, and until that is done it does nothing else. Then esc stops the measuring
//   ctrl+l            saves what waits for all models, marked with ●
// The option stays when another model is chosen, like the column of a cursor, whichever option it is, also behind "More ...". On the first page letters always search.
// Only what enter opens for typing (the note) and the name of a new variant take them.
// The row with the + adds a model, on the right side (add.js).
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack } from "solid-js"
import { labelOf, saying } from "../setup/variant-row.js"
import { keysOf, NEW } from "../setup/variant-view.js"
import { Frame, themeOf, useRoom } from "../ui/frame.tsx"
import { written } from "../ui/message.js"
import { adder } from "./add.js"
import { plan, TALL, torn, warnings, wrap } from "./details.js"
import { drafter, idOf } from "./draft.js"
import { cut, find, keysAt, lined, same, spread, top } from "./list.js"
import { below as footOf, EXPLAIN, foot, meaning, right } from "./right.js"
import { Side } from "./side.tsx"

const HELD = 500 // milliseconds. A key that is held down comes again faster than this
const REST = 200 // milliseconds. Somebody who stays this long on a model wants to know more about it
const HINTS = ["Search: a name, pictures, code, stories, permissive ...", "Search: a name, pictures, stories ...", "Search"]
const FRAME = 7 // lines around the list: edges, title, search, message, the empty ones
const SMALL = 80 // cells. With fewer a message may need two lines
const FIELD = 3 // lines of a page with a field above the rest: title, field, and an empty one
const NONE = "No model yet"
const READING = "Reading the models …"
const CYCLE = "variant.cycle"
const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "."]

//   rows()          the list, see list.js              current   the model in use, or the one to start with
//   reading()       not everything is known about them yet, so no row is shown. What is typed counts already, and enter waits
//   variants(row)   what can be chosen for the model: { list, mark, used, last, own }, undefined if there is nothing to choose
//   mend(row)       makes its small entry in Ollama again, see torn() in details.js
//   changes(row)    if its values can be changed       read, origin, pages, learn   see draft.js
//   line            the option to begin with, for /variants and /context       leave()   where esc leads to, if another window opened this one
//   uses(row, functions)   what it can use in the chat, see abilities.js
//   save, take      write the values, and use the model with this variant        written(left)   after saving everything, see tui.js
//   speed, measuring, halt   measures the model that is pointed at, says if that is going on, and stops it
//   add             what adding a model needs from outside, see add.js
//   query, picks, drafts   how it was left before a question was asked, or by enter without saving. picks: the variant that was chosen for each model        rest(left)   how it is left now
export function Models(props) {
  const theme = themeOf(props.context)
  const size = useTerminalDimensions()
  const width = useRoom("xlarge")
  const [query, setQuery] = createSignal(props.query ?? "")
  const [value, setValue] = createSignal(props.at ?? props.current)
  const [below, setBelow] = createSignal(false) // the row with the + is pointed at
  const [numbers, setNumbers] = createSignal(Boolean(props.line)) // digits belong to the option, not to the search. From the moment somebody goes to it until the next letter
  const [picks, setPicks] = createSignal(props.picks ?? {})
  const [sources, setSources] = createSignal(props.sources ?? {}) // the variant that a new one comes from, for each model
  const [changed, setChanged] = createSignal(0)
  const add = adder(props.add)
  const { tell } = props.add
  const fields = {}
  let first = 0
  let erased = 0 // when backspace was used the last time
  let saving = false
  let next = false // enter was pressed while something was being saved
  let warned // what enter has spoken about: a change that is not saved
  let kept = false // something was saved, and the window is still open
  let here = true
  let hurried = false // enter was pressed before the list was there
  let done = false // the person closed it. Otherwise a question took its place
  let dropped = false // esc: what is not saved is gone
  onCleanup(() => ((here = false), props.halt(), props.rest(dropped ? {} : left())))

  const listed = createMemo(() => new Set(props.rows().map(idOf)))
  const shown = createMemo(() => (props.reading() ? [] : find(props.rows(), query())))
  const plus = () => !props.reading() && (below() || !shown().length)
  const at = () => Math.max(0, shown().findIndex((o) => same(o.value)(value())))
  const now = () => (plus() ? undefined : shown()[at()])
  const label = (id) => props.context.keymap.shortcuts(id)[0] ?? ""

  // The variants, and the one that is chosen for the model: what was chosen here, otherwise the one to begin with
  const choiceOf = (row) => (changed(), row && props.variants(row))
  // Its values are shown, but nobody has written them yet: OpenCode would ask it without any.
  const unset = () => Boolean(now()) && !choice() && now().model.ollama && props.changes(now())
  const chosenOf = (row, all) => {
    if (!all) return
    const mine = picks()[idOf(row)]
    return keysOf(all).includes(mine) ? mine : all.last
  }
  const choice = createMemo(() => choiceOf(now()))
  const chosen = createMemo(() => chosenOf(now(), choice()))
  const sourceOf = (row, all = choiceOf(row)) => (all.list.some((v) => v.id === sources()[idOf(row)]) ? sources()[idOf(row)] : all.mark)
  const many = () => Boolean(choice()) && (choice().list.length > 1 || chosen() === NEW)
  const choose = (variant) => setPicks({ ...picks(), [idOf(now())]: variant })
  // A new one is only there after ctrl+n. Left, right and esc lead back to the one it comes from
  const forget = () => (choose(sourceOf(now())), change.drop(now(), NEW))
  const turn = (by) => {
    const list = choice().list.map((v) => v.id)
    if (chosen() === NEW) return forget()
    choose(list[(list.indexOf(chosen()) + by + list.length) % list.length])
  }
  const makes = () => !add.open() && Boolean(choice()?.own) && chosen() !== NEW && change.own() // the same once more would be no new one
  const fresh = () => {
    if (!change.take()) return
    const from = chosen()
    change.end()
    change.copy(from)
    setSources({ ...sources(), [idOf(now())]: from })
    choose(NEW)
    change.go("main", "variant")
  }
  // OpenCode's own key for the variants does the same here as in the chat: the next one that exists
  const cycles = () => choice()?.list.length > 1 && chosen() !== NEW
  const cycle = () => {
    const ids = choice().list.map((v) => v.id)
    if (change.take()) choose(ids[(ids.indexOf(chosen()) + 1) % ids.length])
  }
  const variant = () => {
    if (!choice()) return { key: "variant", name: "Variant", fixed: unset() ? "not set up yet" : "only one" }
    const fresh = chosen() === NEW
    const { list } = choice()
    return { key: "variant", name: "Variant", around: many(), field: fresh ? "name" : undefined, get: () => undefined, show: () => (fresh && change.name()) || labelOf(chosen()), count: fresh ? "" : `${list.findIndex((v) => v.id === chosen()) + 1}/${list.length}`, widest: Math.max(...list.map((v) => labelOf(v.id).length)), hot: cycles() ? label(CYCLE) : undefined }
  }
  const change = drafter({
    row: now,
    chosen,
    taken: (row) => choiceOf(row)?.list.map((v) => v.id) ?? [],
    turn,
    there: (id) => listed().has(id),
    learn: props.learn,
    deeper: props.changes,
    start: props.drafts,
    read: (row, id) => (changed(), props.read(row, id === NEW ? sourceOf(row) : id)),
    origin: (row, id) => (changed(), row.model.gone ? {} : props.origin(row, id === NEW ? sourceOf(row) : id)),
    pages: (row, id, kit) => {
      const own = props.pages(row, id, { kit, fresh: id === NEW })
      return (page, values, width) => (page !== "main" ? own(page, values, width) : row.model.gone ? [] : [variant(), ...own(page, values, width)])
    },
  })
  if (props.line) change.go("main", props.line)

  const deep = () => !add.open() && change.page() !== "main" // behind "More ..."
  const busy = () => add.open() || deep() // the right side is a page of its own
  const line = () => change.line() // the option in use. There is none for the row with the + and for a model that is gone
  const state = () => {
    if (add.open()) return { adding: true, moves: add.at() !== undefined, ...add.does() }
    const all = change.others()
    const save = !plus() && chosen() !== NEW && (change.changed() || Boolean(change.typed())) // a new one is made with enter, behind its name
    const moves = { change: line()?.key === "variant" ? many() : Boolean(line()?.steps), option: Boolean(line()), favorite: Boolean(list()) && !plus(), turned: change.turned(), fresh: makes() }
    if (props.reading()) return {}
    if (props.measuring()) return { ...moves, enter: change.typed() ? "Set" : undefined, esc: stops() ? "Stop" : undefined }
    if (plus()) return { enter: "Add", all }
    const enter = change.typed() ? "Set" : change.writing() ? "Done" : line()?.opens ? "Open" : (line()?.does ?? (chosen() === NEW ? "Create" : broken() ? "Repair" : "Use"))
    return { ...moves, enter, save, all }
  }
  const stops = () => props.measuring() && !change.typed() // esc
  const hints = (state) => keysAt({ width: width(), star: label("model.dialog.favorite"), ...state })
  const messages = () => (width() < SMALL ? 2 : 1)
  const room = () => Math.max(4, size().height - FRAME - messages() + 1 - hints({}).length) // the keys always take the same number of lines
  // Always the same, for every model and every search. Otherwise the list would jump.
  const names = () => (props.rows().length ? props.rows().map((o) => o.name) : [NONE])
  const planned = (height) => plan({ width: width(), height, names: names(), places: props.rows().map((o) => o.place), froms: props.rows().map((o) => o.from) })
  const height = createMemo(() => Math.min(room(), Math.max(spread(lined(props.rows(), true), planned(0).list.name).length + 2, TALL)))
  const parts = createMemo(() => planned(height()))
  const lines = createMemo(() => spread(lined(shown(), !query().trim()), parts().list.name))
  // In a small window the option in use, the next ones and its words stand below the list
  const under = () => (parts().alone && !busy() ? footOf(height()) : 0)
  const list = () => (parts().alone && busy() ? undefined : { ...parts().list, height: height() - under() })
  const other = () => (parts().alone && !busy() ? undefined : parts().right)
  const gap = () => (list().height > 8 ? 1 : 0) // an empty line above the +, if there is room
  const seen = createMemo(() => {
    if (!list()) return []
    const many = list().height - 1 - gap()
    const spots = lines().flatMap((l, i) => (l.row && l.row === shown()[at()] ? [i] : []))
    first = top(top(first, spots.at(-1) ?? 0, many, lines().length), spots[0] ?? 0, many, lines().length)
    return lines().slice(first, first + many)
  })
  // What the option in use means
  const values = () => ({ at: change.at(), first: change.first(), now: change.now(), typed: change.typed(), writing: change.writing() })
  const said = () => {
    if (!now()) return props.reading() ? "" : "Find a local model, or connect a service."
    if (line() && (line().key !== "variant" || change.wrong())) return meaning(line(), change.now(), { id: chosen() === NEW ? undefined : chosen(), typed: change.typed(), wrong: change.wrong(), first: change.first() })
    if (typing() === "name") return `Type a name, then ↓ to its values. Without a name it is called "${change.fitting()}".`
    return [...warnings(now()), now().model.gone ? "" : unset() ? "Not set up yet. Enter sets it up with these values." : change.own() ? `${change.changed() ? `Not saved yet. ctrl+s saves it in "${labelOf(chosen())}"` : "You changed it. ctrl+r shows the original"}, ctrl+n saves it as a variant of its own.` : saying(choice(), chosen(), now().model.by)].filter(Boolean).join(" ")
  }
  // One more sentence, only if all of it fits.
  const also = () => {
    if (change.wrong() || change.typed()) return ""
    if (line()?.key === "variant") return cycles() && label(CYCLE) && !change.own() ? `In the chat, ${label(CYCLE)} does the same.` : "" // nothing in the chat shows it
    return line()?.read ? "You can also type a number." : ""
  }
  // What is being typed: the note, after enter on its line, or the name of a new variant.
  const typing = () => (add.open() ? undefined : (line()?.field ?? (change.writing() ? line()?.writes : undefined)))
  const finding = () => add.page() === "find"
  const drawn = createMemo(() => {
    const space = other()
    if (!space) return under() ? foot({ items: change.items(list().width), say: said(), also: also(), ...values() }, { width: list().width, height: height() }) : []
    if (add.open()) return add.lines({ width: space.width, height: space.height - (finding() ? FIELD : 0) })
    if (props.reading()) return []
    if (!now()) return [{ text: "Add a model", tone: "strong" }, { text: "", tone: "quiet" }, { text: cut("Find a local one, or connect a service.", space.width), tone: "text" }]
    return right({ row: now(), page: change.page(), items: change.items(space.width), uses: now().model.gone ? undefined : props.uses(now(), change.now().functions), say: said(), also: also(), from: list()?.from, alone: parts().alone, ...values() }, space)
  })
  const spot = () => (typing() ? drawn().findIndex((l) => l.field) : -1)

  const go = (to) => (setBelow(false), shown().length && setValue(shown()[to].value))
  const step = (by) => {
    if (add.open() || !change.leave()) return
    const models = shown().length
    const all = models + (deep() ? 0 : 1) // the row with the + comes after them. It has no pages, so behind "More ..." it is left out
    const to = ((plus() ? models : at()) + by + all) % all
    return to === models ? setBelow(true) : go(to)
  }
  const jump = (to) => !add.open() && change.leave() && go(Math.max(0, Math.min(shown().length - 1, to)))
  const page = (by) => jump(at() + by * (list()?.height ?? 5))
  const left = () => ({ query: query(), picks: picks(), sources: sources(), drafts: change.all() }) // how it looks now, so it can come back the same way
  const more = () => props.measuring() || (deep() ? change.home() : change.leave(true), add.start(query()))
  const explain = () => now() && props.explain(now())
  const option = (by) => {
    if (add.open()) return add.step(by)
    if (!line()) return
    setNumbers(true)
    void change.learn()
    change.step(by)
  }
  const turned = (by) => (setNumbers(true), change.move(by))
  const broken = () => Boolean(now()) && torn(now().model)
  const mended = async () => {
    saving = true
    try {
      await props.mend(now())
      return true
    } catch (error) {
      tell(error.message, "warning")
    } finally {
      saving = false
    }
  }
  // Uses the model the way it was saved, and closes the window. A change is not saved by it, and not lost by accident either
  const take = async () => {
    if (props.measuring()) return
    if (saving) return void (next = true)
    if (chosen() === NEW) return save()
    const seen = change.changed() && JSON.stringify([idOf(now()), chosen(), change.now()])
    if (seen && warned !== seen) return (warned = seen), tell("Not saved yet. ctrl+s saves your change, enter again uses the model without it.", "info")
    if (broken() && !(await mended())) return
    const row = now()
    const rest = seen ? "Your change is not saved, it waits in /models." : change.waiting() ? "Your other changes are not saved, they wait in /models." : ""
    if (!unset()) return (done = true), props.take(row, chosen(), rest)
    saving = true
    try {
      const id = await props.save(row, chosen(), change.before(), change.before())
      done = true
      props.take(row, id, `Set up and in use. ${rest}`.trim())
    } catch (error) {
      tell(error.message, "warning")
      void props.written()
    } finally {
      saving = false
    }
  }
  // Saves what waits, for all models or only for this variant. The window stays. What could not be saved keeps its mark.
  const keep = async (rows, said, only) => {
    change.end()
    saving = true
    const usual = (row) => {
      const all = choiceOf(row)
      const id = chosenOf(row, all)
      return id === NEW ? sourceOf(row) : id
    }
    let made
    const { good, bad } = await change.saveAll(rows, usual, async (row, id, before, now, name) => {
      made = await props.save(row, id === NEW ? sourceOf(row) : id, before, now, name)
      if (id === NEW) change.drop(row, sourceOf(row))
      setChanged(changed() + 1)
      if (id === NEW) setPicks({ ...picks(), [idOf(row)]: made })
    }, only)
    saving = false
    kept ||= good.length > 0
    if (!here && !done) await props.written({ ...left(), at: value() })
    else void props.written()
    const [first, ...more] = bad
    const text = [
      good.length ? said(good, made) : "",
      first ? `${only === undefined ? `${first.row.name}${more.length ? ` and ${more.length} more` : ""} not saved: ` : ""}${first.why}` : "",
    ].filter(Boolean).join(" ")
    if (text) tell(text, first ? "warning" : "success")
    const go = next && !first && here && !done
    next = false
    if (go) void take()
  }
  const save = async () => {
    if (saving || props.measuring() || !now() || !change.take()) return
    const fresh = chosen() === NEW
    if (fresh ? !change.called() : !change.changed()) return
    const own = change.varied() && choice()
    await keep([now()], (_, id) => (fresh ? `Saved as "${labelOf(id)}".` : own ? `Saved in "${labelOf(id)}".` : "Saved."), chosen() ?? "")
  }
  const saveAll = async () => {
    if (saving || props.measuring() || !change.take()) return
    await keep(props.rows(), (good) => (good.length > 1 ? `${good.length} models saved.` : `${good[0].name} saved.`))
  }
  const enter = () => {
    if (add.open()) return add.enter()
    if (props.reading()) return void (hurried = true)
    if (plus()) return more()
    if (change.typed()) return void change.take()
    if (props.measuring()) return
    if (change.writing()) return change.end()
    if (line()?.writes) return change.begin()
    if (line()?.opens) return change.open()
    if (line()?.does) return props[line().key](now(), chosen(), left(), change.now())
    void take()
  }
  const press = (o) => {
    if (add.open()) return
    if (o !== now()) return change.leave(true), go(shown().indexOf(o)) // the first click only points at it
    if (deep()) return change.home()
    void take()
  }
  // One step after the other, the window itself at the end.
  const close = () => {
    done = dropped = true
    if (change.waiting() && !saving) tell(kept ? "Your last changes were dropped." : "Your changes were dropped, nothing was saved.", "info")
    props.leave ? props.leave() : props.context.ui.dialog.clear()
  }
  const back = () => void (stops() ? props.halt() : add.open() ? add.back() : change.back() || (now() && chosen() === NEW ? forget() : close()))
  // Backspace goes back too when there is nothing to erase. Held down to clear a field, it must not go back at the end.
  const erase = () => {
    const held = Date.now() - erased < HELD
    erased = Date.now()
    if (change.typed()) return change.type(change.typed().slice(0, -1))
    if (!held) back()
  }
  const nothingToErase = () => (finding() ? !add.text() : busy() || change.typed() ? true : typing() ? false : !query()) // clearing the note must not close the window
  const counting = () => !add.open() && Boolean(line()?.read) && (deep() || numbers())
  // The mouse only points while nothing is being typed, otherwise a small push would send the text somewhere else
  const steady = () => busy() || Boolean(typing()) || Boolean(change.typed())

  // Letters belong to the field that is in use: the note, the name of a new variant, otherwise the search. (The fields are only there a moment later.)
  createEffect(() => {
    const use = finding() ? "finder" : (typing() ?? (busy() ? undefined : "input"))
    setTimeout(() => {
      for (const [name, field] of Object.entries(fields)) if (field && !field.isDestroyed) name === use ? field.focus() : field.blur()
    }, 1)
  })
  // The list is there now. Which program runs the model in use is only known from here on
  createEffect((before) => {
    const now = props.reading()
    if (before && !now)
      untrack(() => {
        query() ? go(0) : setValue(props.at ?? props.current)
        if (hurried) enter()
      })
    return now
  }, props.reading())
  // What Ollama knows about the model arrives while somebody looks at it, so nothing changes later on the right side.
  createEffect(() => {
    const row = now()
    if (!row || !props.changes(row)) return
    const timer = setTimeout(() => void change.learn(), REST)
    onCleanup(() => clearTimeout(timer))
  })
  const key = (id, title, run) => ({ id, title, group: "Dialog", run }) // OpenCode's own names, so keys that were changed count here too
  props.context.keymap.layer(() => ({
    mode: "global",
    priority: 100,
    commands: [
      key("dialog.select.prev", "Previous option", () => option(-1)),
      key("dialog.select.next", "Next option", () => option(1)),
      key("dialog.select.page_up", "Page up", () => (add.open() ? add.step(-5) : page(-1))),
      key("dialog.select.page_down", "Page down", () => (add.open() ? add.step(5) : page(1))),
      ...(busy() || typing() ? [] : [key("dialog.select.home", "First item", () => jump(0)), key("dialog.select.end", "Last item", () => jump(shown().length - 1))]),
      key("dialog.select.submit", "Use this model", enter),
      key("model.dialog.provider", "Add a model", () => void (add.open() || !list() || more())), // where the row with the + can not be seen, its key does nothing
      key("model.dialog.favorite", "Favorite", () => void (state().favorite && props.favorite(now().value))),
      { bind: "tab", title: "Next model", run: () => step(1) },
      { bind: "shift+tab", title: "Previous model", run: () => step(-1) },
      ...(drawn().some((l) => l.act) ? [{ bind: EXPLAIN, title: "Copy a question about this model", run: explain }] : []), // only where its line can be seen
      ...(cycles() && drawn().some((l) => l.key === "variant") ? [key(CYCLE, "Next variant", cycle)] : []), // the same
      ...(state().turned ? [{ bind: "ctrl+r", title: "Original", run: () => change.flip() }] : []),
      ...(state().fresh ? [{ bind: "ctrl+n", title: "Save as a new variant", run: fresh }] : []),
      ...(state().save ? [{ bind: "ctrl+s", title: "Save", run: () => void save() }] : []),
      ...(state().all ? [{ bind: "ctrl+l", title: "Save all", run: () => void saveAll() }] : []),
      ...(state().change ? [{ bind: "left", title: "Change", run: () => turned(-1) }, { bind: "right", title: "Change", run: () => turned(1) }] : []),
      ...(counting() ? DIGITS.map((d) => ({ bind: d, run: () => change.type(change.typed() + d) })) : []),
      ...(add.open() && add.does().delete ? [{ bind: "delete", title: add.does().delete, run: () => add.stop() }] : []),
      { bind: "escape", title: "Back", run: back },
      ...(nothingToErase() ? [{ bind: "backspace", title: "Back", run: erase }] : []),
    ],
  }))

  const Row = (p) => {
    const active = () => !add.open() && now() === p.of
    const bright = () => active() && !line() // a model without options. Otherwise the option is bright, and the model only has the mark
    const color = () => (bright() ? theme.text.action.primary.focused : theme.text.base)
    const name = () => p.text.padEnd(list().name)
    const behind = () => (p.part ? "" : `${p.of.star ? "* " : "  "}${p.of.place.padEnd(list().side)}${list().from ? `  ${p.of.from}` : ""}`).padEnd(list().width - 4 - list().name)
    return (
      <text wrapMode="none" height={1} fg={color()} bg={bright() ? theme.background.action.primary.focused : undefined} onMouseMove={() => !steady() && !active() && change.leave() && (setBelow(false), setValue(p.of.value))} onMouseUp={() => press(p.of)}>
        <span style={{ fg: theme.text.formfield.focused }}>{active() ? "┃" : " "}</span>
        <span style={{ fg: theme.text.formfield.selected }}>{!p.part && same(p.of.value)(props.current) ? "▪ " : "  "}</span>
        {active() ? <b>{name()}</b> : name()}
        <span style={{ fg: bright() ? color() : theme.text.formfield.focused }}>{!p.part && change.waits(p.of) ? "●" : " "}</span>
        <span style={{ fg: bright() ? color() : theme.text.muted }}>{behind()}</span>
      </text>
    )
  }
  // Stands below the list and never scrolls away. While something is downloaded it says how far it is.
  const Plus = () => {
    const on = () => plus() && !add.open()
    const color = () => (on() ? theme.text.action.primary.focused : theme.text.base)
    const hint = () => (add.open() || add.row() || props.measuring() || list().width < 30 ? "" : label("model.dialog.provider"))
    const wide = () => list().width - 1
    const text = () => {
      const words = `Find "${query().trim()}"`
      const long = `${words} to download`
      return add.row() ?? (!query().trim() ? "Add a model" : long.length <= wide() - 3 - hint().length ? long : words)
    }
    return (
      <text wrapMode="none" height={1} fg={color()} bg={on() ? theme.background.action.primary.focused : undefined} onMouseMove={() => !steady() && !plus() && change.leave() && setBelow(true)} onMouseUp={more}>
        <span style={{ fg: theme.text.formfield.focused }}>{plus() || add.open() ? "┃" : " "}</span>
        {`+ ${cut(text(), wide() - 3 - hint().length)}`.padEnd(wide() - hint().length)}
        <span style={{ fg: on() ? color() : theme.text.muted }}>{hint()}</span>
      </text>
    )
  }
  const Field = (p) => (
    <input
      ref={p.ref}
      value={p.value}
      onInput={(text) => {
        if (text.length < p.before().length) erased = Date.now()
        p.change(text)
      }}
      placeholder={p.hint}
      placeholderColor={theme.text.muted}
      focusedBackgroundColor={theme.background.formfield.focused}
      focusedTextColor={theme.text.formfield.base}
      cursorColor={theme.text.base}
    />
  )
  const Lines = (p) => (
    <Side theme={theme} width={(other() ?? list()).width} lines={p.of} active={add.open() ? add.at() : change.at()}
      point={(key) => (add.open() ? add.point(key) : deep() && change.point(key))}
      pick={(key) => {
        if (add.open()) return add.point(key), add.enter()
        setNumbers(true)
        void change.learn()
        change.point(key)
        if (line().opens || line().does) enter()
      }}
      turn={(key, by) => (change.point(key), turned(by))}
      act={() => void explain()}
    />
  )
  // The lines of the options. One of them can be a field for typing
  const Options = () => (
    <>
      <Lines of={spot() < 0 ? drawn() : drawn().slice(0, spot())} />
      <Show when={spot() >= 0}>
        <box height={1} flexDirection="row">
          <text wrapMode="none" height={1} flexShrink={0} fg={theme.text.base}>
            <span style={{ fg: theme.text.formfield.focused }}>{drawn()[spot()]?.start.slice(0, 1)}</span>
            {drawn()[spot()]?.start.slice(1)}
          </text>
          <box flexGrow={1}>
            <Show when={typing() === "name"} fallback={<Field ref={(r) => (fields.note = r)} value={untrack(() => change.now().note)} before={() => change.now().note} change={(text) => text !== change.now().note && change.write(text)} hint="write a note" />}>
              <Field ref={(r) => (fields.name = r)} value={untrack(change.name)} before={change.name} change={change.setName} hint="type a name" />
            </Show>
          </box>
        </box>
        <Lines of={drawn().slice(spot() + 1)} />
      </Show>
    </>
  )
  const search = (text) => {
    if (text === query()) return
    change.leave(true)
    setNumbers(false)
    setQuery(text)
    go(0)
  }
  return (
    <Frame context={props.context} title={cut(props.title, width() - 4)} back={back} keys={hints(state())} press={(id) => void (id === "all" ? saveAll() : save())} messages={messages()} tight={wrap(written(), width()).length > messages()}>
      <Field ref={(r) => (fields.input = r)} value={props.query ?? ""} before={query} change={search} hint={(list() && HINTS.find((text) => text.length < width())) || ""} />
      <box flexDirection="row" marginTop={1} height={height()} onMouseScroll={(e) => e.scroll && jump(at() + (e.scroll.direction === "up" ? -1 : 1))}>
        <Show when={list()}>
          <box width={list().width} height={height()} flexShrink={0}>
            <box height={list().height - 1 - gap()}>
              <Show when={shown().length} fallback={<text wrapMode="none" fg={theme.text.muted}>{`   ${props.reading() ? READING : props.rows().length ? "Nothing found here" : NONE}`}</text>}>
                <For each={seen()}>{(l) => (l.row ? <Row of={l.row} text={l.text} part={l.part} /> : <text height={1} fg={theme.text.muted}>{l.title ? <b>{` ${cut(l.title, list().width - 1)}`}</b> : " "}</text>)}</For>
              </Show>
            </box>
            <Show when={gap()}>
              <text height={1}> </text>
            </Show>
            <Plus />
            <Show when={under()}>
              <Options />
            </Show>
          </box>
        </Show>
        <Show when={other()}>
          <Show when={list()}>
            <text flexShrink={0} wrapMode="none" fg={theme.border?.base ?? theme.text.muted}>
              {Array.from({ length: height() }, () => " │ ").join("\n")}
            </text>
          </Show>
          <box width={other().width} flexShrink={0}>
            <Show when={finding()}>
              <text height={1} fg={theme.text.base}>
                <b>Add a local model</b>
              </text>
              <Field ref={(r) => (fields.finder = r)} value={add.text()} before={add.text} change={add.type} hint={cut("Type a name, for example qwen 4b", other().width - 1)} />
              <text height={1}> </text>
            </Show>
            <Options />
          </box>
        </Show>
      </box>
    </Frame>
  )
}
