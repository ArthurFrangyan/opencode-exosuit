// Starts the program of a workflow and waits for its end.
import { spawn } from "node:child_process"

const MUCH = 200000 // signs kept of what it writes

// A program can have started others. On Windows they go on when only the first one is ended.
function stop(child) {
  if (process.platform === "win32") spawn("taskkill", ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore", windowsHide: true }).on("error", () => child.kill())
  else {
    try {
      process.kill(-child.pid, "SIGKILL")
    } catch {
      child.kill("SIGKILL")
    }
  }
}

// { code, text, seconds, why }. `why` is set if it was stopped: "limit" or "person".
// `hear(text)` gets everything it writes at once.
export function start([program, ...options], { folder, env, limit, signal, hear = () => {} }) {
  const began = Date.now()
  return new Promise((done, fail) => {
    let text = ""
    let why
    const child = spawn(program, options, { cwd: folder, env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUNBUFFERED: "1", ...env }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, detached: process.platform !== "win32" })
    const end = (reason) => {
      why ??= reason
      stop(child)
    }
    const person = () => end("person")
    const timer = limit && setTimeout(() => end("limit"), limit * 60000)
    signal?.addEventListener("abort", person, { once: true })
    if (signal?.aborted) person()
    const over = () => {
      clearTimeout(timer)
      signal?.removeEventListener("abort", person)
    }
    for (const out of [child.stdout, child.stderr]) out.setEncoding("utf8").on("data", (part) => (hear(part), (text = (text + part).slice(-MUCH))))
    child.on("error", (error) => {
      over()
      fail(new Error(error.code === "ENOENT" ? `The program ${program} was not found.` : error.message))
    })
    child.on("close", (code) => {
      over()
      done({ code, why, text: text.replaceAll("\r\n", "\n").trim(), seconds: Math.round((Date.now() - began) / 1000) })
    })
  })
}
