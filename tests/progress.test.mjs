import assert from "node:assert/strict"
import test from "node:test"
import { flows } from "../src/controller/flows.js"
import { progress, read } from "../src/workflow/progress.js"

test("reads how far a program is from the usual ways to say it", () => {
  const said = (line) => { const r = read(line); return r && [r.done, r.total] }
  assert.deepEqual(said("3 of 10  picture.png  12 s"), [3, 10])
  assert.deepEqual(said(" 30%|###       | 3/10 [00:12<00:28,  2.8s/it]"), [3, 10], "a bar: the pieces, not the times")
  assert.deepEqual(said("Downloading 45.5 %"), [45.5, 100])
  assert.deepEqual(said("Epoch 2/5, step 40/200"), [40, 200])
  for (const none of ["waiting", "2026/12/29 is a date", "size 1024/768", "http://127.0.0.1:8188/", "E:/a/3/10/b.png", "version 1.2.3", "took 250%"]) assert.equal(said(none), undefined, none)
})

test("only something that grows is progress", () => {
  let time = 0
  const p = progress((line) => line.endsWith(".png"), () => time)
  const at = (t, text) => { time = t; p.hear(text); return p.state() }
  assert.deepEqual(p.state(), { done: undefined, total: undefined, files: 0, moved: 0, told: false })
  assert.equal(at(1, "waiting 5 s\n").moved, 1, "something new")
  assert.equal(at(2, "waiting 6 s\nwaiting 6 s\n").moved, 1, "the same with another number")
  assert.equal(p.state().told, false, "it does not say how far it is")
  assert.deepEqual(at(3, "C:/one.png\n"), { done: 1, total: undefined, files: 1, moved: 3, told: true })
  assert.equal(at(4, "C:/one.png\n").moved, 3)
  assert.deepEqual(at(5, "1 o"), { done: 1, total: undefined, files: 1, moved: 3, told: true })
  assert.deepEqual(at(6, "f 4"), { done: 1, total: 4, files: 1, moved: 6, told: true }, "in two pieces, and without an end of the line")
  assert.equal(at(7, "\n1 of 4\n").moved, 6)
  assert.deepEqual(at(8, "\r 50%|## | 2/4 [00:01]"), { done: 2, total: 4, files: 1, moved: 8, told: true })
})

test("what ComfyUI does belongs to the only workflow that uses it, and waiting is not standing still", () => {
  let time = 100000
  let job
  const f = flows(() => job, () => time)
  const about = { name: "flow", chat: "c", needs: "comfyui", moved: time, told: false }
  assert.equal(f.hear("1", about).state, "waits", "ComfyUI opens")
  time += 60000
  const began = time
  assert.deepEqual([f.hear("1", { ...about, began }).state, f.list()[0].quiet], ["works", 0])
  job = { id: "p", made: began + 10, page: false, word: "waits", moved: time }
  for (let s = 0; s < 90; s++) (time += 1000), f.hear("1", { ...about, began })
  assert.deepEqual([f.hear("1", { ...about, began }).state, f.list()[0].quiet], ["waits", 0], "the answer in a chat comes first")
  job = { ...job, word: "draws", part: 1, parts: 2, step: 2, steps: 4, moved: time }
  time += 5000
  assert.deepEqual(f.hear("1", { ...about, began }), { id: "1", chat: "c", name: "flow", state: "works", began, ran: 5, usual: undefined, done: undefined, total: undefined, counted: undefined, files: 0, told: true, esc: false, quiet: 5, job: { word: "draws", part: 1, parts: 2, step: 2, steps: 4 } })
  job = { ...job, page: true }
  assert.equal(f.list()[0].job, undefined, "the person started this one in the page")
  job = { ...job, page: false }
  f.hear("2", { ...about, began: time })
  assert.deepEqual(f.list().map((x) => x.job), [undefined, undefined], "nobody can say whose it is")
  f.end("2")
  f.hear("3", { ...about, needs: "nothing", began: time, moved: time })
  time += 9000
  assert.deepEqual(f.list().map((x) => [x.id, x.quiet, !!x.job]), [["1", 14, true], ["3", 9, false]], "a script of its own is not helped by ComfyUI")
  time += 20000
  assert.deepEqual(f.list(), [], "their OpenCode was closed")
})
