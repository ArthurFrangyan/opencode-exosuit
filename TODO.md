# To do

One step at a time, from top to bottom. A step is done when it was tried on a real screen, not only in a test.

## 1. Settings from inside OpenCode

- [x] Sliders for context and temperature: steps that grow, arrows, and typing a number
- [x] Thinking: only the levels the model really has (Ollama knows them)
- [ ] Levels by hand, for models where Ollama does not know them
- [x] Working setting (every change, survives a restart) and saved setting (only with "save")
- [x] Show which setting is in use, and if it was changed
- [x] Two starting variants for a new setting: strict and creative. Say that they are only starting values
- [x] Variants: see what they do, add, change, delete
- [ ] `strict` and `creative` with numbers that fit the model, after the temperature test (0.2, 0.3, 0.7, and the maker's value)
- [ ] "More values" for rarely used ones, such as the answer limit (4,096) and `top_p`

## 2. Sharing

- [x] One file per setting, with the name of the person
- [x] Only harmless values are taken from other people's files
- [x] Export: says where the file belongs
- [x] Import: from a file or pasted text, shown before it is added
- [ ] "Suggested" settings, chosen in the project. Favorites stay on the own PC
- [x] Change or delete an own saved setting

## 3. Before the first upload

- [x] Replace `OWNER` with the GitHub name
- [x] README: what `/exosuit` changes
- [x] Try `install.ps1` on a PC where nothing is installed (GitHub does it on every change)
- [x] Look for private words once more

## 4. Later

- [ ] Start with the model that was used last. Now it is always the one from "Set up this PC", or the one in `opencode.json`
- [ ] Stop thinking after about 2,000 tokens (18 instead of 3 of 18 hard questions right)
- [ ] Guard against loops: the same file was read 25 times
- [ ] Sort the settings by the memory of the graphics card, also for AMD, Intel and Mac
- [ ] Context suggestions for other card sizes (only 6 GB is measured)
- [ ] Search by meaning for long texts
- [ ] Cut every kind of file at the right places, with a small rule card per file type
- [ ] Harder test samples: connect several places in a story
- [ ] Try it on Mac and Linux
