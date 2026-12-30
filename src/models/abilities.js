import { least, state } from "../cards/functions.js"

// What people train models for today, and which tools a program gives them. Two different things:
//   an ability is inside the model. Ollama says if this version really has it (`has` is its name there, `with` another ability it needs)
//   a tool belongs to the program. The model can only ask for it
// `off`: why it does not arrive in the chat with a local model, although a model may have it. Read in the source of OpenCode 2.6.7.
export const ABILITIES = {
  pictures: { name: "Pictures", about: "Sees photos, screenshots and drawings", has: "vision" },
  text: { name: "Picture text", about: "Reads the text on a photo or a screenshot", with: "pictures" },
  screen: { name: "Screens", about: "Finds buttons on a screenshot. Programs that click for you need this", with: "pictures" },
  sound: { name: "Sound", about: "Hears speech", has: "audio", off: "OpenCode does not send sound to a local model" },
  video: { name: "Video", about: "Watches short videos", off: "OpenCode does not send a video to a local model" },
  thinking: { name: "Thinking", about: "Thinks before it answers. Slower, but better with hard questions", has: "thinking" },
  tools: { name: "Tools", about: "Can ask for the tools below. Without this it can only talk", has: "tools" },
  browser: { name: "Own browser", about: "Trained with a browser of its own. Others only use webfetch", off: "OpenCode does not have this browser" },
  python: { name: "Own Python", about: "Trained to calculate with small programs of its own", off: "OpenCode does not have this tool, only the terminal" },
  draw: { name: "Makes pictures", about: "Answers with a picture" },
  speak: { name: "Speaks", about: "Answers with a voice" },
}

// `need`: how much a model for daily work needs it. The names are those of the groups in cards/functions.js.
export const TOOLS = {
  files: { name: "Files", need: "needed", about: "Reads, searches and changes files" },
  commands: { name: "Commands", need: "needed", about: "Runs programs in the terminal, for example tests" },
  web: { name: "Web", need: "useful", about: "webfetch opens a page, websearch looks for one" },
  questions: { name: "Questions", need: "useful", about: "Asks you with a list of answers" },
  helpers: { name: "Helpers", need: "big models", about: "Gives a part of the work to a second AI" },
  skills: { name: "Skills", need: "big models", about: "Reads instructions for single kinds of work" },
}
export const WORKS = { no: "no", partly: "partly", good: "good" }

// One line for each ability: was the model made for it, does this version have it, does it work here?
//   card    the file about the model, see files.js      has    the abilities Ollama reports, undefined if it does not answer
export function abilities(card, has) {
  return Object.entries(ABILITIES).flatMap(([key, { name, about, has: own, with: base, off }]) => {
    const called = own ?? ABILITIES[base]?.has
    const installed = has && called ? has.includes(called) : undefined
    const made = card?.can?.includes(key) || (own && installed) || (card?.can || (own && installed === false) ? false : undefined)
    if (made === undefined) return [] // nobody told us
    if (!made) return [{ key, name, about, made }]
    const said = card?.tried?.[key]
    const lost = installed === false && "This version does not have it"
    const works = lost || (off && !said) ? "no" : said?.works
    return [{ key, name, about, made, installed, works, note: lost || (said?.note ?? (off || "")) }]
  })
}

export function tools(card, has) {
  const can = abilities(card, has).find((a) => a.key === "tools")
  const none = can && (!can.made || can.works === "no")
  return Object.entries(TOOLS).map(([key, tool]) => ({ key, ...tool, works: card?.tried?.[key]?.works ?? (none ? "no" : undefined), note: card?.tried?.[key]?.note ?? "" }))
}

// What a model can use in the chat right now: { files: true, ... }. false: it can not, or it is switched off. undefined: nobody knows.
// This does not say how well it works, that stands in `works` above.
//   row         one model, see list.js        functions, modes   what it gets to see, see cards/functions.js. Without `functions` everything that a mode allows
export const USES = ["files", "commands", "web", "questions", "helpers", "skills", "pictures", "sound", "video"]
export function uses(row, functions, modes) {
  const { inside: here, card, told, f } = row
  const inside = here ? abilities(card, f?.has) : []
  const service = { tools: told?.tools, pictures: told?.input?.includes("image"), sound: told?.input?.includes("audio"), video: told?.input?.includes("video") }
  const can = (key) => {
    if (!here) return told && Boolean(service[key])
    if (ABILITIES[key].off) return false
    const a = inside.find((a) => a.key === key)
    if (key === "pictures" && told?.input && !told.input.includes("image")) return false // OpenCode does not pass them on
    return a && a.made && a.installed !== false && a.works !== "no"
  }
  const on = (key) => key === "skills" || state(functions, key, modes) !== least(key) // a skill can always be called by the person
  const all = tools(card, f?.has)
  const tool = (key) => (can("tools") === undefined ? undefined : can("tools") && on(key) && all.find((t) => t.key === key).works !== "no")
  return Object.fromEntries(USES.map((key) => [key, TOOLS[key] ? tool(key) : can(key)]))
}
