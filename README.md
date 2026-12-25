# opencode-exosuit

**OpenCode plugins and setup for small local LLMs.** It makes models like Qwen 3.5 4B on Ollama more useful on a 6 GB GPU: session memory, context window control, search before answering, permission levels, and a switch for online services.

The model stays small. What changes is everything around it, like a suit that makes the person inside stronger.

> Early version. So far tested on Windows 11 with an RTX 2060 (6 GB) and OpenCode 2.6.7. **You have another card, model or system? You are very welcome to join in:** [CONTRIBUTING.md](CONTRIBUTING.md)

## Install

**OpenCode and Ollama are already there:**

```
opencode plugin add github:ArthurFrangyan/opencode-exosuit
```

**New Windows PC:** this installs what is missing (Ollama, the model, OpenCode) and asks before it starts.

```powershell
irm https://raw.githubusercontent.com/ArthurFrangyan/opencode-exosuit/main/install.ps1 | iex
```

Never run a script you have not read: [install.ps1](install.ps1) is short, and `.\install.ps1 -DryRun` only shows what it would do.

Then start `opencode`, type `/exosuit` and choose **Set up this PC**. You see every change first. It makes a backup and never overwrites what you set yourself.

> **Do this before your first question.** A new OpenCode starts with a free **online** model, so your chat would leave your PC. The setup changes that to your local model. The name of the current model is always shown below the input field.

Later, **Choose a setting** in the same menu shows what others use, for example for your model or your card. Nothing fits? **Change values** has sliders for context, temperature and thinking, and `s` saves them as your own setting, which you can [share](CONTRIBUTING.md). **Variants** explains the variants of your model and lets you add, change and delete them.

**What "Set up this PC" changes**, only where you have nothing of your own yet:

| Where | What |
|---|---|
| `opencode.json` | Ollama as a provider, tested values for your models, which model new chats start with, when long chats are shortened, how long a result may be, what needs a question first |
| OpenCode's folder | `agents/build.md`, `agents/plan.md` and `commands/remember.md` |
| `~/.opencode-exosuit` | our own files: your choices, notes of your chats, a notebook, backups |
| Ollama | a small entry for each context size, for example `qwen3.5:4b-32k`. It uses the same model file, so it takes no extra space |

## Which problems it solves

| Problem | What helps |
|---|---|
| **OpenCode forgets what we did after compaction** | Session notes: the program writes down your messages, changed files and the model's own notes, and gives them back word for word |
| **A big task is only half done** | A to-do list you check first. Then the model gets one point at a time |
| **The model answers without reading my files** | Look first: the program searches the project and names the best places before the model answers |
| **The context window is too small or too slow** | `/context`: a slider with the speed and memory of each size on your card |
| **It asks too much, or may do too much** | `/permissions`: ask everything, reading is free, allow everything |
| **I want to stay offline** | `/online`: switches for online models, web search and updates |
| **It prints a picture as unreadable text** | `show`: opens the file on your screen instead |

## Commands

| Command | What it does |
|---|---|
| `/exosuit` | Choose a setting or change its values, add variants, set up this PC, measure your card, switch parts on and off |
| `/context` | Context size of the current model |
| `/permissions` | What the model may do without asking |
| `/online` | What may use the internet |
| `/remember <fact>` | Saves one fact for later chats |

Your choices are in one small file, `~/.opencode-exosuit/exosuit.json`:

```json
{
  "setting": "exosuit-careful-worker",
  "parts": { "session-notes": true, "look-first": true, "permissions": true, "show": true, "context-size": true, "online": true }
}
```

`setting` is the one you chose last. All of them are in [settings/](settings).

## How we got here

1. [From zero to running](docs/1-from-zero.md): downloads, a second drive, a launcher
2. [Tuning the model](docs/2-tuning.md): settings, measurements, and what did **not** help
3. [From running to useful](docs/3-useful.md): why each plugin exists and how it works

## Try your own model

The [test samples](samples) ask every model the same questions, so results can be compared:

```
npm run try -- qwen3.5:4b
```

## Good to know

- The plugins themselves never go online. The notes of your chats are normal text files in `~/.opencode-exosuit/chats`.
- Remove it with `opencode plugin remove`. The backup of your settings is in `~/.opencode-exosuit/backups`.
- Mac and Linux: the automatic tests pass there, but nobody has used it on a real one yet. Tell us how it goes! `install.ps1` is only for Windows.
- Not affiliated with OpenCode, Ollama or Qwen. The models have their own licences.
- Built with a lot of help from AI assistants.

[MIT License](LICENSE)
