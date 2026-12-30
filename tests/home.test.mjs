import assert from "node:assert/strict"
import path from "node:path"
import test from "node:test"
import { home, project } from "./fake.mjs"

const folder = home()
delete process.env.EXOSUIT_HOME
const place = path.join(folder, "second-drive")
project(folder, { "opencode/opencode.json": JSON.stringify({ plugins: ["another-plugin", { package: "D:/tools/opencode-exosuit", options: { home: place } }] }) })
const { HOME, NOTEBOOK } = await import("../src/home.js")

test("the place of our files can be chosen in opencode.json", () => assert.deepEqual([HOME, NOTEBOOK], [place, path.join(place, "INDEX.md")]))
