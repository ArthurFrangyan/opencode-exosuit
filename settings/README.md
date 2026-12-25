# Settings

One file is one setting, and its name starts with the person who made it, for example `exosuit-careful-worker.json`.

In OpenCode, `/exosuit` shows them all under **Choose a setting**. Type a model, a card, `6gb` or a name to find one quickly.

In the same list:

| Key | What it does |
|---|---|
| `ctrl+o` | Add a setting from somebody else: paste its text, or where the file is. You see what is in it first |
| `ctrl+e` | Share one of your own. [How it goes on](../CONTRIBUTING.md) |
| `ctrl+d` | Delete one of your own. A copy stays in `~/.opencode-exosuit/backups` |

Your own is missing? **Change values** in the same menu, then `s`, saves it.

| In the file | Meaning | Needed |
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
| `speed` | measured tokens a second for each context size | no |
| `results` | what was tried, and what came out | no |
