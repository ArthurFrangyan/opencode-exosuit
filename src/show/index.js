// Shows a picture or document to the user, and keeps files that are not text out of the chat.
import { spawn } from "node:child_process"
import { appendFileSync } from "node:fs"
import { realpath, stat } from "node:fs/promises"
import path from "node:path"

// Only files that are looked at. Everything else could start a program.
const KINDS = "png jpg jpeg webp gif bmp tif tiff avif mp4 webm mkv mov avi mp3 wav ogg flac m4a pdf txt md csv docx xlsx pptx odt".split(" ")
const JUNK = 0.05 // opened as text, a picture has 13-20 % unreadable signs, real text stays below 1 %
const UNUSED = "opencode_worktree_remove"
const LOG = process.env.SHOW_LOG // for tests: write the path into this file and open nothing

// A file or a folder, the way a double click does it
export async function open(file) {
  if (LOG) return appendFileSync(LOG, `${file}\n`)
  return new Promise((done, failed) => {
    const [program, ...rest] = {
      win32: ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", "Invoke-Item -LiteralPath $env:SHOW_FILE -ErrorAction Stop"],
      darwin: ["open", file], // Mac and Linux: written, but not tested yet
    }[process.platform] ?? ["xdg-open", file]
    const run = spawn(program, rest, { env: { ...process.env, SHOW_FILE: file }, stdio: "ignore", windowsHide: true })
    run.on("error", failed)
    run.on("exit", (code) => (code ? failed(new Error(`${file} could not be opened.`)) : done()))
  })
}

// What was opened since the user's last message. A small AI likes to open the same picture again and again.
const chats = new Map()
const chat = (id) => chats.get(id) ?? chats.set(id, { opened: new Set(), again: 0 }).get(id)
export const opens = (file) => KINDS.includes(path.extname(file).slice(1).toLowerCase())
export async function openFor(id, file) {
  await open(file)
  chat(id).opened.add(file)
}

function unreadable(text) {
  let odd = 0
  for (const c of text) if (c === "\uFFFD" || (c < " " && !"\t\r\n\x1b".includes(c))) odd++
  return odd > 20 && odd / text.length > JUNK
}

export default {
  id: "show",
  async setup(ctx) {
    await ctx.session.hook("prompt", (event) => void chats.delete(event.sessionID))
    await ctx.session.hook("context", (event) => {
      // Without only this tool it goes on calling it. Without any tool it finishes with a sentence.
      if (chats.get(event.sessionID)?.again >= 2) for (const name of Object.keys(event.tools)) delete event.tools[name]
    })
    const show = {
      name: "show",
      description: "Open a file on the user's screen, for example a picture, a video or a document. Use it when the user wants to see something.",
      input: { type: "object", properties: { path: { type: "string", description: "The file" } }, required: ["path"] },
      options: { codemode: false },
      execute: async (input, context) => {
        const project = ctx.location?.directory ?? "."
        const wanted = path.resolve(project, String(input.path))
        if (/^[\\/]{2}/.test(wanted)) throw new Error("Only files on this PC can be opened.")
        const file = await realpath(wanted).catch(() => { throw new Error(`There is no file ${wanted}. Find the right path with \`glob\` first.`) })
        if (!(await stat(file)).isFile()) throw new Error(`${file} is a folder. Choose one file in it.`)
        if (!opens(file)) throw new Error(`This kind of file is not opened, because it could start a program. Tell the user where it is: ${file}`)
        const now = chat(context.sessionID)
        if (now.opened.has(file)) {
          now.again++
          return { content: `${path.basename(file)} is already open, so it was not opened again. The user sees it. Finish your answer now.` }
        }
        const inside = path.relative(await realpath(project), file)
        const ask = (action, resource, save) => ctx.permission.assert({ sessionID: context.sessionID, agent: context.agent, source: { type: "tool", messageID: context.messageID, id: context.id }, action, resources: [resource], save: [save] })
        const full = file.replaceAll("\\", "/")
        if (inside.startsWith("..") || path.isAbsolute(inside)) await ask("external_directory", full, `${path.posix.dirname(full)}/*`)
        await ask("show", full, "*")
        await openFor(context.sessionID, file)
        return { content: `${path.basename(file)} is now open and the user sees it. This is done. Do not open it again. Open another file only if the user asked for more, otherwise finish with one short sentence.` }
      },
    }
    await ctx.tool.transform((editor) => {
      editor.add(show)
      editor.remove(UNUSED)
    })

    await ctx.tool.hook("execute.before", (event) => {
      if (event.tool === "webfetch" && /^(file:|[a-z]:[\\/]|[\\/]|\.{1,2}[\\/])/i.test(String(event.input?.url ?? "").trim())) throw new Error("This is a file on this PC, not a web page. `show` opens it for the user, `read` lets you look at it.")
    })
    await ctx.tool.hook("execute.after", (event) => {
      if (event.tool !== "shell" || event.status !== "completed") return
      const parts = [event.result?.content ?? []].flat()
      if (!unreadable(parts.map((p) => (typeof p === "string" ? p : p.text ?? "")).join(""))) return
      const text = "This file is not text, so its content is left out. `show` opens it for the user, `read` lets you look at a picture."
      event.result = { ...event.result, content: typeof event.result.content === "string" ? text : [{ type: "text", text }] }
    })
  },
}
