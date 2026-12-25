# Flicker

A two-finger dexterity game for phones. Flick a coin across a diner table with one index finger, catch it with the other. It is played with the phone sideways, and asks for that when it isn't.

- **Flick:** press the coin, swipe, let go. The coin slides straight along the line of your swipe.
- **Catch:** press the coin as it slides over the other place mat. Closer to the middle is better; only the rim and it squirts away.
- **Hands stay on the mats:** the coin slips free at the mat's edge, so it can't be carried across.

The table has a raised rim that stops all but wild shots, and the mats slow an arriving coin.

There is an endless rally, an endless juggling game with a coin in each hand, and 20 skill tests. One miss ends the attempt and the table is laid again straight away. A coin that stops before it's caught only breaks the combo, which is what a rally is scored on.

## Run it

Plain HTML, CSS and JavaScript with no build step. `npm start` serves the folder, or point any static host at it.

`npm test` has a bot play every skill test, in both phone orientations, to check that each can be finished.

## Put it on a phone's home screen

Serve it over https from its own address. On an iPhone open it in Safari, tap Share, then Add to Home Screen. It opens full screen with its own icon and works offline. The installed game keeps its own scores, separate from Safari's.

## Where things are

| File | What it does |
| --- | --- |
| `js/physics.js` | Coin, finger and obstacle simulation. Friction, flick speed, rim and catch size are at the top and in `resize()` and `flickSpeed()` |
| `js/swipe.js` | Works out the direction and speed a swipe was meant to have |
| `js/levels.js` | The skill tests and the rally's stages. Add a test by adding an entry |
| `js/match.js` | Counting passes, judging catches |
| `js/main.js` | Screens, touch input and drawing order |
| `js/skins.js` | Coins, tables and boards, and what unlocks each |
| `js/room.js` | The diner on the start screen, with two hands playing. Puts the pictures in `img/` together with the chosen skins |
| `tools/diner/` | The 3D scene all pictures in `img/`, the icon and the launch screens are rendered from, with Blender. Run `render.sh` after changing it |
| `sw.js`, `manifest.webmanifest`, `launch/` | Home screen install and offline play. New files in `js/` or `img/` must be listed in `sw.js` (a test checks) |
| `js/purse.js` | The purse that new skins come out of |
| `js/art.js` | The table during play: puts the pictures in `img/play-*` together with the chosen skins |
| `js/audio.js` | Everything heard, all generated in code |
| `js/bot.js` | Plays the demo on the menu and the tests |
