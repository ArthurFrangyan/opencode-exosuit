# 5. Your files

What this package changes on your PC, where everything is, and how you get rid of it.

## What "Set up" changes

Only where you have nothing of your own yet. You see the list first, and your old settings are copied before.

| Where | What |
|---|---|
| `opencode.json` | values to start with for your models, which model new chats start with, when long chats are shortened, how long a result may be, what needs a question first. Ollama as a provider, if you use it |
| OpenCode's folder | one file for each mode in `agents`, and `commands/remember.md` |
| `exosuit`, beside the chats of OpenCode (usually `~/.local/share/opencode/exosuit`) | our own files: your choices, notes of your chats, a notebook, your workflows, backups |
| Ollama, if you use it | a small entry for each context size, for example `qwen3.5:4b-32k`. It uses the same model file, so it takes no extra space |
| ComfyUI, only after you connected it | one small folder `exosuit` in its `custom_nodes` |

Who has used the first version still has our files in `~/.opencode-exosuit`. They stay there.

## Your choices

They are in one small file, `exosuit.json`. Every part can be switched off there, or in `/exosuit` under **Help**:

```json
{
  "parts": { "session-notes": true, "look-first": true, "modes": true, "models": true, "variants": true, "functions": true, "guards": true, "history": true, "show": true, "context-size": true, "online": true, "workflow": true, "controller": false }
}
```

`controller` is the part that lets ComfyUI and the AI take turns, and that starts llama.cpp. Connecting ComfyUI switches it on.

## Another place

For example a second drive: `/exosuit`, **Storage**. Your files can come along, and the old ones are never deleted. The same in `opencode.json`:

```json
"plugins": [{ "package": "github:ArthurFrangyan/opencode-exosuit", "options": { "home": "D:/brain" } }]
```

## What goes online

The package sends nothing by itself, and there are no statistics. These things use the internet:

| When | What is sent, and where |
|---|---|
| You search for a model in **Add a model** | what you typed, to huggingface.co. A single word also to ollama.com |
| You choose a model that runs online | the whole chat, to that service. `/online` hides these models |
| The AI searches the web | the words it searches for. `/online` switches it off |
| OpenCode starts | OpenCode itself fetches its list of online models. Only the environment variable `OPENCODE_DISABLE_MODELS_FETCH=1` stops that |

The notes of your chats are normal text files in our folder, under `chats`. They stay on your PC.

## Removing it

1. You connected ComfyUI? `/exosuit`, **Programs**, **ComfyUI**, **Disconnect**. Otherwise the small folder stays in its `custom_nodes`.
2. You let the AI choose skills? Set **Skills** back to "you call them" in the functions of the model. Otherwise the line `{ "action": "skill", "resource": "*", "effect": "allow" }` stays in `permissions` of `opencode.json`, and all models get the list of skills.
3. `opencode plugin remove github:ArthurFrangyan/opencode-exosuit`

Your chats keep working. The modes are normal files in OpenCode's folder `agents`, so they stay too. If you delete them, OpenCode moves a chat to its own mode Build when you write in it. Careful: **Build changes files without asking.**

Want everything as before? The backup of your settings is in our folder, under `backups`.
