'use strict';
/* =========================================================
 * music.js —— 背景音乐，和音效一样用 WebAudio 现场合成，不需要音频文件
 *   三段曲子：title 主界面、prep 准备阶段、battle 战斗，都在 D 上，切换时淡入淡出
 *   MUSIC.scene(name)    现在该放哪一段（main.js 每帧告诉它，没变就什么也不做）
 *   MUSIC.setVolume(v)   音量 0–100，0 就是关掉
 *   MUSIC.attach(ac)     audio.js 建好 AudioContext 后交过来。静音时音乐跟着停（看 SFX.muted）
 * 谱子写在 SCORE 里：音名:拍数，| 分小节，r 是休止。每段 8 小节一轮，几轮配器不同，
 * 再加一点随机的倚音和轻重，听久了不至于一模一样。每段记得自己放到哪儿，下次接着往下放。
 * ========================================================= */

const MUSIC = (() => {
  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midi = s => SEMI[s[0]] + (s[1] === 'b' ? -1 : 0) + (+s.slice(-1) + 1) * 12;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const line = s => s.split('|').map(bar => {
    let at = 0;
    return bar.trim().split(/\s+/).map(x => { const [n, d] = x.split(':'), o = { at, d: +d, m: n === 'r' ? null : midi(n) }; at += +d; return o; }).filter(o => o.m != null);
  });
  const chords = s => s.split('|').map(x => { const [b, ...p] = x.trim().split(/\s+/).map(midi); return { b, p }; });

  // ---------------- 谱子 ----------------
  const SCORE = {
    // 主界面：都节音阶（D Eb G A Bb），古筝和笛子轮流唱
    title: {
      bpm: 66, fade: 2.2, scale: [2, 3, 7, 9, 10],
      chords: chords('D2 D3 A3 D4 | Eb2 G3 Bb3 D4 | G2 G3 Bb3 D4 | D2 D3 A3 D4 | Bb1 F3 Bb3 D4 | G2 G3 Bb3 D4 | Eb2 G3 Bb3 Eb4 | A1 A3 D4 E4'),
      koto: line('A4:1.5 Bb4:.5 A4:2 | G4:1 A4:.5 Bb4:.5 D5:2 | Eb5:1 D5:1 Bb4:1 A4:1 | A4:3 G4:.5 Eb4:.5 | D4:1 G4:1 A4:1 Bb4:1 | D5:1.5 Eb5:.5 D5:1 Bb4:1 | A4:1 Bb4:.5 A4:.5 G4:1 Eb4:1 | D4:4'),
      flute: line('D5:3 Eb5:.5 D5:.5 | Bb4:2 D5:1 Eb5:1 | G5:2.5 Eb5:.5 D5:1 | A4:3 r:1 | Bb4:1.5 A4:.5 Bb4:1 D5:1 | G5:2 Eb5:1 D5:1 | Eb5:1 D5:1 Bb4:1 A4:.5 G4:.5 | A4:4'),
      parts: ['pad bell arp', 'pad koto bass', 'pad flute arp bass', 'pad koto bass bell'],
    },
    // 准备阶段：D 小调五声，拨弦分解和弦打底
    prep: {
      bpm: 88, fade: 1.4, scale: [2, 5, 7, 9, 0],
      chords: chords('D2 F3 A3 D4 | C2 E3 G3 C4 | Bb1 F3 Bb3 D4 | C2 G3 C4 E4 | D2 F3 A3 D4 | F2 A3 C4 F4 | G2 G3 Bb3 D4 | A1 A3 D4 E4'),
      koto: line('D5:1 C5:.5 A4:.5 C5:1 D5:1 | G4:2 r:.5 A4:.5 C5:1 | D5:1 F5:1 D5:1 C5:1 | G4:1 A4:1 C5:2 | A4:1 C5:.5 D5:.5 F5:1 G5:1 | A5:1.5 G5:.5 F5:1 D5:1 | D5:1 C5:.5 D5:.5 G4:2 | A4:3 r:1'),
      koto2: line('F5:.5 G5:.5 A5:1 G5:.5 F5:.5 D5:1 | C5:1 D5:.5 C5:.5 G4:2 | D5:.5 F5:.5 G5:1 F5:1 D5:1 | C5:1 G4:1 A4:1 C5:1 | D5:2 A4:1 C5:1 | C5:.5 D5:.5 F5:1 A5:2 | G5:1 F5:.5 D5:.5 C5:1 D5:1 | A4:1 D5:1 A4:2'),
      flute: line('r:1 A4:1 D5:2 | C5:3 A4:.5 C5:.5 | D5:2 F5:2 | G5:3 r:1 | A5:2 G5:1 F5:1 | C5:2 F5:1 G5:1 | D5:3 C5:1 | A4:4'),
      parts: ['pad arp bass tick', 'pad koto bass tick', 'pad flute arp bass tick', 'pad koto2 arp bass tick'],
    },
    // 战斗：太鼓 + 低音弦乐的固定音型
    battle: {
      bpm: 136, fade: .7, scale: [2, 3, 7, 9, 10],
      chords: chords('D2 D3 A3 D4 | D2 D3 A3 D4 | Eb2 Eb3 Bb3 G3 | D2 D3 A3 D4 | G1 G3 D4 Bb3 | Eb2 Eb3 Bb3 G3 | C2 C3 G3 Eb4 | A1 A3 D4 E4'),
      koto: line('D5:.5 D5:.5 Eb5:.5 D5:.5 A4:1 Bb4:.5 A4:.5 | G4:.5 A4:.5 Bb4:.5 A4:.5 D5:1.5 r:.5 | Eb5:.5 Eb5:.5 G5:.5 Eb5:.5 D5:1 Bb4:1 | A4:.5 Bb4:.5 A4:.5 G4:.5 A4:2 | G5:.5 G5:.5 A5:.5 G5:.5 Eb5:.5 D5:.5 Bb4:1 | Eb5:.5 D5:.5 Bb4:.5 D5:.5 Eb5:1 G5:1 | G5:.5 Eb5:.5 D5:.5 Eb5:.5 C5:1 Eb5:1 | A4:.5 Bb4:.5 D5:.5 Bb4:.5 A5:2'),
      horn: line('D4:3 A4:1 | A4:2 Bb4:1 A4:1 | G4:3 Eb4:1 | D4:4 | G4:2 Bb4:2 | Bb4:1 A4:1 G4:2 | C5:2 Bb4:1 G4:1 | A4:4'),
      parts: ['taiko chug pad', 'taiko chug koto', 'taiko chug horn pad', 'taiko chug koto horn'],
    },
  };

  // ---------------- 乐器 ----------------
  // 拨弦：Karplus-Strong，一小段噪声在长度等于周期的延迟线里来回衰减。每个音高算一次，存起来反复用
  function pluckBuffer(ctx, m) {
    const cache = ctx._plucks || (ctx._plucks = {});
    if (cache[m]) return cache[m];
    const sr = ctx.sampleRate, f = hz(m), len = Math.floor(sr * 3.2), buf = ctx.createBuffer(1, len, sr), y = buf.getChannelData(0);
    const period = sr / f, d = period - .5, i0 = Math.floor(d), fr = d - i0, rho = Math.pow(10, -3 / (f * (4.6 - (m - 50) * .05)));
    const R = makeRand(mulberry32(m * 77)), ex = new Float32Array(len), n = Math.ceil(period), pos = Math.floor(period * .17);
    let lp = 0;
    for (let i = 0; i < n; i++) { lp += (R.fn() * 2 - 1 - lp) * .55; ex[i] += lp; ex[i + pos] -= lp * .9; }   // 弹拨位置靠近琴码，声音更亮
    let peak = 0;
    for (let i = 0; i < len; i++) {
      const a = y[i - i0] || 0, b = y[i - i0 - 1] || 0, c = y[i - i0 - 2] || 0;
      y[i] = ex[i] + rho * .5 * ((a + b) * (1 - fr) + (b + c) * fr);
      peak = Math.max(peak, Math.abs(y[i]));
    }
    for (let i = 0; i < len; i++) y[i] *= .9 / peak * Math.min(1, (len - i) / (sr * .3));
    return (cache[m] = buf);
  }
  function noiseBuffer(ctx) {
    if (ctx._noise) return ctx._noise;
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0), R = makeRand(mulberry32(5));
    for (let i = 0; i < d.length; i++) d[i] = R.fn() * 2 - 1;
    return (ctx._noise = b);
  }
  // 混响：一段逐渐变暗、衰减的立体声噪声
  function reverb(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 2.6), b = ctx.createBuffer(2, len, sr), R = makeRand(mulberry32(9));
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const t = i / len; lp += (R.fn() * 2 - 1 - lp) * (.6 - .5 * t); d[i] = lp * Math.pow(1 - t, 3.2) * Math.min(1, i / (sr * .012)); } }
    const c = ctx.createConvolver(); c.buffer = b; return c;
  }
  // 接到输出：pan 左右位置，send 送多少去混响。位置相同的音共用一条通道，少建很多节点
  function route(ctx, out, node, pan, send) {
    const strips = out.strips || (out.strips = {}), k = pan + '/' + send;
    if (!strips[k]) {
      const p = strips[k] = ctx.createStereoPanner(), w = ctx.createGain();
      p.pan.value = pan; w.gain.value = send; p.connect(out.dry); p.connect(w); w.connect(out.wet);
    }
    node.connect(strips[k]);
  }
  // 音量包络：起音 a，保持到 dur，再用 r 收尾
  function env(ctx, t, vol, a, dur, r) {
    const g = ctx.createGain(), p = g.gain;
    p.setValueAtTime(0, t); p.linearRampToValueAtTime(vol, t + a); p.setValueAtTime(vol, Math.max(t + a, t + dur)); p.setTargetAtTime(0, Math.max(t + a, t + dur), r / 3);
    return g;
  }
  function osc(ctx, type, f, t, end, cents = 0) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = cents; o.start(t); o.stop(end); return o; }
  function low(ctx, f, q = .5) { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q; return b; }

  const PLAY = {
    pluck(ctx, out, t, m, dur, vel, pan = 0) {
      const s = ctx.createBufferSource(), f = low(ctx, 1100 + vel * 6400), g = env(ctx, t, vel * .62, .001, dur + .35, .5);
      s.buffer = pluckBuffer(ctx, m); s.connect(f); f.connect(g); s.start(t); s.stop(t + Math.min(3.1, dur + 1.4)); route(ctx, out, g, pan, .42);
    },
    flute(ctx, out, t, m, dur, vel) {
      const f = hz(m), g = env(ctx, t, vel * .145, .09, dur * .93, .28), end = t + dur + .7;
      const vib = osc(ctx, 'sine', 4.9, t, end), vg = ctx.createGain(); vg.gain.setValueAtTime(0, t + .25); vg.gain.linearRampToValueAtTime(f * .0075, t + .8); vib.connect(vg);
      for (const [k, v] of [[1, 1], [2, .2], [3, .08]]) {
        const o = osc(ctx, 'sine', f * k, t, end), a = ctx.createGain(); a.gain.value = v;
        o.frequency.setValueAtTime(f * k * .975, t); o.frequency.exponentialRampToValueAtTime(f * k, t + .09);   // 从下面滑上来
        vg.connect(o.frequency); o.connect(a); a.connect(g);
      }
      const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();   // 气声
      n.buffer = noiseBuffer(ctx); n.loop = true; bp.type = 'bandpass'; bp.frequency.value = f * 1.5; bp.Q.value = 2.2; ng.gain.setValueAtTime(.32, t); ng.gain.setTargetAtTime(.11, t + .05, .09);
      n.connect(bp); bp.connect(ng); ng.connect(g); n.start(t); n.stop(end);
      route(ctx, out, g, .18, .6);
    },
    pad(ctx, out, t, notes, dur, vel, bright = 620) {
      const g = env(ctx, t, vel * .046, Math.min(1.1, dur * .35), dur, 1.1), f = low(ctx, bright);
      f.frequency.setValueAtTime(bright * .6, t); f.frequency.linearRampToValueAtTime(bright, t + dur * .6);
      for (const m of notes) for (const c of [-7, 6]) osc(ctx, 'sawtooth', hz(m), t, t + dur + 2.4, c).connect(f);
      f.connect(g); route(ctx, out, g, 0, .5);
    },
    bass(ctx, out, t, m, dur, vel) {
      const g = env(ctx, t, vel * .085, .03, dur * .85, .4), f = low(ctx, 520);   // 用锯齿波滤出泛音，小喇叭也听得到低音的走向
      osc(ctx, 'triangle', hz(m), t, t + dur + 1).connect(f); osc(ctx, 'sawtooth', hz(m), t, t + dur + 1, 4).connect(f); f.connect(g); route(ctx, out, g, 0, .08);
    },
    bell(ctx, out, t, m, vel) {
      for (const [k, v, d] of [[1, 1, 2.8], [2.76, .4, 1.5], [5.4, .16, .7]]) {
        const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .07 * v, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + d);
        osc(ctx, 'sine', hz(m) * k, t, t + d + .05).connect(g); route(ctx, out, g, -.35, .7);
      }
    },
    // 战斗里的短促低弦
    chug(ctx, out, t, m, vel) {
      const g = env(ctx, t, vel * .115, .008, .1, .12), f = low(ctx, 700 + vel * 900, .9);
      for (const c of [-8, 8]) osc(ctx, 'sawtooth', hz(m), t, t + .45, c).connect(f);
      f.connect(g); route(ctx, out, g, -.15, .16);
    },
    horn(ctx, out, t, m, dur, vel) {
      const g = env(ctx, t, vel * .085, .07, dur * .9, .25), f = low(ctx, 500, .7);
      f.frequency.setValueAtTime(350, t); f.frequency.linearRampToValueAtTime(1250, t + .16); f.frequency.setTargetAtTime(800, t + .2, .3);
      for (const c of [-6, 5]) osc(ctx, 'sawtooth', hz(m), t, t + dur + .8, c).connect(f);
      osc(ctx, 'triangle', hz(m - 12), t, t + dur + .8).connect(f);
      f.connect(g); route(ctx, out, g, .1, .4);
    },
    taiko(ctx, out, t, vel, f0 = 92) {
      const o = osc(ctx, 'sine', f0, t, t + 1), g = ctx.createGain();
      o.frequency.setValueAtTime(f0 * 1.7, t); o.frequency.exponentialRampToValueAtTime(f0, t + .045); o.frequency.exponentialRampToValueAtTime(f0 * .62, t + .6);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .5, t + .003); g.gain.exponentialRampToValueAtTime(.0001, t + .75);
      o.connect(g); route(ctx, out, g, 0, .14);
      PLAY.hiss(ctx, out, t, vel * .5, 'lowpass', 900, .07);
    },
    hiss(ctx, out, t, vel, type, freq, dur, pan = 0) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuffer(ctx); f.type = type; f.frequency.value = freq; f.Q.value = type === 'bandpass' ? 3 : .7;
      g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f); f.connect(g); s.start(t, (t * 7.3) % 1.5); s.stop(t + dur + .02); route(ctx, out, g, pan, .12);
    },
  };

  // ---------------- 排一小节 ----------------
  // 把第 bar 小节的所有音排到从 t0 开始的时间上，返回这一小节多长（秒）。out 是 { dry, wet }
  function compose(ctx, out, name, bar, t0, rnd = Math.random) {
    const S = SCORE[name], q = 60 / S.bpm, i = bar % 8, round = Math.floor(bar / 8) % S.parts.length, on = S.parts[round].split(' ');
    const ch = S.chords[i], T = b => t0 + b * q + rnd() * .009, v = x => x * (.86 + rnd() * .22), has = k => on.includes(k);
    const tones = [...ch.p, ch.p[0] + 12].sort((a, b) => a - b);
    if (has('pad')) PLAY.pad(ctx, out, t0, ch.p, q * 4, 1, name === 'battle' ? 800 : 620);
    if (has('bass')) { PLAY.bass(ctx, out, T(0), ch.b, q * (name === 'prep' ? 2.4 : 3.6), v(.9)); if (name === 'prep') PLAY.bass(ctx, out, T(2.5), ch.b + (i % 2 ? 12 : 7), q * 1.2, v(.6)); }
    if (has('arp')) {
      const order = name === 'title' ? [0, 1, 2, 3, 2, 1] : [0, 2, 3, 2, 1, 2, 3, 1], step = name === 'title' ? 4 / 6 : .5;
      order.forEach((k, n) => { if (n && rnd() < .1) return; PLAY.pluck(ctx, out, T(n * step), tones[k] + (name === 'title' ? 12 : 0), q * .9, v(n ? .26 : .36), -.38); });
    }
    for (const part of ['koto', 'koto2']) if (has(part)) for (const n of S[part][i]) {
      let t = T(n.at); const vel = v(n.at % 1 ? .56 : .68);
      if (n.d >= 1 && rnd() < .16) {   // 倚音：音阶里高一级的音，快速带过
        let up = n.m + 1; while (!S.scale.includes(up % 12)) up++;
        const g = Math.max(t0, t - .07);   // 小节第一个音没法再提前，就把正音往后让一点
        PLAY.pluck(ctx, out, g, up, .05, vel * .5, .12); t = g + .07;
      }
      PLAY.pluck(ctx, out, t, n.m, n.d * q, vel, .12);
      if (name === 'battle') PLAY.pluck(ctx, out, t + .004, n.m - 12, n.d * q, vel * .6, -.1);
      else if (n.d >= 3 && rnd() < .6) for (let k = 0, at = 1.5; k < 5; k++, at += .42 - k * .05) PLAY.pluck(ctx, out, t + at * q, n.m, .1, vel * (.28 + k * .05), .12);   // 长音后面渐快的轮指
    }
    if (has('flute')) for (const n of S.flute[i]) PLAY.flute(ctx, out, T(n.at), n.m, n.d * q, v(.8));
    if (has('horn')) for (const n of S.horn[i]) PLAY.horn(ctx, out, T(n.at), n.m, n.d * q, v(.9));
    if (has('bell') && i % 2 === 0) PLAY.bell(ctx, out, T(i % 4 ? 2.5 : 1), 12 + tones[2 + (rnd() < .5 ? 1 : 0)], v(.8));
    if (has('tick')) for (let n = 0; n < 8; n++) { if (n % 2 || rnd() < .4) PLAY.hiss(ctx, out, T(n / 2), n % 4 === 2 ? .035 : .02, 'highpass', 6500, .05, .3); if (n === 0 || n === 5) PLAY.taiko(ctx, out, T(n / 2), n ? .16 : .24, 78); }
    if (has('chug')) [0, 0, 7, 0, 12, 0, 7, 0].forEach((k, n) => PLAY.chug(ctx, out, T(n / 2), (ch.b < 36 ? ch.b + 12 : ch.b) + k, v([1, .55, .7, .55, .95, .55, .75, .6][n])));
    if (has('taiko')) {
      const fill = i === 7, hits = fill ? [[0, 1], [1, .6], [1.5, .6], [2, .7], [2.5, .75], [3, .8], [3.25, .8], [3.5, .9], [3.75, 1]] : i % 2 ? [[0, 1], [1.5, .6], [2, .85], [3, .6], [3.5, .75]] : [[0, 1], [1.5, .65], [2.5, .7], [3, .55]];
      for (const [b, x] of hits) PLAY.taiko(ctx, out, T(b), v(x * .85), b % 1 ? 108 : 84);
      if (!fill) for (const b of [1, 3]) PLAY.hiss(ctx, out, T(b), v(.16), 'bandpass', 1900, .06, .25);   // 敲鼓边
    }
    return q * 4;
  }

  // ---------------- 播放 ----------------
  const api = { compose };
  let ac = null, master = null, room = null, volume = 50, want = null, held = 0, now = null;
  const bars = { title: 8, prep: 8, battle: 0 };   // 每段放到第几小节，下次接着放。前两段第一次从有旋律的那轮开始
  const audible = () => ac && volume > 0 && !SFX.muted;
  // 总音量。静音时直接关这里，混响的尾音也一起停
  const level = () => master && master.gain.setTargetAtTime(audible() ? volume / 100 * 1.4 : 0, ac.currentTime, .05);

  function start(name) {
    const S = SCORE[name], t = ac.currentTime + .06, dry = ac.createGain(), wet = ac.createGain();
    for (const g of [dry, wet]) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + S.fade * .6); }
    dry.connect(master); wet.connect(room);
    now = { name, dry, wet, next: t };
    level(); fill();
  }
  function stop(fade) {
    if (!now) return;
    const { dry, wet } = now, t = ac.currentTime; now = null;
    for (const g of [dry, wet]) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade); }
    setTimeout(() => { dry.disconnect(); wet.disconnect(); }, fade * 1000 + 300);
  }
  // 提前半秒多把下一小节排好
  function fill() {
    if (!now || ac.state !== 'running') return;
    if (now.next < ac.currentTime) now.next = ac.currentTime + .05;   // 卡顿过久就从现在接着来，不把落下的音一次全放出来
    while (now.next < ac.currentTime + .7) now.next += compose(ac, now, now.name, bars[now.name]++, now.next);
  }

  api.attach = ctx => {
    ac = ctx; master = ac.createGain(); master.gain.value = 0;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 6;
    room = reverb(ac); room.connect(master); master.connect(lim); lim.connect(ac.destination);
    setInterval(fill, 150);
    document.addEventListener('visibilitychange', () => { if (document.hidden) ac.suspend(); else ac.resume(); });   // 切到别的标签页就停下
  };
  api.scene = (name, dt = 0) => {
    if (name !== want) { want = name; held = 0; } else held += dt;
    if (!audible()) { if (now) { stop(.3); level(); } return; }
    // 等新场景稳定一下再换，免得直接跳过战斗时音乐抽搐
    if (now ? now.name !== want && held > .4 : true) { stop(SCORE[want].fade); start(want); }
  };
  api.setVolume = v => { volume = v; level(); };
  Object.defineProperty(api, 'playing', { get: () => now && now.name });
  return api;
})();
