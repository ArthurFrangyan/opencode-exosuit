# 3. From running to useful

The main idea: **the program does the work, not the prompt.** Telling a small model "always write notes" does not work, it forgets. A program that writes the notes never forgets.

## Session notes

**Problem:** when a chat gets long, OpenCode replaces the older part with a summary. A 4B model writes bad summaries: tasks disappear, results are invented.

**What it does:**
- keeps one readable file per chat: your messages word for word, changed files, the model's notes
- after 10,000 letters of reading, the next file stays closed until the model has written down what it needs
- when the chat is shortened, the model gets the exact list back instead of a summary
- a message over 2,000 letters becomes a to-do list. You check it and say `go`, then the model gets one point at a time
- during such a task, each document is read in a separate short question

## Look first

**Problem:** we asked "who is ...?" about a person described in a project file. In 3 of 3 tries the model asked back and opened nothing.

**What it does:** the program searches the project for the words of your question and names up to four files with lines. In a test with 10 questions the model needed 11 instead of 31 tool calls (one run).

**Limit:** it finds words, not meanings. "Characters" does not find a file called "People".

## /permissions

| Level | Meaning |
|---|---|
| Ask everything | before every step |
| Reading is free | looking around is free, changes and commands ask first |
| Allow everything | asks nothing, only until the next start |

What `opencode.json` denies stays denied at every level.

**Why "reading" is checked so closely:** some commands only look harmless. `git show --output=file` writes a file. And a project can name a program in its Git settings, which Git then starts during a simple `git status`. `git clone` does not bring such settings along, but a ZIP file with a `.git` folder does. So the program looks at the complete command and at the project first. If something can start a program, it asks and says why.

It also asks before anything that could show a password file (`.env`, `prod.env` ...) or leave the project, for example through a link. PowerShell and Bash read the same line differently: `cat a.md,.env` is one file in Bash and two in PowerShell. So a command is only free if it is harmless in both. This is a help, not a wall: keep real passwords out of the project if you can.

## /context

A slider for the context size, with speed and memory of each size. The numbers come from your own measurement, or from somebody with the same card in [settings/](../settings).

## /online

| Switch | What leaves your PC when it is on |
|---|---|
| Online AI models | the whole chat |
| Web search and websites | what you search for |
| Check for updates | a question about the newest version |

OpenCode also fetches a list of online models when it starts. Only the environment variable `OPENCODE_DISABLE_MODELS_FETCH=1` stops that. `extras/opencode-local.cmd` sets it.

## show

**Problem:** asked to show a picture, the model printed the file as thousands of unreadable signs. **Now** it opens the picture on your screen. Only pictures, videos and documents, never programs.

## In the works

- messages over 25,000 letters: they are still cut into 3,000-letter parts, although larger blocks with line numbers found more tasks (30 instead of 22 of 30)
- a limit for thinking, and a guard against loops: in one test the same file was read 25 times
- a search by meaning for long texts
- cutting every kind of file at the right places, with one small rule card per file type
