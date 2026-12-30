# opencode-exosuit

**Makes a small local AI useful in [OpenCode](https://opencode.ai), on an ordinary graphics card.** For models such as Qwen 3.5 4B or Gemma 4 E4B, with llama.cpp or Ollama.

A small model forgets, repeats itself, and changes the wrong line. More rules in its prompt do not help much, it forgets those too. So here **the program does that work, not the prompt**: it takes the notes, searches your files, checks each change and stops the loops. The model only has to do the next step.

[![check](https://github.com/ArthurFrangyan/opencode-exosuit/actions/workflows/check.yml/badge.svg)](https://github.com/ArthurFrangyan/opencode-exosuit/actions/workflows/check.yml)

## What you get

- **Text and pictures on one card.** Ask for a picture in the chat. The text model leaves the card, ComfyUI makes the picture, and the chat goes on. Nothing has to be closed by hand. Any other job works the same way: a folder with one text file is enough. [How it works](docs/4-programs.md)
- **Long chats that do not forget.** When a chat gets too long, the model gets your task, its notes and your questions back word for word, not a summary it wrote itself. [Session notes](docs/3-useful.md#session-notes)
- **Everything about a model in one window.** Which one, what it can do, how much memory it takes, its temperature, its context. Changes are tried first and saved only when you say so. [/models](docs/3-useful.md#models)
- **A model that stays on its way.** The same step three times gets a hint, after five times it has to answer. Thinking without an end is stopped. A change that breaks a file is noticed at once. [Guards](docs/3-useful.md#guards)
- **You decide how much it may do.** Shift+Tab goes from asking before every change to an Auto that checks each command first. [Modes](docs/3-useful.md#modes)
- **It can stay on your PC.** `/online` has one switch each for online models, web search and updates. [What goes online](docs/5-your-files.md#what-goes-online)

[All problems it solves](docs/3-useful.md#which-problems-it-solves), in one table.

## Look inside

**`/models`** — local and online models side by side, with what each one can do, its variants, context size, speed and guards in one place:

![The /models window showing local Ollama models and OpenCode's free online models on the left, and capabilities, variants, context, speed and guards on the right](docs/img/models.png)

**`/exosuit`** — how everything is set right now, and the way to every part:

![The /exosuit start page showing Setup, AI model, Modes, Notes, Workflows, Programs, Storage and Help](docs/img/exosuit.png)

**`/exosuit` → Workflows** — jobs the AI can start for you; ← and → switch each one on or off:

![The Workflows page inside /exosuit showing free-picture switched on and upscale switched off](docs/img/workflows.png)

## What you need

| | We use it with | Should work, nobody has told us yet |
|---|---|---|
| System | Windows 11, 16 GB RAM | Linux, Mac (the automatic tests run there) |
| Graphics card | NVIDIA RTX 2060 with 6 GB | larger NVIDIA cards, AMD, Intel, Apple |
| OpenCode | 2.6.7 | newer ones |
| Runs the model | llama.cpp b13494, Ollama 0.40.25 | |
| Pictures (optional) | ComfyUI 0.49.0, portable | its desktop apps |

**You have something from the right side?** Then you can help a lot, in five minutes: [tell us how it went](CONTRIBUTING.md#try-it-on-your-pc).

## Install

**OpenCode is there already:**

```
opencode plugin add github:ArthurFrangyan/opencode-exosuit
```

Your model runs in **llama.cpp**: [connect it](docs/4-programs.md#llamacpp-instead-of-ollama), so far by hand. In **Ollama**: it is found by itself.

**Nothing is there yet, on Windows:** this script installs OpenCode, Ollama and a model of 3.3 GB. It asks first. Please [read it](install.ps1) before, it is short, and `-DryRun` only shows what it would do.

```powershell
irm https://raw.githubusercontent.com/ArthurFrangyan/opencode-exosuit/main/install.ps1 | iex
```

## The first five minutes

1. Start `opencode` in your project folder and type `/exosuit`. Choose **Set up**. You see every change before it is made, your own settings stay, and there is a backup. **Do this before your first question:** a new OpenCode starts with a free *online* model, so your chat would leave your PC.
2. Type `/models` and choose a model. The right side says if it fits on your card.
3. Ask something about your project.
4. For pictures and other ComfyUI jobs: `/exosuit`, **Programs**, **ComfyUI**. The AI can then use ComfyUI directly from `shell`, or run [a workflow](docs/4-programs.md#workflows-jobs-the-ai-can-start) (← and → in **Workflows** switch each one on or off). None comes with the package yet.

| Command | What it is for |
|---|---|
| `/exosuit` | how everything is right now, and the way to every part. **Help** switches single parts on or off |
| `/models` | choose a model and change how it is set |
| `/variants`, `/context`, `/guards`, `/history`, `/online` | the direct way to one of its parts |
| `/remember <fact>` | keeps one fact for later chats |
| `/shutdown` | ends everything that OpenCode started, also the model on the card |

## Good to know

- **It is an early version.** A 4B model stays a 4B model: good for clear steps, not for planning a large program.
- **Auto is a help, not a wall.** A small model checks the commands, and it makes mistakes. Keep a backup of what matters.
- **You can add and remove it at any time.** Your chats and your own modes keep working. [What it changes, and how to get rid of it](docs/5-your-files.md)

## Guides

1. [From zero to running](docs/1-from-zero.md)
2. [Tuning the model](docs/2-tuning.md): what was measured, and what did *not* help
3. [From running to useful](docs/3-useful.md): every part, why it is there and how it works
4. [llama.cpp, ComfyUI and your own jobs](docs/4-programs.md)
5. [Your files](docs/5-your-files.md): what is changed, where things are, moving and removing

What is new stands in the [changelog](CHANGELOG.md), what is missing in the [to-do list](TODO.md).

## Join in

Everybody can help, most of it without programming: [CONTRIBUTING.md](CONTRIBUTING.md).

Not affiliated with OpenCode, llama.cpp, Ollama, ComfyUI or the makers of the models. Models have their own licences. Built with a lot of help from AI assistants. [MIT License](LICENSE)
