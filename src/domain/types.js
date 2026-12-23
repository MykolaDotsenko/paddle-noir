/** @import { WarpStoryState } from './warp-story.js' */

/**
 * Shapes shared by the game domain. This module is type-only: it exports no runtime values.
 *
 * @typedef {'ready' | 'running' | 'paused' | 'game-over'} GamePhase
 * @typedef {'player' | 'opponent'} Side
 * @typedef {'wide' | 'shrink' | 'turbo' | 'ghost' | 'multi'} PowerUpKind
 *
 * @typedef {object} Ball
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} spin Curve rate in radians per second; positive spin bends the ball toward +x.
 *
 * @typedef {Ball & { id: number, ttl: number }} ExtraBall A ball Multiball split off the ball.
 *   It bounces, is returned and scores like the ball, but its returns do not count toward the
 *   rally; it fades after `ttl` seconds, and the next point clears it.
 *
 * @typedef {object} Paddle
 * @property {number} x
 * @property {number} vx Smoothed horizontal velocity, which a hit turns into spin.
 *
 * @typedef {object} Pickup A power-up waiting on the court.
 * @property {number} id
 * @property {PowerUpKind} kind
 * @property {number} x
 * @property {number} y
 * @property {number} ttl Seconds before it vanishes.
 *
 * @typedef {object} Modifiers Seconds left on the power-up effects a side is under.
 * @property {number} wide This side's paddle is enlarged.
 * @property {number} tiny This side's paddle is shrunk, by the other side's Shrink or a boss's attack.
 * @property {number} ghost This side cannot see the ball in its own half, by the other side's Ghost.
 * @property {number} lag This side sees the balls move in fits and starts, by the Lag boss's attack.
 *
 * @typedef {'drip' | 'beam' | 'lag'} HazardKind
 *
 * @typedef {object} Hazard A boss's attack on the player, announced before it strikes.
 * @property {HazardKind} kind a drip falls toward the player's paddle; a beam strikes a column
 *   of the player's half; lag makes the player see the balls in fits and starts
 * @property {number} x center
 * @property {number} y a drip's center; a beam and lag have no height
 * @property {number} warn seconds of warning left before it strikes
 * @property {number} ttl seconds a beam stays dangerous once it strikes
 *
 * @typedef {'fireball' | 'zigzag' | 'phantom' | 'thunder'} SuperKind
 *
 * @typedef {object} SuperMeter A side's super meter, which returns and lost points fill.
 * @property {number} charge from 0 to 1; a full meter holds a super, which a flick at a return fires
 * @property {SuperKind | null} kind the super a full meter holds, drawn as it fills; after it is
 *   fired, the last one, which the next draw avoids
 *
 * @typedef {object} SuperShot A super in flight, until it is returned or a point is scored.
 * @property {SuperKind} kind
 * @property {Side} side who fired it
 * @property {number} speed the speed an ordinary return would have had; the return that answers
 *   the super goes on from it, so the rally keeps its pace
 *
 * @typedef {'plain' | 'tough' | 'steel' | 'bomb'} BrickKind
 *
 * @typedef {object} Brick A brick of the Bricks game's wall.
 * @property {number} id
 * @property {number} row its row in the level's layout, from 0 at the top; the board colors it by row
 * @property {number} x its left edge where the formation rests; a drifting formation adds its drift
 * @property {number} y its top edge
 * @property {number} w
 * @property {number} h
 * @property {BrickKind} kind plain breaks at a touch; tough takes several; steel only breaks to a
 *   blast or a super; a bomb blasts its neighbors as it goes
 * @property {number} hp hits it still takes
 * @property {number} fuse seconds until a bomb caught in a blast goes off itself; 0 while unlit
 *
 * @typedef {'wide' | 'multi' | 'laser' | 'shield' | 'slow' | 'life'} DropKind
 *
 * @typedef {object} Drop A bonus falling from a broken brick, for the paddle to catch.
 * @property {number} id
 * @property {DropKind} kind
 * @property {number} x
 * @property {number} y
 * @property {number} vy it falls under gravity, up to a top speed
 *
 * @typedef {object} Bolt A laser bolt the paddle fired, flying up.
 * @property {number} id
 * @property {number} x
 * @property {number} y
 *
 * @typedef {object} BricksState The wall and everything around it in the Bricks game.
 * @property {number} level the level being played, from 0
 * @property {readonly Brick[]} bricks
 * @property {number} time seconds played on this level, which a drifting formation moves by
 * @property {number} drift how far the formation has drifted sideways from where it rests
 * @property {readonly Drop[]} drops
 * @property {readonly Bolt[]} bolts
 * @property {number} laser seconds of laser left
 * @property {number} laserIn seconds until the laser fires again
 * @property {number} shield saves the safety net under the paddle still has
 * @property {number} combo bricks broken since the paddle last touched a ball
 * @property {number} points
 * @property {number} pierce bricks a fireball in flight still passes through
 * @property {number} idle wall and steel bounces since anything broke or the paddle played
 * @property {number} quiet seconds of play since a brick last broke, or a tough one took a hit
 * @property {number} nextId
 *
 * @typedef {'ball' | 'bolt' | 'blast' | 'super'} BreakCause
 *
 * @typedef {'rock' | 'pebble' | 'crystal' | 'pod' | 'meteor' | 'drone' | 'dart' | 'gunship'
 *   | 'lancer' | 'turret' | 'boss'} EnemyKind
 *
 * @typedef {object} Enemy Something the ship of the Nova game shoots at.
 * @property {number} id
 * @property {EnemyKind} kind a rock splits in two pebbles; a crystal is a rock full of stardust; a
 *   pod of fuel blows up and takes what is near with it; a meteor falls fast; a drone weaves down
 *   and fires at the ship; a dart takes aim at the ship, then dives; a gunship comes to a stop near
 *   the top and strafes; a lancer lines up and burns a column of the court; a turret sits on a
 *   boss; and a boss ends every sector
 * @property {number} x center
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} rx half its width, as it is hit
 * @property {number} ry half its height
 * @property {number} hp
 * @property {number} maxHp
 * @property {number} age seconds since it appeared
 * @property {number} home a drone's line it weaves about; where a gunship, a dart or a lancer stops;
 *   the seconds a boss has fought
 * @property {number} sway how far a drone weaves to each side; how far through its swing a boss is
 * @property {number} phase where in its weave a drone started
 * @property {number} angle which way it is turned, in radians
 * @property {number} spin a rock's turning, in radians a second
 * @property {number} fireIn seconds until it fires, or until a dart dives
 * @property {number} stage what a dart or a lancer is doing: 0 coming in, 1 taking aim, 2 diving
 * @property {number} [host] the boss a turret sits on, by its id
 * @property {number} [dx] where on that boss it sits, from its middle
 * @property {number} [dy]
 * @property {readonly number[]} [timers] seconds until each of a boss's attacks comes again
 *
 * @typedef {'bolt' | 'seeker' | 'parried' | 'spread' | 'fireball'} ShotKind the ship's bolt, a missile
 *   that homes, an enemy's shot thrown back, a zigzag's bolt, or a fireball
 *
 * @typedef {object} Shot A shot the ship fired, flying up.
 * @property {number} id
 * @property {ShotKind} kind
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} power damage it does
 * @property {number} radius
 * @property {readonly number[]} hits enemies it has gone through; it hits each once
 * @property {number} [pierce] enemies a bolt still goes through before it is spent
 *
 * @typedef {object} EnemyShot A shot an enemy fired at the ship.
 * @property {number} id
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 *
 * @typedef {object} Beam A column of light a lancer or a boss burns down the court. It shows where
 *   it will be before it is lit.
 * @property {number} id
 * @property {number} host who fires it, by its id: it goes out with them
 * @property {number} dx how far to the side of them it is
 * @property {number} x
 * @property {number} y where it starts
 * @property {number} half half its width
 * @property {number} aim seconds until it is lit
 * @property {number} hold seconds it burns once it is
 *
 * @typedef {'rapid' | 'triple' | 'shield' | 'life'} LootKind
 *
 * @typedef {object} Loot A bonus falling from a downed enemy, for the ship to catch.
 * @property {number} id
 * @property {LootKind} kind
 * @property {number} x
 * @property {number} y
 *
 * @typedef {object} Dust A grain of stardust from a downed enemy, drawn to the ship when it is near.
 * @property {number} id
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 *
 * @typedef {'cannons' | 'seekers' | 'wingmen' | 'rails' | 'aegis' | 'tractor' | 'capacitor'} ModuleKind
 *   what the ship can be built up with for the rest of a game: one more cannon, homing missiles,
 *   a wingman, bolts that go through, a shield that comes back, a stronger pull on stardust, and
 *   a super that charges faster
 *
 * @typedef {object} Offer Modules on their way down the court, one to a third of it: the ship takes
 *   the one in whose third it is as they arrive.
 * @property {number} y
 * @property {readonly ModuleKind[]} kinds from left to right
 *
 * @typedef {object} NovaState Space and everything in it in the Nova game.
 * @property {number} sector the sector being played, from 0
 * @property {number} time seconds played in this sector
 * @property {number} wave the wave of the sector being sent in, from 0
 * @property {number} spawned enemies of that wave sent in so far
 * @property {number} spawnIn seconds until the next one is
 * @property {number} sinceSpawn seconds since the last one was
 * @property {boolean} bossSent whether the sector's boss has come
 * @property {number} glory seconds left of the moment after a boss goes down
 * @property {readonly Enemy[]} enemies
 * @property {readonly Shot[]} shots the ship's
 * @property {readonly EnemyShot[]} fire the enemies'
 * @property {readonly Beam[]} beams the enemies'
 * @property {readonly Loot[]} loot
 * @property {readonly Dust[]} dust
 * @property {number} dustRun grains caught in one go
 * @property {number} dustIn seconds before the next grain starts a new run
 * @property {Offer | null} offer
 * @property {Readonly<Record<ModuleKind, number>>} modules how far each module is built up
 * @property {number} fireIn seconds until the ship fires again
 * @property {number} seekIn seconds until its missiles do
 * @property {number} wingIn seconds until its wingmen do
 * @property {number} aegisIn seconds until its shield comes back
 * @property {number} rapid seconds of rapid fire left
 * @property {number} triple seconds of the triple shot left
 * @property {number} shield hits the ship's shield still takes
 * @property {number} cloak seconds the ship is a phantom: nothing can hit it
 * @property {number} roll seconds left of a barrel roll: nothing can hit it, and shots are thrown back
 * @property {number} rollIn seconds before the ship can roll again
 * @property {number} rollWay which way it last rolled: -1 to the left, 1 to the right
 * @property {number} invulnerable seconds the ship is safe after it was hit
 * @property {number} calm seconds before the sector's first wave comes in
 * @property {number} chain enemies downed since the ship was last hit, less half of them each time
 * @property {boolean} flawless whether the ship has not been hit in this sector
 * @property {number} points
 * @property {number} nextId
 *
 * @typedef {'glimmit' | 'skitter' | 'gloop' | 'fangle' | 'coilback' | 'emberling' | 'wardstone' | 'tokenjaw'} Species
 *   a creature of the Abyss game, which may come to fight at the hero's side
 * @typedef {Species | 'collector'} FoeKind
 * @typedef {'spark' | 'arc' | 'ember' | 'drones' | 'frost' | 'rebound'} ArmKind what the hero fights
 *   with: sparks thrown at whatever is nearest, lightning, a ring of fire, drones, a wave of frost,
 *   and a disc that rebounds from one to the next
 * @typedef {'might' | 'haste' | 'vigor' | 'stride' | 'magnet' | 'bond'} GiftKind what makes the hero
 *   stronger: harder hits, quicker ones, health, speed, reach, and stronger friends
 * @typedef {ArmKind | GiftKind | 'snack'} CardKind
 *
 * @typedef {object} Card one of the three the hero is offered on growing a level
 * @property {CardKind} kind
 * @property {'arm' | 'gift' | 'snack'} type
 * @property {number} level the level it would bring it to; one past the top is an ascended arm
 *
 * @typedef {object} Hero
 * @property {number} x
 * @property {number} y
 * @property {number} px where they were a step ago
 * @property {number} py
 * @property {number} face which way they look, in radians, 0 to the right and a quarter turn down
 * @property {number} walked how far they have walked, for the picture of it
 * @property {boolean} moving
 * @property {number} hp
 * @property {number} maxHp
 * @property {number} safe seconds during which nothing can hurt them
 * @property {number} shield hits a shield still takes
 *
 * @typedef {object} Foe
 * @property {number} id
 * @property {FoeKind} kind
 * @property {number} x
 * @property {number} y
 * @property {number} px where it was a step ago
 * @property {number} py
 * @property {number} vx how it is being thrown, on top of how it walks
 * @property {number} vy
 * @property {number} face
 * @property {number} r
 * @property {number} hp
 * @property {number} maxHp
 * @property {number} speed
 * @property {number} power what its touch costs
 * @property {number} chill seconds it stays slowed
 * @property {number} age
 * @property {number} stage what it is about: 0 coming on, and then as its kind does
 * @property {number} actIn seconds to what it does next
 * @property {number} turns how many of its attacks a boss has made, or how often a foe has acted
 * @property {boolean} elite a champion, larger and tougher, with a chest
 * @property {boolean} gilded
 * @property {boolean} small half of one that came apart
 *
 * @typedef {object} Friend a creature at the hero's side
 * @property {number} id
 * @property {Species} species
 * @property {number} stage how far it has evolved, from 1 to 3
 * @property {boolean} gilded
 * @property {number} x
 * @property {number} y
 * @property {number} px
 * @property {number} py
 * @property {number} face
 * @property {number} actIn seconds to what it does next
 * @property {number} lunge how far into a strike it is, from 1 to 0, for the picture of it
 *
 * @typedef {object} HeroShot
 * @property {number} id
 * @property {'spark' | 'friend' | 'drone' | 'disc'} kind
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} radius
 * @property {number} power
 * @property {number} life seconds
 * @property {number} pierce how many more it goes through, or rebounds from
 * @property {readonly number[]} hits whom it has hit, by their ids
 *
 * @typedef {object} FoeShot
 * @property {number} id
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} radius
 * @property {number} power
 * @property {number} life seconds
 *
 * @typedef {object} Omen where something is about to come down, shown before it does
 * @property {number} id
 * @property {number} x
 * @property {number} y
 * @property {number} r
 * @property {number} left seconds
 * @property {number} total
 * @property {number} power
 *
 * @typedef {object} Puddle what slows and burns whatever wades into it
 * @property {number} id
 * @property {number} x
 * @property {number} y
 * @property {number} r
 * @property {number} life seconds
 * @property {number} power each quarter of a second
 *
 * @typedef {{ id: number, x: number, y: number, worth: number, drawn: boolean }} Glint a spark of
 *   what a foe was, which the hero grows by; drawn once it is on its way to them
 * @typedef {'soul' | 'chest' | 'heart' | 'lodestone' | 'bomb'} FindKind
 *
 * @typedef {object} Find something lying there to be walked over
 * @property {number} id
 * @property {FindKind} kind
 * @property {number} x
 * @property {number} y
 * @property {Species | null} species whose soul it is
 * @property {boolean} gilded
 *
 * @typedef {{ x: number, y: number, r: number, look: number }} Post something in the way
 *
 * @typedef {object} Cabinet an old machine that wakes, and gives something, once the hero has stood by it a while
 * @property {number} x
 * @property {number} y
 * @property {number} lit from 0 to 1
 * @property {CabinetHolds} holds
 *
 * @typedef {FindKind | 'disco' | 'cake'} CabinetHolds something to pick up, a song for everybody to
 *   dance to, or the cake they were all told about
 *
 * @typedef {object} AbyssState The floor the hero is on in the Abyss game, and the descent it is part of.
 * @property {number} floor from 0
 * @property {number} time seconds on this floor
 * @property {number} clock seconds the whole descent has taken
 * @property {number} calm seconds before the floor stirs
 * @property {number} glory seconds since a boss went down that it still savors
 * @property {number} disco seconds left of the song a cabinet plays, while every foe but the boss dances
 * @property {{ x: number, y: number, left: number } | null} cake what every foe but the boss would rather have than the hero, and for how many seconds more
 * @property {FoeKind | null} hurtBy who hurt the hero last
 * @property {Hero} hero
 * @property {readonly Foe[]} foes
 * @property {readonly Friend[]} friends
 * @property {readonly HeroShot[]} shots
 * @property {readonly FoeShot[]} fire
 * @property {readonly Omen[]} omens
 * @property {readonly Puddle[]} puddles
 * @property {readonly Glint[]} glints
 * @property {readonly Find[]} finds
 * @property {readonly Post[]} posts
 * @property {readonly Cabinet[]} cabinets
 * @property {{ x: number, y: number, open: boolean }} hatch the way down
 * @property {number} level
 * @property {number} xp towards the next level
 * @property {number} need what that takes
 * @property {number} owed levels grown whose card is still to be chosen
 * @property {readonly Card[] | null} offer the cards to choose from; everything holds still for them
 * @property {Readonly<Partial<Record<ArmKind, number>>>} arms the level of each the hero has
 * @property {Readonly<Partial<Record<GiftKind, number>>>} gifts
 * @property {Readonly<Record<ArmKind, number>>} ready seconds until each arm strikes again
 * @property {number} tick seconds until what burns burns again
 * @property {number} spawnIn
 * @property {number} soulIn seconds of the fight until the next foe to fall leaves its soul
 * @property {number} heartIn the same, for a heart
 * @property {number} sent how many of the floor's champions and surges have come
 * @property {number} kills
 * @property {number} run glints gathered in quick succession
 * @property {number} runLeft seconds before that is forgotten
 * @property {number} points
 * @property {boolean} risen whether the hero has been given their second chance
 * @property {readonly { species: Species, gilded: boolean, stage: number }[]} joined who came along, in order
 * @property {readonly string[]} relics what the chests held, by id
 * @property {number} nextId
 * @property {number} blend how far a frame is between the step before and this one, for the picture
 *
 * @typedef {'bolt' | 'super' | 'blast' | 'ram'} DownCause
 *
 * @typedef {'ring' | 'pad' | 'ramp' | 'gate' | 'crate' | 'cell' | 'mine' | 'debris' | 'cargo'
 *   | 'chip' | 'repair' | 'turret' | 'vent' | 'hyper'} TrackItemKind
 *
 * @typedef {object} TrackItem Something on a Warp course, where it stands.
 * @property {number} id
 * @property {TrackItemKind} kind a ring to fly through, a boost pad to fly over, a ramp to jump
 *   from, a gate, which is a barrier across the lane with a gap to thread, a crate with a
 *   rocket in it or a cell of nitro to pick up, or something to fly round: a mine, a drifting
 *   piece of debris, or a slow cargo craft; a chip, worth points, or a repair for the hull; a
 *   turret on the wall of a trench, or the shaft at its end; and the gate to hyperspace
 * @property {number} z how far along the course, in meters
 * @property {number} x across the lane, from -1 at its left edge to 1 at its right; a gate's gap
 * @property {number} sway how far it drifts to either side, across the lane, as time goes
 * @property {boolean} air whether it hangs in the air, where only a craft off a ramp reaches it
 *
 * @typedef {object} Course A Warp course as it is flown: its bends, its hills and what is on it.
 * @property {number} length in meters, from the start to the finish line
 * @property {readonly number[]} curves the bend of each stretch of the course, a stretch a segment
 * @property {readonly (readonly [number, number, number])[]} hills the waves its height is the sum
 *   of: how high each is, how long, and where along itself it begins, from 0 to 1
 * @property {readonly TrackItem[]} items in the order they come
 *
 * @typedef {object} Racer A rival in a Warp race.
 * @property {number} id
 * @property {number} pilot who flies it: a place in the course's list of pilots
 * @property {number} z how far along the course, in meters
 * @property {number} x across the lane, from -1 to 1
 * @property {number} speed meters a second
 * @property {number} line where across the lane it means to be
 * @property {number} lineIn seconds until it picks a new line
 * @property {number} boost seconds of boost left
 * @property {number} spin seconds it is still spinning after a hit
 * @property {number} bumped seconds before it can be bumped again
 * @property {number} air seconds it is still in the air after a ramp
 * @property {number} mineIn seconds until a pilot who drops mines may drop the next
 * @property {number} hull how much more the player's guns must do to it to take it down
 * @property {number} finish seconds the race had run when it crossed the line; 0 until then
 *
 * @typedef {object} Missile A rocket the player has launched, on its way to a rival.
 * @property {number} id
 * @property {number} z
 * @property {number} x
 * @property {number} target the rival it homes on, by its id
 *
 * @typedef {object} Hostile A rocket a rival has sent after the player.
 * @property {number} id
 * @property {number} z
 * @property {number} x
 * @property {number} pilot who sent it
 * @property {number} left seconds before it gives up
 *
 * @typedef {{ id: number, z: number, x: number }} Trap A mine the player has left for whoever follows.
 *
 * @typedef {object} Strike A turret's shot on its way.
 * @property {number} turret what fired it, by its place among the course's items' ids
 * @property {number} x where across the lane it lands: where the player was when it was fired
 * @property {number} in seconds until it lands
 *
 * @typedef {'guns' | 'rocket' | 'ram' | 'super' | 'mine' | 'core'} TakedownCause
 *
 * @typedef {object} WarpState A Warp race and the cup it is part of.
 * @property {number} race the race being flown, from 0
 * @property {WarpStoryState} story the optional chapter mission, transmissions and prior recovered signal fragments
 * @property {Course} course
 * @property {number} time seconds since the start lights went green
 * @property {number} z how far the player has flown, in meters
 * @property {number} speed meters a second
 * @property {number} cursor the next item on the course the player has yet to reach
 * @property {readonly Racer[]} rivals
 * @property {readonly TrackItem[]} drops mines a rival has dropped ahead of the player, nearest first
 * @property {number} dropped mines dropped so far in the race
 * @property {number} place the player's place in the race, from 1
 * @property {number} boost seconds of boost left
 * @property {number} spin seconds the player is still spinning after a hit
 * @property {number} safe seconds the player cannot be hit again after one
 * @property {number} burn seconds of a fireball's afterburner left
 * @property {number} ghost seconds of a phantom left
 * @property {number} air seconds the player is still in the air after a ramp
 * @property {number} nitro bars of nitro in the tank
 * @property {number} nitroBurn seconds of the bar being burned left
 * @property {number} gunTime seconds of manual rapid-fire overdrive
 * @property {number} gunCooldown seconds until the gun overdrive can fire again
 * @property {number} shieldTime seconds left of the emergency energy shield
 * @property {number} shieldCooldown seconds until the emergency field can deploy again
 * @property {number} abilityCooldown seconds before the signature craft system can be fired again
 * @property {number} abilityTime remaining seconds of the active signature system
 * @property {number} hull what is left of the craft's hull
 * @property {number} wrecks how often the craft has been wrecked in the race
 * @property {number} roll seconds left of a roll
 * @property {number} rollIn seconds before the craft can roll again
 * @property {number} rollWay which way it last rolled: -1 to the left, 1 to the right
 * @property {boolean} rolled whether it has rolled in the jump it is in
 * @property {number} redline how many bars of nitro in a row were lit just as the last burned out
 * @property {number} hyper seconds left in hyperspace
 * @property {number} chips chips picked up in the race
 * @property {number} chipRun chips picked up in a row, of the run being flown
 * @property {number} hunt how far a rival behind has locked on to the player, from 0 to 1
 * @property {number} hunter who that is, by its id; 0 for nobody
 * @property {number} huntIn seconds before a rival may lock on again
 * @property {readonly Hostile[]} hostiles rockets after the player
 * @property {readonly Trap[]} traps mines the player has dropped
 * @property {readonly Strike[]} strikes turrets' shots on their way
 * @property {number} turretIn seconds before a turret fires again
 * @property {readonly number[]} downed turrets knocked out, by their ids
 * @property {number} aimTurret the turret the guns are firing at, by its id; 0 for none
 * @property {number} wear how much the guns have worn that turret
 * @property {number} wearOf the turret that is worn, by its id
 * @property {number} shield hits the craft's shield still takes in its place
 * @property {number} rockets rockets aboard
 * @property {number} lock how far the rockets have locked on to a rival, from 0 to 1
 * @property {number} lockOn the rival being locked on to, by its id; 0 for none
 * @property {number} aim the rival the guns are firing at, by its id; 0 for none
 * @property {number} gunIn seconds until the guns' fire is next told of
 * @property {readonly Missile[]} missiles rockets in flight
 * @property {number} fired rockets launched so far in the race
 * @property {number} slip slipstream built up behind a rival, from 0 to 1
 * @property {number} drift drift charged on the inside of a bend, from 0 to 1
 * @property {number} chain rings flown dead center in a row
 * @property {number} flow tricks landed since the last crash, which multiply what a trick scores
 * @property {boolean} launched whether the start is behind: the moment for a rocket start is over
 * @property {number} points the cup's points: every race counts once, as it was last flown
 * @property {number} banked the cup's points as this race started: what a race flown again goes back to
 * @property {number} lost points of races flown again, which the cup does not count
 * @property {number} calm seconds of the pause after a race, before the next one's start lights
 * @property {boolean} retry whether the race after the pause is this one again
 * @property {boolean} finished whether the player has crossed the line
 * @property {number} finishTime seconds the race had run when the player crossed the line
 *
 * @typedef {{ type: 'match-start' }
 *   | { type: 'menu' }
 *   | { type: 'paused' }
 *   | { type: 'resumed' }
 *   | { type: 'countdown', value: number }
 *   | { type: 'serve', x: number, y: number }
 *   | { type: 'paddle-hit', side: Side, x: number, y: number, speed: number, spin: number, offset: number, rally: number, extra?: boolean, super?: SuperKind, saved?: SuperKind }
 *   | { type: 'paddle-graze', side: Side, x: number, y: number, speed: number }
 *   | { type: 'wall-bounce', x: number, y: number, speed: number }
 *   | { type: 'pickup-spawn', kind: PowerUpKind, x: number, y: number }
 *   | { type: 'pickup', kind: PowerUpKind, side: Side, x: number, y: number }
 *   | { type: 'point', scorer: Side, x: number, y: number, super?: SuperKind }
 *   | { type: 'match-point', side: Side }
 *   | { type: 'life-lost', lives: number }
 *   | { type: 'hazard-warn', kind: HazardKind, x: number }
 *   | { type: 'hazard-hit', kind: HazardKind, x: number, y: number }
 *   | { type: 'super-ready', side: Side, kind: SuperKind }
 *   | { type: 'super-swerve', x: number, y: number }
 *   | { type: 'boss-phase', phase: number }
 *   | { type: 'brick-hit', kind: BrickKind, row: number, x: number, y: number, hp: number }
 *   | { type: 'brick-break', kind: BrickKind, row: number, x: number, y: number, w: number, h: number, by: BreakCause, vx: number, vy: number, combo: number, points: number }
 *   | { type: 'blast', x: number, y: number, radius: number }
 *   | { type: 'strike', kind: SuperKind, x: number, y: number }
 *   | { type: 'drop-spawn', kind: DropKind, x: number, y: number }
 *   | { type: 'drop', kind: DropKind, x: number, y: number }
 *   | { type: 'bolt-fire', x: number, y: number }
 *   | { type: 'shield-save', x: number, y: number }
 *   | { type: 'level-clear', level: number, bonus: number, last: boolean }
 *   | { type: 'ship-fire', x: number, y: number }
 *   | { type: 'enemy-arrive', kind: EnemyKind, name: string, x: number, y: number }
 *   | { type: 'enemy-aim', kind: EnemyKind, x: number, y: number }
 *   | { type: 'beam', kind: EnemyKind, x: number, y: number }
 *   | { type: 'pod-blast', x: number, y: number, radius: number, caught: number }
 *   | { type: 'enemy-hit', id: number, kind: EnemyKind, x: number, y: number, hp: number }
 *   | { type: 'enemy-down', kind: EnemyKind, x: number, y: number, rx: number, by: DownCause, points: number, multiplier: number }
 *   | { type: 'enemy-fire', kind: EnemyKind, x: number, y: number, count: number }
 *   | { type: 'ship-hit', x: number, y: number }
 *   | { type: 'loot-spawn', kind: LootKind, x: number, y: number }
 *   | { type: 'loot', kind: LootKind, x: number, y: number }
 *   | { type: 'super-fire', kind: SuperKind, x: number, y: number }
 *   | { type: 'chain', x: number, y: number, targets: readonly { x: number, y: number }[] }
 *   | { type: 'boss-rage', phase: number, last: boolean, x: number, y: number }
 *   | { type: 'graze', x: number, y: number, points: number }
 *   | { type: 'barrel', way: number, x: number, y: number }
 *   | { type: 'parry', x: number, y: number, points: number }
 *   | { type: 'seeker-fire', x: number, y: number }
 *   | { type: 'dust', run: number, x: number, y: number, points: number }
 *   | { type: 'offer', kinds: readonly ModuleKind[] }
 *   | { type: 'module', kind: ModuleKind, level: number, x: number, y: number }
 *   | { type: 'shield-back', x: number, y: number }
 *   | { type: 'sector-start', sector: number }
 *   | { type: 'sector-clear', sector: number, bonus: number, flawless: boolean, last: boolean }
 *   | { type: 'ring', grade: 'perfect' | 'good' | 'miss', chain: number, air: boolean, z: number, x: number, points: number }
 *   | { type: 'boost', z: number, x: number, by: 'pad' | 'slingshot' | 'super' | 'drift' | 'start' }
 *   | { type: 'crash', z: number, x: number, kind: TrackItemKind, pilot?: number }
 *   | { type: 'jump', z: number, x: number, pilot?: number }
 *   | { type: 'land', z: number, x: number, points: number, rolled: boolean }
 *   | { type: 'gate', grade: 'perfect' | 'good', z: number, x: number, points: number }
 *   | { type: 'drift-ready', z: number, x: number }
 *   | { type: 'flow', multiplier: number }
 *   | { type: 'mine-drop', pilot: number, z: number, x: number }
 *   | { type: 'near-miss', z: number, x: number, points: number }
 *   | { type: 'bump', z: number, x: number }
 *   | { type: 'takedown', pilot: number, z: number, x: number, points: number, by: TakedownCause }
 *   | { type: 'nitro', z: number, x: number }
 *   | { type: 'redline', level: number, z: number, x: number }
 *   | { type: 'roll', way: number, z: number, x: number }
 *   | { type: 'hunted', pilot: number, z: number, x: number }
 *   | { type: 'hostile-launch', pilot: number, z: number, x: number }
 *   | { type: 'dodge', by: 'roll' | 'swerve' | 'mine', z: number, x: number, points: number }
 *   | { type: 'hull-hit', by: 'rocket' | 'bolt', z: number, x: number, left: number }
 *   | { type: 'wreck', z: number, x: number }
 *   | { type: 'trap', z: number, x: number }
 *   | { type: 'turret-fire', z: number, x: number }
 *   | { type: 'strike-miss', z: number, x: number }
 *   | { type: 'deflect', z: number, x: number, points: number }
 *   | { type: 'turret-down', z: number, x: number, points: number }
 *   | { type: 'vent', grade: 'perfect' | 'miss', z: number, x: number, points: number }
 *   | { type: 'hyper', z: number, x: number, points: number }
 *   | { type: 'hyper-exit', z: number, x: number }
 *   | { type: 'chip', run: number, whole: boolean, z: number, x: number, points: number }
 *   | { type: 'warp-system', system: 'guns' | 'shield', z: number, x: number }
 *   | { type: 'craft-ability', kind: CraftKind, z: number, x: number }
 *   | { type: 'story-complete', race: number, points: number, reward: 'nitro' | 'shield' | 'rocket' }
 *   | { type: 'radio', cue: 'intro' | 'reveal' | 'intercept' | 'warning', hostile: boolean }
 *   | { type: 'gun-fire', z: number, x: number }
 *   | { type: 'rocket-launch', pilot: number, z: number, x: number }
 *   | { type: 'explosion', z: number, x: number }
 *   | { type: 'ammo', kind: 'rocket' | 'nitro' | 'repair', z: number, x: number }
 *   | { type: 'shield-hit', z: number, x: number, left: number }
 *   | { type: 'smash', kind: TrackItemKind, z: number, x: number, points: number }
 *   | { type: 'overtake', place: number, pilot: number, points: number }
 *   | { type: 'overtaken', place: number, pilot: number }
 *   | { type: 'slipstream', z: number, x: number }
 *   | { type: 'lightning', targets: readonly { z: number, x: number }[] }
 *   | { type: 'shockwave', z: number, x: number }
 *   | { type: 'final-stretch' }
 *   | { type: 'race-finish', race: number, place: number, points: number, qualified: boolean, last: boolean, margin: number }
 *   | { type: 'floor', floor: number, name: string, whisper: string }
 *   | { type: 'surge', name: string }
 *   | { type: 'foe-arrive', id: number, kind: FoeKind, name: string, x: number, y: number }
 *   | { type: 'foe-hit', id: number, kind: FoeKind, x: number, y: number, r: number }
 *   | { type: 'foe-down', id: number, kind: FoeKind, x: number, y: number, r: number, elite: boolean, gilded: boolean }
 *   | { type: 'foe-gone', kind: FoeKind, x: number, y: number }
 *   | { type: 'foe-shot', kind: FoeKind, x: number, y: number, count: number }
 *   | { type: 'omen', x: number, y: number, r: number }
 *   | { type: 'omen-burst', x: number, y: number, r: number }
 *   | { type: 'boss-act', act: string, x: number, y: number }
 *   | { type: 'foe-rage', phase: number, x: number, y: number }
 *   | { type: 'hero-hit', x: number, y: number, hp: number }
 *   | { type: 'hero-block', x: number, y: number }
 *   | { type: 'hero-shield', x: number, y: number }
 *   | { type: 'hero-heal', x: number, y: number, amount: number }
 *   | { type: 'hero-rise', x: number, y: number }
 *   | { type: 'arm', arm: ArmKind, x: number, y: number, r?: number, ascended: boolean, targets?: readonly { x: number, y: number }[] }
 *   | { type: 'disc-bounce', x: number, y: number, left: number }
 *   | { type: 'friend-act', species: Species, x: number, y: number, r?: number, targets?: readonly { x: number, y: number }[] }
 *   | { type: 'glint', run: number, x: number, y: number }
 *   | { type: 'level', level: number, x: number, y: number }
 *   | { type: 'card', kind: CardKind, level: number, x: number, y: number }
 *   | { type: 'find-spawn', kind: FindKind, x: number, y: number }
 *   | { type: 'find', kind: FindKind, x: number, y: number }
 *   | { type: 'bomb', x: number, y: number, r: number }
 *   | { type: 'friend-join', species: Species, stage: number, gilded: boolean, sent: boolean, x: number, y: number }
 *   | { type: 'friend-evolve', species: Species, stage: number, gilded: boolean, x: number, y: number }
 *   | { type: 'relic', id: string, x: number, y: number }
 *   | { type: 'cabinet', x: number, y: number }
 *   | { type: 'disco', x: number, y: number }
 *   | { type: 'disco-end' }
 *   | { type: 'cake', x: number, y: number }
 *   | { type: 'cake-end', x: number, y: number }
 *   | { type: 'hatch-open', x: number, y: number }
 *   | { type: 'floor-clear', floor: number, bonus: number, last: boolean }
 *   | { type: 'game-over', winner: Side, super?: SuperKind }} GameEvent
 *   A paddle-hit's `super` is the super that return fired and `saved` the one it answered; a
 *   point's and a game-over's `super` is the super that scored it. A boss-phase is a final boss
 *   moving on to its next phase, counted from 0, as the player closes in on winning. In the
 *   Bricks game, a brick-hit is a brick that took a hit and stands, at its center; a brick-break
 *   one that went, with what broke it, the velocity of what struck it, and the combo and points
 *   it made; a strike is thunder taking a column or a zigzag a row; a level-clear's bonus is in
 *   points, and its `last` says the game is won. In the Nova game a shield that takes a hit is a
 *   shield-save, an enemy-arrive is a boss coming in, an enemy-aim a dart or a beam taking aim, a
 *   chain is thunder jumping from the ship to the enemies it strikes, a boss-rage a boss moving on
 *   to its next pattern of fire, a graze an enemy's shot that just missed, a barrel the ship
 *   rolling, a parry a shot it threw back as it did, an offer modules on their way down, and a
 *   module the one the ship took.
 *   In Warp the course's things are where they are along it, `z`, and across the lane, `x`,
 *   which the board projects; a crash or a jump with a `pilot` is a rival's, one without the
 *   player's; a flow is the trick multiplier going up; a mine-drop is a rival dropping a mine;
 *   a gun-fire is where the player's guns are hitting, told a few times a second while they
 *   fire; an ammo is a rocket or a bar of nitro picked up; a shield-hit is a crash the shield took;
 *   and a race-finish's `margin` is the seconds between the player and the racer next to them
 *   in the order.
 *
 * @typedef {object} GameState
 * @property {GamePhase} phase
 * @property {Paddle} player
 * @property {Paddle} opponent
 * @property {Ball} ball
 * @property {readonly ExtraBall[]} extraBalls Balls a Multiball split off, until they fade or a point is scored.
 * @property {Record<Side, number>} score
 * @property {Record<Side, number>} hits Paddle hits over the whole match; the Rush score.
 * @property {number} lives Misses left in Rush; unused in a match.
 * @property {Side | null} lastPoint
 * @property {number} serveNumber
 * @property {number} serveCountdown Seconds the ball still waits at the center before it is served.
 * @property {number} rally Paddle hits since the last serve.
 * @property {number} longestRally Longest rally of the current match.
 * @property {readonly Pickup[]} pickups
 * @property {number} nextPickupIn Seconds until the next power-up may appear.
 * @property {Record<Side, Modifiers>} modifiers
 * @property {number} turbo Seconds left of the Turbo shot in flight; the next return ends it early.
 * @property {readonly Hazard[]} hazards A boss's attacks under way.
 * @property {number} attackIn Seconds of play until a boss attacks again; unused without a boss.
 * @property {Record<Side, SuperMeter>} meters The super meters; they stay empty with supers off.
 * @property {SuperShot | null} superShot The super in flight, if any.
 * @property {BricksState | null} bricks The Bricks game's wall; null in every other mode.
 * @property {NovaState | null} nova The Nova game's space; null in every other mode.
 * @property {WarpState | null} warp The Warp game's race; null in every other mode.
 * @property {AbyssState | null} abyss The Abyss game's descent; null in every other mode.
 * @property {number} seed State of the deterministic random source.
 * @property {readonly GameEvent[]} events What happened in the transition that produced this state.
 *
 * @typedef {object} InputSnapshot Device-neutral movement intent for one simulation step.
 * @property {number} horizontalAxis -1 (left), 0 (idle) or 1 (right) for the player's paddle.
 * @property {number | null} pointerX Absolute paddle target in board coordinates while a pointer steers.
 * @property {number} opponentAxis The same for a second human on the top paddle.
 * @property {number | null} opponentPointerX
 * @property {boolean} [action] Whether the player has just asked for their craft's extra: in
 *   Warp, a bar of nitro; in Nova, its super. A press, not a hold: true for one step.
 * @property {number} [roll] Which way the player has just asked their craft to roll, in Warp and
 *   in Nova: -1 to the left, 1 to the right. A press too: for one step.
 * @property {{ x: number, y: number }} [move] Which way the player walks, in the Abyss game, and how
 *   fast: a vector no longer than 1.
 *
 * @typedef {{ kind: 'match', winningScore: number } | { kind: 'rush', lives: number } | { kind: 'bricks', lives: number } | { kind: 'nova', lives: number } | { kind: 'warp', lives: number } | { kind: 'abyss', lives: number }} Rules
 *
 * @typedef {'line' | 'snake' | 'left' | 'right' | 'vee' | 'pincer' | 'scatter'} Formation
 *
 * @typedef {object} Wave A wave of a Nova sector: enemies of one kind, sent in one after another.
 * @property {Exclude<EnemyKind, 'turret' | 'boss'>} kind
 * @property {number} count
 * @property {number} every seconds between one and the next
 * @property {Formation} formation how drones come in: abreast, in a snake down the middle, down
 *   one side, in a vee, crossing from both sides, or anywhere; everything else comes in anywhere
 * @property {boolean} [rush] whether it comes hard on the heels of the wave before, instead of
 *   waiting for the court to clear
 *
 * @typedef {'aimed' | 'ring' | 'spiral' | 'wall' | 'beam' | 'drones' | 'darts' | 'rocks'} AttackKind
 *
 * @typedef {object} BossAttack One of the ways a boss attacks: a fan aimed at the ship, a ring of
 *   shots all round, arms of shots that turn, a wall of shots with a gap in it, beams, or drones,
 *   darts or rocks sent down.
 * @property {AttackKind} kind
 * @property {number} every seconds between one and the next
 * @property {number} count shots, arms, beams or enemies
 * @property {number} [spread] radians between a fan's shots, or how far apart the beams are
 *
 * @typedef {'goliath' | 'queen' | 'longbow' | 'warden' | 'dreadnought'} BossLook
 *
 * @typedef {object} BossLayout The boss a sector ends with.
 * @property {string} name
 * @property {BossLook} look
 * @property {number} rx
 * @property {number} ry
 * @property {number} hp
 * @property {number} top how far down it comes to fight
 * @property {number} swing how far it swings to either side of the middle
 * @property {number} pace how fast it swings, in radians a second
 * @property {number} worth points, before the multiplier
 * @property {readonly (readonly [number, number])[]} turrets where on it its turrets sit; while any
 *   of them stands it is armored
 * @property {readonly (readonly BossAttack[])[]} phases its patterns, each for an even share of its
 *   health
 *
 * @typedef {object} SectorLayout A sector of the Nova game.
 * @property {string} name
 * @property {readonly Wave[]} waves
 * @property {BossLayout | null} boss what comes once its waves are down
 *
 * @typedef {'sunset' | 'canyon' | 'clouds' | 'orbit' | 'tunnel' | 'ice' | 'lava' | 'scrap'} CourseTheme
 *
 * @typedef {'none' | 'blocker' | 'weaver' | 'miner'} PilotTrait How a pilot races: a blocker
 *   covers the player's line while they are close behind, a weaver changes its line all the
 *   time, and a miner drops mines for whoever follows.
 *
 * @typedef {'jet' | 'wing' | 'saucer' | 'dart' | 'heavy' | 'cross' | 'pod' | 'stealth'} CraftKind
 *
 * @typedef {object} Loadout The player's craft as chosen and tuned: what it can do, and how it
 *   is painted.
 * @property {string} name
 * @property {CraftKind} kind
 * @property {string} paint "r, g, b"
 * @property {string} decal how its paint is marked: none, stripes, chevrons or flames
 * @property {string} glow "r, g, b" of the light under it and of its engines
 * @property {number} speed its top and boost speeds, as a share of the game's
 * @property {number} nitroBars bars its tank holds
 * @property {number} nitroSeconds how long a bar burns
 * @property {number} drift how long a drift takes to charge, as a share of the game's
 * @property {number} spin how long a crash spins it, as a share of the game's
 * @property {number} hull what it takes to wreck it
 * @property {number} shields hits its shield takes in its place, a race
 * @property {number} damage what its guns do to a rival's hull, a second
 * @property {number} rockets rockets it carries at most
 *
 * @typedef {object} Pilot A racer of the Warp game, as the board names and paints it.
 * @property {string} name
 * @property {string} rgb "r, g, b"
 * @property {CraftKind} craft
 * @property {number} pace top speed, as a share of the player's
 * @property {number} skill chance of steering round what is in its way, from 0 to 1
 * @property {PilotTrait} trait
 *
 * @typedef {object} CourseLayout A Warp course, as it is written.
 * @property {string} name
 * @property {CourseTheme} theme how the board paints it
 * @property {number} length in meters
 * @property {readonly (readonly [number, number])[]} bends the course's bends: how long each is, in
 *   meters, and how hard it turns, negative to the left; a straight is a bend of 0
 * @property {readonly (readonly [number, number, number])[]} hills the waves its height is the sum
 *   of: how high each is, in heights of the eye above the lane, how long, in meters, and where
 *   along itself it begins, from 0 to 1
 * @property {{ rings: number, pads: number, mines: number, debris: number, cargo: number, ramps: number, gates: number, crates: number, cells: number, chips?: number, repairs?: number }} every
 *   meters between one ring, pad, mine, piece of debris, cargo craft, ramp, gate, rocket crate,
 *   nitro cell, run of chips or repair and the next; 0 for none
 * @property {readonly [number, number]} [trench] where along the course it runs between the walls of
 *   a trench, turrets on them, in meters from the start
 * @property {readonly [number, number]} [hyper] where its gate to hyperspace is, along it and across
 * @property {number} [hunt] seconds between one rocket the rivals send after the player and the next
 *   lock; none if left out
 * @property {readonly Pilot[]} pilots the field the player races, slowest first
 * @property {number} qualify the worst place that goes through to the next race
 *
 * @typedef {object} WarpConfig How the Warp game plays.
 * @property {readonly CourseLayout[]} courses flown in order, the cup
 * @property {Loadout} loadout the craft the player flies
 * @property {number} segment meters in a stretch of the course
 * @property {number} topSpeed the player's speed with nothing helping or hindering it
 * @property {number} boostSpeed
 * @property {number} accel how quickly speed comes to what it should be, a share a second
 * @property {number} gravity how much a slope changes speed: faster downhill, slower up
 * @property {number} spinSeconds
 * @property {number} spinSpeed share of its speed a racer keeps when it is hit
 * @property {number} safeSeconds how long a racer that was hit cannot be hit again
 * @property {number} craftRadius the player's craft across the lane, as it is hit
 * @property {number} ringCenter how near a ring's middle counts as dead center
 * @property {number} ringRadius how near counts as through it
 * @property {number} padWidth half a boost pad's width
 * @property {number} padSeconds
 * @property {number} rampWidth half a ramp's width
 * @property {number} airSeconds how long a jump lasts
 * @property {number} gateGap half the width of a gate's gap
 * @property {number} gateCenter how near the gap's middle counts as threading it
 * @property {number} crashDamage what a crash takes off the hull
 * @property {number} wreckSeconds how long a wreck spins
 * @property {number} wreckSpeed share of its speed it keeps
 * @property {number} repairHull what a repair puts back on the hull
 * @property {number} chipPoints
 * @property {number} rollSeconds how long a roll lasts
 * @property {number} rollEvery seconds from the start of a roll to the next
 * @property {number} huntSeconds how long a rival takes to lock on to the player
 * @property {number} hostileSpeed how fast its rocket flies, in meters a second
 * @property {number} hostileDamage
 * @property {number} hostileSlow share of its speed a craft keeps when one hits it
 * @property {number} turretEvery seconds between the shots of a trench's turrets
 * @property {number} turretHull what the guns must do to one to knock it out
 * @property {number} strikeSeconds how long a turret's shot takes to land where it was aimed
 * @property {number} boltDamage
 * @property {number} boltSlow share of its speed a craft keeps when a turret hits it
 * @property {number} ventReach how near the middle of a trench's shaft counts as over it
 * @property {number} ventBoost seconds of boost from its blast
 * @property {number} hyperReach how near the middle of the gate to hyperspace counts as through it
 * @property {number} hyperSeconds
 * @property {number} hyperSpeed
 * @property {number} gunEvery how often the guns' fire is told of, in seconds
 * @property {number} nearMiss how much nearer than a hit counts as a near miss
 * @property {number} draft how far behind a rival, in meters, its slipstream reaches
 * @property {number} slipSeconds how long a slipstream takes to build to a slingshot
 * @property {number} slingSeconds
 * @property {number} driftBend how hard a bend must turn for a drift to charge in it
 * @property {number} driftFrom how far toward the inside of the bend the craft must fly
 * @property {number} driftSeconds how long a drift takes to charge in a bend of 1
 * @property {number} driftBoostSeconds
 * @property {number} startWindow seconds after the lights go green in which a flick is a rocket start
 * @property {number} startBoostSeconds
 * @property {number} flowStep tricks that raise the trick multiplier by one
 * @property {number} maxFlow the highest the trick multiplier goes
 * @property {readonly number[]} placePoints points for each place at the finish
 * @property {number} chargePerTrick charge a trick adds to the super meter
 * @property {number} burnSeconds a fireball's afterburner
 * @property {number} ghostSeconds a phantom
 * @property {number} shockRange how far a zigzag's shockwave reaches, in meters
 * @property {number} pickupWidth half the width within which a crate or a cell is picked up
 * @property {number} nitroSpeed the speed a bar of nitro gives, for a craft of speed 1
 * @property {number} nitroPerTrick bars of nitro a trick adds to the tank
 * @property {number} gunRange how far ahead the guns reach, in meters
 * @property {number} gunAim how nearly in line a rival must be for the guns to bear
 * @property {number} rivalHull what the guns must do to a rival to take it down
 * @property {number} rocketRange how far ahead a rocket locks on, in meters
 * @property {number} rocketAim how nearly in line a rival must be to be locked on to
 * @property {number} lockSeconds how long a lock takes
 * @property {number} missileSpeed how much faster than the craft a rocket flies
 * @property {number} blastRange how far along the course a rocket's blast reaches, in meters
 * @property {number} overdriveSeconds how long the guns' overdrive fires, once pressed
 * @property {number} overdriveRecharge seconds before the overdrive can be pressed again
 * @property {number} overdriveDamage what the overdrive multiplies the guns' damage by
 * @property {number} shieldSeconds how long the emergency shield, once pressed, stays up
 * @property {number} shieldRecharge seconds before the emergency shield can be pressed again
 * @property {number} takedownSlow the share of its speed a rival keeps as it is taken down
 * @property {number} takedownSpin seconds a rival taken down by guns or a ram spins
 * @property {number} blastSpin seconds a rival caught in a rocket's blast spins
 * @property {number} spunPace the share of its top speed a spinning rival flies at
 * @property {number} mineEvery seconds between the mines a miner drops
 * @property {number} maxDrops mines a miner may have lying ahead of the player at once
 * @property {number} calmSeconds the pause after a race before the next one's start lights
 *
 * @typedef {object} Herd whom a floor sends, and from when
 * @property {Species} kind
 * @property {number} from seconds into the floor
 * @property {number} weight how often, next to the others
 *
 * @typedef {object} Arrival
 * @property {number} at seconds into the floor
 * @property {'champion' | 'surge' | 'runner'} what a champion, many at once, or a tokenjaw with its chest
 * @property {Species} kind
 * @property {number} [count]
 *
 * @typedef {'tokens' | 'roots' | 'vault' | 'seat'} FloorLook
 *
 * @typedef {object} FloorLayout
 * @property {string} name
 * @property {string} whisper a line of the story
 * @property {FloorLook} look
 * @property {number} width
 * @property {number} height
 * @property {number} seconds until the hatch opens; 0 where a boss holds it shut
 * @property {readonly [number, number]} crowd how many foes are about, as it begins and as the hatch opens
 * @property {number} armor what its foes' health is multiplied by
 * @property {number} fury what their touch is
 * @property {number} posts
 * @property {readonly CabinetHolds[]} cabinets what each of its old machines holds
 * @property {readonly Herd[]} herds
 * @property {readonly Arrival[]} arrivals
 * @property {boolean} boss
 *
 * @typedef {object} Breed what a kind of foe is like
 * @property {string} name
 * @property {number} hp
 * @property {number} speed
 * @property {number} power
 * @property {number} r
 * @property {number} worth points
 * @property {number} glints what it leaves for the hero to grow by
 *
 * @typedef {object} ArmLayout what an arm does at each of its levels, the ascended one last
 * @property {string} name
 * @property {string} ascended its name once it has
 * @property {GiftKind} partner the gift it takes to ascend
 * @property {readonly number[]} every seconds between strikes
 * @property {readonly number[]} power
 * @property {readonly number[]} count
 * @property {readonly number[]} reach
 *
 * @typedef {'common' | 'rare' | 'epic' | 'legendary'} Rarity
 * @typedef {object} Relic
 * @property {string} id
 * @property {string} name
 * @property {Rarity} rarity
 * @property {string} blurb what it does, with # for how much
 * @property {readonly number[]} amount by level
 *
 * @typedef {object} AbyssLoadout what the player takes down with them
 * @property {Readonly<Record<string, number>>} relics the levels of those they wear, by id
 * @property {{ species: Species, stage: number, gilded: boolean } | null} friend
 * @property {number} rest how many naps they have had: descents lost in a row, up to `MOST_REST`
 *
 * @typedef {object} AbyssConfig How the Abyss game plays.
 * @property {readonly FloorLayout[]} floors
 * @property {Readonly<Record<FoeKind, Breed>>} breeds
 * @property {Readonly<Record<ArmKind, ArmLayout>>} arms
 * @property {Readonly<Record<GiftKind, { name: string, amount: number }>>} gifts
 * @property {readonly Relic[]} relics
 * @property {Readonly<Record<Rarity, number>>} rarities how often a chest holds each, in shares of a hundred
 * @property {AbyssLoadout} loadout
 *
 * @typedef {object} NovaConfig How the Nova game plays.
 * @property {readonly SectorLayout[]} sectors
 * @property {number} shipRadius the ship as it is hit, smaller than it is drawn, as in an arcade
 * @property {number} fireEvery seconds between the ship's shots
 * @property {number} rapidEvery the same, with rapid fire
 * @property {number} shotSpeed
 * @property {number} tripleSpread radians the triple shot's outer bolts lean
 * @property {number} enemyShotSpeed
 * @property {number} enemyShotRadius
 * @property {number} speedPerSector share by which each sector's enemies are faster than the last's
 * @property {number} armorPerSector share by which each sector's fleet is tougher than the last's
 * @property {number} heatPerStep share by which each step of the multiplier makes the enemies' fire faster and thicker
 * @property {number} waveGap seconds after a wave is all in before the next comes, even if some of it is still about
 * @property {number} calmSeconds the pause before a sector's first wave
 * @property {number} glorySeconds the pause after a boss goes down
 * @property {number} invulnerableSeconds how long the ship is safe after it was hit
 * @property {number} lootChance chance that a downed enemy lets a bonus fall
 * @property {number} lootSpeed
 * @property {number} lootRadius
 * @property {number} powerSeconds how long rapid fire and the triple shot last
 * @property {number} maxLives
 * @property {Readonly<Record<EnemyKind, number>>} worth points a downed enemy scores, before the
 *   multiplier; a boss's own layout says what it is worth
 * @property {Readonly<Record<EnemyKind, number>>} stardust grains of it a downed enemy lets go
 * @property {number} dustWorth points a grain scores, before the multiplier
 * @property {number} dustCharge charge a grain adds to the super meter
 * @property {number} dustReach how near the ship draws stardust to it
 * @property {number} grazeReach how near an enemy's shot must miss for it to count
 * @property {number} grazeWorth points that scores, before the multiplier
 * @property {number} grazeCharge
 * @property {number} rollSeconds how long a barrel roll lasts
 * @property {number} rollEvery seconds from one roll to the next
 * @property {number} parryReach how near a shot must come to a rolling ship to be thrown back
 * @property {number} parryWorth points that scores, before the multiplier
 * @property {number} blastRadius how far a pod's blast reaches
 * @property {number} blastPower
 * @property {number} beamAim seconds a beam shows where it will be before it is lit
 * @property {number} beamHold seconds it burns
 * @property {number} beamHalf half its width
 * @property {Readonly<Record<ModuleKind, number>>} modules how far each module can be built up
 * @property {number} offerSpeed how fast an offer comes down
 * @property {readonly number[]} seekEvery seconds between missiles, by the module's level
 * @property {number} seekPower
 * @property {number} wingEvery seconds between a wingman's bolts
 * @property {readonly number[]} aegisEvery seconds until the shield is back, by the module's level
 * @property {number} tractorReach how much farther each level of the tractor draws stardust from
 * @property {number} capacitorShare how much more each level of the capacitor charges, as a share
 * @property {number} turretArmor share of a hit that gets through to a boss whose turrets stand
 * @property {number} chainStep enemies downed that raise the multiplier by one
 * @property {number} maxMultiplier
 * @property {number} sectorBonus points for clearing a sector, times the sector's number
 * @property {number} flawlessBonus points for clearing one without being hit, times its number
 * @property {number} chargePerKill charge a downed enemy adds to the super meter
 * @property {number} fireballPower
 * @property {number} spreadCount bolts in a zigzag's fan
 * @property {number} chainTargets enemies thunder strikes
 * @property {number} chainPower
 * @property {number} cloakSeconds how long a phantom keeps the ship out of harm's way
 *
 * @typedef {object} LevelLayout A level of the Bricks game, as it is drawn.
 * @property {string} name
 * @property {readonly string[]} rows one string a row, a character a column: `.` nothing,
 *   `o` a plain brick, `O` a tough one, `#` steel, `*` a bomb
 * @property {{ span: number, period: number } | null} drift a formation that sways: how far to
 *   each side, in board units, and the seconds a full sway takes
 *
 * @typedef {object} BricksConfig How the Bricks game plays.
 * @property {readonly LevelLayout[]} levels
 * @property {number} columns bricks across the court
 * @property {number} top where the first row begins
 * @property {number} margin between the formation and each wall, where it rests
 * @property {number} gap between bricks
 * @property {number} rowHeight a brick's height
 * @property {number} serveY where the ball waits before it is served, down toward the paddle
 * @property {number} speedPerLevel share by which each level's serve is faster than the last
 * @property {number} toughHits hits a tough brick takes
 * @property {number} blastRadius how far from a bomb's center a brick's center is caught
 * @property {number} fuseSeconds how long a bomb caught in a blast waits before going off
 * @property {number} dropChance chance that a broken brick lets a bonus fall
 * @property {number} dropGravity
 * @property {number} dropMaxSpeed
 * @property {number} dropRadius
 * @property {number} maxDrops bonuses falling at once
 * @property {number} maxBalls balls in play at once
 * @property {number} laserSeconds
 * @property {number} laserEvery seconds between the laser's shots
 * @property {number} boltSpeed
 * @property {number} wideSeconds
 * @property {number} slowScale share of its speed a ball keeps when Slow is caught
 * @property {number} maxLives
 * @property {number} pointsPerBrick
 * @property {number} maxCombo the highest multiplier a combo reaches
 * @property {number} clearBonus points for clearing a level, times the level's number
 * @property {number} chargePerBrick charge a broken brick adds to the super meter
 * @property {number} pierce bricks a fireball passes through
 * @property {number} strikeWidth half the width of the column thunder takes
 * @property {number} stallBounces bounces off walls and steel, with nothing broken, before a
 *   ball is nudged off its course so that it cannot circle forever
 * @property {number} maxLean the furthest from straight up or down, in radians, that a ball
 *   leaves a brick
 * @property {number} clearSeconds the pause before the next level's serve
 * @property {number} helpAfter seconds of play with nothing broken after which the paddle's
 *   next return is sent straight at the nearest brick, so that the last bricks of a wall do
 *   not take forever to find
 * @property {number} mercyAfter seconds of play with nothing broken after which the brick
 *   nearest the ball gives way by itself, so that no wall can hold a game up for good
 *
 * @typedef {object} PowerUpConfig
 * @property {boolean} enabled
 * @property {[number, number]} spawnDelay Seconds between power-ups, chosen at random in this range.
 * @property {number} lifetime Seconds a power-up stays on the court.
 * @property {number} radius
 * @property {number} minRally Hits into a rally before a power-up may appear.
 * @property {number} duration Seconds an effect lasts.
 * @property {number} wideScale
 * @property {number} shrinkScale
 * @property {number} turboSpeed
 * @property {number} splitAngle Radians between the ball and the ball Multiball splits off it.
 * @property {number} maxExtraBalls Most balls in play besides the ball itself.
 *
 * @typedef {object} BossConfig How a career boss attacks the player.
 * @property {HazardKind} attack
 * @property {readonly (readonly HazardKind[])[]} [phases] A final boss's phases, which it moves
 *   through as the player closes in on winning, each an even share of the points needed: the
 *   attacks of each, drawn one at a time from a phase that has several. The first phase is the
 *   boss's `attack`; a boss without phases always attacks with it.
 * @property {[number, number]} every Seconds of play between attacks, chosen at random in this range.
 * @property {number} warning Seconds a beam or lag is announced before it strikes.
 * @property {number} shrinkSeconds How long a drip or a beam that hits shrinks the player's paddle.
 * @property {number} lagSeconds How long lag lasts.
 *
 * @typedef {object} SuperConfig How the super meters fill and fire.
 * @property {boolean} enabled
 * @property {number} perHit Charge a return of the ball adds to the meter of the side that made it.
 * @property {number} perSkill Extra charge for a return off the paddle's edge, and again for one with curve.
 * @property {number} perSave Extra charge for returning a super.
 * @property {number} perConceded Charge a lost point adds.
 * @property {number} flickSpeed Paddle speed at a return that fires the super a full meter holds.
 * @property {number} cpuChance Chance that the computer, its meter full, fires its super at a return.
 *
 * @typedef {object} GameConfig
 * @property {number} width
 * @property {number} height
 * @property {Rules} rules
 * @property {number} startDelaySeconds Countdown before the first serve of a match.
 * @property {number} serveDelaySeconds
 * @property {number} fixedStepSeconds
 * @property {number} maxFrameSeconds
 * @property {{
 *   width: number,
 *   height: number,
 *   inset: number,
 *   keyboardSpeed: number,
 *   velocityResponse: number,
 * }} paddle
 * @property {{
 *   radius: number,
 *   initialSpeed: number,
 *   maxSpeed: number,
 *   speedIncrease: number,
 *   maxBounceAngleRadians: number,
 *   spinPerPaddleSpeed: number,
 *   maxSpin: number,
 *   spinDecay: number,
 * }} ball
 * @property {{
 *   controller: 'cpu' | 'human',
 *   maxSpeed: number,
 *   reach: number,
 *   trackingDeadZone: number,
 *   predictionWeight: number,
 *   error: number,
 *   aim: number,
 *   curve: number,
 *   widthScale: number,
 * }} opponent `reach` is the share of the court, measured from its own paddle, within which it
 *   reacts; `error` scales how far it misjudges fast balls, in board units; `curve` is spin the
 *   computer adds to its returns, bending them away from the player; `widthScale` sizes its paddle.
 * @property {PowerUpConfig} powerUps
 * @property {SuperConfig} supers
 * @property {BossConfig | null} boss A career boss's attacks, or null for an opponent that only plays.
 * @property {BricksConfig | null} bricks The Bricks game's wall and rules; null in every other mode.
 * @property {NovaConfig | null} nova The Nova game's sectors and rules; null in every other mode.
 * @property {WarpConfig | null} warp The Warp game's cup and rules; null in every other mode.
 * @property {AbyssConfig | null} abyss The Abyss game's floors and rules; null in every other mode.
 */

export {};
