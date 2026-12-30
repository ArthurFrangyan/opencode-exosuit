# What each model can do

One small file for each model. `/models` shows beside the list what the model can use in the chat, and the whole table behind More, What works. The search and **Add a model** use the words.

A model can lose an ability on its way to you. So three things are kept apart:

| | Question | Who knows it |
|---|---|---|
| **trained** | Did its maker train it for this? | this file, `can` |
| **installed** | Does the version on your PC have it? Some packages leave out the part that sees | Ollama |
| **works** | Did somebody try it, and does OpenCode pass it on? | this file, `tried`, and [src/models/abilities.js](../src/models/abilities.js) |

"not tried" means exactly that. Please do not write "good" because it should work.

## A file

| Name | Meaning | Needed |
|---|---|---|
| `model` | The name in Ollama. Changed versions of it use the same file | yes |
| `maker` | Who trained it | yes |
| `for` | What it was made for, in one to three words. The search finds them | yes |
| `about` | One or two sentences, for the page where a model is added. Only what its maker or another source says, and who says it | yes |
| `can` | What it was made for: `pictures`, `text` (in pictures), `screen`, `sound`, `video`, `thinking`, `tools`, `browser`, `python`, `draw`, `speak` | yes |
| `tried` | What somebody tried: `works` is `good`, `partly` or `no`, `note` says what you saw, `date` on which day. It stands only in the file. Also for the tools `files`, `commands`, `web`, `questions`, `helpers`, `skills` | no |
| `variants` | The values for [the four variants](../docs/3-useful.md#the-four-variants). `direct` is the default, the others only say what is different: `temperature`, `top_p` and so on. Only values that somebody recommends: `from` is `maker` if its page does that, `example` if they only stand in its examples. If the maker names nothing for a variant, or the same as for an earlier one, leave it out. `note` is a sentence that a person should see. Thinking needs no value, it follows from the name. Without this, the model keeps its own numbers | no |
| `packages` | Files that were compared with the ones on the page: the checksum of the file, and its address. `/models` only says who packed a model if it finds the checksum here, if the address is part of the name, or if you downloaded it there | no |
| `sources` | Where it says so, first the page of the maker | yes |

`node tools/check.mjs` finds mistakes.

## Your own

Your changes from that page, and your note, go into the folder `models` of [our files](../docs/5-your-files.md). Such a file only needs what is different, and it counts more than the shared one. Only there: `note`, your own words, and `from`, the address of a download that has another name in Ollama now, for example `hf.co/unsloth/gemma-4-E4B-it-qat-GGUF:UD-Q4_K_XL`. Its full name comes from it. The shared files are never changed.
