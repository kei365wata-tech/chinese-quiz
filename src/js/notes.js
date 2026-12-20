// 要点（文法ポイント・例文・先生の強調点・スキット）
'use strict';

const SOURCE_NAME = { photo: '教科書', skit: '会話', lecture: '授業の補足', vocab: '単語表' };
let notesState = { query: '', open: new Set() };

function normQuery(s) {
  return String(s || '').trim().toLowerCase();
}
// 簡体字・日本語・ピンイン（声調符号なしでもヒット）で検索
function textMatches(text, q, qToneless) {
  if (!text) return false;
  const t = String(text);
  if (t.toLowerCase().includes(q)) return true;
  if (qToneless && Pinyin.toneless(t).includes(qToneless)) return true;
  return false;
}
function exampleMatches(e, q, qt) {
  return textMatches(e.zh, q, null) || textMatches(e.ja, q, null) || textMatches(e.py, q, qt);
}
function grammarMatches(g, q, qt) {
  const fields = [g.title, ...(g.patterns || []), ...(g.points || []), ...(g.teacher || []), g.no ? `${g.no}番` : ''];
  return fields.some((f) => textMatches(f, q, null) || (qt && Pinyin.toneless(f).includes(qt)));
}

function exampleRow(e, opts = {}) {
  const audio = opts.audio || ttsText(e.zh);
  const row = h(
    'div',
    {
      class: 'ex',
      onclick: (ev) => {
        if (ev.target.closest('button')) return;
        row.classList.toggle('reveal');
      },
    },
    h('div', { class: 'ex-zh' }, opts.speaker ? h('span', { class: 'speaker' }, opts.speaker) : null, zh(e.zh), playBtn(audio, { pitch: opts.pitch })),
    e.py ? h('div', { class: 'ex-py' }, py(e.py)) : null,
    h('div', { class: 'ex-ja' }, e.ja),
  );
  return row;
}

function grammarCard(g, q, qt) {
  const titleHit = !q || grammarMatches(g, q, qt);
  const examples = (g.examples || []).filter((e) => titleHit || exampleMatches(e, q, qt));
  const nQ = DATA.gq.filter((x) => x.grammarId === g.id).length;
  return h(
    'article',
    { class: 'gcard', id: 'g-' + g.id },
    h('div', { class: 'gcard-head' }, h('span', { class: 'gno' }, g.no ? g.no : '補'), h('h4', null, g.title), h('span', { class: 'tag' }, SOURCE_NAME[g.source] || g.source)),
    g.patterns && g.patterns.length ? h('ul', { class: 'patterns' }, g.patterns.map((p) => h('li', null, zh(p)))) : null,
    g.points && g.points.length ? h('ul', { class: 'points' }, g.points.map((p) => h('li', null, p))) : null,
    g.teacher && g.teacher.length ? h('div', { class: 'teacher' }, h('div', { class: 'teacher-head' }, '★先生が強調'), h('ul', null, g.teacher.map((t) => h('li', null, t)))) : null,
    examples.length ? h('div', { class: 'examples' }, examples.map((e) => exampleRow(e))) : null,
    nQ
      ? h(
          'button',
          {
            class: 'btn-secondary btn-solve',
            type: 'button',
            onclick: () => startQuiz('grammar', { grammarIds: [g.id], count: 0 }),
          },
          `この文法の問題を解く（${nQ}問）`,
        )
      : null,
  );
}

function skitSection(lesson) {
  const lines = DATA.skits[String(lesson)];
  if (!lines) return null;
  const items = lines.map((l) => ({ ...l, audio: l.tts || ttsText(l.zh), pitch: speakerPitch(l.speaker) }));
  const rows = items.map((l) => exampleRow(l, { speaker: l.speaker, audio: l.audio, pitch: l.pitch }));
  const playAll = h(
    'button',
    {
      class: 'btn-secondary',
      type: 'button',
      onclick: () => {
        TTS.speakSeq(
          items.map((l) => ({ text: l.audio, pitch: l.pitch })),
          (i) => rows.forEach((r, k) => r.classList.toggle('playing', k === i)),
        );
      },
    },
    '▶ 全部続けて再生',
  );
  const stop = h('button', { class: 'btn-ghost', type: 'button', onclick: () => TTS.stop() }, '■ 停止');
  return h('section', { class: 'skit' }, h('h4', null, `スキット（第${lesson}課の会話）`), h('div', { class: 'row-btns' }, playAll, stop), h('div', { class: 'examples' }, rows));
}

function renderNotesTab(root) {
  const N = settings.notes;
  root.appendChild(h('h2', null, '要点'));
  const notes = h('section', { class: 'card general' }, h('h3', null, 'テストの配点・注意'), h('ul', null, DATA.generalNotes.map((n) => h('li', null, n))));
  root.appendChild(notes);

  const listBox = h('div', { class: 'notes-list' + (N.showPy ? '' : ' hide-py') + (N.showJa ? '' : ' hide-ja') });
  const search = h('input', {
    type: 'search',
    class: 'search',
    placeholder: '検索（簡体字・日本語・ピンイン）',
    value: notesState.query,
    'aria-label': '検索',
    oninput: (e) => {
      notesState.query = e.target.value;
      clearTimeout(renderNotesTab._t);
      renderNotesTab._t = setTimeout(drawList, 200);
    },
  });
  const tg = (label, key) =>
    h(
      'button',
      {
        class: 'chip' + (N[key] ? ' on' : ''),
        type: 'button',
        'aria-pressed': N[key] ? 'true' : 'false',
        onclick: (e) => {
          N[key] = !N[key];
          saveSettings();
          e.currentTarget.classList.toggle('on', N[key]);
          e.currentTarget.setAttribute('aria-pressed', N[key] ? 'true' : 'false');
          listBox.classList.toggle('hide-py', !N.showPy);
          listBox.classList.toggle('hide-ja', !N.showJa);
          listBox.querySelectorAll('.ex.reveal').forEach((x) => x.classList.remove('reveal'));
        },
      },
      label,
    );
  root.appendChild(
    h('div', { class: 'notes-tools' }, search, h('div', { class: 'chips' }, tg('ピンイン表示', 'showPy'), tg('訳表示', 'showJa')), h('p', { class: 'muted small' }, '訳表示OFFのときは、例文をタップするとその訳だけ表示されます（自己テスト用）。')),
  );
  root.appendChild(listBox);

  function drawList() {
    listBox.innerHTML = '';
    const q = normQuery(notesState.query);
    const qt = /[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]/i.test(q) ? Pinyin.toneless(q) : null;
    let hits = 0;
    for (const lesson of ALL_LESSONS) {
      const items = DATA.grammar.filter((g) => g.lesson === lesson);
      const skit = DATA.skits[String(lesson)] || [];
      const matchedItems = q ? items.filter((g) => grammarMatches(g, q, qt) || (g.examples || []).some((e) => exampleMatches(e, q, qt))) : items;
      const skitHit = q && skit.some((l) => exampleMatches(l, q, qt));
      if (q && !matchedItems.length && !skitHit) continue;
      hits += matchedItems.length;
      const det = h('details', { class: 'lesson', open: q || notesState.open.has(lesson) ? true : null });
      const nums = items.filter((g) => g.no).map((g) => g.no);
      const range = nums.length ? `文法 ${Math.min(...nums)}〜${Math.max(...nums)}` : '';
      det.appendChild(h('summary', null, h('span', { class: 'lesson-name' }, `第${lesson}課`), h('span', { class: 'muted small' }, `${range}${skit.length ? '・スキット' : ''}`)));
      const content = h('div', { class: 'lesson-body' });
      det.appendChild(content);
      const fill = () => {
        if (content.childNodes.length) return;
        matchedItems.forEach((g) => content.appendChild(grammarCard(g, q, qt)));
        if (!q || skitHit) {
          const s = skitSection(lesson);
          if (s) content.appendChild(s);
        }
      };
      det.addEventListener('toggle', () => {
        if (det.open) {
          notesState.open.add(lesson);
          fill();
        } else notesState.open.delete(lesson);
      });
      if (det.open) fill();
      listBox.appendChild(det);
    }
    if (q && !listBox.childNodes.length) listBox.appendChild(h('p', { class: 'muted center' }, '見つかりませんでした。'));
    else if (q) listBox.prepend(h('p', { class: 'muted small' }, `${hits} 項目が見つかりました`));
  }
  drawList();
}
