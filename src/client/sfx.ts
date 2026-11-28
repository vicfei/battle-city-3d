/** WebAudio chiptune-ish synth — zero audio files (design §6). */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;

  /** Browsers gate audio behind a user gesture — call on first click/keypress. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as any).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.32;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.32;
    return this.muted;
  }

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, filterFreq: number, vol: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterFreq * 0.2), t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur);
  }

  shoot(enemy: boolean): void {
    this.tone(enemy ? 620 : 880, enemy ? 160 : 220, 0.07, "square", 0.1);
  }

  hitBrick(): void {
    this.noise(0.09, 900, 0.3);
  }

  hitSteel(): void {
    this.tone(2100, 1500, 0.06, "triangle", 0.12);
    this.noise(0.04, 4000, 0.1);
  }

  hitShield(): void {
    this.tone(1200, 900, 0.08, "sine", 0.12);
  }

  cancel(): void {
    this.noise(0.05, 3000, 0.12);
  }

  boom(big: boolean): void {
    if (big) {
      this.noise(0.7, 500, 0.5);
      this.tone(110, 32, 0.7, "sine", 0.4);
      this.tone(220, 60, 0.4, "square", 0.12, 0.03);
    } else {
      this.noise(0.32, 700, 0.34);
      this.tone(160, 45, 0.3, "sine", 0.26);
    }
  }

  pickup(): void {
    this.tone(523, 523, 0.07, "square", 0.14);
    this.tone(659, 659, 0.07, "square", 0.14, 0.08);
    this.tone(784, 784, 0.12, "square", 0.14, 0.16);
  }

  spawn(): void {
    this.tone(440, 880, 0.14, "triangle", 0.1);
  }

  countdown(): void {
    this.tone(660, 660, 0.09, "square", 0.16);
  }

  baseDown(): void {
    this.boom(true);
    this.tone(300, 80, 0.5, "sawtooth", 0.2, 0.25);
    this.tone(240, 60, 0.6, "sawtooth", 0.2, 0.45);
  }

  win(): void {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => this.tone(f, f, 0.16, "square", 0.16, i * 0.15));
  }

  lose(): void {
    const notes = [392, 330, 262, 196];
    notes.forEach((f, i) => this.tone(f, f * 0.97, 0.22, "triangle", 0.18, i * 0.2));
  }
}
