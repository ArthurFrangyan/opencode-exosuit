// Switches OpenCode's online services off and on. It only changes the official settings in opencode.json
// ("policies", "websearch", "update"). OpenCode notices the change by itself, no restart needed.
import { config, saveConfig } from "../config.js"
import { backup, readJson, SETTINGS, writeJson } from "../home.js"
import { OLLAMA } from "../ollama.js"

const load = () => readJson(SETTINGS, {})
const rule = (action, resource, effect) => ({ action, resource, effect })
const same = (a, b) => a.action === b.action && a.resource === b.resource && a.effect === b.effect

// Providers that run on this PC. Ollama counts even before it is set up, otherwise it would stay blocked afterwards.
const local = (settings) =>
  Object.entries({ ollama: OLLAMA, ...settings.providers })
    .filter(([, p]) => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/.test(p.settings?.baseURL ?? ""))
    .map(([id]) => id)

const RULES = {
  models: (settings) => [rule("provider.use", "*", "deny"), ...local(settings).map((id) => rule("provider.use", id, "allow"))],
  web: () => [rule("tool.use", "webfetch:*", "deny"), rule("tool.use", "websearch:*", "deny")],
}

const state = (settings) => {
  const has = (r) => (settings.policies ?? []).some((p) => same(p, r))
  return { models: !has(RULES.models(settings)[0]), web: !has(RULES.web()[0]), update: settings.update !== "disable" }
}

// true means: this service may go online
export const online = () => state(load())

export function save(change) {
  const settings = load()
  const was = state(settings)
  for (const [name, rules] of Object.entries(RULES)) {
    if (change[name] === undefined) continue
    const mine = rules(settings)
    const others = (settings.policies ?? []).filter((p) => !mine.some((r) => same(p, r)))
    settings.policies = change[name] ? others : [...others, ...mine]
    if (!settings.policies.length) delete settings.policies
  }
  // What the user had there before is kept, and comes back with the next "on".
  const before = { ...config().before }
  for (const [name, key, off] of [["web", "websearch", false], ["update", "update", "disable"]]) {
    if (change[name] === undefined || change[name] === was[name]) continue
    if (!change[name]) [before[key], settings[key]] = [settings[key], off]
    else if (before[key] === undefined) delete settings[key]
    else [settings[key], before[key]] = [before[key], undefined]
  }
  backup()
  saveConfig({ before })
  writeJson(SETTINGS, settings)
}
