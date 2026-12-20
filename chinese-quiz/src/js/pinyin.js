// ピンイン処理（声調の取り出し・付け替え・声調違いダミーの生成）
// ブラウザでは Pinyin というグローバル、Node（validate.mjs）では module.exports として使う。
const Pinyin = (() => {
  const MARK = { 1: '\u0304', 2: '\u0301', 3: '\u030C', 4: '\u0300' };
  const MARK_TO_TONE = { '\u0304': 1, '\u0301': 2, '\u030C': 3, '\u0300': 4 };
  const SEP_RE = /([|\s~()'’]+)/;

  // 音節 → { base: 声調符号なし（ü は残す）, tone: 0〜4 }
  function parseSyllable(syl) {
    let tone = 0;
    let base = '';
    for (const ch of syl.normalize('NFD')) {
      if (MARK_TO_TONE[ch]) tone = MARK_TO_TONE[ch];
      else base += ch;
    }
    return { base: base.normalize('NFC'), tone };
  }

  // 声調符号の位置：a か e があればそこ、ou なら o、それ以外は最後の母音（母音がなければ n/m）
  function markIndex(base) {
    const s = base.toLowerCase();
    let i = s.indexOf('a');
    if (i >= 0) return i;
    i = s.indexOf('e');
    if (i >= 0) return i;
    i = s.indexOf('ou');
    if (i >= 0) return i;
    for (let k = s.length - 1; k >= 0; k--) if ('iouüv'.includes(s[k])) return k;
    for (let k = 0; k < s.length; k++) if ('nm'.includes(s[k])) return k;
    return -1;
  }

  function applyTone(base, tone) {
    if (!tone) return base;
    const i = markIndex(base);
    if (i < 0) return base;
    return (base.slice(0, i + 1) + MARK[tone] + base.slice(i + 1)).normalize('NFC');
  }

  // ピンインの音節か（"OK" のような大文字だけの語は除く）
  function isSyllable(part) {
    if (!part) return false;
    const nfd = part.normalize('NFD');
    return /[a-zü]/.test(nfd) && /^[A-Za-zü\u0300-\u036f]+$/.test(nfd);
  }

  // seg（| などで区切ったピンイン）を [{text, syl}] に分ける
  function tokenize(seg) {
    return String(seg).split(SEP_RE).filter((p) => p !== '').map((p) => ({ text: p, syl: isSyllable(p) }));
  }

  // 表示用：| を消すだけ
  function display(seg) {
    return String(seg).replace(/\|/g, '');
  }

  function stripTones(s) {
    return String(s).normalize('NFD').replace(/u\u0308/g, 'v').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  // 比較用（声調なし・区切りなし）
  function toneless(s) {
    return stripTones(s).replace(/[^a-zv]/g, '');
  }

  // 比較用（声調あり・区切りなし・小文字）
  function key(s) {
    return String(s).normalize('NFC').toLowerCase().replace(/[|\s~()'’\-]/g, '');
  }

  function render(tokens, tones) {
    let k = 0;
    return tokens
      .map((t) => {
        if (!t.syl) return t.text === '|' ? '' : t.text.replace(/\|/g, '');
        const { base } = parseSyllable(t.text);
        const out = applyTone(base, tones[k]);
        k++;
        return out;
      })
      .join('');
  }

  // 第3声が続くと前が第2声に聞こえる（変調）。聞いて区別できないダミーを除くのに使う
  function surface(tones) {
    const t = tones.slice();
    for (let i = 0; i < t.length - 1; i++) if (t[i] === 3 && t[i + 1] === 3) t[i] = 2;
    return t.join('');
  }
  function tonesOf(seg) {
    return tokenize(seg).filter((t) => t.syl).map((t) => parseSyllable(t.text).tone);
  }

  // 声調違いの候補をすべて作る（1音節違い・2音節違い）
  // opts.audible: 変調後の音が正解と同じになるものを除く（リスニング用）
  function allToneVariants(seg, opts = {}) {
    const tokens = tokenize(seg);
    const sylls = tokens.filter((t) => t.syl).map((t) => parseSyllable(t.text));
    const orig = sylls.map((s) => s.tone);
    const origSurface = surface(orig);
    const correct = display(seg);
    const one = new Set();
    const two = new Set();
    const alt = (cur) => [1, 2, 3, 4].filter((t) => t !== cur);
    const ok = (tones) => !opts.audible || surface(tones) !== origSurface;
    for (let i = 0; i < sylls.length; i++) {
      if (markIndex(sylls[i].base) < 0) continue;
      for (const t of alt(orig[i])) {
        const tones = orig.slice();
        tones[i] = t;
        if (ok(tones)) one.add(render(tokens, tones));
      }
    }
    for (let i = 0; i < sylls.length; i++) {
      for (let j = i + 1; j < sylls.length; j++) {
        if (markIndex(sylls[i].base) < 0 || markIndex(sylls[j].base) < 0) continue;
        for (const ti of alt(orig[i])) {
          for (const tj of alt(orig[j])) {
            const tones = orig.slice();
            tones[i] = ti;
            tones[j] = tj;
            if (ok(tones)) two.add(render(tokens, tones));
          }
        }
      }
    }
    const strip = (set) => [...set].filter((v) => key(v) !== key(correct));
    return { one: strip(one), two: strip(two).filter((v) => !one.has(v)) };
  }

  // 声調違いのダミーを n 個（1音節違いを中心に、2音節違いも混ぜる）
  function toneVariants(seg, n, rnd = Math.random, opts = {}) {
    const { one, two } = allToneVariants(seg, opts);
    const shuffle = (a) => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    shuffle(one);
    shuffle(two);
    const out = [];
    const nTwo = two.length ? Math.min(two.length, Math.floor(rnd() * Math.min(n, 2))) : 0;
    out.push(...two.slice(0, nTwo));
    for (const v of one) if (out.length < n && !out.includes(v)) out.push(v);
    for (const v of two) if (out.length < n && !out.includes(v)) out.push(v);
    return shuffle(out).slice(0, n);
  }

  // 空白区切りのピンイン1語（例 "kāfēi?"）の声調違い：声調符号のついた母音だけを付け替える
  function wordToneVariants(word, n, rnd = Math.random) {
    const nfd = word.normalize('NFD');
    const marks = [];
    for (let i = 0; i < nfd.length; i++) if (MARK_TO_TONE[nfd[i]]) marks.push(i);
    const out = new Set();
    let guard = 0;
    while (out.size < n && guard++ < 200 && marks.length) {
      const chars = nfd.split('');
      const howMany = marks.length > 1 && rnd() < 0.4 ? 2 : 1;
      const picks = marks.slice().sort(() => rnd() - 0.5).slice(0, howMany);
      for (const p of picks) {
        const cur = MARK_TO_TONE[chars[p]];
        const opts = [1, 2, 3, 4].filter((t) => t !== cur);
        chars[p] = MARK[opts[Math.floor(rnd() * opts.length)]];
      }
      const v = chars.join('').normalize('NFC');
      if (v !== word.normalize('NFC')) out.add(v);
    }
    return [...out];
  }

  return { surface, tonesOf, parseSyllable, applyTone, markIndex, tokenize, display, stripTones, toneless, key, allToneVariants, toneVariants, wordToneVariants };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Pinyin;
