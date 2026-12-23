/**
 * @import { GameEvent } from '../domain/types.js'
 * @import { FeedbackPort, PreferencesPort } from '../application/ports.js'
 */

/**
 * @param {GameEvent} event
 * @returns {number | number[] | null} a vibration pattern in milliseconds
 */
function patternFor(event) {
  switch (event.type) {
    case 'paddle-hit':
      if (event.side !== 'player') {
        return null;
      }

      // Firing a super thumps; answering one knocks harder than a plain return.
      return event.super ? [25, 30, 45] : event.saved ? 30 : 12;
    case 'super-ready':
      return event.side === 'player' ? [12, 40, 24] : null;
    case 'paddle-graze':
      return event.side === 'player' ? 6 : null;
    case 'point':
      return event.scorer === 'player' ? [18, 40, 18] : 45;
    case 'hazard-hit':
      return 35;
    // In Bricks a brick breaks several times a second, so only what stands out is felt.
    case 'blast':
      return 40;
    case 'strike':
      return [20, 30, 40];
    case 'drop':
      return 15;
    case 'shield-save':
      return 30;
    case 'level-clear':
    case 'sector-clear':
      return [30, 50, 30];
    // In Nova the ship fires and enemies go down several times a second: only the big ones are felt.
    case 'ship-hit':
      return 70;
    case 'enemy-down':
      return event.kind === 'boss' ? [40, 40, 80, 40, 120] : event.kind === 'gunship' || event.kind === 'lancer' || event.kind === 'turret' ? 20 : null;
    case 'pod-blast':
      return 25;
    case 'parry':
      return [10, 20, 25];
    case 'barrel':
      return 10;
    case 'graze':
      return 6;
    case 'beam':
      return 30;
    case 'module':
      return [15, 30, 40];
    case 'loot':
      return 15;
    case 'super-fire':
      return [25, 30, 45];
    case 'enemy-arrive':
      return [20, 60, 20, 60, 20];
    // In Warp rings and overtakes come every few seconds: only what the craft feels is felt.
    case 'crash':
      return event.pilot === undefined ? 70 : null;
    case 'bump':
      return 25;
    case 'land':
      return 18;
    case 'boost':
      return event.by === 'start' ? [20, 30, 30] : null;
    case 'takedown':
      return event.by === 'ram' ? [25, 20, 35] : 20;
    // The guns fire several times a second and are not felt; what the craft does once is.
    case 'nitro':
    case 'redline':
      return [15, 20, 40];
    case 'roll':
      return 10;
    case 'hunted':
      return [12, 60, 12];
    case 'hostile-launch':
      return [20, 40, 20, 40, 20];
    case 'dodge':
      return event.points > 0 ? 15 : null;
    case 'deflect':
      return [10, 20, 25];
    case 'hull-hit':
      return event.by === 'rocket' ? 80 : 40;
    case 'wreck':
      return [60, 40, 120];
    case 'vent':
      return event.grade === 'perfect' ? [40, 40, 80, 40, 60] : null;
    case 'hyper':
      return [20, 20, 40, 20, 80];
    case 'chip':
      return event.whole ? 15 : null;
    case 'craft-ability':
      return [20, 30, 20, 30, 50];
    case 'warp-system':
      return 18;
    case 'story-complete':
      return [15, 40, 15];
    case 'rocket-launch':
      return 15;
    case 'explosion':
      return 30;
    case 'shield-hit':
      return 45;
    case 'ammo':
      return 12;
    // In the Abyss something goes down every moment: only what the hero feels is felt.
    case 'hero-hit':
      return 60;
    case 'hero-block':
      return 25;
    case 'hero-rise':
      return [60, 40, 120];
    case 'foe-down':
      return event.kind === 'collector' ? [40, 40, 80, 40, 120] : event.elite ? 30 : null;
    case 'foe-rage':
      return [30, 30, 60];
    case 'omen-burst':
      return 20;
    case 'level':
      return [12, 30, 20];
    case 'card':
      return event.level > 5 ? [20, 30, 20, 30, 80] : 12;
    case 'bomb':
      return 80;
    case 'friend-join':
    case 'friend-evolve':
    case 'relic':
      return [15, 30, 40];
    case 'hatch-open':
      return [20, 60, 20];
    case 'floor-clear':
      return [30, 50, 30];
    case 'race-finish':
      return event.qualified ? [30, 50, 30] : null;
    case 'game-over':
      return event.winner === 'player' ? [30, 60, 30, 60, 120] : [160];
    default:
      return null;
  }
}

/**
 * Short vibrations for the player's own hits and for points, where the device supports it.
 *
 * @implements {FeedbackPort}
 */
export class Haptics {
  /**
   * @param {object} options
   * @param {{ vibrate?: (pattern: number | number[]) => boolean }} options.navigator
   * @param {PreferencesPort} options.preferences
   */
  constructor({ navigator, preferences }) {
    this.navigator = navigator;
    this.preferences = preferences;
  }

  get supported() {
    return typeof this.navigator.vibrate === 'function';
  }

  /** @param {readonly GameEvent[]} events */
  handle(events) {
    if (!this.supported || !this.preferences.get().vibration) {
      return;
    }

    for (const event of events) {
      const pattern = patternFor(event);

      if (pattern !== null) {
        this.navigator.vibrate?.(pattern);
      }
    }
  }
}
