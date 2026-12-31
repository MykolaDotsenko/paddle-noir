/**
 * The pieces a sound runs through, each made ready to use in one call.
 */

/** @param {BaseAudioContext} context @param {number} [value] */
export function gainOf(context, value = 1) {
  const node = context.createGain();
  node.gain.value = value;
  return node;
}

/** @param {BaseAudioContext} context @param {BiquadFilterType} type @param {number} frequency @param {number} q */
export function filterOf(context, type, frequency, q) {
  const node = context.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}

/** @param {BaseAudioContext} context @param {number} right -1 to 1 */
export function sideOf(context, right) {
  const node = context.createStereoPanner();
  node.pan.value = right;
  return node;
}

/**
 * A place that answers. Unlike any other sound its answer has to be at the rate of the device, which
 * is seldom that of the samples, so it is drawn anew at that rate.
 *
 * @param {BaseAudioContext} context
 * @param {AudioBuffer} answer to a single clap
 */
export function roomOf(context, answer) {
  const node = context.createConvolver();
  const ratio = answer.sampleRate / context.sampleRate;
  const buffer = context.createBuffer(answer.numberOfChannels, Math.floor((answer.length - 1) / ratio), context.sampleRate);

  for (let channel = 0; channel < answer.numberOfChannels; channel += 1) {
    const from = answer.getChannelData(channel);
    const to = buffer.getChannelData(channel);

    for (let at = 0; at < to.length; at += 1) {
      const whole = Math.floor(at * ratio);
      const part = at * ratio - whole;
      // More samples a second would add up to more sound.
      to[at] = (from[whole] * (1 - part) + from[whole + 1] * part) * ratio;
    }
  }

  // Before the buffer is set: it is then that the browser would change its loudness.
  node.normalize = false;
  node.buffer = buffer;
  return node;
}

/** @param {BaseAudioContext} context @param {AudioBuffer} buffer @param {number} [rate] @param {boolean} [loop] */
export function sourceOf(context, buffer, rate = 1, loop = false) {
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.playbackRate.value = rate;
  node.loop = loop;
  return node;
}

/**
 * However much happens at once, it does not get past the top.
 *
 * @param {BaseAudioContext} context
 * @param {AudioNode} out
 */
export function limiterOf(context, out) {
  const node = context.createDynamicsCompressor();
  node.threshold.value = -10;
  node.knee.value = 8;
  node.ratio.value = 14;
  node.attack.value = 0.003;
  node.release.value = 0.2;
  // Of itself it makes everything louder by some six decibels, to make up for what it takes away.
  node.connect(gainOf(context, 0.58)).connect(out);
  return node;
}
