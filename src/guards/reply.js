// Watches the reply of a local model while it comes in. When the thinking is too long or turns in circles, it is
// stopped, and the model has to answer from its thoughts so far. The user sees one normal reply.
import { repeating } from "./repeats.js"

const STOP = "Stop thinking here. Do not calculate or check anything again. If you still need a tool, call it now. Otherwise write only your final answer, as short as the task allows."
const ROOM = 5700 // thoughts and answer together, OpenCode keeps 6,000 tokens free for them
const CHECK = 200 // look for repeats after so many new letters

const thought = (delta) => delta?.reasoning ?? delta?.reasoning_content ?? ""
const line = (value) => new TextEncoder().encode(`data: ${typeof value === "string" ? value : JSON.stringify(value)}\n\n`)
const piece = (delta, end = null) => ({ id: "guards", object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: "", choices: [{ index: 0, delta, finish_reason: end }] })

// The parts of a streamed reply, one after the other.
async function* parts(reader) {
  const decoder = new TextDecoder()
  let rest = ""
  while (true) {
    const { done, value } = await reader.read()
    rest += done ? decoder.decode() : decoder.decode(value, { stream: true })
    const lines = rest.split("\n")
    rest = done ? "" : lines.pop()
    for (const l of lines) if (l.startsWith("data:")) yield l.slice(5).trim()
    if (done) return
  }
}

export function watched(response, { url, headers, body, cap, text }) {
  const stop = new AbortController()
  let reader = response.body.getReader()

  // Passes the reply on. Gives back the thoughts and the reason when the thinking has to be stopped.
  async function* pass(mayStop) {
    let thoughts = "", count = 0, answer = "", seen = 0, step = false
    for await (const data of parts(reader)) {
      let delta
      try { delta = JSON.parse(data).choices?.[0]?.delta } catch {}
      const t = thought(delta)
      if (t) [thoughts, count] = [thoughts + t, count + 1]
      if (!answer && delta?.content) seen = 0
      answer += delta?.content ?? ""
      if (delta?.tool_calls) step = true
      yield line(data)
      if (step) continue // a step has begun, never cut it
      if (!answer && mayStop && cap && Math.max(count, thoughts.length / 4) >= cap) return { thoughts, why: `after ${cap} tokens` }
      const now = answer || thoughts
      if (!text || now.length - seen < CHECK) continue
      seen = now.length
      if (answer && repeating(answer)) {
        await reader.cancel()
        yield line(piece({ content: "\n\n[Stopped: the same text was repeated again and again.]" }))
        yield line(piece({}, "stop"))
        yield line("[DONE]")
        return
      }
      if (!answer && mayStop && repeating(thoughts)) return { thoughts, why: "the same thoughts came again and again" }
    }
  }

  async function* reply() {
    const stopped = yield* pass(true)
    if (!stopped) return
    await reader.cancel() // the model stops at once
    yield line(piece({ reasoning: `\n\n[Thinking stopped: ${stopped.why}]` }))
    const { max_tokens, max_completion_tokens: most = max_tokens ?? ROOM, ...rest } = body // OpenCode uses the longer name. If both are sent, Ollama only takes that one
    const messages = [...body.messages, { role: "assistant", content: `My thoughts so far:\n${stopped.thoughts}` }, { role: "user", content: STOP }]
    const next = await fetch(url, {
      method: "POST",
      headers,
      signal: stop.signal,
      body: JSON.stringify({ ...rest, messages, reasoning_effort: "none", max_completion_tokens: Math.min(most, ROOM - (cap || 2000)) }),
    })
    if (!next.ok) throw new Error(`The model did not answer after its thinking was stopped (${next.status}).`)
    reader = next.body.getReader()
    yield* pass(false)
  }

  const flow = reply()
  return new Response(
    new ReadableStream({
      async pull(out) {
        try {
          const { done, value } = await flow.next()
          if (done) out.close()
          else out.enqueue(value)
        } catch (error) {
          out.error(error)
        }
      },
      async cancel() { // the user pressed esc
        stop.abort()
        await reader.cancel().catch(() => {})
      },
    }),
    { status: response.status, headers: response.headers },
  )
}
