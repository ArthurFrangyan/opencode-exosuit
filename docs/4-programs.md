# 4. llama.cpp, ComfyUI and your own jobs

A small graphics card has room for one big thing at a time. On our 6 GB card a text model of 3.5 GB and a picture model together do not fit. So the programs take turns, and nobody has to close anything by hand.

| Program | What it is for | Who starts it |
|---|---|---|
| **Ollama** | text models | its own start, as always |
| **llama.cpp** | text models, without a program in the background | your first question starts it. It ends a minute after the last OpenCode is closed |
| **ComfyUI** | pictures, video, sound, whatever your workflow does | the first job that needs it. It is closed again when its memory is needed. One you opened yourself stays open |

## How they take turns

1. You ask for a picture. The AI answers with a call of the tool `workflow`.
2. The text model leaves the card. ComfyUI works, and the chat shows how far it is.
3. ComfyUI gives the card back, and the text model is loaded again and goes on.

Who comes later waits, also in another chat. Nobody is interrupted, only `esc` stops something. Jobs you start on the page of ComfyUI, or from a `shell` command that uses ComfyUI's address, count too: OpenCode opens ComfyUI by itself when needed and gives it its turn on the card.

This is the part **Taking turns**. It is off at the start, connecting ComfyUI switches it on. llama.cpp and `/shutdown` need it too: `/exosuit`, **Help**.

## Connect ComfyUI

`/exosuit`, **Programs**, **ComfyUI** looks for it on this PC. You can also type its folder. What changes: one small folder `exosuit` in ComfyUI's `custom_nodes`, and one file of ours that says how your ComfyUI is opened. **Disconnect** takes both away again.

So far tried with the portable version for Windows. The desktop apps are found, but nobody has tried a job with them yet.

## Workflows: jobs the AI can start

A workflow is a folder with one text file. It can start any program: a script for ComfyUI, a converter, your own tool. Put it into `workflows` in our folder, for example `workflows/free-picture/workflow.md`:

```
about:  makes one picture. Also if the user only says "generate a bridge" or "draw a cat". Not for "write a story about a bridge"
run:    python make.py --prompt {prompt} --folder {project}/pictures
needs:  comfyui
fields:
  prompt: what is seen in the picture, in English

Name the main thing first, then what surrounds it, then the light.
```

| Line | What it means |
|---|---|
| `about` | the AI reads this to choose the right one. Say what it is for **and** what it is not for, each with an example. A small model knows "draw a cat", but not that "generate a bridge" means a picture and "write a story about a bridge" does not |
| `run` | one program with its options, started in the folder of the workflow. `{project}` is the folder that is open in OpenCode |
| `needs` | `comfyui`: ComfyUI has to be open. `card`: the program uses the graphics card itself. `nothing`: it can run beside the AI |
| `limit` | the minutes it may take. Without this line there is no limit |
| `fields` | what the AI fills in, with a short description |
| the text below | how to fill in the fields well. The AI reads it before it starts the job |

- It is read again at every question, so a new workflow works at once.
- It is a command on your PC, so the mode you are in decides if you are asked first.
- If the program writes `3 of 10` or `30%`, the chat shows it. The steps of ComfyUI are seen without that.
- Before a workflow starts, the program asks the model one short question with only your words: do you want this, or a text? A clear "text" stops it. That takes about 2 seconds and works for every workflow.
- A small model often calls a tool with half of the information. Then it hears what is missing, and that nothing was started yet.
- In `/exosuit`, **Workflows**, ← and → switch a workflow on or off. One that is off is hidden from the AI; when all are off, the `workflow` tool disappears.
- Workflows do not restrict ComfyUI. When ComfyUI is connected, the AI can also talk to ComfyUI directly with `shell` (OpenCode opens it when a command or script uses its address) or write a new `workflow.md` in `workflows` for you.
- When no active workflow fits, the AI can read our bundled local guide (`extras/comfyui/GUIDE.md`), inspect your installed models and node inputs directly via ComfyUI's `/object_info` endpoint, and refer to the [official ComfyUI server routes documentation](https://docs.comfy.org/development/comfyui-server/comms_routes).

No workflow comes with the package yet: each one needs its own image model and nodes.

## llama.cpp instead of Ollama

Both work, also side by side. There is **no installer for llama.cpp yet**. This is what you do yourself:

1. Get [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) for your card, and a model as a `.gguf` file.
2. Write a settings file, for example `llama.ini`, with one block for each model:

   ```ini
   version = 1

   [*]
   flash-attn = on
   cache-type-k = q8_0
   cache-type-v = q8_0
   np = 1
   jinja = true

   [Qwen3.5-4B-Q4_K_M]
   model = D:\models\Qwen3.5-4B-Q4_K_M.gguf
   mmproj = D:\models\mmproj-Qwen3.5-4B.gguf
   c = 32768
   ```

3. Tell us where both are, in our `exosuit.json`:

   ```json
   "llama": { "program": "D:/llama.cpp/llama-server.exe", "settings": "D:/models/llama.ini" }
   ```

4. Add it to `opencode.json`. The name of the model is the one in the brackets above:

   ```json
   "providers": {
     "llama": {
       "name": "llama.cpp (this PC)",
       "package": "@ai-sdk/openai-compatible",
       "settings": { "baseURL": "http://127.0.0.1:18080/v1", "apiKey": "a-long-word-you-make-up" },
       "models": {
         "Qwen3.5-4B-Q4_K_M": {
           "capabilities": { "tools": true, "input": ["text", "image"], "output": ["text"] },
           "limit": { "context": 32768, "output": 4096 }
         }
       }
     }
   }
   ```

5. Switch on **Taking turns** in `/exosuit`, **Help**, and start OpenCode again. This part also starts llama.cpp.

The `apiKey` is needed: without one, every web page in your browser could use your model.

## /shutdown

Closing the window of OpenCode does not end everything: its part in the background and the model go on for a while. `/shutdown` shows what runs and ends all of it: the other windows, llama.cpp, ComfyUI and OpenCode itself. Ollama stays open, without a model. If something is still working, you choose: wait for it, or stop it now. Your chats are kept.
