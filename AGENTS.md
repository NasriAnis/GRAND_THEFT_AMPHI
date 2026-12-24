# Grand Theft Amphi: Bab Ezzouar

Instructions for AI agents (and people) working on this repo. `CLAUDE.md` only imports this file, so edit this one.

A GTA-style browser game set in the USTHB campus in Algiers. You explore, take quests, buy gear, then sit four exams where you pick a seat and cheat without being seen. Live at https://grand-theft-amphi.vercel.app.

## What the owner wants

- **Fun first.** Funny, surprising, "waw". Algerian student humour: délestage, couscous, mhadjeb, trams, moustaches.
- **Condensed.** No long walks. Put new places within about 10 seconds' run (90 m) of the spawn.
- **Exams stay hardcore.** Looking around is noticed; careless play gets you expelled from exam 2 on. New help for the player should cost something or be limited.
- **Plain words on screen.** Write "LEFT CLICK", never "LMB". Short sentences.
- **Dependencies stay in this folder.** Never install anything system-wide; ask first if something seems to need it.
- **Always push.** When a change is finished and tested, commit it (one commit per request) and push to `main`. Never force-push.

## Commands

    npm install          # if dev packages are missing: npm install --include=dev
    npm run dev          # play locally
    npm run build        # type-check + static build in dist/ (run before every push)

There is no linter and no unit test suite. Testing means driving the real game (see Testing).

## Deployment

Static site on Vercel's free Hobby plan, settings in `vercel.json`. **Every push to `main` updates the live site**, usually in under a minute, and people are playing it. After pushing, check that the live page serves the same `assets/index-*.js` name as your local `dist/`.

No backend, no environment variables, no secrets. Multiplayer is browser to browser (see below). Vercel Web Analytics is started in `src/main.ts` in production builds only; `/_vercel/insights/script.js` returning 404 under `vite preview` is expected.

## Stack

Vite, TypeScript (strict), three.js, PeerJS (loaded only when somebody opens a room). No UI framework: the HUD is HTML strings and CSS. No asset files: textures are drawn on canvas, sounds are synthesised with WebAudio, models are built from primitives. Keep it that way, it is why the game loads fast.

## Files

| File | What it holds |
| --- | --- |
| `src/main.ts` | Boot, main loop, modes (`menu`, `trailer`, `play`, `exam`, `room`), menus, photos, entering exams and rooms |
| `src/world.ts` | Open world: player, camera, vehicles, traffic, security, shops, jobs, photo mode, map, HUD |
| `src/campus.ts` / `campus.json` | 3D campus, collisions (`solid`), path graphs (`cars`, `walk`, `all`), building doors |
| `src/gfx.ts` | How a scene becomes pixels: contact shadows, glow, colours, automatic sharpness, reflections, and the campus seen from inside |
| `src/flora.ts` | Trees, bushes, plant pots, and the grass and flowers around the player |
| `src/doors.ts` | Every doorway of the campus (`Way`): leaves that open, the fake corridor behind them, walking through |
| `src/wall.ts` | The outer wall and the four gates: coordinates only, drawn by the owner on an aerial picture |
| `src/gates.ts` | Life at the gates: agents, the queue, card check, barriers, runners, and the chase when you run past |
| `src/police.ts` | The chase: one line per star in `LEVELS`, agents on foot, cars, the drone at five stars |
| `src/patrol.ts` | The agents, cars and drone that chase your friends, drawn from what their game sends |
| `src/quests.ts` | The eleven side quests (COUS battle, raï battle, couscous, sheep…) and their rewards |
| `src/fun.ts`, `src/props.ts` | Campus nonsense: noises, dancing, banana peels, loudspeaker; sheep, couscous and COUS bus models |
| `src/exam.ts` | Amphi, seats, students, professors' vision, cheating tools, results |
| `src/help.ts` | The in-game guide (I key, Help button, menu): one entry per page in `PAGES` |
| `src/trailer.ts` | The trailer in the menu: a script that plays the real game, downloaded only when somebody clicks it |
| `src/chaos.ts` | Exam tricks, random disasters, excuses, style score, diploma |
| `src/questions.ts` | Exams, professors, difficulty, question bank |
| `src/interior.ts` | Walk-in rooms: faculty, cafeteria, library, CELEC club, superette; theft and witnesses |
| `src/shop.ts` | Superette Les 200: school supplies, kridi (credit), the counter menus |
| `src/arduino.ts`, `src/drone.ts` | Zaki's five wiring lessons; the drones Zaki and the player ride |
| `src/bag.ts` | The bag (B key or Bag button, on the campus and in rooms): what you carry, eat from it, GPS to what is missing |
| `src/food.ts`, `src/circuit.ts` | Food menu and bag; CELEC repair mini-game |
| `src/gym.ts` | Calisthenics park between Chemistry and Biology: moves, body poses, Coach Kamel's challenges, muscle levels |
| `src/crowd.ts`, `src/cat.ts` | Instanced humans, looks and poses; cats |
| `src/vehicles.ts` | Simple vehicle models, all driving physics (`drive`), the instanced fleet |
| `src/cars.ts` | The realistic cars (Golf 8 R, 208, Cupra Leon and Formentor, Huracán, Aventador): shape curves, painted surface, wheels |
| `src/cup.ts` | The Bab Ezzouar Cup: tournament, waiting room, rounds, items, scores, podium |
| `src/tracks.ts` | The Cup's tracks and arenas, and `Route`, the line racers follow |
| `src/rivals.ts` | How the computer rivals drive, drift, chase and fly |
| `src/foot.ts` | Football at the stadium: matches, ball, controls, surprises, friends |
| `src/striker.ts` | How the computer plays football: players and keepers |
| `src/stade.ts` | The stadium: pitch coordinates, goals, stand, scoreboard |
| `src/drift.ts` | Tyre smoke, skid marks, drift score and pay, speedometer |
| `src/audio.ts`, `src/textures.ts` | All sound and all textures |
| `src/input.ts`, `src/ui.ts` | Keyboard, mouse, touch; subtitles, prompts, choice panel |
| `src/net.ts` | Rooms for friends: connecting, passing messages on, cleaning everything that arrives |
| `src/mates.ts` | Friends on the campus: bodies, cars, name tags, chat, riding along |
| `src/save.ts`, `src/util.ts` | localStorage save; maths and random helpers |
| `tools/build-map.py` | Turns an Overpass (OpenStreetMap) export into `campus.json` |
| `tools/shoot.mjs` | Drives the game in headless Chromium for tests |

## Conventions

- **Axes:** x is east, z is south, y is up, in metres. World forward is `(sin yaw, cos yaw)`; turning right decreases yaw. In an exam, students face −z and camera yaw 0 looks at the board.
- **Scale:** `K = 0.6` in `campus.ts` shrinks the real map when it loads. World code uses scaled coordinates; coordinates read from `campus.json` by hand must be multiplied by `K`.
- **Collisions:** `campus.solid` stops everybody. `campus.hard` (light poles, C-shaped concrete seats) only stops vehicles, in `drive()`: people walk past, and it never blocks a line of sight. Police cars look ahead and steer around it (`police.ts`).
- **Placing things:** use `campus.spot(x, z, radius)` to get a free position. Never place at raw coordinates.
- **Keys:** use physical codes (`KeyE`, `Digit1`) so AZERTY and QWERTY both work, and show them with `key('KeyE')`. `input.hit` is true for one frame, `input.down` while held.
- **Touch:** every action needs a button through `input.buttons([...])`. Phones have no hover, wheel or right click.
- **Text:** `ui.sub` for speech, `ui.big` for titles, `ui.help` for instructions, `ui.prompt` for the current action, `ui.choose` for a modal. `ui.choose` pauses the game (`ui.busy`) and resolves to the option index, or −1 when its time limit runs out.
- **HTML updates:** go through `html(selector, string)`, which skips unchanged content.
- **Saving:** add new fields to both `Save` and `def()` in `save.ts` so old saves still load, then call `persist()`. Never rename the storage key or drop fields: players would lose progress.
- **Style:** dense TypeScript with long lines, and short comments only where the reason is not obvious. Match the file you are in.

## Keys

- **Everywhere:** I help, Esc menu.
- **Campus:** WASD move, Shift run, Space jump, E use, F vehicle, left click or Q push, C camera (X selfie), B bag, V eat the first food, M map and taxi, J quests, H silly noise, T dance, G drone (once earned), N chat (in a room). Flying: Space up, Q down, Shift faster, G land. In a vehicle: Space handbrake and drift, R radio, H horn.
- **In the Cup:** E or left click item, F back on the track, Space drift (or up), Q down.
- **Football:** left click or Q hold and let go to shoot, E pass or call, Space tackle or trick, Shift run, F couscous shot.
- **Calisthenics:** E grab or let go, Space hold for a rep (and to time a big move), W big move, left click or Q hold a figure, A/D balance, S back under the bar.
- **Exam:** 1–9 tool, hold left click or C to cheat, right click or V to glance, Space look innocent (tap: cough), A/D question, W/S option, F write, E tricks, G paper ball, H ask, X swap sheets, T toilet, B denounce, R robot, N whisper to friends, P hand in.

Check both lists before you bind a new key.

## How the exam works

- Each professor has `vis` (how well they see you: distance, students in the way, where they look) and `sus` (0 to 100). At 100, `strike()` runs. `chaos.veil()` scales `vis` during tricks and power cuts.
- `strike()` first offers an excuse (`chaos.showdown`, two per exam, none left after one works), then `punish()`. Algo and Analyse allow 3 strikes, Physique and the Rattrapage 2.
- Answers live in `q.hint[source]`; −1 means "looked, found nothing". Any new source needs an icon in `EXTRA` (`exam.ts`) and a label in `LABEL` (`chaos.ts`). The style score picks it up by itself.
- Things that keep cheating hard, all in `chaos.ts`: gadgets betray you (`OOPS`, `tempt()`, cough with Space in time), surprise orders (`ORDERS`, `obey()`), and the surveillance drone (`launch()`, `patrol()`, shot down with a paper ball). In `exam.ts`, `heat` makes a tool louder each time it is used, so players must vary.
- Professors fall for one kind of excuse and hate another: see `LIKE` and `HATE` in `chaos.ts`, indexed by the professor's `look`.
- In `questions.ts` the **first option is always the right one**; options are shuffled at runtime.

## Graphics

- Always draw with `gfx.render(scene, camera)`, never `renderer.render`. Low quality (phones) draws straight to the screen; Medium and High go through an HDR picture, contact shadows, glow and colour grading. Check a visual change on Low too: `TOUCH=1`.
- The owner's laptop has a small integrated chip. The whole frame costs about 9 ms there at 1280×720 and must stay under 12. `gfx.pace()` lowers the sharpness by itself when a computer is too slow. Shadows are refreshed every other frame on Low and Medium.
- To make something glow, give a `MeshBasicMaterial` a colour above 1 (`color.multiplyScalar(3)`), only when `gfx.q` is not 0.
- Texture helpers: `T.relief(texture, k)` makes bumps from a picture. In facades, `glass()` also writes depth and shine. `pools()` paints the light of ceiling lamps into a room's materials.
- `depth()` in `campus.ts` adds real fins, sun shades and balconies in line with the painted windows. It runs after the doors are placed, to leave them free.
- Injected shader code must start and end with a line break, or the `#define` that follows breaks and the object disappears.
- Lamps: one glowing pool on the ground each, but only three real lights, which jump to the lamps closest to the player.

## Doors

- `campus.ways` lists every doorway. `id` is `in` (a building, matched to `campus.entries`), `celec`, `shop` or `amphi-X`. An amphi without an exam is `dead`: it never opens.
- Doors open when the player is near and lock during a chase (`campus.shut`). `World.step()` starts the walk in; `world.left` remembers the door the player just came out of, so it does not swallow them again.
- What you see behind an open door is computed by the shader in `doors.ts` (`hue` picks the look). What you see outside from a room is the real campus, photographed by `gfx.look()` at the moment you enter.
- In a room, the front door is on the −x side and walking past it calls `leave()`. A new room needs a gap in that wall: `this.wall(x, z0, x, z1, [doorZ], false, 0.95)`, then `this.door(...)`, and its lines in `decor()`.
- After a change, test every door with the keyboard: in, out, and not in again.

## The wall and the gates

- `WALL` in `wall.ts` follows the red line the owner drew, and `GATES` the four yellow circles. It replaces the `bounds` of `campus.json`, so "on campus" means inside the wall everywhere. The owner did not circle the train station entrance, so there is no gate there.
- `crosses(a, b)` says whether a line goes through the wall. `Graph.add` uses it to cut roads and paths, so traffic, GPS and police only use the gates. `main()` then drops the pieces of road that lead nowhere.
- `gate.at(f, r)` gives a point f metres inside and r metres to the right. Use it to place anything near a gate.
- `Gates.you()` decides: coming in without `pass` starts `chase()`. Agents of the gate become normal `cops`, with a late start (`late`) and little breath (`wind`), so a good runner escapes. If you are caught while `hot`, you lose `save.card`; the Scolarité sells a new one.
- Agents and the queue exist only within 95 m of the player. `gates.n` tells `people()` how many bodies to leave free.
- After you change the wall, check that nobody can walk through it and that the GPS still reaches all four gates.

## How the chase works

- `crime(stars, why)` in `world.ts` adds stars. Everything after that is in `police.ts`, and `LEVELS` holds all the numbers. You sprint at 9 for about 16 seconds, then walk at 4.4, so an agent faster than 9 can never be escaped on foot.
- Agents share what they see. While one of them sees you, the others run to where you are going (`lead`, two on the sides, the rest behind). When nobody has seen you for a second, they only know `last` and search around it: they must never read the player's position then. From four stars, a "radio" call gives a rough position from time to time.
- From three stars they dive (`dive`): jumping or turning makes them miss and fall. Cars bring two more agents, or ram you if you drive. The drone sees everything that is not under a roof.
- The owner wants five stars very difficult, but not impossible: about one simulated runner in six escapes. Measure again after changing `LEVELS`.

## How drifting works

`drive()` in `vehicles.ts` moves every vehicle. `slide` (0 to 1) says how loose the tyres are: the handbrake while turning raises it, the accelerator keeps it up, driving straight ends it. While it is up, the car turns but its momentum keeps the old direction. Without that step the speed turns with the car and nothing ever slides. The score, smoke and pay are in `drift.ts`; hitting a wall loses the points.

## Multiplayer

- Up to 8 friends. One browser hosts and the others connect to it with a 5-character code or a `?r=CODE` link. PeerJS's free public service only introduces them. There is no server of ours, so when the host leaves, the room closes. A reload rejoins by itself (`resume()`).
- Each player simulates their own world: students, traffic, money and quests are not shared. The police of a chased friend is sent in `h` and only drawn (`patrol.ts`): it never chases or blocks anybody else. `State` (15 times a second) carries what friends must see. One-off messages have a `k`: `c` chat, `e` push or noise, `x` exam invitation, `a` whisper, `d` loud trick, `r` result, `g` the Cup, `f` football. A new kind must be added to `KINDS`.
- **Never trust what arrives.** Names and messages end up in `innerHTML`: pass text through `cleanName` or `cleanText`, numbers through `num`, and look ids up with `Object.hasOwn`.
- If a message changes meaning, raise `V` in `net.ts`, so old open pages are told to refresh.
- A shared exam (`Co` in `exam.ts`) sends one seed. Questions and students are drawn inside `fixed(seed, …)`: nothing in there may depend on the save. Professors walk where the lowest-numbered player sees them (`lead`), but suspicion is personal.
- Friends are `Student` objects with `mate` set. They sit in `seat.who` but not in `studs`, so random events never pick them.
- Some networks, mobile data above all, refuse direct connections, and PeerJS's free relay is not guaranteed. The game then suggests another network. The real fix would be our own TURN relay: ask the owner first, it needs an account.
- Not tested yet between two different networks, only between browsers on one computer.
- Test with two browser contexts in one Playwright script. This uses the real PeerJS service.

## The Cup

- Rounds of four events (`EVS` in `tracks.ts`): car race, drone race, drift battle, couscous war. `phase` goes `lobby` (rooms only), `grid`, `run`, `board`, and `podium` at the end. While `cup.on`, `World.update` calls `cup.play()` instead of the normal controls, and crime, traffic, damage, doors, bag, map and quests are off.
- Everybody simulates their own car and decides when they are hit. One player, the `boss` (lowest number, not paused), also moves the rivals, holds the couscous and sends the start and the result of each round. Any player can become the boss at any moment, so never keep something only the boss knows: send it in `snap()` or in a message.
- Messages have `k: 'g'` and a type `t`: `new`, `in`, `who`, `off`, `go` for the waiting room, `r` round, `e` result, `bye`, `p` and `q` banana, `u` horn or power cut, `h` and `o` couscous. `emit()` sends and also applies it here.
- `online` cups run on the real clock and go on while a player is paused.
- **New track:** an entry in `TRACKS`. Cars: a few road crossings, `Route.road` finds the way (some roads are one-way, so check the drawn line). Drones: rings `[x, z, height]`. Then check every metre: `campus.solid.free` and `campus.hard.free` for cars, `solid.push` and `roof` for drones. Trees grow away from drone tracks by themselves.
- Difficulty is `SKILL` in `rivals.ts`. Easy: an average driver wins. Serious: a good one wins about half. Monsters: one mistake is too many. Measure again after changing it, or the driving physics.
- Cars parked on a track are kept in `stash` and come back in `quit()`.

## Football

- Positions are on the pitch: `a` along it, `b` across, metres from the middle. `at()` and `loc()` in `stade.ts` convert. The stadium is far from the spawn, so the coach near the spawn and the menu take the player there, and `quit()` brings them back.
- `phase` goes `kick`, `run`, `goal`, `half`, `end` (`lobby` first in a room). `World.game` is true during a Cup or a match: use it, not `cup.on`, to switch campus things off.
- Everybody moves their own player. The `boss` (lowest number, not paused) moves the ball, the computer players and the clock, and sends them in the state field `y`. Phases change only through `turn()`, numbered by `seq`. Kicks, slides, falls and surprises are messages, applied by everybody in `take()`.
- Players are the numbers 1 to 8, computer players start at 11. When a friend leaves, `lost()` gives their shirt to the computer.
- Difficulty is `SKILL` in `foot.ts`. With a clumsy bot as the human, matches are close at all three levels. A hard shot in the corner from 8 m goes in about 95, 47 and 32 times out of 100. Measure again after touching keepers, tackles or `gain()` (how fast the couscous bar fills: it decides most matches).
- New surprise: a line in `EVENT`, then test `this.ev` where it matters.

## Recipes

- **New trick:** add it to `list()` and `use()` in `chaos.ts`. **New disaster:** `event()` and `run()`.
- **New item the player can own:** also add it to the lists in `bag.ts`.
- **New school supply:** an entry in `SUPPLIES` in `shop.ts`; `Chaos.begin()` moves it from `save.sup` to `chaos.kit`, then test `kit.has(id)` where it matters. **New snack:** `SNACKS` in `food.ts`, plus a shape in `foodMesh()`.
- **New quest:** add an entry to `DEFS` in `quests.ts`, then handle its id in `start`, `goal`, `text`, `update` and, if needed, `near`. `stop()` must remove everything it created. Rewards are save fields used up in `Chaos.begin()` or by a trick.
- **New calisthenics move:** poses come from `onBar`, `onDip` and `onMat` in `gym.ts`, which place the hands on the bar with two-bone arms (`reach`). Add the move's id to `MOVES` and `NAME`; challenges are in `GOALS`. Muscle never helps in exams.
- **New silly sound:** a method in `audio.ts` built on `curve()` (pitch curve, filter, tremolo). Check its level against the others: peaks between 0.1 and 0.7.
- **New shop or character:** `poi()` in `world.ts`.
- **New realistic car:** an entry in `CARS` in `cars.ts` (curves in metres, distance measured from the nose, plus `draw` for lights and grilles), then its type in `SPEC` and `PAINT` in `vehicles.ts`. `loose` is how long it slides, `eng` which engine sound it gets. `meet()` in `world.ts` parks one of each near the spawn.
- **New room:** a new `Kind` and builder method in `interior.ts`, opened with `world.onEnter`.
- **New Arduino lesson:** an entry in `LESSONS` in `arduino.ts`. Keep the electronics correct: people learn from it. `check()` gets a function that says whether two pins are connected; the first code option is the right one. The last lesson gives the drone.
- **When a rule, price or key changes,** update its page in `help.ts` too. Write keys as `k('KeyE', 'Use')`: the key for computers, the button's name for phones. `go(id, text)` makes a button that sets the GPS to a `poi`.
- **New trailer scene:** an entry in `script()` in `trailer.ts`: `n` is the length in bars of music (2.3 s), `pre` moves things before the world updates, `cam` places the camera and the extras after. When a big feature is added to the game, give it a scene. Nothing is saved while it plays (`hold` in `save.ts`), and `end()` must put everything back.
- **New exam:** an entry in `EXAMS`. Also add its id to the per-exam tables in `hard()` and `start()` in `exam.ts`.

## Testing

Start a server, then run a script against it:

    npx vite --port 5199 --strictPort
    BROWSER=/path/to/chromium node tools/shoot.mjs my-test.mjs
    TOUCH=1 node tools/shoot.mjs my-test.mjs       # emulated phone

The script exports `default async (page) => {}`. In dev, or with `#debug` in the URL, `window.game` gives you `world`, `exam`, `room`, `save`, `input`, `ui`, `net`, `begin()`, `enterExam(def)` and `step(frames)`. The runner prints console errors. Keep test scripts and screenshots out of the repo.

- Stub `game.input.lock = () => {}` first, or losing the pointer lock pauses the game.
- For fast simulation, call `game.renderer.setAnimationLoop(null)` and use `game.step(n)`. Text timers use real time, so messages overlap in fast-forwarded screenshots.
- Exam bots that never await must set `game.exam.chaos.chances = 0`, or excuses block the strikes.
- Measure FPS in real time with nothing else running. The target is 60.
- Look at the screenshots, on desktop and phone. Most bugs so far were visual or in prompts.
- For balance, a careful bot with gear should pass and a careless one should be expelled from exam 2 on.
- Stop only the servers you started.

## Rules

- This is a parody: characters are fictional and it is not affiliated with USTHB. Keep the disclaimer in the menu, and never use real professors' or students' names. Zaki of CELEC is there at the owner's request: first name only, and always shown kindly.
- Keep the OpenStreetMap credit (ODbL) in the menu and README. The licence requires it.
- CELEC is a real club. Its room and characters are invented, so keep it friendly.
- Keep the creator credit in the menu: Nasri Anis, linked to https://github.com/NasriAnis, and the Instagram account, https://www.instagram.com/nasri.anis_/. The owner asked for both.
- No other personal data, local paths or secrets in the repo.
