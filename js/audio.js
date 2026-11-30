// =============================================================
// mBattle - 効果音とBGM（Web Audio でその場で合成。音声ファイルは使わない）
//  ・ファミコン風の矩形波・三角波・ノイズで鳴らす
//  ・曲はオリジナル（通常戦 / ボス戦 / フェーズ突破のファンファーレ / 全滅）
//  ・ブラウザの決まりで、最初のクリック後に音が出るようになる
// =============================================================
(function () {
  const KEY = 'mbattle.sound';
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // 'A4' 'C#5' 'Bb3' → 周波数。'-' や null は休符
  function freq(n) {
    if (!n || n === '-') return 0;
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(n);
    if (!m) return 0;
    const midi = 12 * (Number(m[3]) + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  const bars = (s) => s.trim().split(/\s+/);

  // ---------------- 曲 ----------------
  // 8分音符で並べる。lead=矩形波、bass=三角波、drum: k=キック h=ハット s=スネア
  const SONGS = {
    battle: {
      bpm: 150,
      lead: bars(`
        A4 C5 E5 A5 G5 E5 C5 E5   F5 E5 C5 A4 C5 F5 E5 C5
        D5 G5 B4 D5 G5 A5 B5 D6   E5 -  G#5 - B5 G#5 E5 D5
        C5 E5 A5 C6 B5 A5 E5 C5   A4 C5 F5 A5 G5 F5 C5 A4
        D5 F5 A5 D6 C6 A5 F5 D5   E5 G#5 B5 E6 D6 B5 G#5 E5`),
      bass: bars(`
        A2 A2 E3 A2 A2 E3 A2 G2   F2 F2 C3 F2 F2 C3 F2 E2
        G2 G2 D3 G2 G2 D3 G2 B2   E2 E2 B2 E2 E2 B2 G#2 B2
        A2 A2 E3 A2 A2 E3 A2 G2   F2 F2 C3 F2 F2 C3 F2 E2
        D2 D2 A2 D2 D2 A2 D2 F2   E2 E2 B2 E2 E2 B2 G#2 E2`),
      drum: bars('k h s h k k s h'),
    },
    boss: {
      bpm: 168,
      lead: bars(`
        E5 -  E5 F5 G5 -  F5 E5   D#5 - B4 -  D#5 E5 F#5 -
        G5 -  G5 A5 B5 -  A5 G5   F#5 - D#5 - B4 -  -   -
        E5 G5 B5 E6 D6 B5 G5 E5   F5 A5 C6 F6 E6 C6 A5 F5
        G5 B5 D6 G6 F#6 D6 B5 G5  F#5 D#5 B4 D#5 F#5 B5 A5 F#5`),
      bass: bars(`
        E2 E2 E3 E2 G2 E2 F2 E2   B1 B1 B2 B1 D#2 B1 F#2 B1
        E2 E2 E3 E2 G2 E2 F2 E2   B1 B1 B2 B1 D#2 B1 F#2 B1
        C2 C2 C3 C2 E2 C2 G2 C2   F2 F2 F3 F2 A2 F2 C3 F2
        G2 G2 G3 G2 B2 G2 D3 G2   B1 B1 B2 B1 D#2 F#2 A2 B1`),
      drum: bars('k h k s k h k s'),
    },
  };

  const Audio = {
    ctx: null,
    enabled: true,
    song: null,

    load() {
      try { const v = localStorage.getItem(KEY); if (v != null) this.enabled = v === '1'; } catch (e) { /* noop */ }
    },

    // 最初のクリックで呼ぶ（ここで初めて AudioContext を作る）
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.5 : 0;
      this.master.connect(this.ctx.destination);
      this.music = this.ctx.createGain();
      this.music.gain.value = 0.32;
      this.music.connect(this.master);
      this.sfx = this.ctx.createGain();
      this.sfx.gain.value = 0.8;
      this.sfx.connect(this.master);
      // ノイズ用のバッファ
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    },

    toggle() {
      this.enabled = !this.enabled;
      try { localStorage.setItem(KEY, this.enabled ? '1' : '0'); } catch (e) { /* noop */ }
      if (this.master) this.master.gain.setTargetAtTime(this.enabled ? 0.5 : 0, this.ctx.currentTime, 0.02);
      return this.enabled;
    },

    // 1音（f0→f1 へスライドも可）
    tone(f0, dur, o = {}) {
      if (!this.ctx || !f0) return;
      const t = (o.at != null ? o.at : this.ctx.currentTime) + (o.delay || 0);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = o.type || 'square';
      osc.frequency.setValueAtTime(f0, t);
      if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + dur);
      const v = o.vol != null ? o.vol : 0.15;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + (o.attack || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g); g.connect(o.dest || this.sfx);
      osc.start(t); osc.stop(t + dur + 0.02);
    },

    noise(dur, o = {}) {
      if (!this.ctx) return;
      const t = (o.at != null ? o.at : this.ctx.currentTime) + (o.delay || 0);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = this.ctx.createBiquadFilter();
      f.type = o.filter || 'lowpass';
      f.frequency.setValueAtTime(o.freq || 3000, t);
      if (o.freq1) f.frequency.exponentialRampToValueAtTime(o.freq1, t + dur);
      const g = this.ctx.createGain();
      const v = o.vol != null ? o.vol : 0.2;
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(o.dest || this.sfx);
      src.start(t); src.stop(t + dur + 0.02);
    },

    arp(notes, step, o = {}) {
      notes.forEach((n, i) => this.tone(freq(n), o.len || step * 1.6, Object.assign({}, o, { delay: (o.delay || 0) + i * step })));
    },

    // ---------------- 効果音 ----------------
    se(name) {
      if (!this.ctx || !this.enabled) return;
      switch (name) {
        case 'cursor': this.tone(1320, 0.05, { vol: 0.06 }); break;
        case 'hit': this.noise(0.09, { freq: 2600, freq1: 500, vol: 0.28 }); this.tone(180, 0.07, { type: 'square', f1: 90, vol: 0.08 }); break;
        case 'heavy': this.noise(0.25, { freq: 1200, freq1: 120, vol: 0.4 }); this.tone(110, 0.25, { type: 'triangle', f1: 40, vol: 0.3 }); break;
        case 'miss': this.noise(0.12, { filter: 'highpass', freq: 3000, vol: 0.08 }); break;
        case 'crit': this.arp(['C5', 'E5', 'G5', 'C6', 'E6'], 0.04, { vol: 0.1 }); break;
        case 'bow': this.noise(0.12, { filter: 'bandpass', freq: 3000, freq1: 900, vol: 0.18 }); break;
        case 'magic': this.tone(600, 0.25, { f1: 1500, vol: 0.08 }); this.noise(0.2, { filter: 'bandpass', freq: 2000, vol: 0.08, delay: 0.1 }); break;
        case 'laser': this.tone(1800, 0.45, { type: 'sawtooth', f1: 300, vol: 0.09 }); this.tone(900, 0.45, { f1: 150, vol: 0.06 }); break;
        case 'clean': this.arp(['E6', 'B5', 'E6', 'G#6', 'B6'], 0.05, { type: 'triangle', vol: 0.12 }); this.noise(0.4, { filter: 'highpass', freq: 5000, vol: 0.05 }); break;
        case 'heal': this.arp(['C5', 'E5', 'G5', 'C6'], 0.07, { type: 'triangle', vol: 0.14 }); break;
        case 'summon': this.arp(['G4', 'D5', 'G5', 'B5', 'D6'], 0.06, { type: 'triangle', vol: 0.12 }); break;
        case 'wall': this.noise(0.2, { freq: 800, freq1: 200, vol: 0.25 }); this.tone(200, 0.15, { type: 'triangle', vol: 0.2 }); break;
        case 'quakeCharge': this.tone(60, 1.0, { type: 'sawtooth', f1: 140, vol: 0.12 }); break;
        case 'quake': this.noise(1.0, { freq: 600, freq1: 60, vol: 0.5 }); this.tone(55, 0.9, { type: 'triangle', f1: 30, vol: 0.4 }); break;
        case 'roar': this.tone(140, 0.7, { type: 'sawtooth', f1: 70, vol: 0.18 }); this.noise(0.7, { freq: 900, freq1: 150, vol: 0.25 }); break;
        case 'poison': this.tone(300, 0.12, { f1: 180, vol: 0.07 }); this.tone(420, 0.08, { f1: 260, vol: 0.05, delay: 0.06 }); break;
        case 'splash': this.noise(0.18, { filter: 'bandpass', freq: 900, vol: 0.18 }); break;
        case 'down': this.tone(500, 0.35, { f1: 80, vol: 0.12 }); break;
        case 'allyDown': this.arp(['E5', 'C5', 'A4', 'E4'], 0.09, { vol: 0.12 }); break;
        case 'item': this.arp(['A5', 'E6'], 0.06, { vol: 0.1 }); break;
        case 'revive': this.arp(['C5', 'G5', 'C6', 'E6', 'G6'], 0.07, { type: 'triangle', vol: 0.14 }); break;
        case 'guard': this.tone(880, 0.3, { type: 'triangle', vol: 0.15 }); this.tone(1320, 0.3, { type: 'triangle', vol: 0.1, delay: 0.05 }); break;
        case 'guardHit': this.tone(1600, 0.08, { type: 'triangle', vol: 0.08 }); break;
        case 'dragon': this.arp(['C4', 'G4', 'C5', 'E5', 'G5', 'C6', 'E6', 'G6'], 0.06, { type: 'triangle', vol: 0.14 }); break;
        case 'cancel': this.arp(['G5', 'D5'], 0.06, { vol: 0.1 }); break;
        case 'start': this.arp(['C5', 'C5', 'G5'], 0.09, { vol: 0.12 }); break;
      }
    },

    // ---------------- BGM ----------------
    playMusic(name) {
      if (!this.ctx) return;
      if (this.song && this.song.name === name) return;
      this.stopMusic();
      const song = SONGS[name];
      if (!song) return;
      this.song = { name, step: 0, next: this.ctx.currentTime + 0.1, def: song };
      this.timer = setInterval(() => this.schedule(), 25);
    },

    stopMusic() {
      clearInterval(this.timer);
      this.timer = null;
      this.song = null;
    },

    schedule() {
      const s = this.song;
      if (!s || !this.ctx) return;
      const step = 60 / s.def.bpm / 2;   // 8分音符
      while (s.next < this.ctx.currentTime + 0.15) {
        const i = s.step;
        const L = s.def.lead[i % s.def.lead.length];
        const B = s.def.bass[i % s.def.bass.length];
        const D = s.def.drum[i % s.def.drum.length];
        if (freq(L)) this.tone(freq(L), step * 0.9, { at: s.next, vol: 0.09, dest: this.music });
        if (freq(B)) this.tone(freq(B), step * 0.95, { at: s.next, type: 'triangle', vol: 0.22, dest: this.music });
        if (D === 'k') this.tone(140, 0.12, { at: s.next, type: 'sine', f1: 45, vol: 0.35, dest: this.music });
        if (D === 's') this.noise(0.12, { at: s.next, freq: 2500, vol: 0.12, dest: this.music });
        if (D === 'h') this.noise(0.03, { at: s.next, filter: 'highpass', freq: 7000, vol: 0.05, dest: this.music });
        s.next += step;
        s.step++;
      }
    },

    // フェーズ突破・全滅のジングル（BGMを止めて鳴らす）
    jingle(kind) {
      if (!this.ctx) return;
      this.stopMusic();
      if (!this.enabled) return;
      const o = { dest: this.music, vol: 0.12 };
      if (kind === 'clear') {
        this.arp(['C5', 'E5', 'G5', 'C6'], 0.09, o);
        this.tone(freq('G5'), 0.25, Object.assign({}, o, { delay: 0.45 }));
        this.tone(freq('C6'), 0.7, Object.assign({}, o, { delay: 0.72 }));
        this.tone(freq('E4'), 0.9, Object.assign({}, o, { type: 'triangle', vol: 0.2, delay: 0.72 }));
      } else if (kind === 'champion') {
        this.arp(['C5', 'E5', 'G5', 'C6', 'G5', 'C6', 'E6'], 0.1, o);
        this.tone(freq('G6'), 1.0, Object.assign({}, o, { delay: 0.75 }));
        this.tone(freq('C4'), 1.2, Object.assign({}, o, { type: 'triangle', vol: 0.22, delay: 0.75 }));
      } else {
        this.arp(['A4', 'G4', 'E4', 'D4', 'C4'], 0.18, Object.assign({}, o, { type: 'triangle', vol: 0.18, len: 0.3 }));
        this.tone(freq('A3'), 1.2, Object.assign({}, o, { type: 'triangle', vol: 0.18, delay: 0.95 }));
      }
    },
  };

  Audio.load();
  MB.Audio = Audio;
  // 最初の操作で音を使えるようにする
  const unlock = () => { Audio.init(); };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
})();
