// Opens a program that goes on when OpenCode ends, and shows no window. `over` is called when it ended, or when it could not be opened.
import { spawn } from "node:child_process"

// Windows: with `detached` a program gets no console at all, so every small program it starts itself gets a window of its own. ComfyUI starts several (pip, git), and they flash up.
// Without `detached` all of them share one hidden console, but the program ends together with OpenCode. So PowerShell opens it and leaves: a hidden console, and nobody's child.
const OPEN = `$i = New-Object Diagnostics.ProcessStartInfo $env:EXOSUIT_PROGRAM, $env:EXOSUIT_OPTIONS
$i.WorkingDirectory = $env:EXOSUIT_FOLDER; $i.UseShellExecute = $false; $i.CreateNoWindow = $true
'EXOSUIT_PROGRAM', 'EXOSUIT_OPTIONS', 'EXOSUIT_FOLDER' | ForEach-Object { $i.EnvironmentVariables.Remove($_) }
[Diagnostics.Process]::Start($i).Id`
const LOOK = 1000 // ms

// The rules of Windows for one option: \ counts double only before "
export const quote = (option) => (/^[^\s"]+$/.test(option) ? option : `"${option.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1")}"`)

const runs = (pid) => {
  try {
    return process.kill(pid, 0)
  } catch (error) {
    return error.code === "EPERM"
  }
}

function plain(program, options, { cwd, env }, over) {
  const child = spawn(program, options, { cwd, env, detached: true, stdio: "ignore", windowsHide: true })
  child.on("error", over).on("exit", over)
  child.unref()
}

export function open(program, options, { cwd, env }, over = () => {}) {
  if (process.platform !== "win32") return plain(program, options, { cwd, env }, over)
  const values = { EXOSUIT_PROGRAM: program, EXOSUIT_OPTIONS: options.map(quote).join(" "), EXOSUIT_FOLDER: cwd }
  const shell = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", OPEN], { cwd, env: { ...env, ...values }, stdio: ["ignore", "pipe", "ignore"], windowsHide: true })
  let said = ""
  let done = false
  const next = () => {
    if (done) return
    done = true
    shell.stdout?.destroy()
    shell.unref()
    const pid = Number(said)
    if (!pid) return plain(program, options, { cwd, env }, over) // no PowerShell, or a company does not allow it: better with windows than not at all
    const look = setInterval(() => runs(pid) || (clearInterval(look), over()), LOOK)
    look.unref()
  }
  shell.stdout.on("data", (text) => /\d\s/.test((said += text)) && next()) // not first at "close": the program holds this end too, until it ends
  shell.on("error", next).on("close", next)
}
