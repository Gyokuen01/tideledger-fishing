# Tideledger — One Cast at Dusk

![status: live](https://img.shields.io/badge/status-live-brightgreen)
![plays: offline in the browser](https://img.shields.io/badge/plays-offline%20in%20the%20browser-blue)
![license: MIT](https://img.shields.io/badge/license-MIT-yellow)

A complete, original fishing game that plays offline in a desktop browser
from its own static files. No network requests, no build step, no assets —
every fish, hill, lantern and sound is drawn or synthesised by the game's
own code.

You fish a small harbour through one day at a time — dawn, noon, dusk,
night — while a paper ledger pinned to the right of the screen counts every
catch and prices what the day was worth.

## How it plays

- **Cast** — hold `SPACE` or the mouse to charge, release to throw. Short
  casts stay in the safe shallows; long casts reach deep, rare water.
- **Wait** — fish shadows gather under the bobber. Nibbles dip it (fakes);
  the real bite plunges it with a **!** — press instantly. Fast presses
  earn a *Perfect Hook*.
- **Fight** — every fish runs and rests in a rhythm, and the ring around it
  tells you which: green resting means hold to **reel**, amber means it is
  gathering to run, red running means **ease off** or the line snaps. Lean
  with `A`/`D` against its veer. Tension and distance gauges stay readable
  the whole fight.
- **Ledger & shop** — each catch is counted and priced on the board the
  moment it lands. Fill the day's order (the ferryman wants a lantern pike…)
  for a bonus, then spend coins in the tackle shop (`B`) on better bait and
  permanent gear: braided line, swift reel, supple rod.
- **The day** — five minutes from dawn to night, across three spots
  (`1` Reed Shallows, `2` Lantern Pier, `3` Deep Channel). Twelve original
  species keep their own hours: emberfins at dusk, gilded bream only at
  noon, the crown sturgeon after dark, and one dusk in a hundred, the
  comet carp.

Sound is pure WebAudio synthesis — splashes, reel clicks, a bite chime,
catch arpeggios, lapping water — with `M` to mute and `H` for help.

## Run it

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
npx serve game        # or any static server
```

Node 22 runs the entry program, which copies `game/` and `screenshots/`
to the output directory and writes `dossier.json`:

```sh
MAKEFUN_OUTPUT_DIR=/tmp/tideledger-out node main.ts
```

## Layout

- `game/index.html` — the page; loads `game/src/main.js`
- `game/src/main.js` — game flow, fight model, canvas rendering, ledger, shop
- `game/src/data.js` — species, spots, watches of the day, bait, gear, orders
- `game/src/audio.js` — synthesised sound, no audio files
- `screenshots/` — four real renders of the game's own code
  (`?shot=1..4` poses the game at those moments)
- `main.ts` — the make.fun entry program; `vendor/makefun-game.ts` is the
  kit's dossier builder, copied unchanged

Built for the make.fun competition *Make the best fishing game*.
Original idea, art, names and sounds. MIT licensed — see `LICENSE`.

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/Gyokuen01/tideledger-fishing/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/Gyokuen01/tideledger-fishing/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
