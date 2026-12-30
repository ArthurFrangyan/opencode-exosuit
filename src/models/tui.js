// The list of models, under the name of OpenCode's own command, so /models and its key open this one. OpenCode's own list only knows names.
// Favorites and the last used models stay OpenCode's. Without any model in Ollama, its own list opens.
import { createComponent, createSignal, getOwner } from "solid-js"
import { modesOf, skillsOf } from "../cards/opencode.js"
import { facts as factsOf, pc } from "../cards/facts.js"
import { inModes } from "../cards/functions.js"
import { allowSkills } from "../cards/functions.tsx"
import { suggest } from "../cards/suggest.js"
import { config } from "../config.js"
import { measure } from "../measure.js"
import { settings as guards } from "../guards/settings.js"
import { models as ownModels } from "../setup/settings.js"
import { address, tags } from "../ollama.js"
import { choicesOf } from "../setup/variant-view.js"
import { LOCAL } from "../setup/place.js"
import { first, named, meant } from "../setup/variants.js"
import { helpers, useVariant, variantActions } from "../setup/variants-window.tsx"
import { copy } from "../ui/clipboard.js"
import { tell } from "../ui/message.js"
import { uses } from "./abilities.js"
import { chooser } from "./chooser.js"
import { download, prepare } from "./download.js"
import { along, deleted, idOf, unsaved } from "./draft.js"
import { gather, question } from "./explain.js"
import { full, look } from "./facts.js"
import { card, noteOf, originOf } from "./files.js"
import { llamaLines } from "./checkpoints.js"
import { LLAMA, look as lookLlama, memory as memoryLlama, read as readLlama } from "./llama.js"
import { rows, same } from "./list.js"
import { setSize } from "../context-size/settings.js"
import { originalOf } from "./originals.js"
import { ALWAYS, pages, sketch } from "./pages.js"
import { lastVariant, remembered } from "./remembered.js"
import { DEFAULT, real, save as saveModel } from "./save.js"
import { homeOf, pairsOf, run as runOn, running, runsLine, twinOf } from "./runs.js"
import { speeds } from "./speed.js"
import { titles } from "./title.js"
import { RUNNERS } from "./where.js"
import { keepNote, MORE, read as valuesOf } from "./values.js"
import { Models } from "./window.tsx"

const PATIENCE = 500 // milliseconds. After that a message says what is waited for
const READING = 2000 // milliseconds. After that the list is shown, although not everything is known about the models

// Opens the window from anywhere: /variants, /context, /exosuit.   line: the option to begin with      leave(): where esc leads to. False if there is no model of ours yet, or this part is switched off
let opener = () => false
export const openModels = (left) => opener(left)

// Ollama knows it best. If it is not running, the file about the model says it. undefined: nobody knows
const canThink = (r) => r.f?.has?.includes("thinking") ?? (r.card?.can ? r.card.can.includes("thinking") : undefined)

export default {
  id: "models",
  setup(context) {
    const { data, ui } = context
    const toast = (error) => tell(context, error.message, "warning")
    const models = () => (data.location.model.list(context.location) ?? []).filter((m) => m.status !== "deprecated")
    const providers = () => data.location.provider.list(context.location) ?? []
    let model
    let seen // what Ollama said the last time
    let files // the same for the files of llama.cpp
    let pairs = {} // the models that both programs have, see runs.js
    let awake = false // Ollama answered the last time
    let fresh = () => {} // reads everything again for the window that is open
    const [coming, setComing] = createSignal() // it is here, but not everything is written yet
    const [known, setKnown] = createSignal({}) // the measured speeds, by name of the model. Read once for each window, and again after measuring
    const [run, setRun] = createSignal() // what is measured, see speed.js. And the name of the model
    const [takes, setTakes] = createSignal({}) // the memory each model of llama.cpp takes, see checkpoints.js
    const asked = new Map()
    // Asked when somebody looks at it, and again after a while, because the free RAM changes. The window draws it as soon as it is there
    const memory = (id) => {
      if (Date.now() - (asked.get(id) ?? 0) > 3000) {
        asked.set(id, Date.now())
        memoryLlama(id).then((now) => setTakes((all) => ({ ...all, [id]: now })), () => {})
      }
      return takes()[id]
    }
    let rest = {} // what was changed in the window, but not saved, see unsaved() in draft.js
    let halt = () => {}
    let alive = false // Ollama answered, maybe without a single model
    void tags().then(() => (alive = true), () => {})

    const tools = helpers(context)
    const { remove } = variantActions(context, tools)

    // The model from before has to be the second of the last used ones, so that tab and enter goes back to it. OpenCode does not put it there if it began with it, or if F2 chose it.
    // Of two that are chosen at once its file only keeps the last one, so this waits for the file.
    const remember = async (one) => {
      model.set(one, { recent: true })
      for (let i = 0; i < 25 && !same(one)(remembered().recent?.[0]); i++) await new Promise((done) => setTimeout(done, 20))
    }

    // The model and its variant are only set here, both together. Before that everything stays as it was.
    const take = async ({ value: seen }, id, said) => {
      const value = homeOf(pairs, running(), seen)
      const now = ui.model.current()
      if (now && !same(now)(value) && !same(now)(model.recent()[0])) await remember({ providerID: now.providerID, modelID: now.modelID })
      ui.dialog.clear()
      if (!(await chat(value, id))) return tell(context, "It is saved, but OpenCode does not know it yet. /models switches to it.", "info")
      if (said) tell(context, said)
    }
    // The chat goes on with this model and variant. False if OpenCode does not know it
    const chat = async (value, id) => {
      const there = () => models().some((m) => same(value)({ providerID: m.providerID, modelID: m.id }))
      for (let i = 0; i < 100 && !there(); i++) await new Promise((done) => setTimeout(done, 100)) // OpenCode has to read its settings again after a switch to the other program
      if (!there()) return false
      model.set(value, { recent: true })
      if (id === DEFAULT) ui.model.variant.set(undefined)
      else if (id) await useVariant(context, id, () => same(ui.model.current())(value))
      return true
    }

    // The variants of a model, for the line below the list. A local model that is set up always has them, because new ones are made there too.
    const variants = ({ value, model: r }) => {
      const now = ui.model.current()
      const used = same(now)(value) ? (now.variant ?? DEFAULT) : undefined
      const before = now && same(homeOf(pairs, running(), now))(value) ? now.variant : undefined // the chat used the same model in the other program
      const last = used ?? before ?? lastVariant(value.providerID, value.modelID)
      const own = LOCAL.includes(value.providerID) && !r.gone && config().parts.variants && ownModels(value.providerID).includes(value.modelID)
      const names = (models().find((m) => m.providerID === value.providerID && m.id === value.modelID)?.variants ?? []).map((v) => v.id).filter((id) => id !== DEFAULT)
      if (!own && !names.length) return
      if (!own) {
        const list = [DEFAULT, ...names].map((id) => ({ id }))
        return { list, used, last: list.some((v) => v.id === last) ? last : DEFAULT }
      }
      const all = choicesOf(value.modelID, canThink(r), r.card)
      return { ...all, used: used === DEFAULT ? all.mark : used, last: meant(value.modelID, last) } // begins on the one that was used last. Otherwise going back to a model would change it
    }
    // Only the values of a model in our own Ollama or llama.cpp can be changed.
    const ofLlama = (o) => o.value.providerID === LLAMA
    const changes = (o) => !o.model.gone && (ofLlama(o) ? Boolean(o.model.f) : o.value.providerID === "ollama" && o.model.at !== "online")
    // What Ollama tells about a model, and what fits it here. Until it is there, the right side shows a sketch of it.
    const learn = async (o) => {
      if (ofLlama(o)) return { skills: await skillsOf(context) } // the list knows the rest already
      const id = o.value.modelID
      const [known, skills] = await Promise.all([factsOf(id), skillsOf(context)])
      if (known.tools === undefined) return // Ollama did not answer. That is not the same as "it can not do it"
      const here = pc()
      return { known, skills, here, best: suggest(id, known, here) }
    }
    const read = (o, id) => (!changes(o) ? { note: noteOf(idOf(o)) } : { runs: homeOf(pairs, running(), o.value).providerID, ...valuesOf(o.value.modelID, real(o.value.modelID, id)), ...(ofLlama(o) && readLlama(o.value.modelID)) })
    const origin = (o, id) => (changes(o) ? originalOf(o.value.modelID, real(o.value.modelID, id)) : {})
    const lines = (o, chosen, { kit, fresh }) => {
      if (!changes(o)) return () => ALWAYS
      const id = o.value.modelID
      const { list, mark } = named(id)
      const variant = real(id, fresh ? undefined : chosen)
      const { body = {} } = list.find((v) => v.id === variant) ?? {}
      const others = Object.fromEntries(MORE.filter((key) => key in body).map((key) => [key, body[key]]))
      const values = valuesOf(id, variant)
      const thinks = choicesOf(id, canThink(o.model)).thinks
      // What only the program of this model has. The speed of llama.cpp can not be measured yet
      const own = ofLlama(o)
        ? { mine: llamaLines(o.model.f, () => memory(id)), best: { thinking: { value: first(id).settings?.reasoningEffort } } }
        : { speed: { known: () => known()[id] ?? speeds(id), run: () => (run()?.id === id ? run() : undefined) } }
      return pages({ row: { ...o.model, name: o.name, value: o.value }, id: variant, mark, fresh, known: sketch({ thinks, now: values.thinking }), modes: modesOf(context), ...kit, all: guards(), parts: config().parts, others, shared: awake, runs: ofLlama(o) || providers().some((p) => p.id === LLAMA) ? runsLine({ value: o.value, twin: twinOf(pairs, o.value), awake }) : undefined, ...own })
    }

    // One size, once. The person chose the moment, and can do it again.
    const time = async ({ value: { modelID: id } }, k) => {
      const ended = new AbortController()
      halt = () => ended.abort()
      const began = Date.now()
      const was = speeds(id)
      const count = () => setRun({ id, k, seconds: Math.round((Date.now() - began) / 1000) })
      const clock = setInterval(count, 1000)
      count()
      try {
        await measure(address(), id, { sizes: [k], more: true, signal: ended.signal })
        setKnown({ ...known(), [id]: speeds(id) })
        setRun({ id, k, was: was.by ? undefined : was.sizes[k]?.write, done: true })
      } catch (error) {
        setRun()
        if (!ended.signal.aborted) toast(error)
      } finally {
        clearInterval(clock)
        halt = () => {}
      }
    }

    // The model runs on this program from now on. A mark as a favorite goes along
    const onProgram = async ({ value }, on) => {
      await runOn(pairs, value, on)
      const [to, from] = [homeOf(pairs, running(), value), twinOf(pairs, homeOf(pairs, running(), value))]
      const loved = (v) => model.favorite().some(same(v))
      if (!from || !loved(from)) return
      model.toggleFavorite(from)
      if (!loved(to)) model.toggleFavorite(to)
    }

    // A question about the model, for any AI the person likes. Only the public name is sent, to the page it comes from.
    const explain = async ({ model: r }) => {
      const slow = setTimeout(() => tell(context, "Looking at its page …", "info"), PATIENCE)
      try {
        await copy(context, question(await gather(r, originOf(r.id, r.f?.file))))
      } finally {
        clearTimeout(slow)
      }
      tell(context, "The question is copied. Paste it into any AI, for example ChatGPT or Claude.")
    }

    // The download goes on while you work. It never changes the model in use.
    const bring = async (one) => {
      try {
        if (!(await download(one))) return tell(context, `${one.name} was stopped. The next try goes on from there.`, "info")
      } catch (error) {
        throw new Error(`The download of ${one.name} stopped. /models says why.`)
      }
      try {
        setComing(one.id)
        await prepare(one.id)
      } catch (error) {
        toast(new Error(`${one.name} is here, but its values could not be written: ${error.message}`))
      }
      await fresh()
      for (let i = 0; i < 30 && !models().some((m) => m.id === one.id); i++) await new Promise((done) => setTimeout(done, 100)) // it is only ready when it can be seen in the list
      setComing()
      tell(context, `${one.name} is ready.`, "success", 15000)
    }
    // `left`: where it was before a question was asked
    const open = async (left = {}) => {
      const { leave } = left
      const [facts, setFacts] = createSignal(seen)
      const mine = () => models().filter((m) => m.providerID === "ollama")
      const called = () => titles(mine().map((m) => m.id), (id) => facts()?.[full(id)])
      const [names, setNames] = createSignal(called()) // from files, so they are not read again with every key
      const learnt = (all) => (setFacts(all), setNames(called()))
      const [llama, setLlama] = createSignal(files)
      const looked = () => lookLlama().then((all) => setLlama((files = all)), (error) => toast(new Error(`The models of llama.cpp could not be read: ${error.message}`)))
      const [both, setBoth] = createSignal(pairs)
      const paired = () => setBoth((pairs = pairsOf(files, awake ? seen : undefined)))
      const asleep = () => ((awake = false), setFacts(null))
      const answered = (all) => ((awake = true), learnt((seen = all)))
      const [reading, setReading] = createSignal(!(seen || files)) // The window is there at once, otherwise the first letters go into the chat or are lost. Only the first time the list has to wait. Later the last facts are shown until the new ones are there
      const now = ui.model.current()
      const measured = () => Object.fromEntries(mine().map((m) => [m.id, speeds(m.id)]))
      const cardsNow = () => Object.fromEntries(models().filter((m) => ["ollama", LLAMA].includes(m.providerID)).map((m) => [m.id, card(m.id)]))
      const [cards, setCards] = createSignal(cardsNow())
      setKnown(measured())
      setRun()
      fresh = async () => {
        await Promise.all([looked(), look().then(answered, () => {})])
        paired()
        setCards(cardsNow())
        setKnown(measured())
      }
      const order = left.order ?? { first: [...model.favorite()], recent: [now, ...model.recent()].filter(Boolean), on: running() } // stays like this while the window is open. OpenCode's F2 changes the model, but not the order
      const [writing, setWriting] = createSignal(false) // OpenCode knows the new entries earlier than this window does
      // If the AI should choose skills, but no mode allows them, the person is asked first. That question takes the place of the window.
      const save = async (o, id, before, now, name) => {
        if (o.model.gone) throw new Error(`It is not in ${o.model.by} any more.`)
        if (!changes(o)) return keepNote(idOf(o), now.note), id
        const asks = now.functions?.skills === "ai" && before.functions?.skills !== "ai" && inModes(modesOf(context), "skills").none
        const functions = () => (asks ? allowSkills(context, now.functions, modesOf(context)) : now.functions)
        const made = await saveModel(o.value, id, before, now, { name, functions, writing: () => setWriting(true) })
        if (twinOf(pairs, o.value)) {
          const [was, used] = [homeOf(pairs, running(), o.value), ui.model.current()]
          await onProgram(o, now.runs)
          const home = homeOf(pairs, running(), o.value)
          if (used && same(used)(was) && !same(was)(home)) await chat(home, used.variant ?? DEFAULT) // the model of the chat goes along
        }
        return made
      }
      // Worked out before the window is there. If something in show() itself reads OpenCode's lists, every change of the settings builds a new window, without the search and the variants.
      const gone = now && !models().some((m) => m.providerID === now.providerID && m.id === now.modelID)
      ui.dialog.show(() =>
        createComponent(Models, {
          context,
          get title() {
            if (!gone) return "Select model"
            const home = homeOf(both(), order.on, { providerID: now.providerID, modelID: now.modelID })
            return same(now)(home) ? `"${now.modelID}" is gone. Choose another model` : `Now on ${RUNNERS[home.providerID]}: enter goes on with the same model`
          },
          reading,
          rows: () => rows({ models: models(), providers: providers(), favorites: model.favorite(), ...order, facts: facts(), llama: llama(), cards: cards(), titles: names(), pairs: both(), coming: (id) => writing() || id === coming() }),
          get current() {
            return now && homeOf(both(), order.on, { providerID: now.providerID, modelID: now.modelID })
          },
          ...along(rest, (value) => homeOf(both(), order.on, value)),
          ...left,
          rest: (now) => void (rest = unsaved(now)),
          variants,
          take: (o, id, said) => take(o, id, said).catch(toast),
          changes,
          read,
          origin,
          mend: async (o) => (await setSize(o.value.modelID, Math.round(o.model.context / 1024)), await fresh()),
          pages: lines,
          learn,
          save,
          // Something was saved, and the window stays. Files and entries are read again. `left`: a question took the place of the window, so it comes back
          written: async (left) => {
            if (left) return open({ ...left, order, leave })
            await fresh()
            for (let i = 0; i < 30 && mine().some((m) => !seen?.[full(m.modelID ?? m.id)]); i++) await new Promise((done) => setTimeout(done, 100))
            setWriting(false)
          },
          measuring: () => run()?.seconds !== undefined,
          speed: (o, id, left, now) => void time(o, now.context),
          halt: () => halt(),
          shared: (o, id, now) => void tools.choose({ back: () => open({ ...now, order, leave, at: o.value }) }).catch(toast),
          explain: (o) => void explain(o).catch(() => tell(context, "It could not be copied: the clipboard does not answer.", "warning")),
          uses: (o, functions) => uses(o.model, changes(o) && config().parts.functions ? functions : undefined, modesOf(context)),
          remove: tools.careful((o, id, now) => remove(o.value.modelID, id, { back: (left) => open({ ...now, order, leave, at: o.value, picks: { ...now.picks, [`${o.value.providerID}/${o.value.modelID}`]: left }, drafts: left === id ? now.drafts : deleted(now.drafts, o, id) }) })),
          favorite: (value) => model.toggleFavorite(model.favorite().find((v) => same(v)(twinOf(pairs, value))) ?? value), // the mark can still be on the other one of the two
          add: {
            here: (id) => (facts() ? Boolean(facts()[id]) : undefined),
            connect: () => context.keymap.dispatch("provider.connect"),
            take: (one) => void bring(one).catch(toast),
            tell: (text, variant) => tell(context, text, variant),
          },
        }),
      )
      ui.dialog.set({ size: "xlarge", centered: true }) // from the top it would begin at a quarter of the screen, and its end would be cut off
      await Promise.race([Promise.all([look().then(answered, asleep), looked()]).then(paired), new Promise((done) => setTimeout(done, READING))])
      setReading(false)
    }

    context.keymap.layer(() => {
      model ??= chooser(getOwner())
      const ours = () => model && (alive || models().some((m) => ["ollama", LLAMA].includes(m.providerID)))
      opener = (left) => (ours() ? void open(left).catch(toast) : false)
      return {
        mode: "global",
        priority: 100,
        commands: [{ id: "model.list", title: "Switch model", group: "Agent", suggested: true, palette: true, slash: { name: "models" }, run: () => openModels() }],
      }
    })
  },
}
