// The tool `workflow`: runs any workflow of the user, for example one that makes pictures. What there is stands in list.js.
// The controller looks after the graphics card and the memory, so the AI only has to choose the workflow and fill in its fields.
// It is a command on this PC, so the rules for commands count: every mode treats it as such.
import { createHash } from "node:crypto"
import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { config } from "../config.js"
import { follow, withCard, withComfyUI } from "../controller/index.js"
import { connected } from "../engines/comfyui-connect.js"
import { scripts } from "../modes/auto.js"
import { ours } from "../modes/list.js"
import { load } from "../session-notes/chat.js"
import { opens, openFor } from "../show/index.js"
import { active, command, FOLDER, keep, kept, parts, read, workflows } from "./list.js"
import { progress } from "./progress.js"
import { start } from "./run.js"
import { refusal, wanted } from "./wish.js"

const LONGEST = 6000 // signs of what the program wrote that the AI gets
const SHORT = 60 // seconds. For a shorter run nobody misses how far it was
const slash = (file) => file.replaceAll("\\", "/")
const ABOUT = `Run one of the ready workflows below. Call it with only \`name\` first: then you get its instructions, fields and limits (check this before assuming a workflow supports a specific model, negative prompt, or option). If none of these workflows fits every requirement, do not force it — use ComfyUI directly with \`shell\` (do not start ComfyUI itself; OpenCode opens it when your command uses its address) or add a new workflow in ${slash(FOLDER)}.`
const SCRIPT_EXT = /\.(?:py|mjs|cjs|js|ts|ps1|sh)$/i
const missingScript = (w) => {
  for (const token of parts(w.run ?? "")) {
    if (!token || token.includes("{") || !SCRIPT_EXT.test(token) || path.isAbsolute(token)) continue
    if (!existsSync(path.resolve(w.folder, token))) return token
  }
}

const fieldsOf = (w) => Object.keys(w.fields)
const tail = (text) => (text.length > LONGEST ? `(the beginning is left out)\n${text.slice(-LONGEST)}` : text)

// The tool as the AI sees it now, with the workflows there are at this moment.
export function describe(all) {
  const properties = { name: { type: "string", enum: all.map((w) => w.name), description: "The workflow" } }
  for (const w of all) for (const [field, about] of Object.entries(w.fields)) properties[field] = { type: "string", description: [properties[field]?.description, `${w.name}: ${about}`].filter(Boolean).join(". ") }
  return { description: `${ABOUT}\n${all.map((w) => `- ${w.name}: ${w.wrong.length ? "does not work yet, its workflow.md has a mistake" : (w.about ?? "no description")}`).join("\n")}`, input: { type: "object", properties, required: ["name"] } }
}

// Seconds it takes most of the time, undefined if it never ended well
function usual(runs) {
  const good = runs.filter((r) => r.ok).map((r) => r.seconds).sort((a, b) => a - b)
  return good[good.length >> 1]
}

// The first words count most: a small model takes a long answer for a start that worked
function instructions(w, missing) {
  const { runs } = kept(w)
  const list = (names) => names.map((f) => `\`${f}\``).join(", ")
  const opt = new Set(w.optional ?? [])
  const required = fieldsOf(w).filter((f) => !opt.has(f))
  return [
    `Not started yet: ${list(missing)} ${missing.length > 1 ? "are" : "is"} missing.`,
    `${w.name}: ${w.about ?? ""}`,
    `Fields:\n${fieldsOf(w).map((f) => `- ${f}${opt.has(f) ? " (optional)" : ""}: ${w.fields[f]}`).join("\n")}`,
    w.guide,
    usual(runs) !== undefined && `It takes about ${usual(runs)} s.`,
    runs.length && !runs.at(-1).ok && "The last run failed.",
    `To start it, call \`workflow\` again with everything: name "${w.name}", ${list(required)}.`,
  ].filter(Boolean).join("\n\n")
}

const isFile = (line) => path.isAbsolute(line) && statSync(line, { throwIfNoEntry: false })?.isFile()
const PROGRAM = /\.exe$/i

// Changes when the workflow, its program or something the program loads is changed. Undefined if a part of it cannot be read.
export function mark(w) {
  const loads = scripts(w.run, w.folder).filter((s) => !PROGRAM.test(s.name))
  if (loads.some((s) => s.text === undefined)) return
  const files = parts(w.run).map((part) => path.resolve(w.folder, part)).filter((file) => !PROGRAM.test(file) && isFile(file))
  return createHash("sha256").update(JSON.stringify([w.run, w.needs, loads, files.map((file) => readFileSync(file, "base64"))])).digest("hex")
}

export default {
  id: "workflow",
  async setup(ctx) {
    const asking = new Map() // call -> may Auto start it without a question?
    const closed = new AbortController()
    const wishes = new Map() // chat -> { of: its message, wants: { [workflow]: does the user want it? } }
    const ask = async (model, prompt) => {
      const answer = await ctx.experimental.generate.text({ model: model && { providerID: model.providerID, id: model.id }, prompt }) // without a variant, so it does not think for a minute
      return (answer?.data ?? answer)?.text ?? ""
    }
    const see = (event) => {
      if (!event.tools?.workflow) return
      const all = active()
      if (all.length) Object.assign(event.tools.workflow, describe(all))
      else delete event.tools.workflow
    }
    await ctx.session.hook("context", see)
    await ctx.session.hook("compaction", see) // the same request, otherwise the model would have to read everything again
    // In Auto a workflow starts at once if the user allowed it before and nothing in it was changed since then.
    await ctx.permission.hook("evaluate", (event) => {
      if (event.agent === "auto" && event.effect === "ask" && asking.get(event.source?.id) && ours("auto")) event.effect = "allow"
    })

    async function execute({ name, ...values }, context) {
      const w = workflows().find((one) => one.name === name)
      if (!w) throw new Error(`There is no workflow "${name}". There are: ${active().map((one) => one.name).join(", ") || "none"}. They are in ${slash(FOLDER)}.`)
      if (kept(w).off) throw new Error(`The workflow "${name}" is switched off.`)
      if (w.wrong.length) throw new Error(`${slash(w.file)} has a mistake: ${w.wrong.join("; ")}.`)
      const { turns, model } = await load(context.sessionID)
      const said = turns.map((t) => t.text)
      const of = turns.at(-1)?.id
      let wish = wishes.get(context.sessionID)
      if (!wish || wish.of !== of) wishes.set(context.sessionID, (wish = { of, wants: {} }))
      if (!(await (wish.wants[name] ??= wanted(w.about, said, (prompt) => ask(model, prompt))))) return { content: refusal(said) }
      const opt = new Set(w.optional ?? [])
      const missing = fieldsOf(w).filter((f) => !opt.has(f) && !String(values[f] ?? "").trim())
      if (missing.length) return { content: instructions(w, missing) }

      const now = mark(w)
      asking.set(context.id, !!now && kept(w).allowed === now)
      const project = slash(ctx.location?.directory ?? ".")
      const what = `workflow ${name}  ${fieldsOf(w).filter((f) => String(values[f] ?? "").trim()).map((f) => `${f}: ${values[f]}`).join("  ")}`.trimEnd()
      try {
        await ctx.permission.assert({ sessionID: context.sessionID, agent: context.agent, source: { type: "tool", messageID: context.messageID, id: context.id }, action: "shell", resources: [what], save: [`workflow ${name}*`] })
      } finally {
        asking.delete(context.id)
      }
      keep(w, { allowed: now })

      const guarded = config().parts.controller
      const far = progress(isFile)
      let began
      const halt = new AbortController() // "Stop it" in the chat. Only this workflow ends, the AI goes on
      const seen = guarded && (await follow(ctx, { sessionID: context.sessionID, name, needs: w.needs, usual: usual(kept(w).runs) }, () => ({ ...far.state(), began, esc: context.signal.aborted }), () => halt.abort()))
      const go = (env, esc) => {
        began = Date.now()
        return start(command(w.run, { ...values, project }), { folder: w.folder, limit: w.limit, env, signal: esc ? AbortSignal.any([esc, halt.signal]) : halt.signal, hear: far.hear })
      }
      const signal = AbortSignal.any([context.signal, closed.signal])
      const turn = AbortSignal.any([signal, halt.signal])
      // Esc: a program that uses the card itself is ended. A picture in ComfyUI is still finished and saved.
      const job = w.needs === "comfyui" ? (guarded ? withComfyUI(go, turn) : go()) : w.needs === "card" && guarded ? withCard(() => go({}, signal), turn) : go({}, signal)
      const kind = w.needs === "comfyui" ? "What ComfyUI already works on is still finished and saved." : "The program was ended."
      const stopped = new Promise((_, fail) => signal.addEventListener("abort", () => fail(new Error(`Stopped by the user. ${kind}`)), { once: true }))
      // quiet: its longest time without progress in seconds. Undefined if nobody could see it
      let last = {}
      const early = (error) => {
        if (!halt.signal.aborted) throw error
        return { why: "person", text: "", seconds: 0 } // it still waited for its turn
      }
      const saved = job.catch(early).finally(async () => seen && (last = await seen.end(halt.signal.aborted))).then((r) => (r.why !== "person" && keep(w, { run: { at: new Date().toISOString(), seconds: r.seconds, ok: r.code === 0 && !r.why, quiet: last.told ? last.quiet : undefined } }), r))
      const r = await Promise.race([saved, stopped])

      const lines = r.text.split("\n").map((line) => line.slice(line.lastIndexOf("\r") + 1).trimEnd())
      const stop = r.why === "person"
      if (!stop && (r.code !== 0 || r.why)) {
        const how = r.why === "limit" ? `took longer than ${w.limit} minutes and was stopped` : `failed after ${r.seconds} s (exit code ${r.code})`
        throw new Error(`${name} ${how}. It is not tried again by itself.\n${tail(lines.join("\n")) || "The program wrote nothing."}\n\nThe workflow: ${slash(w.file)}`)
      }
      const files = [...new Set(lines.filter(isFile).map((f) => path.resolve(f)))]
      const rest = lines.filter((line) => !isFile(line)).join("\n").trim()
      const shown = !stop && files.length === 1 && config().parts.show && opens(files[0]) && (await openFor(context.sessionID, files[0]).then(() => true, () => false))
      return {
        content: [
          stop ? `${name} was stopped by the user after ${r.seconds} s. It is not finished, and it is not tried again by itself.` : `${name} is finished after ${r.seconds} s.`,
          stop && last.left && "ComfyUI may still work on a job of it.",
          !stop && r.seconds >= SHORT && !far.state().told && !last.told && (guarded || w.needs !== "comfyui") && "It gave no progress information.",
          files.length && `${stop ? "Finished before that" : "New"}: ${files.map(slash).join("\n")}`,
          shown && "It is open now and the user sees it. Do not open it again.",
          rest && `The program wrote:\n${tail(rest)}`,
        ].filter(Boolean).join("\n"),
      }
    }
    await ctx.tool.hook("execute.after", (event) => {
      if (event.status !== "completed" || !["write", "edit"].includes(event.tool)) return
      const file = event.input?.path ?? event.input?.filePath
      if (!file) return
      const base = path.basename(file)
      const isWf = base.toLowerCase() === "workflow.md"
      const isScript = SCRIPT_EXT.test(base)
      if (!isWf && !isScript) return
      const full = path.resolve(ctx.location?.directory ?? ".", file)
      const rel = path.relative(FOLDER, full)
      const inside = rel && !rel.startsWith("..") && !path.isAbsolute(rel) && rel.split(path.sep).length === 2
      const notes = []
      if (isWf) {
        if (!inside) notes.push(`Note: OpenCode only loads workflows from ${slash(FOLDER)}/<name>/workflow.md. Put workflow.md and its script there so it appears in the workflow tool.`)
        try {
          const w = read(readFileSync(full, "utf8"))
          if (w.wrong.length) {
            notes.push(
              `workflow.md has a mistake: ${w.wrong.join("; ")}. Fix it now. Use plain key: value lines at the top (no # headings or code fences), then an empty line and instructions:\nabout: short description\nrun: <program> script.py --prompt {prompt}\nneeds: comfyui\nfields:\n  prompt: what goes in this field\n\nInstructions for the AI.`,
            )
          } else {
            if (process.platform === "win32" && /^"?python(?:3)?(?:\.exe)?"?\s/i.test(w.run ?? "")) {
              const py = connected()?.command?.[0]
              if (py && /python/i.test(path.basename(py))) notes.push(`Note: on Windows bare python/python.exe may not work. Use ${slash(py)} in run: instead.`)
            }
            const missing = inside && missingScript({ ...w, folder: path.dirname(full) })
            if (missing) notes.push(`Note: "${missing}" in run: does not exist in ${slash(path.dirname(full))} yet. Create "${missing}" there, or update run: to match your script's exact file name.`)
          }
        } catch {}
      } else if (inside) {
        const wfPath = path.join(path.dirname(full), "workflow.md")
        if (existsSync(wfPath)) {
          try {
            const w = read(readFileSync(wfPath, "utf8"))
            const missing = !w.wrong.length && missingScript({ ...w, folder: path.dirname(full) })
            if (missing) notes.push(`Note: workflow.md in this folder has "${missing}" in run:, which does not exist (you wrote "${base}"). Update run: in ${slash(wfPath)} so they match.`)
          } catch {}
        }
      }
      if (!notes.length) return
      const { content } = event.result ?? {}
      const text = notes.join("\n")
      event.result = { ...event.result, content: [...(Array.isArray(content) ? content : content ? [{ type: "text", text: content }] : []), { type: "text", text }] }
    })
    await ctx.tool.transform((editor) =>
      editor.add({
        name: "workflow",
        ...describe([]),
        input: { type: "object", properties: { name: { type: "string", description: "The workflow" } }, required: ["name"], additionalProperties: true },
        options: { codemode: false, permission: "shell" },
        execute,
      }),
    )
    return () => closed.abort()
  },
}
