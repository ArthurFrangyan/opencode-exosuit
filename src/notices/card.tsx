/** @jsxImportSource @opentui/solid */
// A card in the chat, directly above the input line: why something waits, or what is going to happen. It is only drawn. It stands in no history, and no AI sees it.
// What can be chosen is OpenCode's own question, in the place of the input line. While it is open the text of the card may still change.
//   a card   { id, chat, small, line, tells, text: [lines], hints: [{ does, key }], itself, asks, tab }
//     small    nobody has to do anything: only these words stand below the input line, and the card comes with the options
//     line     { name, parts, short }: instead of the card only one line stands above the input line, because something runs. All of them are seen
//     tells    nobody would see such small words come. So a message says it, once for each id, and the words have its color for that time
//     asks     { title, message, answers: [{ value, label, description, run() }] }. run() may give back another question
//     itself   the question opens by itself, once for each id, but never while somebody is writing: a digit would choose something. After that tab opens it
//     take()   may this window do that? Another one can show the same chat
//     tab      { does, run() }: tab does this one thing, there is nothing to choose
import { createMemo, createSignal, For, Show } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { flow } from "../ui/keys.js"
import { tell } from "../ui/message.js"

const KEY = "answer"
const OURS = "exosuit"
const NEW = 8000 // milliseconds
const CALM = 1500 // milliseconds. So long the input line has to be empty, with nothing typed
const LOW = 26 // lines. In a lower window the open question needs the place, with its keys. The first line of the card says the most
const WIDE = 104 // columns. While the AI works, "esc interrupt" stands in the same line and needs its place

// Gives back show(cards): all cards that are there now, the first one of each chat is seen.
export function cards(context) {
  const { data, ui, client } = context
  const theme = context.theme
  const [all, setAll] = createSignal([])
  const [open, setOpen] = createSignal() // { chat, card, form, question }: the question that is open. form comes a moment later
  const seen = new Set() // these cards have opened their question or told about themselves already
  const [fresh, setFresh] = createSignal() // the id of the card that tells about itself right now
  const chat = () => ui.router.current().sessionID
  const of = (id) => all().find((c) => c.chat === id)
  const now = createMemo(() => of(chat()))
  // Also one that another window has opened: OpenCode shows it in both
  const asked = (id) => open()?.chat === id || Boolean(data.session.form.list(id)?.some((f) => f.metadata?.kind === OURS))
  const fails = (error) => tell(context, error.message, "warning")

  async function ask(card, question) {
    const mine = { chat: card.chat, card: card.id, question }
    setOpen(mine)
    try {
      const made = await client.session.form.create({
        sessionID: card.chat,
        title: question.title,
        metadata: { kind: OURS },
        fields: [{ key: KEY, type: "string", description: question.message, required: true, custom: false, options: question.answers.map(({ value, label, description }) => ({ value, label, description })) }],
      })
      mine.form = (made?.data ?? made).id
      if (open() !== mine) return void close(mine) // the card went away meanwhile
      // OpenCode 2.6.7 does not show a question that a plugin opens in a running window, so the window fetches it itself
      data.session.form.invalidate(card.chat)
      await data.session.form.sync(card.chat)
    } catch (error) {
      if (open() === mine) setOpen()
      fails(error)
    }
  }
  const written = () => context.renderer.currentFocusedEditor?.plainText ?? ""
  // false: the card is over, or the person has opened it already
  async function calm(card) {
    let before = written()
    for (let since = Date.now(); Date.now() - since < CALM; ) {
      await new Promise((done) => setTimeout(done, 100))
      if (of(card.chat)?.id !== card.id || asked(card.chat)) return false
      const line = written()
      if (line || line !== before || chat() !== card.chat || context.keymap.mode.current() !== "base") since = Date.now()
      before = line
    }
    return true
  }
  async function itself(card) {
    if (!(await calm(card)) || !(await card.take())) return
    data.session.form.invalidate(card.chat)
    await data.session.form.sync(card.chat)
    if (of(card.chat)?.id === card.id && !asked(card.chat)) await ask(card, card.asks)
  }
  function close(one) {
    if (open() === one) setOpen()
    if (one.form) client.session.form.cancel({ sessionID: one.chat, formID: one.form }).catch(() => {}) // it may have been answered in the same moment
  }

  data.on("form.replied", ({ data: { id, answer } }) => {
    const one = open()
    if (!one || one.form !== id) return
    setOpen()
    const card = of(one.chat)
    try {
      const more = one.question.answers.find((a) => a.value === answer[KEY])?.run?.()
      if (more && card) void ask(card, more)
    } catch (error) {
      fails(error)
    }
  })
  data.on("form.cancelled", ({ data: { id } }) => open()?.form === id && setOpen())

  const tab = () => {
    const card = now()
    if (card?.tab) card.tab.run()
    else if (card?.asks) void ask(card, card.asks)
  }
  // Not "global": while OpenCode's list for / and @ is open, tab belongs to it
  context.keymap.layer(() => ({ enabled: () => Boolean((now()?.tab || now()?.asks) && !asked(chat())), commands: [{ id: "exosuit.options", bind: "tab", title: "Options of the card", group: "Session", run: tab }] }))

  // In OpenCode's own line, beside how full the chat is, and written like the other keys there
  function Small(props) {
    const size = useTerminalDimensions()
    const card = createMemo(() => of(props.sessionID))
    const fits = () => size().width >= WIDE || data.session.status(props.sessionID) !== "running"
    return (
      <Show when={card()?.small && !asked(props.sessionID) && fits()}>
        <text wrapMode="none" flexShrink={0} fg={theme.text.base} onMouseUp={() => card().asks && tab()}>
          {card().asks ? "tab " : ""}
          <span style={{ fg: fresh() === card().id ? theme.text.feedback.info.base : theme.text.muted }}>{card().small}</span>
        </text>
      </Show>
    )
  }
  function Lines(props) {
    const [wide, setWide] = createSignal(0) // of the line itself: the chat can stand beside something else
    // As many parts as there is room for
    function parts(card, room) {
      const { parts, short = parts[0] } = card.line
      for (let n = parts.length; n > 1; n--) if (parts.slice(0, n).join(" · ").length <= room) return parts.slice(0, n).join(" · ")
      return short
    }
    const lines = createMemo(() => all().filter((c) => c.chat === props.sessionID && c.line))
    const tabs = (card) => card.asks && of(props.sessionID) === card && !asked(props.sessionID)
    return (
      <Show when={lines().length}>
        <box marginBottom={1} marginLeft={3} marginRight={2} onSizeChange={function () { setWide(this.width) }}>
          <For each={lines()}>
            {(card) => (
              <box height={1} flexDirection="row" gap={2} onMouseUp={() => tabs(card) && tab()}>
                <text wrapMode="none" flexShrink={0} fg={theme.text.base}>{card.line.name}</text>
                <text wrapMode="none" truncate fg={fresh() === card.id ? theme.text.feedback.info.base : theme.text.muted}>{parts(card, wide() - card.line.name.length - 2 - (tabs(card) ? 13 : 0))}</text>
                <Show when={tabs(card)}>
                  <text wrapMode="none" flexShrink={0} fg={theme.text.base}>tab <span style={{ fg: theme.text.muted }}>options</span></text>
                </Show>
              </box>
            )}
          </For>
        </box>
      </Show>
    )
  }
  function Card(props) {
    const size = useTerminalDimensions()
    const card = createMemo(() => of(props.sessionID))
    const low = () => size().height < LOW && asked(props.sessionID)
    const keys = () => [...(card().tab ? [{ does: card().tab.does, key: "tab", id: "tab" }] : card().asks ? [{ does: "Options", key: "tab", id: "tab" }] : []), ...card().hints]
    return (
      <Show when={card() && !card().line && (!card().small || (card().asks && asked(props.sessionID)))}>
        <box marginBottom={low() ? 0 : 1} paddingLeft={2} paddingRight={2} paddingTop={low() ? 0 : 1} paddingBottom={low() ? 0 : 1} backgroundColor={theme.background.raised.base}>
          <For each={low() ? card().text.slice(0, 1) : card().text}>{(line, i) => <text wrapMode="word" fg={i() ? theme.text.muted : theme.text.base}>{line}</text>}</For>
          <Show when={!asked(props.sessionID) && keys().length}>
            <box marginTop={1}>
              <For each={flow(keys(), size().width - 8)}>
                {(line) => (
                  <box height={1} flexDirection="row">
                    <For each={line}>{(p) => <text wrapMode="none" height={1} flexShrink={0} fg={p.quiet ? theme.text.muted : theme.text.base} onMouseUp={() => p.id && tab()}>{p.text}</text>}</For>
                  </box>
                )}
              </For>
            </box>
          </Show>
        </box>
      </Show>
    )
  }
  ui.slot({ append: "session.composer.top", render: (props) => <Lines sessionID={props.sessionID} /> })
  ui.slot({ append: "session.composer.top", render: (props) => <Card sessionID={props.sessionID} /> })
  ui.slot({ append: "prompt.footer.status", render: (props) => <Small sessionID={props.sessionID} /> })

  return function show(cards) {
    if (JSON.stringify(cards) !== JSON.stringify(all())) setAll(cards)
    const one = open()
    if (one && of(one.chat)?.id !== one.card) close(one) // what was asked is over
    const card = now()
    if (open() || !card || seen.has(card.id)) return
    if (card.itself) {
      seen.add(card.id)
      itself(card).catch(fails)
    }
    // Not over a window or a list: tab does something else there, and OpenCode draws the message behind it
    if (card.tells && context.keymap.mode.current() === "base") {
      seen.add(card.id)
      tell(context, card.tells, "info", NEW)
      setFresh(card.id)
      setTimeout(() => fresh() === card.id && setFresh(), NEW)
    }
  }
}
