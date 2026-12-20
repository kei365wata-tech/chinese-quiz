// 共通：ユーティリティ・データ・保存・音声
'use strict';

/* ---------- ユーティリティ ---------- */
const $ = (sel, root = document) => root.querySelector(sel);

// h('div', {class:'x', onclick: fn}, child1, 'text', ...)
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  appendAll(el, children);
  return el;
}
function appendAll(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === undefined || c === null || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
// 簡体字の要素（lang="zh-CN" と中国語フォント）
function zh(text, cls = '') {
  return h('span', { class: ('zh ' + cls).trim(), lang: 'zh-CN' }, text);
}
function py(text, cls = '') {
  return h('span', { class: ('py ' + cls).trim(), lang: 'zh-Latn-pinyin' }, text);
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function sample(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
function uniqBy(arr, f) {
  const seen = new Set();
  return arr.filter((x) => {
    const k = f(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
function todayStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function pct(c, n) {
  return n ? Math.round((c / n) * 100) : 0;
}

/* ---------- データ ---------- */
function readJSON(id) {
  const el = document.getElementById(id);
  try {
    return el ? JSON.parse(el.textContent) : null;
  } catch (e) {
    console.error('JSON の読み込みに失敗', id, e);
    return null;
  }
}

const DATA = {};
function initData() {
  const vocab = readJSON('data-vocab') || { words: [], testList: [] };
  const grammar = readJSON('data-grammar') || { grammar: [], generalNotes: [] };
  const skits = readJSON('data-skits') || { skits: {}, challengeTranslations: {}, challengeAudio: {} };
  const gq = readJSON('data-grammar-questions') || { questions: [] };
  const sq = readJSON('data-skit-questions') || { questions: [] };

  const norm = (w, src) => ({
    id: w.id,
    lesson: w.lesson,
    hanzi: w.hanzi,
    seg: w.seg,
    py: Pinyin.display(w.seg),
    ja: w.ja,
    tts: w.tts || null,
    src,
    vocabIds: w.vocabIds || null,
  });
  DATA.words = vocab.words.map((w) => norm(w, 'word'));
  DATA.testList = vocab.testList.map((w) => norm(w, 'test'));
  DATA.wordById = new Map([...DATA.words, ...DATA.testList].map((w) => [w.id, w]));
  DATA.allWordLike = [...DATA.words, ...DATA.testList];

  DATA.grammar = grammar.grammar;
  DATA.grammarById = new Map(DATA.grammar.map((g) => [g.id, g]));
  DATA.generalNotes = grammar.generalNotes || [];
  DATA.skits = skits.skits || {};
  DATA.challengeTranslations = skits.challengeTranslations || {};
  DATA.challengeAudio = skits.challengeAudio || {};
  DATA.gq = gq.questions || [];
  DATA.gqById = new Map(DATA.gq.map((q) => [q.id, q]));
  DATA.sq = sq.questions || [];

  // 同じ簡体字で読みが違う語（多音字）：音声で出すと読み分けられないので音声問題から外す
  const readings = new Map();
  for (const w of DATA.allWordLike) {
    const k = w.hanzi;
    if (!readings.has(k)) readings.set(k, new Set());
    readings.get(k).add(Pinyin.key(w.py));
  }
  DATA.polyphone = new Set([...readings].filter(([, s]) => s.size > 1).map(([k]) => k));

  DATA.sentences = buildSentences();
}

// リスニング L4・L7 用の文の素材
function buildSentences() {
  const out = [];
  const add = (id, lesson, zhS, pyS, jaS, src) => {
    if (!zhS || !jaS) return;
    out.push({ id, lesson, zh: zhS, py: pyS || '', ja: jaS, src });
  };
  for (const g of DATA.grammar) {
    (g.examples || []).forEach((e, i) => add(`ex:${g.id}:${i}`, g.lesson, e.zh, e.py, e.ja, 'example'));
  }
  for (const [lesson, list] of Object.entries(DATA.challengeTranslations)) {
    list.forEach((c, i) => add(`ct:${lesson}:${i}`, +lesson, c.zh, c.py, c.ja, 'challenge'));
  }
  for (const [lesson, parts] of Object.entries(DATA.challengeAudio)) {
    if (!parts || typeof parts !== 'object') continue;
    for (const part of ['part1', 'part2']) {
      (parts[part] || []).forEach((c, i) => add(`ca:${lesson}:${part}:${i}`, +lesson, c.zh, c.py, c.ja, 'challengeAudio'));
    }
  }
  for (const q of DATA.gq) {
    if (q.type === 'translate') continue; // 模範解答は challenge として入っている
    add(`gq:${q.id}`, q.lesson, q.zh, q.py, q.ja, 'gq');
  }
  // 同じ文は1つにまとめる
  return uniqBy(out, (s) => s.zh.replace(/[()（）\s]/g, ''));
}

/* ---------- 保存（localStorage） ---------- */
const Store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('zhq.' + key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('zhq.' + key, JSON.stringify(value));
    } catch (e) {
      /* 保存できなくても動かす */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem('zhq.' + key);
    } catch (e) {
      /* noop */
    }
  },
};

const ALL_LESSONS = Array.from({ length: 16 }, (_, i) => i + 1);
const DEFAULT_SETTINGS = {
  lessons: ALL_LESSONS.slice(),
  count: 10,
  weakOnly: false,
  slow: false,
  tab: 'home',
  vocab: { testListOnly: false, dirs: ['hanzi>ja', 'py>ja', 'ja>hanzi'], answerMode: 'choice', style: 'single', bothFrom: ['hanzi', 'py', 'ja'] },
  listening: { testListOnly: true, sub: 'L1', l6Mode: 'mix', l7Mode: 'auto' },
  grammar: { types: ['choice', 'order', 'transform', 'judge', 'translate'] },
  notes: { showPy: true, showJa: true },
};
let settings;
function loadSettings() {
  const s = Store.get('settings', {});
  settings = {
    ...DEFAULT_SETTINGS,
    ...s,
    vocab: { ...DEFAULT_SETTINGS.vocab, ...(s.vocab || {}) },
    listening: { ...DEFAULT_SETTINGS.listening, ...(s.listening || {}) },
    grammar: { ...DEFAULT_SETTINGS.grammar, ...(s.grammar || {}) },
    notes: { ...DEFAULT_SETTINGS.notes, ...(s.notes || {}) },
  };
  if (!Array.isArray(settings.lessons)) settings.lessons = ALL_LESSONS.slice();
}
function saveSettings() {
  Store.set('settings', settings);
}

/* ---------- 間違いノートと記録 ---------- */
const Records = {
  mistakes() {
    const m = Store.get('mistakes', {});
    return m && typeof m === 'object' ? m : {};
  },
  key(kind, id) {
    return kind + ':' + id;
  },
  has(kind, id) {
    return !!this.mistakes()[this.key(kind, id)];
  },
  idsOf(kind) {
    return new Set(Object.values(this.mistakes()).filter((m) => m.kind === kind).map((m) => m.id));
  },
  count(kind) {
    return Object.values(this.mistakes()).filter((m) => !kind || m.kind === kind).length;
  },
  // 回答を記録：間違えたらノートへ、連続2回正解でノートから外す
  answer(kind, id, correct) {
    const m = this.mistakes();
    const k = this.key(kind, id);
    if (!correct) {
      const cur = m[k] || { kind, id, wrongCount: 0, lastWrong: null, streak: 0 };
      cur.wrongCount++;
      cur.lastWrong = todayStr();
      cur.streak = 0;
      m[k] = cur;
    } else if (m[k]) {
      m[k].streak = (m[k].streak || 0) + 1;
      if (m[k].streak >= 2) delete m[k];
    }
    Store.set('mistakes', m);
    const stats = Store.get('stats', {});
    const d = todayStr();
    stats[d] = stats[d] || { answered: 0, correct: 0 };
    stats[d].answered++;
    if (correct) stats[d].correct++;
    Store.set('stats', stats);
  },
  stats() {
    return Store.get('stats', {}) || {};
  },
  reset() {
    Store.remove('mistakes');
    Store.remove('stats');
    Store.remove('session');
  },
};

/* ---------- 音声（Web Speech API） ---------- */
// utterance は途中で止まらないようにグローバルに保持する
let currentUtterance = null;
const TTS = {
  supported: typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined',
  voice: null,
  voicesLoaded: false,
  seqToken: 0,
  listeners: [],
  init() {
    if (!this.supported) return;
    const load = () => {
      const voices = speechSynthesis.getVoices() || [];
      if (voices.length) this.voicesLoaded = true;
      this.voice = this.pick(voices);
      this.listeners.forEach((f) => f());
    };
    load();
    try {
      speechSynthesis.addEventListener('voiceschanged', load);
    } catch (e) {
      speechSynthesis.onvoiceschanged = load;
    }
  },
  pick(voices) {
    const lang = (v) => (v.lang || '').replace('_', '-').toLowerCase();
    const notHk = (v) => !/hk|yue|tw|hant/.test(lang(v)) && !/cantonese|香港|台灣|台湾/i.test(v.name || '');
    return (
      voices.find((v) => lang(v) === 'zh-cn') ||
      voices.find((v) => lang(v).startsWith('cmn')) ||
      voices.find((v) => lang(v).startsWith('zh') && notHk(v)) ||
      null
    );
  },
  // 中国語の声がないことが確かなとき true
  missingVoice() {
    if (!this.supported) return true;
    return this.voicesLoaded && !this.voice;
  },
  rate() {
    return settings && settings.slow ? 0.6 : 0.9;
  },
  // 再生中・待機中のときだけ cancel（毎回 cancel すると iOS で鳴らないことがある）
  stop() {
    this.seqToken++;
    if (!this.supported) return;
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  },
  speak(text, opts = {}) {
    if (!opts.keepSeq) this.seqToken++;
    if (!this.supported || !text) {
      if (opts.onend) setTimeout(opts.onend, 0);
      return;
    }
    if (!opts.keepSeq && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    if (this.voice) u.voice = this.voice;
    u.rate = opts.rate || this.rate();
    u.pitch = opts.pitch || 1;
    u.onend = () => opts.onend && opts.onend();
    u.onerror = () => opts.onend && opts.onend();
    currentUtterance = u;
    speechSynthesis.speak(u);
  },
  // 続けて再生（スキット）。onEach(i) で今の行を知らせる
  speakSeq(items, onEach, onDone) {
    this.stop();
    const token = ++this.seqToken;
    let i = 0;
    const next = () => {
      if (token !== this.seqToken) return;
      if (i >= items.length) {
        onEach && onEach(-1);
        onDone && onDone();
        return;
      }
      const it = items[i];
      onEach && onEach(i);
      i++;
      this.speak(it.text, { pitch: it.pitch, keepSeq: true, onend: () => setTimeout(next, 250) });
    };
    next();
  },
};

// 読み上げる文字列
function ttsText(s) {
  return String(s || '')
    .replace(/[()（）《》“”"]/g, '')
    .replace(/~/g, '')
    .replace(/／/g, '，')
    .replace(/—/g, '，')
    .replace(/…+/g, '。')
    .trim();
}
function wordTts(w) {
  return w.tts || ttsText(w.hanzi);
}
const SPEAKER_PITCH = { 王: 1.15, 伊藤: 0.95, 刘: 0.8 };
function speakerPitch(name) {
  return SPEAKER_PITCH[name] || 1;
}

// 声がないときの案内
function voiceHelp() {
  return h(
    'div',
    { class: 'notice warn' },
    h('strong', null, '中国語の読み上げ音声が見つかりません。'),
    h('p', null, 'iPhone：「設定 → アクセシビリティ → 読み上げコンテンツ → 声 → 中国語（普通話）」で声をダウンロードしてください。'),
    h('p', null, 'Android：「設定 → Google 音声サービス（音声出力）→ 中国語の音声データをインストール」。'),
    h('p', { class: 'muted' }, '音声がなくても、リスニング以外は普通に使えます。'),
  );
}

// ▶ ボタン
function playBtn(text, opts = {}) {
  return h(
    'button',
    {
      class: 'play-sm' + (opts.cls ? ' ' + opts.cls : ''),
      'aria-label': '読み上げ',
      type: 'button',
      onclick: (e) => {
        e.stopPropagation();
        TTS.speak(text, { pitch: opts.pitch });
      },
    },
    '▶',
  );
}
