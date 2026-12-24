# How JetBrains Junie updated this game (24 December 2026)

These notes record each run: the prompt as it was sent, what Junie changed, and what went wrong.
The prompts name `JETBRAINS.md`: that was a planning file, which is not in this repository.

The method: a person set the goal. Claude Code started each Junie run, played the result in a real browser, and turned each fault it saw into the next prompt.
Junie wrote all of the code of both updates. The tests did not catch the most important faults. Looking at the screen did.

## Tool

- JetBrains Junie CLI 26.12.2 (build 4327.12), on macOS, signed in with a JetBrains account.
- Model: `junie-lite` (the free model), chosen with `--model junie-lite`. No API key, no paid credits.
- Each run was one command, with no person at the prompt: `junie --model junie-lite --task "<prompt>"`, in the folder `cloud9-booth`.
- Junie wrote all of the code of both updates and of the fix after them. Claude (in Claude Code) started the runs, tested the result in a browser, read the code and wrote prompts 2 to 10.
  The base game was built earlier (8 December) in Claude Code, not with a JetBrains tool.

## What the update does

After 15 seconds with no input, the start screen plays by itself. It replays field 1 of the best run of the day, with the initials and the score.
With no score today it plays a demo route through the gold dots of the day's field. Any touch or key goes back to the start screen.

## Run 1: 11:50:46 to 11:54:36 UK (3 min 50 s)

Prompt:

> Read README.md and src/. Add an attract mode to the booth: after 15 s of no input on the start screen, replay today's top run on
> field 1 (its saved lines, the spark and the points), with the player's initials and score over the field. Any pointer or key input
> returns to the start screen. Save field 1's lines with each score entry. With no score today, play a fixed demo line. Keep the
> rules in src/logic.js unchanged. Add a unit test that a replayed line gives the saved points, and a check in tools/e2e.mjs.
>
> What it needs:
> - `src/game.js` passes the lines of each field to `onDone` (each line as its drawn points, rounded to whole numbers).
> - `src/app.js` saves the lines of field 1 with the score entry (`store`, key `booth:scores:<day>`). Only the top entry's lines are needed.
> - A replay screen that rebuilds field 1 from the day's seed (`levelRand(day, 1)`) and runs `resolve` on each saved line. The rules are pure,
>   so the replay gives the same points as the real run: a unit test can check that.
> - `tools/e2e.mjs`: a check that the replay starts after 15 s, and that a click ends it.
>
> Edit only files in this folder. Do not add packages, do not commit, and do not change JETBRAINS.md. When you finish, run: node --test test/*.test.js

Junie changed `src/app.js`, `src/booth.js`, `src/game.js`, `style.css`, `test/booth.test.js` and `tools/e2e.mjs`, and made `src/replay.js`.
Result: 13 of 13 unit tests and the browser test passed.

A look at the screen then showed faults that the tests did not catch. The caption was on top of the running points. The demo line scored 1 point.
A score saved before the update showed the demo line under that player's name. The replay made sound at an empty booth, had no call to play, did not explain its two scores, and did not end at midnight.

## Run 2: 11:57:28 to 12:01:03 UK (3 min 35 s)

Prompt:

> The attract mode you added works and all tests pass. I watched it in a real browser and found these faults. Fix them. Keep the rules in src/logic.js unchanged.
>
> 1. The caption at the top of the field ("ACE · 325 points") is drawn on top of the running points of the line ("+4"), so neither can be read. Put the caption where nothing in the game draws over it.
> 2. The caption shows the score of the whole run (three fields), but the replay shows field 1 only, so the two numbers do not agree and a viewer cannot tell why. Make the text say what each number is, for example "Today's best: ACE · 325" and "Replay of field 1".
> 3. With no score today the demo line scores 1 point. That is a poor advertisement. The fields change each day, so a fixed line cannot be good every day: make the demo from the day's own field 1 (for example lines through its gold dots, nearest first, inside the ink limit), so that it always collects a good number of points. It must be the same for the whole day.
> 4. A top score saved before this change has no lines. Now the demo line plays under that player's name, which is not true. In that case play the demo as a demo, with the DEMO caption.
> 5. Nothing tells a person who walks past that they can play. Show a clear "Touch to play" message during the replay.
> 6. The replay plays the game sounds again and again at an empty booth. The replay must be silent. A real run must keep its sounds.
> 7. The replay never ends by itself. After midnight it still shows yesterday's run. When the day changes, load the new day.
> 8. During the replay the hint under the field still says "Draw one line through the dots. Let go. Watch the spark." That is fine, keep it.
>
> Tests: add a unit test that three saved lines in order give the same points as a real run of three lines on one field (each line removes dots before the next). Add a unit test that the demo collects at least 15 points on each of 60 different days. In tools/e2e.mjs, also check that the replay after a saved run shows that player's initials and that its field 1 points equal the points of the real run's field 1.
>
> Edit only files in this folder. Do not add packages, do not commit, and do not change JETBRAINS.md. When you finish, run: node --test test/*.test.js

Junie changed `src/replay.js`, `src/app.js`, `src/game.js`, `style.css`, `test/booth.test.js` and `tools/e2e.mjs`.
Result: 15 of 15 unit tests passed. The browser test failed on one new check: it expected "Touch to play", but the page shows capitals by CSS. Junie could not run the browser test itself, because Playwright was not available to it.

## Run 3: 12:03:25 to 12:03:39 UK (14 s)

Prompt:

> I ran tools/e2e.mjs in a real browser. All checks pass until this one, which fails:
>
> AssertionError: Expected values to be strictly equal: 'TOUCH TO PLAY' !== 'Touch to play'
> at tools/e2e.mjs:142 (assert.equal(await game.locator('.replay-prompt').innerText(), 'Touch to play'))
>
> The page is right: style.css shows the text in capitals with text-transform, and innerText returns the capitals. Fix the check, not the page. Also save a picture of the replay of the saved run with the existing shot() helper, name 'attract'.
>
> Edit only tools/e2e.mjs. When you finish, run: node --check tools/e2e.mjs

Junie changed `tools/e2e.mjs` only.

## Final tests (by Claude, after run 3)

`node --test test/*.test.js`: 15 tests, 15 pass, 0 fail.

`node tools/e2e.mjs`:

```
attract mode: started after 14.9 s
attract mode: click returns to start
aim clock: 12.0 s
walked away: back to the start screen 25.4 s after the last touch
run 1: 23 s · ACE · 325 POINTS
saved field 1 replay lines: 3
run 2: 20 s · BOB · 260 POINTS
board: 1 ACE 325 | 2 BOB 260
score screen: back to start after 19.4 s
attract replay: ACE field 1 · 71 points
same field after a reload: yes
no page errors
```

More checks in a browser with a false clock, not part of the repo: at midnight the replay changes from the best run of the old day to the demo of the new day; a key ends the replay;
a touch at four places ends it and does not press Play; the replay does not start during a run; it makes no sound; no scroll at 390 x 700.

`src/logic.js` (the rules) did not change. A person has not play-tested this version yet.

# Second update: a large touch screen (24 December 2026)

A booth screen is a touch screen, so the game had to be excellent on one. A touch test by Claude found two faults: a second finger wiped the line, and a tall screen
was half empty. Same tool, model and method as above. Junie wrote the code in four runs.

## What the update does

- One finger owns the line. A second finger or a palm does not change it. A line that the browser cancels is thrown away, and the player draws again.
- On a tall screen (900 px or wider, taller than wide) the field, the text, the buttons and the initials keys are larger. Nothing scrolls, also with ten scores.
- No pinch zoom, no double-tap zoom, no text selection, no long-press menu, no pull-to-refresh. No scroll during play.
- The first rule and the first hint say finger or mouse. Mouse and keyboard still work.

## Run 4: 12:21:25 to 12:27:03 UK (5 min 38 s)

Prompt:

> Make the booth game excellent on a large touch screen. Read README.md, index.html, style.css, src/game.js, src/app.js and tools/e2e.mjs first.
>
> 1. One finger owns the line. In src/game.js, `down` resets the path for any new pointer, and `move` and `release` accept any pointer, so a second finger or a resting palm wipes or bends the line. Remember the pointerId that started the line and ignore every other pointer until that one lifts, is cancelled or loses its capture. If it is cancelled or lost, the game must not stay stuck: the player can draw again (a line that the browser cancelled must not be fired by surprise). The aim clock can also end a line while the finger is still down: the next touch must then work as normal.
>
> 2. Fill tall touch screens. At 1080 x 1920 the game uses only the top half of the screen, because #app is capped at 760px and the canvas at 900px. On large portrait screens (at least 900px wide and taller than wide) scale the whole game up: field, HUD, clock, hint, replay caption, upgrade cards, start screen, initials and its keys, score list, buttons and text. Each screen must fill the height well and must not scroll, also with 10 scores in the list. Touch targets there must be at least 80px high. All other sizes (1920 x 1080, 1280 x 800, 820 x 1180, 390 x 844) must keep exactly the layout that they have now, so put the new styles in one media query that only index.html's game page can match (body.game-page). board.html uses the same style.css and must not change at any size.
>
> 3. Kiosk touch habits on the game page: no text selection, no long-press menu, no pinch zoom or double-tap zoom, no pull-to-refresh, no page scroll during play. Mouse and keyboard must keep working.
>
> 4. Words. The first hint under the field, and the first rule on the start screen, must say that you draw with a finger or a mouse. Keep them short and plain, and on one line where they are on one line now. README.md must say that the game needs "a touch screen or a mouse", not only a mouse.
>
> 5. Tests in tools/e2e.mjs. Keep every check that is there. Add: a browser context with hasTouch at 1080 x 1920 that waits for the replay, starts from it by touch, plays a full run by touch only and saves initials by touch, and asserts on each screen that the page does not scroll and that the game uses most of the height. Add a check that a second finger that goes down, moves and lifts during a line does not change that line, and a check that after a pointercancel the player can draw again. Do not save new pictures and do not rename the present ones. Use Chrome's Input.dispatchTouchEvent through a CDP session for real touches.
>
> Do not change src/logic.js, JETBRAINS.md, board.html, src/board.js or the pictures in media/. Edit only files in this folder. Do not add packages and do not commit. Playwright is not in this folder: I will run tools/e2e.mjs for you and send you the result. When you finish, run: node --check tools/e2e.mjs && node --test test/*.test.js

Junie changed `README.md`, `src/app.js`, `src/game.js`, `style.css` and `tools/e2e.mjs`.
Result: 15 of 15 unit tests passed. The browser test stopped on a fault in its own upgrade step. Claude's review also found: touch could not scroll a long score list
on a phone, the first rule wrapped to two lines on wide screens, and the text on the tall start, initials and score screens was small.

## Run 5: 12:30:36 to 12:34:48 UK (4 min 12 s)

Prompt:

> I ran your touch update in real browsers. One finger owning the line, cancel, no zoom and the tall field all work. Fix these five things and change nothing else.
>
> 1. tools/e2e.mjs stops with "strict mode violation: locator('[data-up]') resolved to 3 elements". In touchTap use the first match (locator(selector).first()).
>
> 2. Touch scrolling is now off on every screen, because body.game-page has touch-action: none. With ten scores the start screen is 129px taller than a 390 x 844 phone and 134px taller than 1280 x 800, and touch cannot scroll it any more. Use touch-action: pan-y on body.game-page (it still blocks pinch and double-tap zoom), and touch-action: none on .game and all that is in it, so that nothing scrolls during play or replay. Keep overscroll-behavior: none, and set it on the html element of the game page too, without changing board.html (for example html:has(body.game-page)).
>    In tools/e2e.mjs, update the touch-action assertion to match, and add a check: at 390 x 844 with hasTouch and ten scores, a real touch swipe up (CDP Input.dispatchTouchEvent) on the start screen scrolls the page, and a swipe on the canvas during play does not.
>
> 3. The first rule "Draw with a finger or a mouse" wraps to two lines at 1920 x 1080, 1280 x 800 and 820 x 1180, so the cards got taller and the layout moved. Use "Draw by finger or mouse", which must fit on one line there. Add a check in tools/e2e.mjs at 1920 x 1080 that the three rule texts are each on one line.
>
> 4. Tall screens (your media query only): the start, initials and score screens have small text that floats in very large gaps, most of all when there are no scores. People stand back from a booth. Make the content larger and keep it together as one centred group: do not use space-evenly over the full height; use justify-content: center with a clear gap. For 1080 x 1920, guide sizes: title about 150px, lede about 40px, rule cards text about 30px with their numbers about 52px, Play / Save / Next player buttons about 130px high with 48px text, "Today's best" about 56px, footnotes and labels at least 24px, initials letters about 100px in boxes about 130 x 150px, keyboard keys at least 100px high with 36px text, final score about 220px, score rows about 72px high with 34px text. All of it must still fit without scrolling with ten scores in the list, so use smaller gaps there, not smaller text. A rule may use two lines on this size. In the game: hint, replay caption and upgrade text at least 28px, HUD numbers about 44px and HUD labels at least 20px, and "Touch to play" about 48px.
>
> 5. tools/e2e.mjs: with no scores on the tall screen, assert that the group from the first to the last visible element of the start screen is at least 55% of the screen height.
>
> Do not change src/logic.js, JETBRAINS.md, board.html, src/board.js or media/. Do not commit. When you finish, run: node --check tools/e2e.mjs && node --test test/*.test.js

Junie changed `src/app.js`, `style.css` and `tools/e2e.mjs`. The game had no known fault after this run. The browser test stopped on another fault of its own.

## Run 6: 12:38:19 to 12:38:35 UK (16 s)

Prompt:

> I ran tools/e2e.mjs in a real browser. The two swipe checks pass. Fix two things in tools/e2e.mjs only.
>
> 1. It stops with "AssertionError: start with nine scores: a game element allows touch gestures". In assertTallScreen, gameChildTouchActions is asserted on screens that have no .game. Assert it only when the active element is the game (layout.gameTouchAction is not null).
>
> 2. When a check fails, the server that the script started keeps running and blocks port 8899 for the next run. Stop that server whenever the script exits, also after a failure (for example process.on('exit', () => server.kill()) right after the spawn).
>
> Keep every check. When you finish, run: node --check tools/e2e.mjs

Junie changed `tools/e2e.mjs` only. The browser test went further and stopped on one more fault of its own.

## Run 7: 12:43:08 to 12:43:23 UK (15 s)

Prompt:

> In tools/e2e.mjs only: at the end of the game assertTallScreen fails with "game done: a button is below the 100px touch-target minimum". I measured it: the height is 0, because the last upgrade cards are still in the hidden overlay. In buttonHeights, count only the buttons that are visible (element.getClientRects().length > 0). Keep the 100px limit and every other check. When you finish, run: node --check tools/e2e.mjs

Junie changed `tools/e2e.mjs` only.

## Final tests (by Claude, after run 7)

`node --test test/*.test.js`: 15 tests, 15 pass, 0 fail.

`node tools/e2e.mjs`:

```
attract mode: started after 14.9 s
attract mode: click returns to start
aim clock: 12.0 s
walked away: back to the start screen 25.4 s after the last touch
run 1: 23 s · ACE · 325 POINTS
saved field 1 replay lines: 3
run 2: 20 s · BOB · 260 POINTS
board: 1 ACE 325 | 2 BOB 260
score screen: back to start after 19.3 s
attract replay: ACE field 1 · 71 points
same field after a reload: yes
390 x 844 touch swipe: start screen scrolls
390 x 844 touch swipe: canvas does not scroll during play
touch layout replay: 1872px high, no scroll
touch layout start with nine scores: 1872px high, no scroll
touch layout game aim: 1872px high, no scroll
touch layout game run: 1872px high, no scroll
touch layout game tally: 1872px high, no scroll
touch layout game shop: 1872px high, no scroll
touch layout game done: 1872px high, no scroll
touch layout initials: 1872px high, no scroll
touch layout result with ten scores: 1872px high, no scroll
touch-only full run and initials saved in 22.6 s
touch layout start with ten scores: 1872px high, no scroll
no page errors
```

More checks in a browser, not part of the repo: the same line scores 27 points with one finger, and 27 with a palm that goes down, moves and lifts during it (the old code gave 27 and 2);
after a cancel the player still has all three lines (the old code fired the line); when the clock ends with the finger down, the next touch draws as normal; a pinch leaves the zoom at 1 (the old code let it go to 3).
The layout at 1920 x 1080, 1280 x 800, 820 x 1180 and 390 x 844, and the score board page, was compared box by box with the version before: only clocks and replay moments differ.

All touches in these tests are made by Chromium's test tools. Nobody has played this version on a real touch screen yet. `src/logic.js` (the rules) did not change.

# Fix: the touch that ends the replay must not press Play (24 December 2026)

A second Claude session tested the touch update and found a fault: a tap on the replay, at the place where the Play button then appears, started a run at once, before the
player saw the rules. Claude reproduced it at 1080 x 1920, 1280 x 800 and 390 x 844. Same tool, model and method. Junie wrote the code in three runs.

## Run 8: 12:59:49 to 13:00:58 UK (1 min 9 s)

Prompt:

> Fix one fault in the booth game. On the attract replay, a touch tap on the place where the Play button of the start screen then appears starts a run at once, before the player has seen the three rules. I reproduced it with real touches at 1080 x 1920, 1280 x 800 and 390 x 844, with a quick tap and with a 700 ms tap. A mouse and a key do not have the fault.
>
> Cause: in src/app.js the capture listener for pointerdown ends the replay and start() draws the start screen while the finger is still down. When the finger lifts, the browser sends the click of that same touch to the element that is now under it, the new Play button.
>
> 1. src/app.js: the press that ends the replay must never press anything on the start screen. When a pointerdown ends the replay, set a flag. While the flag is set, a capture listener for click on the document stops the click (preventDefault and stopImmediatePropagation) and clears the flag. Any later pointerdown or keydown clears the flag before anything else, so that the next touch works as normal, also a quick one, and also after a touch that sent no click (a long press or a cancelled touch). Do not use a timer. The mouse and the keyboard must work as they do now.
>
> 2. tools/e2e.mjs: add a check with a new browser context at 1080 x 1920 with hasTouch and real touches (CDP Input.dispatchTouchEvent). Measure the centre of the Play button on the start screen, wait for the replay, tap exactly there, wait 300 ms, and assert that the start screen is shown and that no run started (window.booth.state() is null). Then tap Play at the same place and assert that a run starts (mode "aim"). Print one line for it. Keep every current check.
>
> Edit only src/app.js and tools/e2e.mjs. Do not commit. When you finish, run: node --check src/app.js && node --check tools/e2e.mjs && node --test test/*.test.js

Junie changed `src/app.js` and `tools/e2e.mjs`. The fault was gone. The full browser test stopped, because the new check was in a place where it disturbed the next step.

## Run 9: 13:02:11 to 13:02:33 UK (22 s)

Prompt:

> The game fix works. In tools/e2e.mjs the new check now breaks the next step: "page.click: Timeout 30000ms exceeded, waiting for locator('[data-go]')" at part 2 (the aim clock). The new check waits 15 s for its own replay, and in that time the first page (game) goes into its replay too, so its Play button is gone. Move the whole new block (from const replayTouchContext to await replayTouchContext.close()) to just before the comment "// 7. A tall touch screen", and change nothing else in it. Edit only tools/e2e.mjs. When you finish, run: node --check tools/e2e.mjs

Junie changed `tools/e2e.mjs` only. The browser test then found a side effect of run 8: after a mouse ended the replay, the next click without a press before it was lost.

## Run 10: 13:04:46 to 13:04:59 UK (13 s)

Prompt:

> tools/e2e.mjs now fails at part 6 ("same day, same fields"): a mouse press ends the replay, the browser sends no click for it because the pressed element is gone, so suppressReplayClick stays true and drops the next click that has no pointerdown before it (here element.click(); a screen reader does the same). The mouse never had the fault. In src/app.js set suppressReplayClick to true only when event.pointerType is not 'mouse'. Edit only src/app.js. When you finish, run: node --check src/app.js && node --test test/*.test.js

Junie changed `src/app.js` only.

## Final tests (by Claude, after run 10)

`node --test test/*.test.js`: 15 tests, 15 pass, 0 fail.

`node tools/e2e.mjs`:

```
attract mode: started after 14.8 s
attract mode: click returns to start
aim clock: 12.0 s
walked away: back to the start screen 25.3 s after the last touch
run 1: 23 s · ACE · 325 POINTS
saved field 1 replay lines: 3
run 2: 19 s · BOB · 260 POINTS
board: 1 ACE 325 | 2 BOB 260
score screen: back to start after 19.4 s
attract replay: ACE field 1 · 71 points
same field after a reload: yes
390 x 844 touch swipe: start screen scrolls
390 x 844 touch swipe: canvas does not scroll during play
attract mode: replay-ending touch does not start a run; next touch starts
touch layout replay: 1872px high, no scroll
touch layout start with nine scores: 1872px high, no scroll
touch layout game aim: 1872px high, no scroll
touch layout game run: 1872px high, no scroll
touch layout game tally: 1872px high, no scroll
touch layout game shop: 1872px high, no scroll
touch layout game done: 1872px high, no scroll
touch layout initials: 1872px high, no scroll
touch layout result with ten scores: 1872px high, no scroll
touch-only full run and initials saved in 22.6 s
touch layout start with ten scores: 1872px high, no scroll
no page errors
```

Control: the new check, run on the code from before run 8, fails. More checks, not part of the repo: a tap that ends the replay at the place of the Play button, at three sizes, held for 700 ms,
followed by a second tap after 60 ms, cancelled, and with a second finger; and the same with a mouse and a key. Each time the start screen stays, and the next tap or click on Play starts the run.
