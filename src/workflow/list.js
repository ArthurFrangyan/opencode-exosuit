// The user's workflows: one folder for each in ~/.opencode-exosuit/workflows, with a file workflow.md.
// It is read again at every question, so a new or changed workflow works at once.
//
//   about:  makes one picture from any text
//   run:    python make.py --prompt {prompt} --folder {project}/pictures
//   needs:  comfyui
//   fields:
//     prompt: what is seen in the picture, in English
//
//   Everything after the first empty line is for the AI: how to fill in the fields well.
//
//   run     one program with its options, started in the folder of the workflow. {project} is the folder that is open in OpenCode
//   needs   comfyui: ComfyUI has to be open · card: the program puts a model on the graphics card itself · nothing. Without it: card
//   limit   minutes it may take. Without it there is no limit, a workflow may take hours
//
// How far it is can be seen if the program writes it: "3 of 10", "3/10", "30%", or the whole path of each finished file on a line of its own.
// The steps of ComfyUI are seen without that.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { HOME, readJson, writeJson } from "../home.js"

export const FOLDER = path.join(HOME, "workflows")
const FILE = "workflow.md"
const KEPT = "kept.json" // { allowed: the state the user allowed, off: switched off by the user, runs: how the last ones went }
const NEEDS = ["comfyui", "card", "nothing"]
const OURS = ["name", "project"] // no fields can have these names
const MANY = 10
const HOLE = /\{([\w-]+)\}/g

const HEAD_KEYS = new Set(["about", "run", "needs", "limit", "fields"])

export function read(text) {
  const clean = text.replaceAll("\r", "").replace(/^\s*(---\n)?/, "")
  const [head, ...rest] = clean.split(/\n(?:---)?[ \t]*\n/)
  const w = { needs: "card", fields: {}, optional: [], guide: rest.join("\n\n").trim() }
  const addField = (target, rawKey, value) => {
    const opt = rawKey.endsWith("?")
    const name = opt ? rawKey.slice(0, -1) : rawKey
    target.fields[name] = value
    if (opt && !target.optional.includes(name)) target.optional.push(name)
  }
  let inside
  for (const line of head.split("\n")) {
    const [, space, key, value] = /^(\s*)([\w-]+\??):\s*(.*?)\s*$/.exec(line) ?? []
    if (!key) continue
    if (space && inside) addField(w, key, value)
    else if ((inside = key === "fields")) continue
    else w[key] = value
  }
  // Small models often put a "# Title" line or blank lines between header keys; accept that when strict header missed "run:".
  if (!w.run) {
    const lines = clean.split("\n")
    const alt = { needs: "card", fields: {}, optional: [] }
    let inFields = false
    let i = 0
    for (; i < lines.length; i++) {
      const line = lines[i]
      if (!line.trim() || /^---[ \t]*$/.test(line)) continue
      if (/^#\s+/.test(line) && !alt.about && !alt.run && !Object.keys(alt.fields).length) continue
      const [, space, key, value] = /^(\s*)([\w-]+\??):\s*(.*?)\s*$/.exec(line) ?? []
      if (space && inFields && key) addField(alt, key, value)
      else if (!space && HEAD_KEYS.has(key)) {
        inFields = key === "fields"
        if (!inFields) alt[key] = value
      } else break
    }
    if (alt.run) Object.assign(w, alt, { guide: lines.slice(i).join("\n").trim() })
  }
  if (w.limit !== undefined) w.limit = Number(w.limit)
  const holes = [...(w.run ?? "").matchAll(HOLE)].map(([, name]) => name).filter((name) => name !== "project")
  const wrong = [
    !w.run && 'the line "run:" is missing',
    !NEEDS.includes(w.needs) && `"needs: ${w.needs}" is not known, only ${NEEDS.join(", ")}`,
    w.limit !== undefined && !(w.limit > 0) && '"limit:" has to be a number of minutes',
    /^\S+\.(bat|cmd)\b/i.test((w.run ?? "").replaceAll('"', "")) && '"run:" has to start a program, for example python, no .bat or .cmd file',
    ...Object.keys(w.fields).filter((f) => OURS.includes(f)).map((f) => `a field cannot be called "${f}"`),
    ...holes.filter((f) => !Object.hasOwn(w.fields, f)).map((f) => `{${f}} is in "run:", but not under "fields:"`),
  ].filter(Boolean)
  return { ...w, wrong }
}

export function workflows() {
  if (!existsSync(FOLDER)) return []
  return readdirSync(FOLDER).sort().flatMap((name) => {
    const folder = path.join(FOLDER, name)
    const file = path.join(folder, FILE)
    return existsSync(file) ? [{ ...read(readFileSync(file, "utf8")), name, folder, file }] : []
  })
}
export const active = () => workflows().filter((w) => !kept(w).off)

// The program and its options. A value stays one option, whatever is in it, because no shell reads it.
export const parts = (run) => [...run.matchAll(/(?:[^\s"]|"[^"]*")+/g)].map(([part]) => part.replaceAll('"', ""))
export const command = (run, values) => parts(run).map((part) => part.replace(HOLE, (_, name) => values[name] ?? ""))

export function kept(workflow) {
  try {
    return { runs: [], ...readJson(path.join(workflow.folder, KEPT), {}) }
  } catch {
    return { runs: [] }
  }
}
export function keep(workflow, { run, ...more }) {
  const { runs, ...before } = kept(workflow)
  writeJson(path.join(workflow.folder, KEPT), { ...before, ...more, runs: [...runs, ...(run ? [run] : [])].slice(-MANY) })
}
