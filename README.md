# wrapped 🎁

your year in claude code, spotify wrapped style. tokens burned, prompts, lines shipped,
streaks, your 3am sessions, and a coding personality you'll want to post.

your stats never leave your machine. the only network call is the slideshow grabbing meme gifs from GIPHY.

## install

```bash
git clone https://github.com/mxsafiri/claude-wrapped ~/.claude/skills/wrapped
```

then in claude code just ask: **"show me my wrapped"**

want a literal `/wrapped` command too?

```bash
mkdir -p ~/.claude/commands && cp ~/.claude/skills/wrapped/commands/wrapped.md ~/.claude/commands/
```

## no claude code? run it directly

```bash
node ~/.claude/skills/wrapped/scripts/wrapped.mjs --handle @you
node ~/.claude/skills/wrapped/scripts/wrapped.mjs --all      # all time
node ~/.claude/skills/wrapped/scripts/wrapped.mjs --demo     # fake data, see the vibe
```

needs node 18+.

## memes 🔥

every big slide has a meme, and it roasts your actual numbers: burn 200M tokens and you get
the flamethrower, burn 2M and you get a hamster eating a snack.

- tiers live in `assets/gifs.json`, one list of GIPHY ids per tier. add more ids for variety.
- each person's pick is seeded by their stats, so friends get different memes and reruns stay the same.
- `--no-gifs` turns them off.
