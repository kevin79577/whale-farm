// 聲音：全部用 WebAudio 即時合成（v0.1 沒有音檔素材，省下載量）。
// 第一次觸控時解鎖（iOS 規定要由使用者手勢啟動）。
export class Audio {
  constructor() { this.ctx = null; this.sfxV = 0.8; this.musicV = 0.5; this.musicOn = false; this.mood = 'day'; }
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C();
    this.out = c.createDynamicsCompressor(); this.out.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.out);
    this.mus = c.createGain(); this.mus.connect(this.out);
    const rev = this.rev = c.createConvolver(); rev.buffer = this._impulse(1.8); const rg = c.createGain(); rg.gain.value = .35; rev.connect(rg); rg.connect(this.out);
    this.noise = this._noise();
    this.setVolume(this.sfxV, this.musicV);
    this._startMusic();
  }
  setVolume(sfx, music) {
    this.sfxV = sfx; this.musicV = music; if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(sfx * 0.9, t, .05);
    this.mus.gain.setTargetAtTime(music * 0.32, t, .2);
  }
  _impulse(sec) {
    const c = this.ctx, n = c.sampleRate * sec, b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
    return b;
  }
  _noise() { const c = this.ctx, b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  tone(f, dur, { type = 'sine', vol = .3, when = 0, slide = 0, attack = .005, dest, wet = .3 } = {}) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    o.connect(g); g.connect(dest || this.sfx); if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w); w.connect(this.rev); }
    o.start(t); o.stop(t + dur + .05);
  }
  hiss(dur, { vol = .2, f = 1200, q = .8, when = 0, sweep = 0, type = 'bandpass' } = {}) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + when;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (sweep) fl.frequency.exponentialRampToValueAtTime(f * sweep, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .2); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(this.sfx); s.start(t); s.stop(t + dur + .05);
  }
  play(name) {
    if (!this.ctx) return;
    const T = (...a) => this.tone(...a);
    switch (name) {
      case 'tap': T(880, .08, { vol: .12, type: 'triangle' }); break;
      case 'step': this.hiss(.07, { vol: .05, f: 500, q: 1.5 }); break;
      case 'plant': T(520, .1, { vol: .18, type: 'triangle', slide: 1.5 }); this.hiss(.12, { vol: .06, f: 2500 }); break;
      case 'water': this.hiss(.5, { vol: .16, f: 2200, q: .6, sweep: .5 }); T(1200, .15, { vol: .05, slide: .6, when: .1 }); break;
      case 'harvest': [660, 880, 1320].forEach((f, i) => T(f, .25, { vol: .16, type: 'triangle', when: i * .06 })); break;
      case 'pop': T(300, .12, { vol: .2, slide: 2.4 }); break;
      case 'coin': T(1568, .12, { vol: .12, type: 'square', wet: .2 }); T(2093, .3, { vol: .1, type: 'square', when: .07, wet: .2 }); break;
      case 'eat': T(110, .35, { vol: .3, slide: .7, type: 'triangle' }); T(80, .4, { vol: .25, when: .25, slide: .6 }); break;
      case 'whale': T(180, 1.6, { vol: .22, slide: 1.35, attack: .4, type: 'sine', wet: .8 }); T(270, 1.4, { vol: .1, slide: 1.25, attack: .5, when: .2, wet: .8 }); break;
      case 'puff': this.hiss(.7, { vol: .12, f: 700, q: .5, sweep: 2 }); break;
      case 'wood': T(180, .09, { vol: .3, type: 'triangle' }); T(140, .12, { vol: .25, type: 'triangle', when: .1 }); break;
      case 'build': for (let i = 0; i < 4; i++) T(200 - i * 10, .08, { vol: .22, type: 'square', when: i * .18, wet: .1 }); break;
      case 'lift': T(220, .9, { vol: .15, slide: 2, type: 'sawtooth', attack: .1, wet: .2 }); break;
      case 'crow': T(700, .14, { vol: .12, type: 'sawtooth', slide: .7 }); T(650, .16, { vol: .1, type: 'sawtooth', slide: .7, when: .18 }); break;
      case 'shoo': this.hiss(.35, { vol: .2, f: 1500, sweep: 3 }); T(900, .2, { vol: .1, slide: 1.8, type: 'triangle' }); break;
      case 'thunder': this.hiss(2.2, { vol: .35, f: 180, q: .3, type: 'lowpass', sweep: .5 }); break;
      case 'wind': this.hiss(3, { vol: .12, f: 400, q: 2, sweep: 2.2 }); break;
      case 'page': this.hiss(.25, { vol: .14, f: 3000, q: .7, sweep: .5 }); break;
      case 'bud': T(990, .18, { vol: .14, type: 'triangle', slide: 1.3 }); break;
      case 'tick': T(1400 + Math.random() * 200, .04, { vol: .06, type: 'square', wet: 0 }); break;
      case 'star': [1046, 1318, 1568, 2093].forEach((f, i) => T(f, .5, { vol: .1, type: 'triangle', when: i * .1 })); break;
      case 'level': [523, 659, 784, 1046, 1318].forEach((f, i) => T(f, .7, { vol: .14, type: 'triangle', when: i * .12 })); this.play('whale'); break;
      case 'firefly': T(1760, .2, { vol: .07, slide: 1.2 }); break;
      case 'bubble': T(600, .08, { vol: .1, slide: 1.6 }); break;
      case 'fail': T(260, .25, { vol: .12, type: 'triangle', slide: .7 }); break;
    }
  }
  setMood(m) { this.mood = m; }
  // 輕柔的五聲音階鋼琴＋長音 pad；夜晚降調、暴風夜只剩低音。
  _startMusic() {
    const c = this.ctx; const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    let beat = 0, next = c.currentTime + .3;
    const chords = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]];
    const tick = () => {
      while (next < c.currentTime + .6) {
        const base = this.mood === 'storm' ? 110 : this.mood === 'night' ? 196 : 262;
        const bar = Math.floor(beat / 8) % 4, ch = chords[bar];
        if (beat % 8 === 0) ch.forEach(s => this.tone(base / 2 * Math.pow(2, s / 12), 4.2, { vol: .06, type: 'sine', attack: .9, when: next - c.currentTime, dest: this.mus, wet: .6 }));
        if (this.mood !== 'storm' && Math.random() < (beat % 2 ? .35 : .7)) {
          const s = scale[(Math.random() * scale.length) | 0] + ch[0];
          this.tone(base * Math.pow(2, s / 12), 1.4, { vol: .07, type: 'triangle', when: next - c.currentTime, dest: this.mus, wet: .7 });
        }
        next += .42; beat++;
      }
    };
    setInterval(tick, 150);
  }
}
