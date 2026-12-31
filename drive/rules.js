/**
 * The drive itself, with no picture and no clock: a straight one-way street of three lanes. The
 * player's car keeps its lane until it is told to change; the traffic goes the same way, slower.
 *
 * Meters and seconds. Along the street everything is measured from where the drive began; across
 * it, from the middle of the road, right being positive.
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
 * @property {number} turbo seconds of turbo left
 * @property {number} hop seconds until the next car signals
 * @property {number} gate where the next gate across the street stands, `Infinity` for nowhere
 * @property {Traffic} traffic
 * @property {TrafficCar[]} cars
 * @property {() => number} random
 *
 * @typedef {object} Intent what the driver asks for
 * @property {number} throttle -1 brakes, 0 cruises, 1 is flat out
 * @property {number} shift -1 for a lane to the left, 1 for one to the right
 *
 * @typedef {{ type: 'overtake', id: number, side: number, close: boolean } | { type: 'bump', id: number, side: boolean }} DriveEvent
 */

export const ROAD = Object.freeze({ lanes: 3, laneWidth: 3.4 });
/** @type {Readonly<Record<CarKind, { wide: number, long: number }>>} */
export const SIZES = Object.freeze({ car: { wide: 1.9, long: 4.5 }, van: { wide: 2, long: 5.8 } });
export const PACE = Object.freeze({ cruise: 22, top: 40, turbo: 54 });
export const PAINTS = 5;

/** An overtake is a close one if the player was still in the car's way this many seconds before running into it. */
export const BRINK = 0.55;
/** @type {Readonly<Traffic>} */
export const EASY = Object.freeze({ least: 32, spread: 45, pace: 0, vans: 0.25, hop: 0 });

const TRAFFIC = 12;
/** A car this far behind is taken off, and comes back somewhere ahead. */
const BEHIND = 40;
/** None gets farther ahead than this, however long the player waits. */
const AHEAD = 260;
/** The longest step it is worked out in: a car never passes through another between two. */
const STEP = 1 / 60;
const GAIN = Object.freeze({ faster: 9, slower: 7, brake: 22, turbo: 24 });
/** Seconds a car signals before it changes lanes, and how fast it then goes across. */
const SIGNAL = 1.3;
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
  const drive = { distance: 0, speed: PACE.cruise * 0.6, x: laneX(lane), drift: 0, lane, overtaken: 0, streak: 0, best: 0, shaken: 0, turbo: 0, hop: 0, gate: Infinity, traffic: EASY, cars: [], random };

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
  const last = cars.reduce((most, car) => (car.lane === lane ? Math.max(most, car.z) : most), distance + nearest - traffic.least);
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
export function advance(drive, seconds, { throttle, shift }) {
  /** @type {DriveEvent[]} */
  const events = [];
  drive.lane = clamp(drive.lane + Math.sign(shift), 0, ROAD.lanes - 1);

  const steps = Math.max(1, Math.ceil(seconds / STEP - 1e-9));

  for (let step = 0; step < steps; step += 1) {
    driveOn(drive, seconds / steps, clamp(throttle, -1, 1));
    moveTraffic(drive, seconds / steps);

    for (const car of drive.cars) {
      meet(drive, car, events);
    }
  }

  return events;
}

/** @param {Drive} drive @param {number} dt @param {number} throttle */
function driveOn(drive, dt, throttle) {
  const { cruise, top, turbo } = PACE;
  const burns = drive.turbo > 0;
  let wanted = burns ? turbo : throttle > 0 ? cruise + (top - cruise) * throttle : cruise * (1 + throttle);
  /** How fast it may go behind whoever is ahead. */
  let held = Infinity;

  // Left to itself it slows down behind whoever is ahead. Only the driver's own foot runs it into them.
  if (throttle <= 0 && !burns) {
    for (const car of drive.cars) {
      const inTheWay = Math.abs(car.x - drive.x) < 2 ? Math.abs(car.x - laneX(drive.lane)) < 2 : car.lane === drive.lane && Math.abs(drive.x - laneX(drive.lane)) < 1;

      if (car.z > drive.distance && inTheWay) {
        held = Math.min(held, following(car.z - drive.distance - (SIZES[car.kind].long + SIZES.car.long) / 2, car.speed));
      }
    }
  }

  wanted = Math.min(wanted, held);
  // Shaken by a bump, it picks up slowly at first.
  const faster = burns ? GAIN.turbo : GAIN.faster * (drive.shaken > 0 ? 0.5 : 1);
  const gain = wanted > drive.speed ? faster : throttle < 0 || held < drive.speed || wanted < cruise ? GAIN.brake : GAIN.slower;

  drive.speed = toward(drive.speed, wanted, gain * dt);
  drive.distance += drive.speed * dt;
  drive.shaken = Math.max(0, drive.shaken - dt);
  drive.turbo = Math.max(0, drive.turbo - dt);

  // Into its lane without swinging past it, and only as fast as it is moving at all.
  const pull = 8;
  drive.drift += (pull * pull * (laneX(drive.lane) - drive.x) - 2 * pull * drive.drift) * dt;
  drive.x += drive.drift * dt * Math.min(1, drive.speed / 6);
}

/** @param {Drive} drive @param {number} dt */
function moveTraffic(drive, dt) {
  const { cars } = drive;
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

  for (let at = 0; at < cars.length; at += 1) {
    if (cars[at].z < drive.distance - BEHIND) {
      cars[at] = arriving(drive, cars[at].id, 180);
    }
  }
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
  const { cars, distance, random, traffic } = drive;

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
    && !drive.cars.some((other) => other !== car && (other.lane === lane || (other.wait > 0 && other.lane + other.signal === lane)) && Math.abs(other.z - car.z) < 17);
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
  const { wide, long } = SIZES[car.kind];
  const reach = (long + SIZES.car.long) / 2;
  const ahead = car.z - drive.distance;
  const across = drive.x - car.x;
  const into = (wide + SIZES.car.wide) / 2 - Math.abs(across);

  if (into > 0 && ahead > reach) {
    const closing = drive.speed - car.speed;
    car.brink = closing > 6 ? (ahead - reach) / closing : Infinity;
  }

  if (into > 0 && Math.abs(ahead) < reach) {
    // Into its back, or against its side: whichever they overlap less by.
    const side = into < reach - Math.abs(ahead);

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
      drive.streak = 0;
      drive.turbo = 0;
      events.push({ type: 'bump', id: car.id, side });
    }
  } else if (!car.passed && ahead < -reach) {
    car.passed = true;
    drive.overtaken += 1;
    drive.streak += 1;
    drive.best = Math.max(drive.best, drive.streak);
    events.push({ type: 'overtake', id: car.id, side: -Math.sign(across), close: car.brink < BRINK });
  }
}

/** @param {number} speed in meters a second @returns {number} 0 up to the top speed, 1 at what the turbo makes of it */
export const rush = (speed) => clamp((speed - PACE.top) / (PACE.turbo - PACE.top), 0, 1);
