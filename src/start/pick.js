// The window of the system for choosing a folder. Gives back the folder, undefined if nothing was chosen.
//   signal   the person went back in the terminal: then that window closes too
import { spawn } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "pick.ps1")
const WAYS = {
  win32: (title) => ["powershell.exe", "-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, title],
  darwin: (title) => ["osascript", "-e", `POSIX path of (choose folder with prompt ${JSON.stringify(title)})`], // Mac and Linux: written, but not tested yet
}
const other = (title) => ["zenity", "--file-selection", "--directory", `--title=${title}`]

export const pickFolder = (title, signal) =>
  new Promise((done, failed) => {
    const [program, ...rest] = (WAYS[process.platform] ?? other)(title)
    const run = spawn(program, rest, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true, signal })
    let said = ""
    run.stdout.setEncoding("utf8").on("data", (text) => (said += text))
    run.on("error", (error) => failed(signal?.aborted ? error : new Error("The window for folders does not open here. Type the path of the folder instead.")))
    run.on("exit", (code) => (code && code !== 1 ? failed(new Error("The window for folders does not open here. Type the path of the folder instead.")) : done(said.trim() ? path.normalize(said.trim()) : undefined)))
  })
