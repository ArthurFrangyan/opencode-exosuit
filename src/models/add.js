// Adding a model, on the right side of /models. Esc always goes one page back:
//   what     local or online
//   find     a search field. Before something is typed: the models that were tried with this plugin and are not here yet
//   size     the same model in several sizes. Only for huggingface.co, a name from ollama.com says the size already
//   before   what to know before the download. Nothing is downloaded before enter is pressed here
//   busy     the download that is running, or why it stopped
import { createSignal, onCleanup } from "solid-js"
import { pc } from "../cards/facts.js"
import { guess } from "../cards/fit.js"
import { elsewhere } from "../cards/hardware.js"
import { address } from "../ollama.js"
import { online } from "../online/settings.js"
import { beforeLines, busyLines, enough, findLines, LOCAL, ONLINE, sizeLines, whatLines } from "./add-view.js"
import { ahead, failed, forget, licence, listen, locate, place, running } from "./download.js"
import { full } from "./facts.js"
import { shared } from "./files.js"
import { apart, written } from "./names.js"
import { exact, search, sizes } from "./search.js"
import { nameOf } from "./title.js"

const PAUSE = 350 // milliseconds without a letter, then the search begins

const known = new Map() // sizes that were already asked for
const look = (from) => {
  if (!known.has(from.id)) known.set(from.id, ahead(from).catch((error) => (known.delete(from.id), Promise.reject(error))))
  return known.get(from.id)
}
const is = (weight) => (weight === undefined ? undefined : guess(weight, pc()))
const ORDER = { all: 0, "no card": 0, part: 1, big: 3 }
const best = (a, b) => (ORDER[a.is] ?? 2) - (ORDER[b.is] ?? 2) // what fits comes first, otherwise the order stays

// Many people pack the same model, then the owner is a part of the name.
function clean(found) {
  const all = apart(found.map((m) => written(m.id)))
  return found.map((m, i) => ({ ...m, name: all[i].name, is: is(m.weight) })).toSorted(best)
}

//   here(id)   if this model is already on the PC, undefined if Ollama does not answer
//   connect()  OpenCode's window for services        take(one)   starts the download
//   tell(text)  a message
export function adder({ here, connect, take, tell }) {
  const [now, show] = createSignal({}) // { page, at }: the page and the marked line only change together
  const [text, setText] = createSignal("")
  const [found, setFound] = createSignal({ state: "tried", list: [] })
  const [repo, setRepo] = createSignal()
  const [one, setOne] = createSignal()
  const [busy, setBusy] = createSignal(running())
  const [broken, setBroken] = createSignal(failed())
  onCleanup(
    listen((now) => {
      setBusy(now)
      setBroken(failed())
      if (!now && !failed() && page() === "busy") show({}) // ready or stopped, the list shows the rest
    }),
  )
  let alive = true
  let timer
  let turn = 0
  onCleanup(() => ((alive = false), clearTimeout(timer)))
  const page = () => now().page
  const at = () => now().at
  const memory = () => pc().memory

  // What fits a page is put there only if nothing newer was asked for meanwhile.
  const later = async (work, put) => {
    const mine = ++turn
    const current = () => alive && mine === turn
    try {
      const got = await work()
      if (current()) put(got)
    } catch (error) {
      if (current()) put(undefined, error.message)
    }
  }

  const what = (at = LOCAL) => (turn++, show({ page: "what", at }))
  const tried = () => {
    const list = shared().map((m) => ({ id: full(m.model), page: locate(m.model).page, name: nameOf(full(m.model)), about: m.about })).filter((m) => !here(m.id))
    setFound({ state: "tried", list })
    show({ page: "find", at: list[0]?.id })
    const mine = turn
    for (const m of list) look(locate(m.id)).then(({ weight }) => alive && mine === turn && setFound({ state: "tried", list: found().list.map((o) => (o.id === m.id ? { ...o, is: is(weight) } : o)) }), () => {})
  }
  const type = (words) => {
    if (words === text()) return
    setText(words)
    clearTimeout(timer)
    turn++
    if (!words.trim()) return tried()
    setFound({ ...found(), state: "searching" })
    timer = setTimeout(() => {
      const from = words.includes("/") ? locate(words) : undefined // a link or a whole name. Nothing has to be searched
      void later(
        async () => {
          if (from) return { list: [{ id: from.hf ? `hf.co/${from.repo}` : from.id, tag: from.hf && from.tag !== "latest" ? from.tag : undefined, page: from.page, name: written(from.id).name }] }
          const [name, { list, more }] = await Promise.all([exact(words), search(words)])
          return { list: [...(name && !here(name.id) ? [{ ...name, name: nameOf(name.id), is: is(name.weight) }] : []), ...clean(list)], more }
        },
        ({ list = [], more } = {}, error) => (setFound({ state: error ?? "found", list, more }), show({ page: "find", at: list[0]?.id })),
      )
    }, PAUSE)
  }
  const find = (words = text()) => (show({ page: "find", at: at() }), words && words !== text() ? type(words) : words ? undefined : tried())
  const again = () => show({ page: "find", at: repo()?.id ?? one()?.from })

  const size = (m) => {
    setRepo({ id: m.id, name: m.name, page: m.page })
    show({ page: "size" })
    void later(
      () => sizes(m.id.slice("hf.co/".length)),
      (got, error) => {
        if (error) return setRepo({ ...repo(), error })
        if (!got.list.length) return before(`${m.id}:latest`, { from: m.id }) // its files do not name a packing
        setRepo({ ...repo(), mark: got.mark, list: got.list.map((s) => ({ ...s, is: is(s.bytes) })) })
        show({ page: "size", at: got.mark })
      },
    )
  }
  const before = async (id, more) => {
    const from = locate(id)
    const first = { id: from.id, page: from.page, name: nameOf(from.id), elsewhere: elsewhere(address()), about: shared().find((m) => full(m.model) === from.id)?.about, ...more }
    const add = (what) => alive && one()?.id === from.id && setOne({ ...one(), ...what })
    setOne(first)
    show({ page: "before" })
    void place().then(add, () => {})
    try {
      const { licence: digest, ...size } = await look(from)
      add({ ...size, is: is(size.weight), memory: memory() })
      add({ licence: (await licence(from, digest).catch(() => undefined)) ?? null })
    } catch (error) {
      add({ error: error.message })
    }
  }
  const ready = () => one()?.bytes !== undefined && !one().error && enough(one())

  const enter = () => {
    if (page() === "what") {
      if (at() === ONLINE) return online().models ? connect() : tell("Online models are off. /online switches them on.", "info")
      return here("") === undefined ? tell("Ollama does not answer. Start it first, then try again.", "warning") : find()
    }
    if (page() === "find") {
      const m = found().list.find((m) => m.id === at())
      if (!m || found().state === "searching") return
      setRepo()
      if (m.id.startsWith("hf.co/") && !m.tag) return size(m)
      return before(m.tag ? `${m.id}:${m.tag}` : m.id, { from: m.id })
    }
    if (page() === "size") return repo().list && void before(`${repo().id}:${at()}`, { from: repo().id })
    if (page() === "busy") return broken() && !busy() ? (take(broken().one), show({ page: "busy" })) : undefined
    if (!ready()) return
    if (busy()) return tell(`${busy().name} is still being downloaded. One at a time.`, "info")
    take(one())
    show({ page: "busy" })
  }
  const lines = (space) =>
    page() === "what" ? whatLines({ at: at(), services: online().models }, space)
    : page() === "find" ? findLines({ ...found(), at: at(), memory: memory() }, space)
    : page() === "size" ? sizeLines({ ...repo(), at: at(), memory: memory() }, space)
    : page() === "busy" ? busyLines(busy() ?? { name: broken()?.one.name ?? one()?.name ?? "", percent: 100, failed: broken()?.why }, space)
    : beforeLines(one(), space)
  const keys = () => (page() === "what" ? [LOCAL, ONLINE] : page() === "find" ? found().list.map((m) => m.id) : page() === "size" ? (repo()?.list ?? []).map((s) => s.id) : [])
  const step = (by) => {
    const list = keys()
    if (list.length) show({ ...now(), at: list[(Math.max(0, list.indexOf(at())) + by + list.length) % list.length] })
  }
  // What stands in the row below the list
  const row = () => (busy() ? `${busy().percent} %  ${busy().name}` : broken() ? `Stopped: ${broken().one.name}` : undefined) // how far it is comes first, a long name may be cut there
  return {
    open: () => page() !== undefined,
    page,
    at,
    text,
    type,
    row,
    // Begins on the page that makes sense: a running download, words that were already typed, or the first question
    start: (words) => (row() ? show({ page: "busy" }) : words?.trim() && here("") !== undefined ? find(words) : what()),
    find: () => find(),
    close: () => (turn++, show({})),
    point: (at) => show({ ...now(), at }),
    step,
    enter,
    back: () => (page() === "before" ? (repo() ? show({ page: "size", at: one().id.split(":").at(-1) }) : again()) : page() === "size" ? (turn++, again()) : page() === "find" ? what() : (turn++, show({}))),
    lines,
    // Stops a running download, or forgets one that stopped
    stop: () => (busy() ? busy().stop() : (forget(), show({}))),
    // What enter and delete do on this page. Undefined: nothing
    does: () => ({
      enter: page() === "busy" ? (broken() && !busy() ? "Try again" : undefined) : page() === "before" ? (ready() ? "Download" : undefined) : page() === "find" && !at() ? undefined : page() === "size" && !repo()?.list ? undefined : "Choose",
      delete: page() === "busy" && (busy() || broken()) ? (busy() ? "Stop" : "Forget it") : undefined,
    }),
  }
}
