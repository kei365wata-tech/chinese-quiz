// 画面の切り替え・ホーム・共通の設定パネル
'use strict';

const TABS = [
  { id: 'home', name: 'ホーム', icon: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>' },
  { id: 'notes', name: '要点', icon: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 9h8M8 13h8M8 17h5"/>' },
  { id: 'grammar', name: '文法', icon: '<path d="M4 6h16M4 12h10M4 18h7"/><path d="M17 15l2 2 3-4"/>' },
  { id: 'listening', name: 'リスニング', icon: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1"/><rect x="17" y="14" width="4" height="6" rx="1"/>' },
  { id: 'vocab', name: '単語', icon: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 10h8M8 14h5"/>' },
];

/* ---------- 共通の部品 ---------- */
function segmented(options, value, onChange) {
  const box = h('div', { class: 'seg', role: 'radiogroup' });
  const draw = (v) => {
    box.innerHTML = '';
    for (const [val, label] of options) {
      box.appendChild(
        h(
          'button',
          {
            class: 'seg-btn' + (val === v ? ' on' : ''),
            type: 'button',
            role: 'radio',
            'aria-checked': val === v ? 'true' : 'false',
            onclick: () => {
              onChange(val);
              draw(val);
            },
          },
          label,
        ),
      );
    }
  };
  draw(value);
  return box;
}
function toggleRow(label, value, onChange, hint) {
  // 行全体が1つのスイッチボタン（タップ領域を広く取る）。右端のつまみは飾り。
  const knob = h('span', { class: 'switch' + (value ? ' on' : ''), 'aria-hidden': 'true' });
  const row = h(
    'button',
    {
      class: 'toggle-row',
      type: 'button',
      role: 'switch',
      'aria-checked': value ? 'true' : 'false',
      onclick: () => {
        value = !value;
        knob.classList.toggle('on', value);
        row.setAttribute('aria-checked', value ? 'true' : 'false');
        onChange(value);
      },
    },
    h('span', { class: 'toggle-text' }, h('span', null, label), hint ? h('span', { class: 'muted small' }, hint) : null),
    knob,
  );
  return row;
}

// 出題範囲の設定（ホームと各モードの開始画面で共通）
function rangePanel(opts = {}) {
  const card = h('section', { class: 'card range' }, h('h3', null, '出題範囲'));
  const chips = h('div', { class: 'lesson-chips' });
  const drawChips = () => {
    chips.innerHTML = '';
    for (const l of ALL_LESSONS) {
      const on = settings.lessons.includes(l);
      chips.appendChild(
        h(
          'button',
          {
            class: 'chip lesson' + (on ? ' on' : ''),
            type: 'button',
            'aria-pressed': on ? 'true' : 'false',
            'aria-label': `第${l}課`,
            onclick: () => {
              settings.lessons = on ? settings.lessons.filter((x) => x !== l) : [...settings.lessons, l].sort((a, b) => a - b);
              saveSettings();
              drawChips();
            },
          },
          String(l),
        ),
      );
    }
  };
  const preset = (label, list) =>
    h(
      'button',
      {
        class: 'btn-small',
        type: 'button',
        onclick: () => {
          settings.lessons = list.slice();
          saveSettings();
          drawChips();
        },
      },
      label,
    );
  drawChips();
  card.append(
    h('div', { class: 'preset-row' }, preset('全部', ALL_LESSONS), preset('前期 1〜7', [1, 2, 3, 4, 5, 6, 7]), preset('後期 8〜16', [8, 9, 10, 11, 12, 13, 14, 15, 16])),
    h('div', { class: 'muted small' }, '課（複数選べます）'),
    chips,
  );
  if (opts.testListKey) {
    const key = opts.testListKey;
    card.appendChild(
      toggleRow('単語テスト一覧表のみ', settings[key].testListOnly, (v) => {
        settings[key].testListOnly = v;
        saveSettings();
      }, '第8〜16課の105語（リスニングの約6割）'),
    );
  }
  if (opts.weak !== false) {
    card.appendChild(
      toggleRow('苦手だけ', settings.weakOnly, (v) => {
        settings.weakOnly = v;
        saveSettings();
      }, '間違いノートにあるものだけ出題'),
    );
  }
  if (opts.count !== false) {
    card.append(
      h('div', { class: 'muted small' }, '出題数'),
      segmented(
        [
          [10, '10'],
          [20, '20'],
          [50, '50'],
          [0, '全部'],
        ],
        settings.count,
        (v) => {
          settings.count = v;
          saveSettings();
        },
      ),
    );
  }
  return card;
}

/* ---------- ホーム ---------- */
function renderHomeTab(root) {
  const stats = Records.stats();
  const today = stats[todayStr()] || { answered: 0, correct: 0 };
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = todayStr(d);
    days.push({ k, label: `${d.getMonth() + 1}/${d.getDate()}`, ...(stats[k] || { answered: 0, correct: 0 }) });
  }
  const sum7 = days.reduce((a, d) => ({ answered: a.answered + d.answered, correct: a.correct + d.correct }), { answered: 0, correct: 0 });
  const maxA = Math.max(1, ...days.map((d) => d.answered));

  root.appendChild(h('h1', { class: 'app-title' }, h('span', { class: 'zh', lang: 'zh-CN' }, '中文'), ' 期末対策'));
  root.appendChild(
    h(
      'section',
      { class: 'card stats' },
      h(
        'div',
        { class: 'stat-row' },
        h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, String(today.answered)), h('div', { class: 'muted small' }, '今日の回答数')),
        h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, today.answered ? `${pct(today.correct, today.answered)}%` : '—'), h('div', { class: 'muted small' }, '今日の正答率')),
        h('div', { class: 'stat' }, h('div', { class: 'stat-num' }, sum7.answered ? `${pct(sum7.correct, sum7.answered)}%` : '—'), h('div', { class: 'muted small' }, '直近7日')),
      ),
      h(
        'div',
        { class: 'week', 'aria-label': '直近7日の回答数と正答率' },
        days.map((d) =>
          h(
            'div',
            { class: 'week-col', title: `${d.label} ${d.answered}問 ${pct(d.correct, d.answered)}%` },
            h('div', { class: 'week-bar' }, h('div', { class: 'week-fill', style: { height: `${(d.answered / maxA) * 100}%` } }, h('div', { class: 'week-ok', style: { height: `${pct(d.correct, d.answered)}%` } }))),
            h('div', { class: 'week-label' }, d.label),
          ),
        ),
      ),
    ),
  );

  const mWord = Records.count('word');
  const mGram = Records.count('grammarQ');
  const mListen = Records.count('listening');
  const total = mWord + mGram + mListen;
  root.appendChild(
    h(
      'section',
      { class: 'card' },
      h('h3', null, `間違いノート（${total}件）`),
      h('p', { class: 'muted small' }, `単語 ${mWord}・文法 ${mGram}・リスニング ${mListen}。連続2回正解するとノートから外れます。`),
      h(
        'button',
        {
          class: 'btn-primary',
          type: 'button',
          disabled: !total,
          onclick: () => startQuiz('review', { count: settings.count }),
        },
        '苦手をまとめて復習',
      ),
    ),
  );

  root.appendChild(
    h(
      'section',
      { class: 'card' },
      h('h3', null, 'すぐ始める'),
      h(
        'div',
        { class: 'quick' },
        h('button', { class: 'quick-btn', type: 'button', onclick: () => startQuiz('vocab', vocabConfig()) }, h('strong', null, '単語'), h('span', { class: 'muted small' }, 'ランダム出題')),
        h('button', { class: 'quick-btn', type: 'button', onclick: () => startQuiz('listening', listeningConfig()) }, h('strong', null, 'リスニング'), h('span', { class: 'muted small' }, SUB_NAME[settings.listening.sub])),
        h('button', { class: 'quick-btn', type: 'button', onclick: () => startQuiz('grammar', grammarConfig()) }, h('strong', null, '文法'), h('span', { class: 'muted small' }, '確認問題')),
        h('button', { class: 'quick-btn', type: 'button', onclick: () => App.go('notes') }, h('strong', null, '要点'), h('span', { class: 'muted small' }, '読んで確認')),
      ),
    ),
  );

  root.appendChild(rangePanel({ testListKey: null }));

  root.appendChild(
    h(
      'section',
      { class: 'card' },
      h('h3', null, '読み上げ'),
      toggleRow('ゆっくり読む', settings.slow, (v) => {
        settings.slow = v;
        saveSettings();
      }, 'ふつう 0.9／ゆっくり 0.6'),
      h('div', { class: 'row-btns' }, h('button', { class: 'btn-secondary', type: 'button', onclick: () => TTS.speak('你好，我们一起学习中文吧。') }, '▶ 音声テスト')),
      TTS.missingVoice() ? voiceHelp() : h('p', { class: 'muted small' }, TTS.voice ? `使用中の声：${TTS.voice.name}` : '音声が鳴らないときは、端末の中国語（普通話）の声をダウンロードしてください。'),
    ),
  );

  let armed = false;
  const resetBtn = h(
    'button',
    {
      class: 'btn-danger',
      type: 'button',
      onclick: () => {
        if (!armed) {
          armed = true;
          resetBtn.textContent = 'もう一度タップでリセット';
          setTimeout(() => {
            armed = false;
            resetBtn.textContent = '記録をリセット';
          }, 3000);
          return;
        }
        Records.reset();
        toast('記録をリセットしました');
        App.refresh();
      },
    },
    '記録をリセット',
  );
  root.appendChild(
    h(
      'section',
      { class: 'card' },
      h('h3', null, 'その他'),
      h('p', { class: 'muted small' }, 'Safari の共有ボタン →「ホーム画面に追加」でアプリのように使えます。記録はこの端末のブラウザに保存されます。'),
      resetBtn,
    ),
  );
}

/* ---------- アプリ本体 ---------- */
const App = {
  go(tab) {
    if (!TABS.find((t) => t.id === tab)) tab = 'home';
    settings.tab = tab;
    saveSettings();
    TTS.stop();
    this.refresh();
    window.scrollTo(0, 0);
  },
  refresh() {
    const tab = settings.tab;
    document.querySelectorAll('.tabbar button').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    const root = $('#view');
    root.innerHTML = '';
    root.dataset.tab = tab;
    const r = { home: renderHomeTab, notes: renderNotesTab, grammar: renderGrammarTab, listening: renderListeningTab, vocab: renderVocabTab }[tab];
    r(root);
  },
  init() {
    loadSettings();
    initData();
    TTS.init();
    const bar = $('#tabbar');
    for (const t of TABS) {
      bar.appendChild(
        h(
          'button',
          { type: 'button', 'data-tab': t.id, onclick: () => this.go(t.id) },
          h('span', { class: 'tab-icon', html: `<svg viewBox="0 0 24 24" aria-hidden="true">${t.icon}</svg>` }),
          h('span', { class: 'tab-name' }, t.name),
        ),
      );
    }
    this.refresh();
    // 声のリストが後から届いたら（iOS）、案内の表示を更新
    TTS.listeners.push(() => {
      if (!document.body.classList.contains('in-quiz')) this.refreshVoiceNotice();
    });
    Quiz.resume();
  },
  refreshVoiceNotice() {
    if (['home', 'listening'].includes(settings.tab)) this.refresh();
  },
};

// 自動テスト用に中身を見られるようにしておく
window.__zhq = { DATA, Pinyin, Generators, Records, Quiz, TTS, App, get settings() { return settings; } };

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => App.init());
else App.init();
