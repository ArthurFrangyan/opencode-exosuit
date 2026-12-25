// Switches OpenCode's online services off and on. It only changes the official settings in opencode.json
// ("policies", "websearch", "update"). OpenCode notices the change by itself, no restart needed.
import { readJson, SETTINGS, writeJson } from "../home.js"

const load = () => readJson(SETTINGS, {})
const rule = (action, resource, effect) => ({ action, resource, effect })
const same = (a, b) => a.action === b.action && a.resource === b.resource && a.effect === b.effect

// Providers from opencode.json that run on this PC.
const local = (settings) =>
  Object.entries(settings.providers ?? {})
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
  for (const [name, rules] of Object.entries(RULES)) {
    if (change[name] === undefined) continue
    const mine = rules(settings)
    const others = (settings.policies ?? []).filter((p) => !mine.some((r) => same(p, r)))
    settings.policies = change[name] ? others : [...others, ...mine]
    if (!settings.policies.length) delete settings.policies
  }
  if (change.web === false) settings.websearch = false
  if (change.web === true) delete settings.websearch
  if (change.update === false) settings.update = "disable"
  if (change.update === true) delete settings.update
  writeJson(SETTINGS, settings)
}
