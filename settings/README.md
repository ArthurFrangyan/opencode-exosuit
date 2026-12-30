# Settings

One file is one setting, and its name starts with the person who made it, for example `exosuit-careful-worker.json`.

In OpenCode, `/models`, **More ...**, **Shared settings ...** shows them all. So far they are only for models in Ollama. Type a model, a card, `6gb` or a name to find one quickly. Enter shows what a setting would change and if it fits on your card, and Enter again uses it.

In the same list:

| Key | What it does |
|---|---|
| Enter on **+ New setting** | Make a new one. Everything is filled in, so Enter is enough |
| `ctrl+o` | Add a setting from somebody else: paste its text, or where the file is. You see what is in it first |
| `ctrl+e` | Share one of your own. [How it goes on](../CONTRIBUTING.md) |
| `ctrl+d` | Delete one of your own. A copy stays in the folder `backups` of [our files](../docs/5-your-files.md) |

Only for sharing something is needed: your name, the GB of your card and how well you tried it. You are asked for what is missing, and only then. For yourself, a file with `model` and `context` works.

| In the file | Meaning | Needed for sharing |
|---|---|---|
| `by` | who made it, best your GitHub name | yes |
| `model` | the model in Ollama | yes |
| `memory` | the GB of the graphics card (VRAM), 0 for none | yes |
| `context` | its context in thousands of tokens | yes |
| `tested` | `a lot`, `a little` or `only speed` | yes |
| `name` | a name for the setting. Without one it is called like `qwen3.5:4b, 6 GB` | no |
| `card` | the exact graphics card, so the same card gets the best numbers | no |
| `notes` | what it is good for | no |
| `opencode` | the values for OpenCode, for example the temperature | no |
| `functions` | which built-in functions the model gets to see, for example `{ "helpers": "off", "skills": "hand" }`. It can never allow more than the mode | no |
| `speed` | measured tokens a second for each context size | no |
| `measured` | the day of that, for example `2026-12-25`. It is filled in for you | no |
| `results` | what was tried, and what came out | no |
