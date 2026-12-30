// Which built-in functions of OpenCode a model gets to see. Every function costs room in each request, also if it is never used.
// Two different things that both have to agree:
//   the mode    says what the AI may do. OpenCode checks it
//   the card    says what this model gets to see. index.js takes the rest out of the request, for this model only
// So a card can never allow more than the mode.

// `tools` are OpenCode's own names, `tokens` what they cost with Qwen in OpenCode 2.6.7. `action` is the name in the permissions.
// The last step is the most a model can get, and that is what it gets if the card says nothing.
export const GROUPS = {
  files: { name: "Files", about: "Search, read and change files", steps: { off: [], read: ["read", "glob", "grep"], change: ["read", "glob", "grep", "edit", "write", "patch"] }, words: { off: "off", read: "only read", change: "read and change" }, tokens: { off: 0, read: 650, change: 1130 }, action: "read" },
  commands: { name: "Commands", about: "Programs in the terminal", steps: { off: [], on: ["shell"] }, tokens: { on: 390 }, action: "shell" },
  web: { name: "Web", about: "Open pages and search the web", steps: { off: [], on: ["webfetch", "websearch"] }, tokens: { on: 300 }, action: "webfetch" },
  questions: { name: "Questions", about: "Asks you with a list of answers", steps: { off: [], on: ["question"] }, tokens: { on: 360 }, action: "question" },
  helpers: { name: "Helpers", about: "Gives a part of the work to a second AI", steps: { off: [], on: ["subagent"] }, tokens: { on: 540 }, action: "subagent" },
  programs: { name: "Programs", about: "Small programs that use several functions at once, also those of MCP servers", steps: { off: [], on: ["execute"] }, tokens: { on: 280 }, action: "execute", guides: ["core/codemode", "core/codemode-agents", "core/mcp-guidance"] },
  skills: { name: "Skills", about: "Instructions for single kinds of work. You can always call one yourself, with @ and its name", steps: { hand: [], ai: ["skill"] }, words: { hand: "you call them", ai: "the AI chooses" }, tokens: { ai: 110 }, action: "skill", guides: ["core/skill-guidance"] },
}
export const KEYS = Object.keys(GROUPS)
export const most = (key) => Object.keys(GROUPS[key].steps).at(-1)
export const least = (key) => Object.keys(GROUPS[key].steps)[0]

// Only known groups with known answers, also from a file somebody else or a newer version wrote.
export function cleanFunctions(from) {
  const good = KEYS.filter((key) => typeof from?.[key] === "string" && Object.hasOwn(GROUPS[key].steps, from[key])).map((key) => [key, from[key]])
  return good.length ? Object.fromEntries(good) : undefined
}

export const NOTHING = Object.fromEntries(KEYS.map((key) => [key, least(key)])) // a model that can only talk
// What a model gets. "tools": false stands in some settings, but OpenCode 2.6.7 does not look at it and sends all functions. So it counts here, until the person chooses some.
export const given = (functions, values) => cleanFunctions(functions) ?? (values?.capabilities?.tools === false ? NOTHING : undefined)
export const onlyTalks = (functions) => !!functions && KEYS.every((key) => functions[key] === least(key))

// What a small model does not need. For most of them it is too much to choose from.
export const SMALL = { helpers: "off", programs: "off", skills: "hand" }

// OpenCode's rules for permissions: the last one that fits counts. A function is only gone if it is denied for everything.
const fits = (pattern, name) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*")}$`).test(name)
export function allowed(rules, action) {
  for (const rule of (rules ?? []).toReversed()) {
    if (!fits(rule.action, action)) continue
    if (rule.effect !== "deny") return true
    if (/^\*+$/.test(rule.resource ?? "*")) return false
  }
  return true
}

// In which modes a group works: { all, none, not: [names] }
export function inModes(modes, key) {
  const not = modes.filter((m) => !allowed(m.permissions, GROUPS[key].action)).map((m) => m.title)
  return { not, none: modes.length > 0 && not.length === modes.length }
}

// What a group is set to, for the window. Where no mode allows it, it is off, whatever the card says.
// Skills are different: they can be allowed from here, see allowSkills. So there the wish is shown.
export function state(functions, key, modes = []) {
  const none = inModes(modes, key).none && !(key === "skills" && functions?.skills)
  return none ? least(key) : (functions?.[key] ?? most(key))
}
export const word = (key, step) => GROUPS[key].words?.[step] ?? step
const cost = (key, step, skills = 0) => (GROUPS[key].tokens[step] ?? 0) + (key === "skills" && step === "ai" ? skills : 0)
export const tokens = (functions, modes, skills) => KEYS.reduce((sum, key) => sum + cost(key, state(functions, key, modes), skills), 0)
export { cost }

// Short enough for one line: what is on, or what is missing.
export function summary(functions, modes) {
  const name = (key) => (key === "files" && state(functions, key, modes) === "read" ? "files (only read)" : GROUPS[key].name.toLowerCase())
  const [on, off] = [true, false].map((is) => KEYS.filter((key) => (state(functions, key, modes) !== least(key)) === is).map(name))
  if (!on.length) return "none, only for talking"
  return off.length > 2 || on.includes("files (only read)") ? on.join(", ") : off.length ? `all but ${off.join(" and ")}` : "all"
}

// The names of the tools that go out of a request, and the parts of the instructions that belong to them.
export function removed(functions) {
  const tools = new Set(), guides = new Set()
  for (const [key, step] of Object.entries(cleanFunctions(functions) ?? {})) {
    const { steps, guides: own = [] } = GROUPS[key]
    for (const name of steps[most(key)]) if (!steps[step].includes(name)) tools.add(name)
    if (step === least(key)) own.forEach((name) => guides.add(name))
  }
  return { tools, guides }
}
