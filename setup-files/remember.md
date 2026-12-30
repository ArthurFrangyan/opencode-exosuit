---
description: Save one fact, so it is known in later chats
agent: manual
---
Save this fact: $ARGUMENTS

1. Choose ONE file:
   - A fact about the project of this chat: `AGENTS.md` in the current working directory.
   - A fact about the user (how they like to work): `{{NOTEBOOK}}`.
   Never save it anywhere else.
2. Read that file. If `AGENTS.md` does not exist, create it with the title `# Project notes` and the line `## Facts and decisions`.
3. If the fact is already there, change that line. Otherwise add one line at the end: `- the fact`. No date.
4. Change nothing else. Then say which file you changed and show the line.
