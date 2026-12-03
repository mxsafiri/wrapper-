---
name: wrapped
description: Builds the user's Claude Code "Wrapped", a Spotify Wrapped-style year in review of their coding with Claude (tokens burned, prompts, hours, projects, lines written, commits, streaks, peak coding hour, vibe check and a meme coding-personality archetype) as a story-style slideshow they can screenshot and post. Use whenever the user types /wrapped, or asks for their wrapped, year in review, recap, usage stats, "how much did I use claude", tokens burned, or anything like Spotify Wrapped for their Claude Code usage, even if they don't say "wrapped".
compatibility: Claude Code with Node 18+. Reads local logs in ~/.claude/projects (or $CLAUDE_CONFIG_DIR). The script makes no network calls; the slideshow loads meme GIFs from GIPHY (no stats are sent).
---

# Wrapped

Turn the user's local Claude Code history into a loud, meme-heavy year in review.

## Run it

```bash
node "<this skill's folder>/scripts/wrapped.mjs" --handle "<@handle if they gave one>"
```

Useful flags: `--year 2025` for another year, `--all` for all time, `--out <dir>` (default `./claude-wrapped`), `--no-open` to skip opening the browser, `--demo` for fake data, `--no-gifs` to skip the meme GIFs. If the user hasn't told you their handle, run it without `--handle`; don't ask, it slows the moment down.

The script prints a stats summary to the terminal, writes `index.html` (the slideshow) and `stats.json` into the output folder, and opens the slideshow in the browser.

If it exits with "no prompts found", rerun with `--all` and tell the user it's showing all-time stats. If no logs exist at all, say so in one line and offer `--demo`.

## Then hype it up

After it runs, reply with a short recap in the Wrapped voice. This is a hype moment, not a report.

- Lowercase, short lines, 5 to 8 of them. Lead with the archetype reveal.
- Pick the 3 or 4 most impressive or funniest numbers from the summary, not all of them.
- Roast the habits, never the person: "you hit esc 133 times, let claude cook" is good; anything mean about their skill or worth is not.
- Light Gen Z / dev-twitter slang is welcome when it fits ("locked in", "no cap", "touch grass", "it's giving"). One or two per reply, not every line.
- End with: tap through the slides, screenshot the last one and post it.

Example tone:

> you're a certified shipper 🚀
> 146.5M tokens burned. the GPUs filed a noise complaint
> 486 commits and 84K lines. prod is scared of you
> peak hour 9pm, latest session 4:12am on a tuesday. go to sleep
> slides are open in your browser, screenshot the last one and post it

## Privacy rules

- Stats stay on the user's machine; the slideshow only downloads GIF files from GIPHY. Never upload, paste or send the stats, prompts or project names anywhere.
- Work only from the script's summary. Don't open the raw log files or quote the user's past prompts.
- Project names can be private. Mention them in the recap only if they're already shown in the summary, and remind the user to check the projects slide before posting publicly if any look like client or internal names.
