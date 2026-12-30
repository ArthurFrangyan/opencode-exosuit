// With the first question of a chat OpenCode also asks for its title, and with the thinking that is set for the chat.
// Qwen 3.5 4B thought about a title for 50 seconds, and the first answer had to wait for that. A title needs no thinking.
// Ollama takes "none" from every model, also from one that never thinks.
export async function withoutThinking(request) {
  const { reasoning, reasoning_effort, ...body } = await request.clone().json()
  const off = new URL(request.url).pathname.endsWith("/responses") ? { reasoning: { effort: "none" } } : { reasoning_effort: "none" }
  const headers = new Headers(request.headers)
  headers.delete("content-length") // the new question has another length
  return new Request(request, { headers, body: JSON.stringify({ ...body, ...off }) })
}
