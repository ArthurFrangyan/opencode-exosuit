// Is this laptop plugged in? "plugged" or "battery". Undefined for a PC without a battery, and if the system does not say it.
import { execFile } from "node:child_process"
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"

const run = async (command, ...options) => (await promisify(execFile)(command, options, { windowsHide: true, timeout: 10000 })).stdout

const ways = {
  // Half a second, so let nobody wait for it.
  async win32() {
    const said = await run("powershell", "-NoProfile", "-NonInteractive", "-Command", "Add-Type -AssemblyName System.Windows.Forms; $p = [System.Windows.Forms.SystemInformation]::PowerStatus; \"$($p.PowerLineStatus) $($p.BatteryChargeStatus)\"")
    if (/NoSystemBattery|Unknown/.test(said)) return
    return /^Online/.test(said) ? "plugged" : /^Offline/.test(said) ? "battery" : undefined
  },
  async linux(folder = "/sys/class/power_supply") {
    const say = (name, what) => readFile(path.join(folder, name, what), "utf8").then((text) => text.trim(), () => "")
    const all = await Promise.all((await readdir(folder)).map(async (name) => ((await say(name, "type")) === "Battery" && (await say(name, "scope")) !== "Device" ? await say(name, "status") : ""))) // "Device": the battery of a mouse
    const batteries = all.filter((status) => status && status !== "Unknown")
    return batteries.length ? (batteries.includes("Discharging") ? "battery" : "plugged") : undefined
  },
  async darwin() {
    const said = await run("pmset", "-g", "batt")
    if (!/InternalBattery/.test(said)) return
    return /'AC Power'/.test(said) ? "plugged" : /'Battery Power'/.test(said) ? "battery" : undefined
  },
}

export const power = async (system = process.platform, ...options) => ways[system]?.(...options).catch(() => undefined)
