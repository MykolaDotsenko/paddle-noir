import { noSlide, slideOn } from './slide.js';

/**
 * The drive itself, with no picture and no clock: a straight one-way street of three lanes. The
 * player's car keeps its lane until it is told to change; the traffic goes the same way, slower.
 *
 * Meters and seconds. Along the street everything is measured from where the drive began; across
 * it, from the middle of the road, right being positive.
 *
 * @import { Slide } from './slide.js'
 *
 * @typedef {'car' | 'van'} CarKind
 *
 * @typedef {object} TrafficCar
 * @property {number} id
 * @property {CarKind} kind
 * @property {number} paint which of the traffic's paints it wears
 * @property {number} lane the lane it is in or on its way to
 * @property {number} x
 * @property {number} z how far along the street its middle is
 * @property {number} speed
 * @property {number} pace what it would drive at on an empty road
 * @property {boolean} passed whether the player has already overtaken it
 * @property {number} signal -1 while it signals to the left, 1 to the right
 * @property {number} wait seconds it still signals before it changes lanes
 * @property {number} brink seconds before the player would have run into it, when last in its way
 * @property {Flung} [flung] how it flies, once it has been knocked out of the way
 * @property {{ hurt: number }} [rival] of the one that is chased: seconds in which it cannot be rammed again
 *
 * @typedef {{ up: number, rise: number, across: number, roll: number, spin: number }} Flung `up` in meters, `roll` in radians, the rest by the second
 *
 * @typedef {'nitro' | 'shield' | 'time' | 'jump' | 'token' | 'oil'} ItemKind
 * @typedef {{ kind: ItemKind, lane: number, z: number }} Item what lies on the road to be driven over
 *
 * @typedef {object} Traffic what the street is like for now
 * @property {number} least the least room between two cars that join a lane
 * @property {number} spread how much more there may be
 * @property {number} pace added to everyone's
 * @property {number} vans how many are vans, 0 to 1
 * @property {number} hop seconds, about, from one car that changes lanes to the next; 0 for none
 *
 * @typedef {object} Drive
 * @property {number} distance how far along the street the player's middle is
 * @property {number} speed
 * @property {number} x
 * @property {number} drift how fast it moves across
 * @property {number} lane the lane it is in or on its way to
 * @property {number} overtaken
 * @property {number} streak overtaken since the last bump
 * @property {number} best the longest streak yet
 * @property {number} shaken seconds until the last bump has worn off
 * @property {number | null} wary the car it last ran into, which it keeps behind until the driver asks for something else
 * @property {number} nitro seconds of nitro left
 * @property {boolean} smashing whether the nitro that burns knocks cars out of the way
 * @property {Slide} slide
 * @property {number} slew how far the car is turned by sliding, 1 all the way to the right
 * @property {number} burst seconds left of the speed a drift was worth
 * @property {boolean} shield whether the next bump costs nothing
 * @property {number} up how high over the road it flies, in meters
 * @property {number} rise how fast it goes up, in meters a second
 * @property {number} leapt cars flown over in this jump
 * @property {Item[]} items
 * @property {number} hop seconds until the next car signals
 * @property {number} gate where the next gate across the street stands, `Infinity` for nowhere
 * @property {Traffic} traffic
 * @property {TrafficCar[]} cars
 * @property {string} sign what the next gate says, if not the usual
 * @property {number} livery the color of the player's car
 * @property {() => number} random
 *
 * @typedef {object} Intent what the driver asks for
 * @property {number} throttle -1 brakes, 0 cruises, 1 is flat out
 * @property {number} shift -1 for a lane to the left, 1 for one to the right
 * @property {number} [lean] the way that is still held, -1 or 1
 *
 * @typedef {{ type: 'overtake', id: number, side: number, close: boolean, leapt: boolean } | { type: 'smash', id: number, nitro: boolean } | { type: 'bounce', id: number } | { type: 'jump' } | { type: 'land', over: number } | { type: 'take', kind: 'nitro' | 'shield' | 'time' | 'token' } | { type: 'slip', saved: boolean } | { type: 'ram', id: number } | { type: 'slide', way: number } | { type: 'spark', tier: number } | { type: 'drift', tier: number, way: number } | { type: 'bump', id: number, side: boolean }} DriveEvent
 */

export const ROAD = Object.freeze({ lanes: 3, laneWidth: 3.4 });
/** @type {Readonly<Record<CarKind, { wide: number, long: number }>>} */
export const SIZES = Object.freeze({ car: { wide: 1.9, long: 4.5 }, van: { wide: 2, long: 5.8 } });
export const PACE = Object.freeze({ cruise: 22, top: 40, burst: 46, nitro: 54 });
export const PAINTS = 5;
/** The paint after the traffic's own: only the one that is chased wears it. */
export const BLACK = PAINTS;
/** The one that is chased has this number, and never comes round again. */
export const RIVAL = 90;

/** An overtake is a close one if the player was still in the car's way this many seconds before running into it. */
export const BRINK = 0.55;
export const LIVERY = 0xe23b2e;
/** @type {Readonly<Traffic>} */
export const EASY = Object.freeze({ least: 32, spread: 45, pace: 0, vans: 0.25, hop: 0 });

const TRAFFIC = 12;
/** A car this far behind is taken off, and comes back somewhere ahead. */
const BEHIND = 40;
/** None gets farther ahead than this, however long the player waits. */
const AHEAD = 260;
/** How far to the side the houses keep what is knocked about. */
const WALLS = 8.6;
/** The longest step it is worked out in: a car never passes through another between two. */
const STEP = 1 / 60;
const GAIN = Object.freeze({ faster: 9, slower: 7, brake: 22, nitro: 24 });
/** Seconds a car signals before it changes lanes, and how fast it then goes across. */
const SIGNAL = 1.3;
/** A jump: how fast it goes up, how fast that wears off, and from how high on it is over the roofs. */
const JUMP = Object.freeze({ rise: 9.6, fall: 15.5, roofs: 1.35, bounce: 8 });
const TURN = Math.PI * 2;
/** Seconds after a ram in which the next does not count, and by how much it shoots ahead. */
const RAMMED = Object.freeze({ rests: 1.3, away: 13 });
const ACROSS = 3;

/** @param {number} lane @returns {number} how far across the road its middle is */
export const laneX = (lane) => (lane - (ROAD.lanes - 1) / 2) * ROAD.laneWidth;

/** @param {number} value @param {number} least @param {number} most */
const clamp = (value, least, most) => Math.min(most, Math.max(least, value));

/** @param {number} from @param {number} to @param {number} most */
const toward = (from, to, most) => from + clamp(to - from, -most, most);

/**
 * @param {() => number} random 0 to 1
 * @returns {Drive} in the right-hand lane, with traffic ahead
 */
export function createDrive(random) {
  const lane = ROAD.lanes - 1;
  /** @type {Drive} */
  const drive = { distance: 0, speed: PACE.cruise * 0.6, x: laneX(lane), drift: 0, lane, overtaken: 0, streak: 0, best: 0, shaken: 0, wary: null, nitro: 0, smashing: false, slide: noSlide(), slew: 0, burst: 0, shield: false, up: 0, rise: 0, leapt: 0, items: [], hop: 0, gate: Infinity, traffic: EASY, cars: [], sign: '', livery: LIVERY, random };

  for (let id = 0; id < TRAFFIC; id += 1) {
    drive.cars.push(arriving(drive, id, 45));
  }

  return drive;
}

/**
 * A car as it joins the street, behind the last one in its lane.
 *
 * @param {Drive} drive
 * @param {number} id
 * @param {number} nearest how far ahead of the player it may be
 * @returns {TrafficCar}
 */
function arriving({ distance, cars, random, traffic }, id, nearest) {
  const lane = Math.floor(random() * ROAD.lanes);
  const last = cars.reduce((most, car) => (car.lane === lane && !car.flung ? Math.max(most, car.z) : most), distance + nearest - traffic.least);
  // The farther to the right, the slower.
  const pace = 15 - lane * 1.8 + random() * 1.6 + traffic.pace;
  return {
    id, kind: random() < traffic.vans ? 'van' : 'car', paint: Math.floor(random() * PAINTS), lane, x: laneX(lane), z: last + traffic.least + random() * traffic.spread,
    speed: pace, pace, passed: false, signal: 0, wait: 0, brink: Infinity,
  };
}

/**
 * @param {Drive} drive changed in place
 * @param {number} seconds since the last time
 * @param {Intent} intent
 * @returns {DriveEvent[]} what happened
 */
export function advance(drive, seconds, { throttle, shift, lean = 0 }) {
  /** @type {DriveEvent[]} */
  const events = [];
  const lane = clamp(drive.lane + Math.sign(shift), 0, ROAD.lanes - 1);

  // Another lane, or a foot off the throttle, and what was bumped into is forgotten.
  if (lane !== drive.lane || throttle <= 0) {
    drive.wary = null;
  }

  drive.lane = lane;
  const steps = Math.max(1, Math.ceil(seconds / STEP - 1e-9));

  for (let step = 0; step < steps; step += 1) {
    driveOn(drive, seconds / steps, clamp(throttle, -1, 1));
    moveTraffic(drive, seconds / steps);

    for (const car of drive.cars) {
      meet(drive, car, events);
    }

    slideOn(drive, seconds / steps, Math.sign(lean), events);
    fly(drive, seconds / steps, events);
    pickUp(drive, events);
  }

  return events;
}

/** @param {Drive} drive @param {number} dt @param {number} throttle */
function driveOn(drive, dt, throttle) {
  const { cruise, top, burst, nitro } = PACE;
  const burns = drive.nitro > 0;
  const bursts = drive.burst > 0 && throttle >= 0;
  let wanted = burns ? nitro : bursts ? burst : throttle > 0 ? cruise + (top - cruise) * throttle : cruise * (1 + throttle);
  /** How fast it may go behind whoever is ahead. */
  let held = Infinity;

  // Left to itself it slows down behind whoever is ahead. Only the driver's own foot runs it into them, and not into the
  // same one again: a throttle that holds itself would go on doing so for ever.
  const minds = throttle <= 0 || drive.shaken > 0;

  if ((minds || drive.wary !== null) && !burns && drive.up === 0) {
    for (const car of drive.cars) {
      const inTheWay = Math.abs(car.x - drive.x) < 2 ? Math.abs(car.x - laneX(drive.lane)) < 2 : car.lane === drive.lane && Math.abs(drive.x - laneX(drive.lane)) < 1;

      if (car.z > drive.distance && inTheWay && !car.flung && (minds || car.id === drive.wary)) {
        held = Math.min(held, following(car.z - drive.distance - (SIZES[car.kind].long + SIZES.car.long) / 2, car.speed));
      }
    }
  }

  wanted = Math.min(wanted, held);
  // Shaken by a bump, it picks up slowly at first.
  const faster = burns || bursts ? GAIN.nitro : GAIN.faster * (drive.shaken > 0 ? 0.5 : 1);
  const gain = wanted > drive.speed ? faster : throttle < 0 || held < drive.speed || wanted < cruise ? GAIN.brake : GAIN.slower;

  drive.speed = toward(drive.speed, wanted, gain * dt);
  drive.distance += drive.speed * dt;
  drive.shaken = Math.max(0, drive.shaken - dt);
  drive.nitro = Math.max(0, drive.nitro - dt);
  drive.burst = Math.max(0, drive.burst - dt);
  drive.smashing &&= drive.nitro > 0;

  // Into its lane without swinging past it, and only as fast as it is moving at all.
  const pull = burns ? 12 : 10;
  drive.drift += (pull * pull * (laneX(drive.lane) - drive.x) - 2 * pull * drive.drift) * dt;
  drive.x += drive.drift * dt * Math.min(1, drive.speed / 6);
}

/** @param {Drive} drive @param {number} dt */
function moveTraffic(drive, dt) {
  // Those knocked off the road are in nobody's way, and the one that is chased goes its own.
  const cars = drive.cars.filter((car) => !car.flung && !car.rival);
  const { hurried, slowed } = wayOut(cars, drive.distance);
  hopOver(drive, dt);

  for (const car of cars) {
    const half = SIZES[car.kind].long / 2;
    let wanted = car.pace + (car === hurried ? 4 : car === slowed ? -4 : 0);

    if (car.z - drive.distance > AHEAD) {
      wanted = Math.min(wanted, drive.speed);
    }

    // Nobody runs into whoever is ahead of them, the player included.
    for (const other of cars) {
      if (other !== car && other.lane === car.lane && other.z > car.z) {
        wanted = Math.min(wanted, following(other.z - SIZES[other.kind].long / 2 - car.z - half, other.speed));
      }
    }

    if (drive.distance > car.z && Math.abs(drive.x - car.x) < 2) {
      wanted = Math.min(wanted, following(drive.distance - SIZES.car.long / 2 - car.z - half, drive.speed));
    }

    car.speed = Math.max(0, toward(car.speed, wanted, (wanted < car.speed ? 16 : 4) * dt));
    car.z += car.speed * dt;
    car.x = toward(car.x, laneX(car.lane), ACROSS * dt);
  }

  drive.cars.forEach((car, at) => {
    if (car.flung) {
      tumble(car, car.flung, dt);
    }

    if (car.z < drive.distance - BEHIND && !car.rival && car.id !== RIVAL) {
      drive.cars[at] = arriving(drive, car.id, 180);
    }
  });
  drive.cars = drive.cars.filter((car) => car.id !== RIVAL || car.rival || car.z > drive.distance - BEHIND);
}

/** @param {number} gap @param {number} speed of whoever is ahead @returns {number} how fast to follow */
const following = (gap, speed) => (gap > 20 ? speed + Math.sqrt(8.4 ** 2 + 36 * (gap - 20)) : Math.max(0, speed + (gap - 8) * 0.7));

/**
 * Now and then a car ahead changes lanes. It signals first, for long enough to be seen, and goes only
 * if the lane beside it is free and the player is nowhere near.
 *
 * @param {Drive} drive @param {number} dt
 */
function hopOver(drive, dt) {
  const { distance, random, traffic } = drive;
  const cars = drive.cars.filter((car) => !car.flung && !car.rival);

  for (const car of cars) {
    if (car.wait > 0) {
      car.wait -= dt;

      if (car.wait <= 0) {
        if (isFree(drive, car, car.lane + car.signal)) {
          car.lane += car.signal;
        } else {
          car.signal = 0;
        }
      }
    } else if (car.signal !== 0 && car.x === laneX(car.lane)) {
      car.signal = 0;
    }
  }

  if (traffic.hop === 0) {
    return;
  }

  drive.hop -= dt;

  if (drive.hop <= 0) {
    drive.hop = traffic.hop * (0.6 + 0.8 * random());
    const ready = cars.filter((car) => car.signal === 0 && car.z > distance + 40 && car.z < distance + 130);
    const car = ready[Math.floor(random() * ready.length)];
    const way = random() < 0.5 ? -1 : 1;
    const side = [way, -way].find((one) => car && isFree(drive, car, car.lane + one));

    if (car && side) {
      car.signal = side;
      car.wait = SIGNAL;
    }
  }
}

/** @param {Drive} drive @param {TrafficCar} car @param {number} lane @returns {boolean} whether it may go over there */
function isFree(drive, car, lane) {
  if (lane < 0 || lane >= ROAD.lanes) {
    return false;
  }

  const behind = car.z - drive.distance;
  const near = behind > 0 ? behind < 14 + Math.max(0, drive.speed - car.speed) * 1.4 : behind > -14;
  return !(near && Math.abs(drive.x - laneX(lane)) < 3)
    && !drive.cars.some((other) => other !== car && !other.flung && (other.lane === lane || (other.wait > 0 && other.lane + other.signal === lane)) && Math.abs(other.z - car.z) < 17);
}

/**
 * Three abreast would shut the street. The left one of them then speeds up and the right one falls
 * back until there is a way by; either alone may be held up by whoever is ahead of it.
 *
 * @param {TrafficCar[]} cars
 * @param {number} distance
 * @returns {{ hurried: TrafficCar | null, slowed: TrafficCar | null }}
 */
function wayOut(cars, distance) {
  for (const left of cars) {
    if (left.lane === 0 && left.z > distance) {
      const beside = (/** @type {number} */ lane) => cars.find((car) => car.lane === lane && Math.abs(car.z - left.z) < 14);
      const right = beside(2);

      if (beside(1) && right) {
        return { hurried: left, slowed: right };
      }
    }
  }

  return { hurried: null, slowed: null };
}

/**
 * What comes of the player and a car being where they are: nothing, an overtake or a bump.
 *
 * @param {Drive} drive
 * @param {TrafficCar} car
 * @param {DriveEvent[]} events
 */
function meet(drive, car, events) {
  if (car.flung) {
    return;
  }

  const { wide, long } = SIZES[car.kind];
  const reach = (long + SIZES.car.long) / 2;
  const ahead = car.z - drive.distance;
  const across = drive.x - car.x;
  const into = (wide + SIZES.car.wide) / 2 - Math.abs(across);

  const flies = drive.up > 0;

  if (car.rival) {
    if (into > 0 && Math.abs(ahead) < reach && ahead > -1 && car.rival.hurt === 0 && (!flies || (drive.rise < 0 && drive.up < JUMP.roofs))) {
      // However it is reached, by its back, its side or its roof, that is what one is after it for.
      drive.rise = flies ? JUMP.bounce : drive.rise;
      car.rival.hurt = RAMMED.rests;
      car.speed = drive.speed + RAMMED.away;
      events.push({ type: 'ram', id: car.id });
    }
    return;
  }

  // Into its back, or against its side: whichever they overlap less by.
  const side = into < reach - Math.abs(ahead);

  if (into > 0 && ahead > reach) {
    const closing = drive.speed - car.speed;
    car.brink = closing > 6 ? (ahead - reach) / closing : Infinity;
  }

  if (into > 0 && Math.abs(ahead) < reach && flies) {
    // Down on a roof, and up again off it.
    if (drive.rise < 0 && drive.up < JUMP.roofs) {
      drive.rise = JUMP.bounce;
      events.push({ type: 'bounce', id: car.id });
    }
  } else if (into > 0 && Math.abs(ahead) < reach && (drive.smashing || drive.shield) && (side || ahead > 0)) {
    const nitro = drive.smashing;
    drive.shield &&= nitro;
    fling(car, drive.x, drive.speed + 7, drive.random);
    drive.overtaken += 1;
    drive.streak += 1;
    drive.best = Math.max(drive.best, drive.streak);
    events.push({ type: 'smash', id: car.id, nitro });
  } else if (into > 0 && Math.abs(ahead) < reach) {
    if (side) {
      drive.x += Math.sign(across) * into;
      drive.drift = Math.sign(across) * 2;
      // Back to the lane it was pushed into, which may not be the one it set out from.
      drive.lane = clamp(Math.round(drive.x / ROAD.laneWidth + (ROAD.lanes - 1) / 2), 0, ROAD.lanes - 1);
      drive.speed = Math.min(drive.speed, car.speed * 0.8);
    } else if (ahead > 0) {
      drive.distance = car.z - reach;
      drive.speed = Math.min(drive.speed, car.speed * 0.5);
    } else {
      car.z = drive.distance - reach;
      car.speed = Math.min(car.speed, drive.speed);
      return;
    }

    if (drive.shaken === 0) {
      drive.shaken = 1.2;
      drive.wary = car.id;
      drive.streak = 0;
      drive.nitro = 0;
      drive.burst = 0;
      events.push({ type: 'bump', id: car.id, side });
    }
  } else if (!car.passed && ahead < -reach) {
    car.passed = true;
    drive.wary = drive.wary === car.id ? null : drive.wary;
    drive.overtaken += 1;
    drive.streak += 1;
    drive.best = Math.max(drive.best, drive.streak);
    events.push({ type: 'overtake', id: car.id, side: -Math.sign(across), close: !flies && car.brink < BRINK, leapt: flies });
    drive.leapt += flies ? 1 : 0;
  }
}

/**
 * Knocks a car up and out to the side it is on.
 *
 * @param {TrafficCar} car @param {number} x where whoever knocks it is @param {number} speed how fast it is knocked along @param {() => number} random
 */
export function fling(car, x, speed, random) {
  const side = Math.sign(car.x - x) || (random() < 0.5 ? -1 : 1);
  car.passed = true;
  car.signal = 0;
  car.speed = speed;
  car.flung = { up: 0, rise: 7 + random() * 2, across: side * (6 + random() * 2), roll: 0, spin: -side * (7 + random() * 3) };
}

/** @param {TrafficCar} car @param {Flung} flung @param {number} dt */
function tumble(car, flung, dt) {
  car.z += car.speed * dt;
  car.x = clamp(car.x + flung.across * dt, -WALLS, WALLS);
  flung.rise -= JUMP.fall * dt;
  flung.up += flung.rise * dt;
  flung.roll += flung.spin * dt;

  if (flung.up <= 0) {
    // Down again it soon lies still, on its wheels, and is left behind.
    const still = Math.exp(-dt * 3.5);
    Object.assign(flung, { up: 0, rise: flung.rise < -3 ? -flung.rise * 0.35 : 0, across: flung.across * still, spin: 0, roll: toward(flung.roll, Math.round(flung.roll / TURN) * TURN, 6 * dt) });
    car.speed *= still;
  }
}

/** @param {Drive} drive @param {number} dt @param {DriveEvent[]} events */
function fly(drive, dt, events) {
  if (drive.up === 0 && drive.rise <= 0) {
    return;
  }

  drive.up += drive.rise * dt;
  drive.rise -= JUMP.fall * dt;

  if (drive.up <= 0) {
    events.push({ type: 'land', over: drive.leapt });
    Object.assign(drive, { up: 0, rise: 0, leapt: 0 });
  }
}

/** @param {Drive} drive @param {DriveEvent[]} events */
function pickUp(drive, events) {
  const { distance, x, up } = drive;

  drive.items = drive.items.filter(({ kind, lane, z }) => {
    if (Math.abs(z - distance) > 2.6 || Math.abs(laneX(lane) - x) > 1.7 || up > (kind === 'jump' ? 0 : kind === 'oil' ? 0.4 : 2)) {
      return z > distance - 12;
    }

    if (kind === 'jump') {
      Object.assign(drive, { rise: JUMP.rise, up: 0.01, leapt: 0 });
      events.push({ type: 'jump' });
      // It stays where it is, and is behind before one is down again.
      return true;
    }

    if (kind === 'oil') {
      const saved = drive.shield || drive.smashing;
      drive.shield &&= drive.smashing;

      if (!saved) {
        drive.speed *= 0.62;
        drive.shaken = Math.max(drive.shaken, 0.8);
      }

      events.push({ type: 'slip', saved });
      return false;
    }

    drive.shield ||= kind === 'shield';
    events.push({ type: 'take', kind });
    return false;
  });
}

/** @param {number} speed in meters a second @returns {number} 0 up to the top speed, 1 at what the nitro makes of it */
export const rush = (speed) => clamp((speed - PACE.top) / (PACE.nitro - PACE.top), 0, 1);
