export const AudioBus = {
  ctx: null,
  muted: true,
  unlocked: false,
  unlock() {
    if (this.unlocked) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.unlocked = true;
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(freq, dur, type, gain, startAt) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + (startAt || 0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain || 0.05, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  },
  noise(dur, gain) {
    if (!this.ctx || this.muted) return;
    const n = this.ctx.sampleRate * dur;
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 1.6);
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    src.buffer = buf;
    g.gain.value = gain || 0.04;
    src.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    src.start();
  },
  play(kind) {
    if (!this.unlocked || this.muted) return;
    if (window.UiSound && (kind === 'select' || kind === 'whoosh' || kind === 'panel')) {
      window.UiSound.play('notify');
    }
    if (kind === 'tick') this.tone(880, 0.05, 'sine', 0.02);
    else if (kind === 'select') {
      this.tone(220, 0.16, 'sine', 0.035);
      this.tone(392, 0.12, 'sine', 0.02, 0.04);
    } else if (kind === 'whoosh') {
      this.noise(0.18, 0.03);
      this.tone(160, 0.22, 'sine', 0.03);
    } else if (kind === 'panel') {
      this.tone(240, 0.1, 'sine', 0.025);
    } else if (kind === 'click') {
      this.tone(520, 0.045, 'sine', 0.016);
    }
  }
};
