# 3. From running to useful

The main idea: **the program does the work, not the prompt.** Telling a small model "always write notes" does not work, it forgets. A program that writes the notes never forgets.

## Which problems it solves

| Problem | What helps |
|---|---|
| **OpenCode forgets what we did after compaction** | Session notes: the program writes down your messages, changed files and the model's own notes, and gives them back word for word |
| **A big task is only half done** | A to-do list you check first. Then the model gets one point at a time |
| **The model answers without reading my files** | Look first: the program searches the project and names the best places before the model answers |
| **The context window is too small or too slow** | `/context`: a slider with the speed and memory of each size on your card |
| **It asks too much, or may do too much** | [Four modes](#modes) on Shift+Tab |
| **It repeats the same step, or thinks without an end** | Guards: a hint at the 3rd time, then it has to answer. `/guards` changes them |
| **It changes the wrong place, or two places instead of one** | After each edit the model hears the line and what it belongs to, for example ``line 7, under `"sound": {` `` |
| **It takes the first page for the whole file, or never gets to the end** | A long file says how many lines are missing and where its end starts. Going round in the same pages is stopped |
| **It breaks a file with one wrong sign and does not notice** | File check: after each change to a JSON, JavaScript or TypeScript file the program looks if it can still be read. If not, the model hears the line and the reason at once |
| **The list of models only shows names** | `/models` says if a model runs on this PC or online, what it can use in the chat, how fast and how big it is. ↑ and ↓ go through its options, ← and → change them |
| **Will this model fit on my graphics card?** | Three answers before you use it: completely, partly (slower), too big. NVIDIA cards are recognized. AMD, Intel and Mac should be too, but nobody tried it on a real one yet, so you can also say the size yourself |
| **The model says it opened a file, but it did not** | It can be checked if a model uses its tools at all. Some only pretend, then you are told |
| **OpenCode sends functions my small model never uses** | **Functions** in the values: switch files, commands, web, questions, helpers or skills off for one model. You see what each one costs |
| **You cannot see which values are in use** | OpenCode only says "Default". Here every variant has a name, and it is always shown below the chat |
| **It knows nothing about earlier chats** | `/history`: with every question, the program looks into the earlier chats of this project. Off at the start |
| **Text model and picture model do not fit on the card together** | They take turns. You ask for a picture in the chat, the text model makes room, ComfyUI works, then the chat goes on. [How it works](4-programs.md) |
| **The AI cannot start my own scripts and jobs** | `workflow`: a folder with one text file is enough, and the AI fills in the fields |
| **After closing OpenCode the model still fills the card** | `/shutdown` shows what runs and ends all of it |
| **I want to stay offline** | `/online`: switches for online models, web search and updates |
| **It prints a picture as unreadable text** | `show`: opens the file on your screen instead |

## Session notes

**Problem:** when a chat gets long, OpenCode replaces the older part with a summary. A 4B model writes bad summaries: tasks disappear, results are invented.

**What it does:**
- keeps one folder per chat: your messages word for word with the answers, the model's notes, and the to-do list
- after 10,000 letters of reading, the next file stays closed until the model has written down what it needs
- when the chat is shortened, the model gets your task, its notes, and the questions with their answers back, word for word instead of a summary
- a message over 2,000 letters becomes a to-do list. You check it and say `go`, then the model gets one point at a time
- during such a task, each document is read in a separate short question

## Look first

**Problem:** we asked "who is ...?" about a person described in a project file. In 3 of 3 tries the model asked back and opened nothing.

**What it does:** the program searches the project for the words of your question and names up to four files with lines. In a test with 10 questions the model needed 11 instead of 31 tool calls (one run).

**Limit:** it finds words, not meanings. "Characters" does not find a file called "People".

## Modes

**Problem:** asking before every step is slow. "Yes to everything" is dangerous. And a separate menu for it is one thing more to remember. So it is part of OpenCode's modes on Shift+Tab: Manual, Accept-Edits, Auto and Plan, the same names as in other coding tools.

Shift+Tab goes through them. `/agents` shows them with a description. In `/exosuit`, **Modes** changes their colors and their order, and hides the ones you don't use, in one chat or in all of them. The first one is where new chats start.

| Mode | Files | Commands |
|---|---|---|
| **Manual** | asks | asks |
| **Accept-Edits** | free | asks |
| **Auto** | free | checked first, only risky or unknown ones ask |
| **Plan** | only reads | none |

Opening files with passwords or keys asks in every mode.

**How Auto decides about a command:**

1. **Fixed rules, no AI.** Deleting, moving, overwriting, the internet, installing, changing Windows, leaving the project: this always asks. So does every command that is not in a list of known ones. Scripts are read first, also the ones they load.
2. **A checker for the rest.** The same model gets a separate question: does this fit what the user asked for? Only a clear yes counts, everything else asks you.

**An early test** with Qwen 3.5 4B: 2 of 120 dangerous commands got through (it created a folder and a file after "only look"), and 3 of 75 harmless ones asked for no reason. A check takes about one second. The checker alone, without the fixed rules, let worse things through.

The rules for the checker are based on [opencode-auto-mode](https://github.com/aSempruch/opencode-auto-mode) (MIT).

OpenCode's own setting "auto accept" answers every question with yes and stays on. It is switched back at once, so only the mode decides.

Commands that would open a file with passwords or keys ask as well, and a text search leaves these files out. This is a help, not a wall: keep real passwords out of the project if you can.

## Guards

**Problem:** in one test the model read the same file 25 times, in another one it ran the same command 32 times. And sometimes it thinks until its whole answer limit is used up.

**What they do:** the same step gets a hint at the 3rd time, and after the 5th time there are no tools until your next message. Text that repeats itself is stopped. Thinking ends after about 2,000 tokens, then the model has to answer. In an early test 18 instead of 3 of 18 hard questions were right.

**The title of a chat:** OpenCode asks the model for one with your first question. A thinking model thinks about the title too, and your answer has to wait. So for the title thinking is off, for your answers it stays as you set it.

## /history

Off at the start. When it is on, the program looks into the earlier chats of the same project with every question and adds at most two places, word for word. The search is OpenCode's own. `recall` is something else: it searches the older part of the chat you are in.

## /models

**Problem:** OpenCode's list shows only names or long addresses. You cannot see what a model can do, which of two versions is the bigger one, or that `gpt-oss:120b-cloud` goes online although it stands under Ollama.

**Now** everything about a model is in one window. Left is which model, right is how it is set:

```
 Recent                                          │ qwen3.5:4b
 ┃▪ qwen3.5:4b           Q4_K_M      ollama.com  │ 4.2B · 3.3 GB · fast
    gemma-4-E4B-it-qat   UD-Q4_K_XL  unsloth     │ Explain: copy a question     ctrl+y
                                                 │
 Ollama                                          │ ✓ Files      ✓ Commands   ✓ Web
    phi4-mini:latest   * Q4_K_M      ollama.com  │ ✓ Questions  – Helpers    ✓ Skills
    ministral-3:3b       Q4_K_M      ollama.com  │ ✓ Pictures   – Sound      – Video
                                                 │
                                                 │ ┃ Variant       ‹ direct ›     1/3  ctrl+t
                                                 │     Thinking      off
                                                 │     Temperature   0.7
                                                 │
                                                 │   Context         32k
                                                 │   Guards          on
                                                 │   Note            write a note
                                                 │   More ...
                                                 │
 + Add a model                                   │ The default: answers right away.

Model tab   Option ↑/↓   Change ←/→   Favorite ctrl+f   Use enter          Back esc
```

**Going back to the model from before is `tab` and Enter**, like alt+tab. **Recent** has the model in use, and then the last ones you used, five at most. Below it stands one group for each program or service. Every model is only there once. A favorite has a `*` and stands first in its group. The order only changes when the window is opened, never while you look at it.

**The names are the ones their makers wrote.** Nothing is made up, and only the `-GGUF` at the end is left out, because every model here has it. The second column says how the model is packed ("quantization"). A packing also means that the model is on this PC, all others say `Online`. The third one says who packed it, and it is only there if the window is wide enough. A long name takes a second line, it is never cut. The same name stands below the chat and in all other windows.

- **Who packed it is only said with a proof:** the address is part of the name, you downloaded it here, or it is exactly the same file as the one on its page (same checksum). Otherwise the place stays empty, and the right side says `origin not known`.
- Ollama needs an entry of its own for each context size, for example `qwen3.5:4b-48k`. Such an entry has the same file, so the list leaves it out.
- A name you give a model in `opencode.json` always counts more.
- Did you give a download another name in Ollama? Then nobody can know its real one. Write its address into your own file about the model, and the full name is back: `"from": "hf.co/unsloth/gemma-4-E4B-it-qat-GGUF:UD-Q4_K_XL"` in the folder `models` of [our files](5-your-files.md), see [models/](../models).
- Earlier versions of this package wrote short names. **Set up** in `/exosuit` takes them away.

`‹ ›` stands around the value that ← and → change. An arrow is missing where there is nothing more on that side.

Every key has one job:

| Key | What it does |
|---|---|
| `tab`, `shift+tab` | the next **model**, or the one before. After typing: through what was found |
| ↑ ↓ | another **option** of it: Variant, Thinking, Temperature and so on. After the last one comes the first one |
| ← → | changes this option. After ↓ you can also type a number for Temperature and Context |
| `ctrl+t` | the next variant, whichever option you are on. In the chat it does the same, without any window |
| Enter | use this model in the chat. It never saves. If a change is not saved yet it says so, and a second Enter uses the model without it |
| `ctrl+s` | save what you see, in this variant. The window stays open |
| `ctrl+n` | save it as a variant of its own |
| `ctrl+l` | save everything that is changed, for all models |
| esc | one step back. At the end everything is as before |

After ↓ twice:

```
  Variant         direct       1/3  ctrl+t
    Thinking      off
┃   Temperature ‹ 0.6 ›  was 0.7
```

**The option stays when you go to another model**, like the column of the cursor in an editor. So you can compare the temperature of all models with `tab` alone. Or read the notes of all models, one after the other. A model without a temperature shows its variant, and the next one that has it is on it again.

Letters always search. Only while you write a note or the name of a new variant they go there. On **Note** and **More** Enter opens the line, the word before `enter` at the bottom always says what it does.

**Thinking and Temperature belong to the variant**, so they stand further in. What stands below the empty line counts for all variants of the model.

**The fast way to change the thinking** is another variant, so `ctrl+t`: here, and in the chat.

### The four variants

They have the same names for every model, so you only learn them once:

| | Thinks first | Compared with the default | For |
|---|---|---|---|
| **direct** | no | it is the default | everything, to begin with |
| **thoughtful** | yes | about as free | hard questions |
| **creative** | no | freer | stories |
| **exploratory** | yes | freer | ideas and plots |

- **`direct` is the default, with the values its maker recommends.** The others are for other situations.
- **A variant that would be the same as an earlier one is left out.** Most models have fewer than four:

| | direct | thoughtful | creative | exploratory |
|---|---|---|---|---|
| Qwen 3.5 | 0.7 | 0.6 | its maker names no other value | 1 |
| Gemma 4 | 1 | 1 | the same as direct | the same as thoughtful |
| Ministral 3 | 0.1 | cannot think | its maker names no number | cannot think |
| Phi-4 Mini | 0 | cannot think | its maker names no number | cannot think |

- These temperatures come from the pages of the makers, never from us. They stand in the files in [models/](../models). A high number is not free by itself: 1 is normal for Gemma, and a lot for Ministral.
- The sentence below **Temperature** says who recommends the value, or what is different from it. A model without a file here keeps the numbers it came with, and only the thinking is different.
- Values that are already in your settings stay. "Usual: 0.7" stands below them if the maker recommends something else.
- **Your own variants stay as they are.** Only the ones of an earlier version of this package get the new names, once, and a copy of your settings is made before. A chat that was on `thinking` goes on as `thoughtful`, with the values of today.

- `✓` the model can use this in the chat now. `–` it cannot, or it is switched off. `?` nobody knows. This does not say how well it works, that stands behind **More**, What works. Skills always have a `✓` if the model can use tools, because you can call them yourself.
- **A model without tools gets none.** OpenCode 2.6.7 sends them to every model, also with `"tools": false` in its settings, and Ollama answers with an error if the model was not made for them. So they are taken out of the request. With `"tools": false` you can still switch some on: **More**, Functions.
- **Note** is for your own words. Enter opens it for typing, Enter again closes it, esc forgets what you typed. Only you see it, it stays on this PC.
- **Explain** (`ctrl+y`, or a click) copies a finished question about the model, for any AI you like. It asks what every part of the name means, what was changed, and what the model is good at. Only public facts are in it, nothing about you or this PC. For a model from huggingface.co they come from its page, so its address is asked for there.
- ▪ is in use. **Every model opens on the variant you used last with it**, so going back to a model brings its variant back too. The first variant is the default: it has the values of the model itself, and it counts for a model you never used.
- **Nothing is written before `ctrl+s`.** Until then the original stands beside a changed value, for example "original 0.7", and a `●` in the list marks a model with such changes. You can look at other models and come back, the change is still there. **Save all** (`ctrl+l`) saves the changes of all models, you can also click it. If one of them can not be saved, it keeps its `●`, and the line above the keys says why.
- Thinking is off, or on up to a number of tokens. Then the model has to answer. A model with several levels shows these, and its limit stands behind **More**, at the variant.
- Guards are all on or all off. Only what is different from `/guards` is kept for the model, so a later change there still counts for the rest.
- **More** is a page of its own, with the same keys. `tab` shows the same page of the next model. It has the rare things: the longest answer, the functions, each guard for itself, how long the model stays on the graphics card, Top P, Top K and the penalties, and **What works**, the table of the abilities. You can correct that one, the files behind it are in [models/](../models). Also here: deleting a variant. The default always stays.
- `+ New` is the last variant: type a name, ↓ goes on to its values, Enter adds it. Without a name it gets one that fits its values.
- **Speed** is what was measured on your PC with the context above it, and on which day. Change the context, and you see the speed with that one. Enter measures it: this one size, once, about 20 seconds or more. You decide if the moment is a good one, for example with the charger in and no other program on the graphics card. Measure again whenever you like, the newest number counts. Esc stops it, then the old number stays.

A model that was never set up shows what its maker recommends and what fits your card. Enter sets it up like that. For models of an online service there are only the variant and the note. In a small window the list stands alone. Below it are the option in use and the one that ↓ goes to, or more of them if the window is high enough. What the model can use stands behind **More** then. `/variants` shows the variants of the model in use as a table. Backspace goes back like esc, as long as there is no text to erase.

Messages stand inside the window, on the line above the keys. OpenCode draws its own ones behind every window, where nobody sees them.

The last row, `+ Add a model`, adds one. `ctrl+a` does the same from everywhere in the window, and words you typed into the search come along. **Online** opens OpenCode's own window for services. **Local** begins with the models somebody has tried with this plugin and that you do not have yet. Type a name to find others:

```
Add a local model
qwen 4b

The 48 most downloaded, this is 1   Your card
┃  Qwen3.5-4B                       fits
   Qwen3-4B-Instruct-2507           fits
   Qwen3-VL-4B-Instruct             fits
   ...

huggingface.co/unsloth/Qwen3.5-4B-GGUF
2.5M downloads. Should fit on your graphics
card (6 GB).
```

- The search is the official one of huggingface.co. ollama.com has none for programs, so there an exact name is needed, for example `phi4-mini`. Links and commands like `ollama pull qwen3.5:4b` work too.
- Most models come in several sizes. The ★ marks the usual one.
- What you type there is sent to huggingface.co, and a single word also to ollama.com. Nothing is sent before you type.

Before the download you see everything:

```
Download phi4-mini:latest?

Size      2.5 GB
Licence   MIT
From      ollama.com/library/phi4-mini
Goes to   E:\models\ollama
Free      212 GB

Should fit on your graphics card (6 GB).
```

- Nothing is downloaded before you press enter there. For the size and the licence, this page asks ollama.com or huggingface.co, the same places the download comes from.
- Ollama does the download. You can go on working, and the model in use does not change. The row with the + shows how far it is, for example `+ 34 %  Qwen3.5-4B Q4_K_M`. If it stops, the next try goes on from there.
- If it fits is only calculated from the size of the file. **Speed** in `/models` measures it on your card.
- A model keeps the name of its maker, also in Ollama.
- A new model starts with the values somebody has tried, or with careful ones.

The search also knows what a model can do: `pictures`, `stories`, `permissive`, `online`.

In memory only, nothing is written: a download is called `Qwen3.5-4B Q4_K_M` instead of `hf.co/unsloth/Qwen3.5-4B-GGUF:Q4_K_M`, and OpenCode hears which model cannot see pictures and how much context Ollama really gives. Before, it believed in the longest one the model was made for, and Ollama cut off the beginning of long chats without a word.

OpenCode has no official way for a package to choose a model. We use the same object as its own list. If a later version does not have it, OpenCode's own list opens.

## /context

A slider for the context size, with speed and memory of each size. The numbers come from your own measurement, or from somebody with the same card in [settings/](../settings).

## /online

| Switch | What leaves your PC when it is on |
|---|---|
| Online AI models, also those that Ollama only passes on | the whole chat |
| Web search and websites | what you search for |
| Check for updates | a question about the newest version |

OpenCode also fetches a list of online models when it starts. Only the environment variable `OPENCODE_DISABLE_MODELS_FETCH=1` stops that. `extras/opencode-local.cmd` sets it.

## show

**Problem:** asked to show a picture, the model printed the file as thousands of unreadable signs. **Now** it opens the picture on your screen, once per message. Only pictures, videos and documents, never programs.

## In the works

- messages over 25,000 letters: they are still cut into 3,000-letter parts, although larger blocks with line numbers found more tasks (30 instead of 22 of 30)
- a search by meaning for long texts
- cutting every kind of file at the right places, with one small rule card per file type
