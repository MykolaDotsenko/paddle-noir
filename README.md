# Paddle Noir

[![Quality](https://github.com/MykolaDotsenko/paddle-noir/actions/workflows/quality.yml/badge.svg)](https://github.com/MykolaDotsenko/paddle-noir/actions/workflows/quality.yml)

**A neon arcade ping-pong game for phones and desktops, with a brick-breaking game and a space shooter beside it, built with Vanilla JavaScript, Canvas and Web Audio.**

[**Play Paddle Noir →**](https://paddle-noir.vercel.app/)

It began as a one-script Pong exercise in 2024. The current version keeps the same small game at the center but rebuilds it around a deterministic simulation, explicit dependency boundaries and independently testable browser adapters.

![The Paddle Noir title screen beside a live match](./docs/preview.png)

## The game

Paddle Noir is meant to feel like the last surviving arcade cabinet in town, not a dashboard with a canvas in the middle.

### Modes

- **Solo** — first to 7 against the computer.
- **Rush** — three-life survival where the ball keeps getting faster, with an arcade high-score table to climb: the regulars' best runs under a record nobody signed, and yours once you put three initials to it.
- **2P** — two people sharing one phone or keyboard.
- **Career: The Last Arcade** — a ladder of nine opponents with different rules, ending with **The Landlord**, who wants to replace the arcade with a parking lot. Each is announced on a versus card under a neon emblem of its own, and has something to say when the match is over.

- **Bricks** — the cabinet's second game: the same paddle and ball against eight walls of bricks instead of an opponent. Tough bricks take two hits, steel only gives way to a blast or a super, and a bomb takes its neighbors with it, one bomb setting off the next. Bonuses fall for the paddle to catch (a wider paddle, more balls, a laser, a safety net, a slower ball, a spare ball), bricks broken without the paddle touching a ball build a combo, and the supers work on the wall: a fireball goes through bricks, thunder takes a column, a zigzag a row, a phantom splits the ball in three.

- **Nova** — the cabinet's third game: the paddle is a starship. It fires by itself, so the player only steers, as in every other mode, and everything else grows out of steering. Five sectors, each under a sky of its own (a ringed giant's belt, a nebula with a hive in it, the night side of a city world, a dying star, a black hole) and each with something new in it: rocks that split, fuel pods that set each other off, a crystal to crack, drones in formation, darts that aim before they dive, gunships, lancers whose beam shows where it will burn before it does, a meteor storm. Each ends with a boss that fights in patterns, the fiercer the weaker it is: Goliath, a mountain with a molten heart, the Hive Queen, the Longbow, the Warden and the Dreadnought, the last two armored until their turrets are shot off. **Build it your way:** before each sector three modules come down, a third of the court each, and the ship takes the one it flies under: more cannons, homing missiles, wingmen, rail shots that go through, a shield that comes back, a tractor for stardust, a capacitor for the super. **Fly close:** a shot that just misses scores and charges the super, stardust from what goes down is there to be swept up, and the same way steered twice rolls the ship right over, untouched, throwing back every shot around it. The multiplier grows until the ship is hit, and the hotter the run the faster the enemies' fire, so the game leans on whoever flies well and eases off whoever does not. Bonuses fall (rapid fire, a triple shot, a shield, a spare ship), and the supers work out here too: a fireball goes through everything in its way, a zigzag fans bolts across the court, thunder jumps from the ship to the six nearest enemies, and a phantom keeps the ship out of harm's way a while. The fleets, the rocks and the bosses are solid models lit by their sector's own light, and go up in billowing fireballs.

- **Warp** — the cabinet's fourth game: a racing cup in neon, seen from just behind the craft, as the arcade racers drew it. The paddle is the craft, and it flies by itself, so the player only steers, as in every other mode. Eight courses bend left and right and roll over hills that hide what is behind a crest and speed a craft up on the way down: a synthwave sunset with its striped sun, palms and a city of lit towers; a canyon between rock walls under an aurora; a skyway above the clouds; the ribs and masts of a station round a ringed planet; a tunnel of light into the warp core; a frozen moon; a volcanic foundry; and an industrial scrapyard. Five rivals race each, each in a craft and a color of their own: the arcade's regulars, faster course by course, some with a way of their own (a blocker covers your line, a weaver never holds one), and the Landlord in the last race, who drops mines for whoever follows. Rings flown dead center, gates threaded through their gap, ramps that throw the craft over everything to the rings that hang in the air, a drift charged on the inside of a bend, a slipstream's slingshot, a rocket start with a flick as the lights go green: every trick landed without a crash raises the flow, which multiplies what the next one scores. Mines, drifting debris, slow cargo haulers and a gate missed spin the craft out and end the flow. Finish in the places a course asks for to go through, or spend a credit flying it again, and win the last race to take the cup. The supers work on the course too: a fireball is an afterburner that smashes through everything, a zigzag a shockwave that takes down every rival near, thunder strikes the two just ahead, and a phantom flies through it all. And the craft is armed. Nitro is the one thing the player asks for (a swipe up, a click, or ↑): a bar of it burns faster than any boost, and at that speed the craft rams rivals out of its way; tricks and the blue cells on the course fill the tank. The guns fire by themselves at a rival lined up ahead and wear its hull down; a rocket from an orange crate locks on to a rival roughly in line, launches itself and homes; a shield takes a crash in the craft's place. A cup, won or lost, pays out tickets, and the **Hangar** in the Warp menu takes them: eight craft, each good at something (the Kestrel everyone starts in, the nimble Hornet, the fast Manta, the hard-hitting Tempest on its crossed wings, the armored Bulwark gunship, the Comet, a cockpit towed by two huge engines, the Halo saucer with its tank of nitro, and the black, faceted Wraith), each with an engine, nitro, grip, armor and guns to tune three levels up, and a paint, a decal and a light under it, which cost nothing. Two consoles beside the lane make a bridge: nitro, an overdrive for the guns, a rocket fired by hand, an emergency shield, and each craft's own warp system (a sharper aim, a phase through hazards, a long boost, a swarm of rockets, an armor plate, a burn at the redline, a bar of nitro, a cloak no lock can hold), each with a fill for how far it has recharged and, with a keyboard, its key (N, G, R, F, E). On a phone the craft steers with two buttons under the track, a floating stick or the classic drag, whichever the player picks. And the cup tells a story, *The Last Signal*: a chapter a race, each with a mission to fly (rings dead center, boost pads, rings in the air, supply caches, the Landlord's escorts) and short radio lines that never cover the lane, the Landlord himself breaking in halfway. The board after each race says whether its fragment of the signal was recovered, and the **Signal Log** in the Warp menu keeps every fragment ever decoded, between cups; recover five and HORIZON's own Signal decal waits in the hangar. Each course keeps the player's best time: the record to beat shows on the grid, and the board after the race says whether it fell. Rivals ahead trail their light on the lane, exactly where their slipstream is, and it lights up while the player sits in it; flat out, the view stretches out ahead. And the field fights back: rivals lock on from behind and fire rockets, trenches bristle with turrets, and the hull only takes so much, so the craft can roll (the same way steered twice, a flick down, or S) and send what hits it straight back. The craft are solid models in metal and glass, pictured from every angle under each course's own sky, with glowing nozzles, plumes with shock diamonds, rockets slung under the wings, navigation lights and a tail strobe; vortices trail off the wing tips at speed and a vapor cone forms on nitro.

- **The Abyss** — the cabinet's fifth game, and the first in which the player walks any way they like: put a finger down anywhere and push, or use the arrows. Under the arcade is a buried world, and the hero goes down into it, striking by themselves at the hordes that live there. What falls leaves glints to grow by, and each level stops the fight for a choice of one card in three: six arms, six gifts, and an arm brought to its top with the right gift at its side ascends into something that fills the board. **Make friends:** now and then a foe leaves its soul, and that creature comes along and fights beside the hero; eight kinds can be won over, each with its own way of fighting, each evolving twice as it is won over again, and now and then a gilded one. **Keep what you find:** creatures and relics go home to the den at once, so even a lost descent leaves the player stronger, and the den is where they choose who sets out with them and which three relics to wear. This first world has four floors: the Lost Tokens, the Cable Roots, the Cold Vault, and the seat of the Collector, who fights in three tempers. Champions, surges, token thieves and old cabinets that wake when somebody stands by them come along the way. **Nobody gets hurt:** the creatures have been on shift for the Collector since 1987, and whoever the hero brings down goes home under a balloon, waving. They complain about the canteen, champions wear a bowler to work, one old cabinet still knows a song and has the whole horde dancing for eight seconds, another keeps the cake they were all promised, which nobody can walk past, the one who sets out can be petted in the den, and a lost descent ends with who did it and how many went home early. **A loss is a nap:** each one in a row, up to five, sends the hero back down healthier and hitting harder, until they win. The Fun extras setting turns the talking off.

- **Street** — the cabinet's sixth game, in the making: a car in the traffic of a winding city street, seen from behind and a little above. It keeps its lane, and slows down behind whoever is ahead; the player changes lanes, speeds up and overtakes. It opens with a menu: the story, the endless run, or just a cruise. The story is *One Night for the Last Arcade*: a courier with a pizza has till dawn to get an old deed to City Hall, before the Landlord flattens the arcade for a parking lot. Each of its six chapters is played its own way (a delivery, a load that takes only so many bumps, tow trucks to outrun, a black car to ram, tokens to gather, and the Landlord's van), with the cast on the radio meanwhile; each gives up to three stars, which open colors for the car, and gets a little easier after each time it goes wrong. In the endless run the first move starts the clock: gates across the road, 800 meters apart, give more seconds, and each opens a leg with traffic of its own (Downtown, Rush hour, Lane hoppers, Fast lane, Delivery round, Tight squeeze, Vex is back) and a dare worth 5 seconds more. Leaving a lane at the last moment is a close call, and passing two cars at once, one on each side, threads the needle: both fill the nitro, which goes far past the top speed; full, it is an overdrive that knocks cars out of the way. On the road lie nitro, shields that take one bump, clocks worth 3 seconds, rows of tokens, and jumps of light that throw the car over the traffic; coming down on a roof it bounces on. The street bends now one way, now the other, and lit arrows along the outside tell so in time. Whoever keeps holding the way a bend goes drifts through it: the longer, the hotter the sparks, from pale to blue, gold and violet, and letting go turns them into a burst of speed, nitro and points; a bump puts them out for nothing. Overtakes in a row count up to five times over, until a bump. Cars about to change lanes throw amber arrows into the lane they are going to. When the time is up the outcome is shown, the best is kept, and the next run starts at once from where the car is; or one may just cruise. Arrows or WASD drive, and held in a bend they drift; Space or Shift fires the nitro, G holds the throttle by itself, Enter starts another run. On a phone the throttle always holds itself: a tap or a swipe changes lanes, a finger that stays there drifts, a swipe up fires the nitro, pulling down brakes. Gamepads work too, and phones that can vibrate do, unless vibration is off in the arcade's settings. It is a page of its own at `drive/`, drawn in 3D with three.js. Its graphics are built up in stages, 0 to 6, switched with the digits, or in the menu and while cruising with the buttons at the top. Stage 0 is plain boxes. Stage 1 is a city out of a fixed seed: eight blocks that go round and round, of houses with four kinds of facade, cornices, fire escapes, air conditioners, water tanks and aerials, over shops with awnings and upright signs, with wires, lamps, traffic lights and a footbridge, all in about 35 draw calls. The cars are shaped in code, and nobody's real ones: a low racer 4.5 meters long for the player, with a strip of light across its tail, two exhausts with glowing rings in them, a wing and a diffuser, and for the traffic a fastback, a tall pod and a shuttle. Their front wheels steer, their rims blur with speed, and the player's leans on its springs. Stage 2 dresses that city in photographs of brick, concrete, asphalt and paving (Poly Haven, CC0, kept in `drive/textures`, so the game needs no other site): glass set back in the wall with a room behind it, cracks, patches and worn markings on the road, lacquer, carbon and glass on the cars with scratches and dirt on them, a soft daylight with shadows, and shade in the corners, in about 60 draw calls. In stage 3 it has rained: the road mirrors the street, clearly in the puddles and in long upright streaks on the wet asphalt, the more the flatter one looks along it; drops send rings over the puddles, and the bodies and windows of the cars mirror what is around them, in about 90 draw calls. Stage 4 is night: the windows, signs, street lamps, traffic lights, tail lights and exhausts shine of themselves, many times brighter than white, and glow for it. Behind some windows the light is warm, behind others cold, some have their curtains drawn and many are dark. The two nearest street lamps are real lights that throw shadows, in about 100 draw calls. In stage 5 it pours: the light of the lamps and headlights stands in the air as beams, thousands of thin streaks of rain light up as they fall through them, the wheels throw up spray, and drops run down the lens, in about 105 draw calls. Stage 6 grades it like a film: teal shadows, amber lights, an S-curve and ACES tone mapping that burns nothing out, a slight vignette, some grain, colors that part a little at the rim, and a smear from the speed that leaves the player's car sharp. The picture finds its own size: when frames take longer than 25 ms it is drawn at fewer pixels, down to half to a side, and when they take less than 17 ms it grows back; only where the smallest is still too slow do the shade in the corners, the drops and the smear go. T, or a tap on the line with the draw calls, opens a table of what each pass of a frame takes. The street opens with stage 6, and a device that cannot hold it gets a lower one the next time. Whatever goes wrong in a stage you pick, the drive falls back to stage 0 and goes on. It is heard too, from the first key or tap on, and every sound is made by the game itself, none is a recording: a V8 worked out from its cylinders and pipes, with gears that go up, pops when the throttle is let go, tires, wind, cars that bend in pitch as they pass, bumps and horns, wet asphalt from stage 3, rain and far thunder from stage 5. Three songs of its own, Afterburn, Slipstream and Chrome Teeth, play in turn; they grow dull as the car slows down, and overtakes ring along in key. Q switches the sound, M the music, N puts on the next song, and so do the buttons on the right; the two switches are the arcade's own.

Career opponents change the same underlying simulation rather than loading separate game implementations. Boss attacks, difficulty and scoring differences are data/rules layered on top of the core match.

### Supers and arcade mechanics

Returns charge a super meter. A full meter can fire **Fireball, Zigzag, Phantom or Thunder**.

Optional power-ups add Wide, Shrink, Turbo, Ghost and Multiball. Curve shots come from paddle movement at impact rather than a separate button.

The game also includes match-point drama, long-rally escalation, synthesized music/sound, vibration, small arcade jokes — a coin drops and CREDIT 01 shows as a match starts, and the arcade's sound man leans in to whoop at your first super of a match — and over-the-top finishing animations. Those effects are driven by domain events rather than mixed into the physics loop.

## Engineering

### Deterministic core

The match state contains its own random source. Given the same initial state and seed, the simulation can replay the same match exactly.

Core rules do not read the wall clock, browser globals or uncontrolled randomness.

### Domain events instead of browser side effects

The simulation emits events such as:

`paddle-hit` · `point` · `match-point` · `pickup` · `super-ready` · `game-over`

Independent adapters turn those events into rendering, sound, music, vibration and UI effects.

### Physics that stays stable at speed

The ball uses swept contact against a moving paddle in the paddle's frame of reference, avoiding high-speed tunnelling through the paddle.

Contact position controls bounce angle; paddle motion adds curve without changing speed.

Property-style simulation checks cover more than 100,000 steps without unresolved paddle overlap.

Bricks get the same swept contact: a ball meets a brick's face or its rounded corner where it really would, leaves a corner at the angle a real corner sends it, and can meet several bricks in one step. Broken bricks fly apart the way the ball was going, and fall.

### Fixed-step simulation

Gameplay advances at a fixed timestep and rendering interpolates between simulation states.

Slow motion and hit-stop change time scale/hold behaviour without changing the simulation step itself.

### Rules and content as data

**Warp: Hunted.** A rival on your tail takes a second and a half to lock on, says so in brackets round your craft, and fires. Leave its line to shake the lock, swerve as the rocket arrives, outrun it on nitro, take it on a shield, or roll as it hits and it goes on after the rival ahead of you. With nobody ahead, a rocket of your own drops as a mine for whoever follows. Hits and crashes wear the hull; without one the craft is wrecked and loses seconds, and the green canisters and service relays mend it. Five courses run through a trench whose turrets fire at where you were, and end it over an open core shaft: fly dead over it and the core goes up, taking the rivals near with it. Gold chips lie in runs of six, worth points, which are tickets. Seven courses hide a gate to hyperspace at the lane's very edge, and a bar of nitro lit just as the last one burns out is a redline, hotter each time up to three. The lanes are dark glass whose six-sided cells light under every craft, between banked walls and over a pulsing rail.

**Warp: Outlaw League.** Two service relays, at one-third and two-thirds of each race, top up one rocket, one nitro bar and some of the hull within the craft's capacity. Each race posts a one-off bounty on its last grid rival: take them down for 300 points and a refill. VOLT FM broadcasts the bounty, service stops, overtakes, takedowns, recovery calls and the fight behind you between story transmissions. The Last Signal now follows an underground racing league hiding HORIZON's stolen reactor; the original five missions and persistent Signal Log remain intact. No licensed music or characters are used.

**Warp rock radio.** Three original synthesized hard-rock tracks — Outlaw Rock, Redline Riot and Rift Thunder — bring power chords, galloping bass riffs, and backbeat drums to the cup. With the default Neon setting, Warp automatically picks a track for each course; any other selected track overrides the rotation. All three are also available through the existing track selector, preview and music toggle. The original music uses no samples or recordings from commercial games.

**Warp precision airframes.** Close ships and hangar portraits feature layered, bank-lit intake nacelles, machined nozzle collars with actuator petals, cooling louvers, warning stencils and damage-dependent fine scratches. Halo uses radial heat-exchanger cassettes. This is how the craft are drawn where the browser has no workers to picture the solid models; distant craft retain their cheaper rendering path. No external assets or GPU dependencies are required either way.

**Warp airframes, finished.** The pictured craft have paneled skins with rivets and hatches, a two-tone scheme and a racing number each, worn edges, heat-tinted nozzles with glowing liners, and a clear canopy with a pilot under it (Halo's has antennae). Their engines burn with pictured fire, shock diamonds and all at full thrust, and the hangar lights them with its own lamps.

**Outlaw League: Planetary Circuits.** The original five circuits retain their indices and records. Frostbite Pass (2.6 km), Inferno Foundry (2.8 km), and Scrapyard Dominion (3 km) extend the campaign to eight races, each with its own palette, parallax landmarks, rivals, story objectives and music. The Signal decal still unlocks at five recovered fragments; all eight are needed for the full campaign ending.

**Warp cinematic rendering.** Course-aware directional metal highlights, ceramic inserts, reflected edge light and heated exhaust rims enhance close airframes. Bounded smoke and turbulence paths, snow/ash/dust, depth-layered infrastructure, and a cached color grade/vignette make the eight worlds distinct. Nitro/warp adds a subtle edge fringe; reduced motion omits animated particles and fringe. Canvas 2.5D approximates these effects without actual PBR, framebuffer blur/refraction, or GPU post-processing. Existing hitboxes, controls and saved progress are unchanged.

Solo, 2P, Rush and Career all use the same simulation, and Bricks runs on the same paddle, ball, walls, spin and supers, with a wall of its own in place of the far paddle. Nova keeps the paddle, its steering, the countdown, the super meter and the end of the game, and puts space in place of the ball. Warp keeps them too, and puts a course in place of the court: the countdown becomes the start lights, before every race. The Abyss keeps the countdown and the end of the game, and trades the paddle for somebody who walks.

A rules object decides how a point counts, while the Career catalogue defines opponents and boss behaviour, the Bricks levels are drawn as text, a character a brick, the Nova sectors are lists of waves, and the Warp courses are lists of bends and hills with how often rings, pads, ramps, gates and hazards come, and the floors of the Abyss are lists of who lives there and when something out of the ordinary turns up, without duplicating the engine.

## Architecture

```text
browser input ─┐
storage ───────┤
audio ─────────┤
view/canvas ───┤
               ▼
        application layer
               ↓
        deterministic domain
        match · physics · AI
               ↓
          domain events
               │
        ┌──────┴──────┐
        ▼             ▼
     render         effects
```

Browser globals are passed into adapters rather than imported into the domain.

JSDoc contracts are checked by TypeScript without compiling the JavaScript that ships.

More detail: [engineering notes](docs/engineering.md).

## What this repo demonstrates

- explicit dependency direction without a framework;
- deterministic simulation and replayable seeded randomness;
- state-machine lifecycle: `ready → running ↔ paused → game-over`;
- testable adapters for input, storage, audio and vibration;
- fixed-step physics + render interpolation;
- rules-as-data and content-as-data;
- architecture boundaries enforced by ESLint;
- recorded reference matches that catch unintended gameplay drift;
- Canvas rendering tuned for phones;
- accessible dialogs, focus handling and reduced-motion support;
- desktop/mobile Playwright tests that assert against the rendered game.

The arcade itself has **no runtime dependencies, bundler, React layer or game engine**. Street alone uses a library, three.js, served from its own copy in `drive/vendor` and loaded only by those who open that game.

## Stack

- semantic HTML
- modern CSS
- Vanilla JavaScript + native ES modules
- Canvas 2D
- Web Audio
- Web App Manifest
- Node built-in test runner/coverage
- ESLint
- TypeScript type-checking over JSDoc
- Playwright
- GitHub Actions + Vercel

## Deployment

The live game is available at [paddle-noir.vercel.app](https://paddle-noir.vercel.app/).

Vercel deploys the `main` branch from the **private** GitHub repository. The `vercel.json` build assembles only the static browser runtime files into `site/`; tests, documentation, and development tooling are not part of the published output. GitHub Actions continues to run the quality and browser test suites independently.

## Controls

- **Touch:** drag on the court or thumb rail.
- **Mouse:** move over the court.
- **Keyboard:** arrows or A/D; Space starts/pauses; Esc pauses.
- **Player 2:** J/L or numpad 4/6.
- **Curve / super:** flick the paddle as it meets the ball.
- **Warp:** a swipe up, a click or ↑ for nitro; the same way steered twice, a flick down, S or ↓ for a roll; N, G, R, F and E for the bridge.

The active input method owns the paddle; the game pauses when the tab/window loses focus.

## Run locally

The game has no runtime install step. Serve the ES modules over HTTP:

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000`.

Quality tooling:

```bash
npm ci
npm run check
npx playwright install chromium
npm run test:e2e
```

## Recruiter walkthrough

For a quick technical review:

1. [`script.js`](./script.js) — composition root
2. [`src/application/ports.js`](./src/application/ports.js) — adapter contracts
3. [`src/domain/game.js`](./src/domain/game.js) — match state/events
4. [`src/domain/physics.js`](./src/domain/physics.js) — collision model
5. [`src/domain/opponent.js`](./src/domain/opponent.js) — computer opponent
6. [`eslint.config.js`](./eslint.config.js) — architecture constraints
7. [`.github/workflows/quality.yml`](./.github/workflows/quality.yml) — automated quality and browser tests

## License

[MIT](./LICENSE)

## Author

Mykola Dotsenko
