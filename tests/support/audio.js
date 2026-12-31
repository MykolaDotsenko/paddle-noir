/** An audio context that plays nothing and writes down what it is told. */

class FakeParam {
  constructor(value) {
    this.value = value;
    this.told = [];
  }

  tell(how, value, time) {
    if (!Number.isFinite(value) || !Number.isFinite(time)) {
      throw new TypeError(`${how} was given ${value} at ${time}`);
    }

    this.value = value;
    this.told.push({ how, value, time });
    return this;
  }

  setValueAtTime(value, time) { return this.tell('set', value, time); }
  setTargetAtTime(value, time) { return this.tell('target', value, time); }
  exponentialRampToValueAtTime(value, time) { return this.tell('ramp', value, time); }
}

class FakeNode {
  constructor(context, kind, params = {}) {
    Object.assign(this, { context, kind, outs: [] });

    for (const [name, value] of Object.entries(params)) {
      this[name] = new FakeParam(value);
    }

    context.nodes.push(this);
  }

  connect(node) {
    this.outs.push(node);
    return node;
  }

  start(time, offset) { this.started = { time, offset }; }
  stop(time) { this.stopped = time; }
}

export class FakeAudio {
  constructor({ state = 'running', sampleRate = 48000 } = {}) {
    Object.assign(this, { state, sampleRate, currentTime: 0, nodes: [], asked: [] });
    this.destination = new FakeNode(this, 'destination');
  }

  of(kind) { return this.nodes.filter((node) => node.kind === kind); }
  createGain() { return new FakeNode(this, 'gain', { gain: 1 }); }
  createBiquadFilter() { return new FakeNode(this, 'filter', { frequency: 350, Q: 1 }); }
  createStereoPanner() { return new FakeNode(this, 'side', { pan: 0 }); }
  createConvolver() { return new FakeNode(this, 'room'); }
  createDelay() { return new FakeNode(this, 'delay', { delayTime: 0 }); }
  createBufferSource() { return new FakeNode(this, 'source', { playbackRate: 1 }); }
  createDynamicsCompressor() { return new FakeNode(this, 'limiter', { threshold: 0, knee: 0, ratio: 1, attack: 0, release: 0 }); }

  createBuffer(numberOfChannels, length, sampleRate) {
    const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    return { numberOfChannels, length, sampleRate, duration: length / sampleRate, getChannelData: (at) => channels[at], copyToChannel: (samples, at) => channels[at].set(samples) };
  }

  async resume() { this.asked.push('resume'); this.state = 'running'; }
  async suspend() { this.asked.push('suspend'); this.state = 'suspended'; }
  async close() { this.asked.push('close'); this.state = 'closed'; }
}
