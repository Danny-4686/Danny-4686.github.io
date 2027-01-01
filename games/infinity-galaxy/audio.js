// Original non-musical engine/weapon effects. Started only by the launch gesture.
export class FlightAudio {
  constructor() {
    this.volume = 0.25;
    this.voices = 0;
  }
  async start() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    if (!this.context) {
      const c = (this.context = new Audio());
      this.master = c.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(c.destination);
      this.engine = c.createOscillator();
      this.engine.type = "sawtooth";
      this.engine.frequency.value = 42;
      this.filter = c.createBiquadFilter();
      this.filter.type = "lowpass";
      this.filter.frequency.value = 180;
      this.engineGain = c.createGain();
      this.engineGain.gain.value = 0;
      this.engine
        .connect(this.filter)
        .connect(this.engineGain)
        .connect(this.master);
      this.engine.start();
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const data = this.noise.getChannelData(0);
      let n = 486;
      for (let i = 0; i < data.length; i++) {
        n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
        data[i] = n / 2147483648 - 1;
      }
    }
    await this.context.resume();
  }
  setVolume(value) {
    this.volume = value;
    if (this.master)
      this.master.gain.setTargetAtTime(value, this.context.currentTime, 0.03);
  }
  update(speed, boost, active) {
    if (!this.context) return;
    const t = this.context.currentTime;
    this.engine.frequency.setTargetAtTime(
      38 + Math.min(140, speed) * 0.7 + (boost ? 18 : 0),
      t,
      0.12,
    );
    this.filter.frequency.setTargetAtTime(130 + speed * 2, t, 0.1);
    this.engineGain.gain.setTargetAtTime(
      active ? 0.035 + Math.min(1, speed / 140) * 0.07 : 0,
      t,
      0.12,
    );
  }
  shot(destroyed) {
    const c = this.context;
    if (!c || c.state !== "running" || this.voices >= 12 || this.volume === 0)
      return;
    this.voices++;
    const t = c.currentTime,
      source = destroyed ? c.createBufferSource() : c.createOscillator(),
      gain = c.createGain(),
      filter = c.createBiquadFilter();
    if (destroyed) source.buffer = this.noise;
    else {
      source.type = "sine";
      source.frequency.setValueAtTime(1050, t);
      source.frequency.exponentialRampToValueAtTime(180, t + 0.12);
    }
    filter.type = destroyed ? "lowpass" : "bandpass";
    filter.frequency.value = destroyed ? 800 : 900;
    gain.gain.setValueAtTime(destroyed ? 0.28 : 0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (destroyed ? 0.5 : 0.14));
    source.connect(filter).connect(gain).connect(this.master);
    source.start(t);
    source.stop(t + (destroyed ? 0.55 : 0.16));
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
      this.voices--;
    };
  }
}
