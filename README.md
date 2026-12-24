# One Stroke: booth run

![A finger draws one line on a tall touch screen](media/kiosk-play.jpg)

A mini game for an esports booth. **[Play it](https://neilkakkar.github.io/one-stroke-booth/)**, best with a finger.

Made for a touch screen: draw one line with your finger, let go, and watch a spark run it and set off all that it passes.
One run is three fields, three lines each, with one upgrade between fields. It takes about two minutes and needs a touch screen or a mouse.

- **Touch from start to finish.** One finger draws the line, takes the upgrade and types the initials. A second finger or a resting palm cannot spoil a line. The game fills a tall 1080 x 1920 kiosk, and there is no zoom, long-press menu or scrolling during play. A mouse works too.
- **Same fields for everyone today.** The fields and the upgrade offers come from the date, so the board is fair and the queue learns by watching the player before them.
- **Clear gold early.** Finish a field with a line to spare to double its points.
- **Clocks keep the line moving.** 12 seconds to start each line, 8 seconds to take an upgrade. A run cannot take more than about 2.5 minutes.
- **Clean reset.** No touch for 25 seconds during a run: the player walked away, so the start screen comes back. The score screen goes back by itself after 20 seconds.
- **Arcade initials.** Three letters, A to Z, from an on-screen keyboard or a real one. No other personal data.
- **Local live leaderboard, no Wi-Fi.** Open `board.html` on a second monitor, in a second window of the same browser. It updates the moment a score is saved. Scores stay in the browser on that machine. Staff can clear the day's scores from the board.

## Run it

Needs Node 18 or later and nothing else (no packages, no network).

```bash
node tools/serve.mjs
```

Then open http://localhost:8798/ on the game screen and http://localhost:8798/board.html on the second monitor.
For a booth, run the browser in full-screen or kiosk mode.

## Tests

```bash
node --test test/*.test.js
```

`tools/e2e.mjs` plays the booth in a real browser with Playwright: the attract mode, the aim clock, the walk-away reset, two full runs, the live board in a second tab, the score-screen reset, and the same field after a reload. It also saves the pictures in `media/`.

## Files

- `src/logic.js`: the rules of One Stroke (no drawing code).
- `src/booth.js`: the booth rules: the day's seed, the clocks, the initials, the leaderboard order.
- `src/game.js`: the play screen (canvas).
- `src/replay.js`: the attract mode: rebuilds field 1 and replays saved lines, or makes the demo of the day.
- `src/app.js`: start screen → run → initials → score screen, and the attract mode after 15 seconds with no input.
- `src/board.js`: the leaderboard for the second monitor.

## How it was made

The base game was built with Claude Code. JetBrains Junie then wrote three updates: the attract mode, the touch-screen version and the bonus for a spare line. `AI_SHOWCASE.md` has every prompt and result.
