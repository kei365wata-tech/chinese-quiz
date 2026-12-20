// 問題画面・結果画面（全モード共通）と、選択肢づくりの共通処理
'use strict';

/* ---------- 選択肢（ダミー）づくり ---------- */
function jaClean(s) {
  return String(s || '').replace(/[～~\s]/g, '');
}
// 日本語の意味が同じ・ほぼ同じ（一致、または一方が他方を含む）
function jaOverlap(a, b) {
  const x = jaClean(a);
  const y = jaClean(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}
function lessonTier(a, b) {
  const d = Math.abs((a || 0) - (b || 0));
  return d === 0 ? 0 : d <= 2 ? 1 : 2;
}
// 同じ課 → 近い課 → 全範囲 の順に、pref（小さいほど優先）も加味して並べる
function rankByLesson(lesson, items, pref) {
  return shuffle(items)
    .map((it) => ({ it, s: lessonTier(lesson, it.lesson) * 10 + (pref ? pref(it) : 0) }))
    .sort((a, b) => a.s - b.s)
    .map((x) => x.it);
}
// 正解と重ならない表示文字列を n 個集める
function collectDistinct(answerText, candidates, n, conflict) {
  const out = [];
  for (const c of candidates) {
    if (out.length >= n) break;
    if (!c) continue;
    if (conflict(answerText, c)) continue;
    if (out.some((o) => conflict(o, c))) continue;
    out.push(c);
  }
  return out;
}
const sameText = (a, b) => String(a).replace(/\s/g, '') === String(b).replace(/\s/g, '');
// 正解を混ぜて4択にする（正解の位置はランダム）
function makeChoices(answer, distractors, lang) {
  const all = shuffle([answer, ...distractors]).map((t) => (typeof t === 'object' ? t : { text: t, lang }));
  const idx = all.findIndex((c) => (typeof answer === 'object' ? c === answer : c.text === answer));
  return { choices: all, answer: idx };
}
function reshuffleQuestion(q) {
  const c = JSON.parse(JSON.stringify(q));
  if (Array.isArray(c.choices) && typeof c.answer === 'number') {
    const correct = c.choices[c.answer];
    c.choices = shuffle(c.choices);
    c.answer = c.choices.indexOf(correct);
  }
  if (c.type === 'order') c.shuffled = shuffle(c.tokens.map((_, i) => i));
  if (Array.isArray(c.steps)) {
    for (const st of c.steps) {
      const correct = st.choices[st.answer];
      st.choices = shuffle(st.choices);
      st.answer = st.choices.indexOf(correct);
    }
  }
  return c;
}

/* ---------- トースト ---------- */
function toast(msg) {
  let t = $('#toast');
  if (!t) {
    t = h('div', { id: 'toast', role: 'status' });
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- 出題の開始 ---------- */
const Generators = {}; // mode -> (config) => { title, questions, empty }

function startQuiz(mode, config) {
  const gen = Generators[mode];
  const res = gen(config || {});
  if (!res.questions || !res.questions.length) {
    toast(res.empty || '出題できる問題がありません。範囲を見直してください。');
    return false;
  }
  Quiz.start({ origin: { mode, config: config || {} }, title: res.title, questions: res.questions });
  return true;
}
// 出題数（0＝全部）で切る
function takeCount(list, count) {
  const n = count && count > 0 ? count : list.length;
  return list.slice(0, n);
}

/* ---------- 問題画面 ---------- */
const Quiz = {
  s: null, // セッション
  root() {
    return $('#quiz');
  },
  save() {
    if (this.s) Store.set('session', this.s);
  },
  start(sess) {
    TTS.stop();
    this.s = { ...sess, index: 0, answers: [], done: false, revealed: false, orderPlaced: [], stepPicks: [], startedAt: Date.now() };
    this.save();
    this.open();
    this.render(true);
  },
  resume() {
    const s = Store.get('session', null);
    if (!s || !Array.isArray(s.questions) || !s.questions.length) return false;
    this.s = s;
    if (!Array.isArray(this.s.answers)) this.s.answers = [];
    if (!Array.isArray(this.s.orderPlaced)) this.s.orderPlaced = [];
    if (!Array.isArray(this.s.stepPicks)) this.s.stepPicks = [];
    this.open();
    if (s.done) this.renderResult();
    else this.render(false);
    return true;
  },
  open() {
    document.body.classList.add('in-quiz');
    this.root().hidden = false;
    window.scrollTo(0, 0);
  },
  close() {
    TTS.stop();
    this.s = null;
    Store.remove('session');
    document.body.classList.remove('in-quiz');
    this.root().hidden = true;
    this.root().innerHTML = '';
    App.refresh();
  },
  quit() {
    const answered = this.s ? this.s.answers.filter(Boolean).length : 0;
    if (answered > 0 && !window.confirm('やめますか？（ここまでの回答は記録されています）')) return;
    this.close();
  },
  q() {
    return this.s.questions[this.s.index];
  },
  ans() {
    return this.s.answers[this.s.index] || null;
  },
  correctCount() {
    return this.s.answers.filter((a) => a && a.correct).length;
  },

  // 問題を描く。autoplay=true は「次へ」「開始」のタップの中から呼ばれたとき
  render(autoplay) {
    const s = this.s;
    const q = this.q();
    const a = this.ans();
    const root = this.root();
    root.innerHTML = '';
    const top = h(
      'header',
      { class: 'quiz-top' },
      h('button', { class: 'btn-ghost', type: 'button', onclick: () => this.quit() }, 'やめる'),
      h('div', { class: 'quiz-progress' }, h('strong', null, `${s.index + 1} / ${s.questions.length}`), h('span', { class: 'muted' }, ` 正解 ${this.correctCount()}`)),
      h('div', { class: 'quiz-title muted' }, s.title || ''),
    );
    const bar = h('div', { class: 'progress-bar' }, h('div', { style: { width: `${(s.index / s.questions.length) * 100}%` } }));
    const body = h('main', { class: 'quiz-body' });
    const actions = h('footer', { class: 'quiz-actions' });
    root.append(top, bar, body, actions);

    if (q.label) body.appendChild(h('div', { class: 'q-label' }, q.label));
    body.appendChild(this.renderPrompt(q, a));

    if (q.type === 'choice' || q.type === 'judge') this.renderChoices(q, a, body);
    else if (q.type === 'order') this.renderOrder(q, a, body, actions);
    else if (q.type === 'self') this.renderSelf(q, a, body, actions);
    else if (q.type === 'multi') this.renderMulti(q, a, body);

    if (a) {
      body.appendChild(this.renderFeedback(q, a));
      const last = s.index >= s.questions.length - 1;
      actions.innerHTML = '';
      actions.appendChild(h('button', { class: 'btn-primary btn-next', type: 'button', onclick: () => this.next() }, last ? '結果を見る' : '次へ'));
    }
    window.scrollTo(0, 0);
    if (autoplay && !a) this.autoplay(q);
  },
  autoplay(q) {
    if (q.prompt && q.prompt.audioSeq) this.playSeq(q);
    else if (q.prompt && q.prompt.audio && q.prompt.listen) TTS.speak(q.prompt.audio, { pitch: q.prompt.pitch });
  },
  playSeq(q) {
    const rows = this.root().querySelectorAll('.seq-dot');
    TTS.speakSeq(q.prompt.audioSeq, (i) => rows.forEach((r, k) => r.classList.toggle('on', k === i)));
  },

  renderPrompt(q, a) {
    const p = q.prompt || {};
    const wrap = h('section', { class: 'q-prompt' });
    if (p.instruction) wrap.appendChild(h('div', { class: 'q-instruction' }, p.instruction));
    if (p.listen) {
      const isSeq = !!p.audioSeq;
      const play = () => (isSeq ? this.playSeq(q) : TTS.speak(p.audio, { pitch: p.pitch }));
      const slowBtn = h(
        'button',
        {
          class: 'chip' + (settings.slow ? ' on' : ''),
          type: 'button',
          'aria-pressed': settings.slow ? 'true' : 'false',
          onclick: (e) => {
            settings.slow = !settings.slow;
            saveSettings();
            e.currentTarget.classList.toggle('on', settings.slow);
            e.currentTarget.setAttribute('aria-pressed', settings.slow ? 'true' : 'false');
          },
        },
        'ゆっくり',
      );
      wrap.appendChild(
        h(
          'div',
          { class: 'listen-ctl' },
          h('button', { class: 'play-big', type: 'button', 'aria-label': '再生', onclick: play }, '▶'),
          h('div', { class: 'listen-side' }, h('button', { class: 'btn-secondary', type: 'button', onclick: play }, 'もう一度'), slowBtn),
        ),
      );
      if (isSeq) {
        wrap.appendChild(h('div', { class: 'seq-dots', 'aria-hidden': 'true' }, p.audioSeq.map(() => h('span', { class: 'seq-dot' }))));
      }
      if (TTS.missingVoice()) wrap.appendChild(voiceHelp());
    }
    if (p.question) wrap.appendChild(h('div', { class: 'q-question' }, p.question));
    if (p.big) {
      const t = p.big;
      const cls = 'q-big ' + (t.lang === 'zh' ? 'lang-zh' : t.lang === 'py' ? 'lang-py' : 'lang-ja');
      const node = t.lang === 'zh' ? zh(t.text, cls) : t.lang === 'py' ? py(t.text, cls) : h('span', { class: cls }, t.text);
      const row = h('div', { class: 'q-big-row' }, node);
      if (p.audio && !p.listen) row.appendChild(playBtn(p.audio));
      wrap.appendChild(row);
    }
    for (const line of p.sub || []) {
      const node = line.lang === 'zh' ? zh(line.text) : line.lang === 'py' ? py(line.text) : h('span', null, line.text);
      wrap.appendChild(h('div', { class: 'q-sub' }, node));
    }
    if (a && p.revealAfter) {
      const box = h('div', { class: 'reveal' });
      for (const line of p.revealAfter) {
        const node = line.lang === 'zh' ? zh(line.text) : line.lang === 'py' ? py(line.text) : h('span', null, line.text);
        box.appendChild(h('div', { class: 'reveal-' + line.lang }, line.speaker ? h('span', { class: 'speaker' }, line.speaker) : null, node));
      }
      wrap.appendChild(box);
    }
    return wrap;
  },

  // 4択のボタン列。picked＝選んだ番号、showResult＝正誤の色をつける
  choiceList(choices, correctIdx, picked, showResult, onPick, extraClass = '') {
    const list = h('div', { class: 'choices' + extraClass });
    const locked = showResult || picked != null;
    choices.forEach((c, i) => {
      const cls = ['choice', 'lang-' + (c.lang || 'ja')];
      if (showResult) {
        if (i === correctIdx) cls.push('correct');
        else if (i === picked) cls.push('wrong');
      } else if (i === picked) cls.push('picked');
      const inner = [];
      if (c.lang === 'zh') inner.push(zh(c.text));
      else if (c.lang === 'py') inner.push(py(c.text));
      else inner.push(h('span', null, c.text));
      if (c.sub) inner.push(h('span', { class: 'choice-sub' }, py(c.sub)));
      if (showResult && i === correctIdx) inner.unshift(h('span', { class: 'mark', 'aria-label': '正解' }, '◯'));
      if (showResult && i === picked && i !== correctIdx) inner.unshift(h('span', { class: 'mark', 'aria-label': '不正解' }, '✕'));
      list.appendChild(h('button', { class: cls.join(' '), type: 'button', disabled: locked, onclick: () => onPick(i) }, inner));
    });
    return list;
  },

  renderChoices(q, a, body) {
    const choices = q.type === 'judge' ? [{ text: '○ 正しい', lang: 'ja' }, { text: '× 誤り', lang: 'ja' }] : q.choices;
    const correctIdx = q.type === 'judge' ? (q.judgeAnswer ? 0 : 1) : q.answer;
    body.appendChild(
      this.choiceList(choices, correctIdx, a ? a.choice : null, !!a, (i) => {
        if (this.ans()) return;
        this.commit({ choice: i, correct: i === correctIdx });
      }, q.type === 'judge' ? ' judge' : ''),
    );
  },

  // 2段階で答える問題（単語「残り2つを両方答える」）。両方答えるまで正誤は出さない
  renderMulti(q, a, body) {
    const picks = a ? a.picks : this.s.stepPicks || [];
    q.steps.forEach((st, k) => {
      const head = h('div', { class: 'step-head' }, h('span', { class: 'step-no' }, `${k + 1}/${q.steps.length}`), st.title);
      if (a) {
        const ok = picks[k] === st.answer;
        head.appendChild(h('span', { class: 'step-res ' + (ok ? 'ok' : 'ng') }, ok ? '◯' : '✕'));
        body.append(head, this.choiceList(st.choices, st.answer, picks[k], true, () => {}));
      } else if (k < picks.length) {
        // 答えた段：選んだものだけ小さく表示（正誤はまだ出さない）
        const c = st.choices[picks[k]];
        body.appendChild(h('div', { class: 'step-done' }, h('span', { class: 'muted small' }, st.title.replace('は？', '')), c.lang === 'zh' ? zh(c.text) : c.lang === 'py' ? py(c.text) : h('span', null, c.text)));
      } else if (k === picks.length) {
        body.append(
          head,
          this.choiceList(st.choices, st.answer, null, false, (i) => {
            if (this.ans()) return;
            const next = [...picks, i];
            if (next.length < q.steps.length) {
              this.s.stepPicks = next;
              this.save();
              this.render(false);
              const h2 = this.root().querySelectorAll('.step-head');
              const last = h2[h2.length - 1];
              if (last && last.scrollIntoView) last.scrollIntoView({ block: 'start', behavior: 'smooth' });
              return;
            }
            this.s.stepPicks = [];
            this.commit({ picks: next, correct: q.steps.every((s2, j) => next[j] === s2.answer) });
          }),
        );
      }
    });
  },

  renderOrder(q, a, body, actions) {
    const placed = a ? null : this.s.orderPlaced || [];
    const answerBox = h('div', { class: 'order-answer', 'aria-label': '解答欄' });
    const pool = h('div', { class: 'order-pool' });
    if (a) {
      a.placed.forEach((t) => answerBox.appendChild(h('span', { class: 'token placed' }, zh(t))));
      body.append(answerBox);
      return;
    }
    const redraw = () => {
      answerBox.innerHTML = '';
      pool.innerHTML = '';
      if (!placed.length) answerBox.appendChild(h('span', { class: 'muted order-hint' }, '下の語をタップして並べてください'));
      placed.forEach((ti, k) => {
        answerBox.appendChild(
          h(
            'button',
            {
              class: 'token placed',
              type: 'button',
              onclick: () => {
                placed.splice(k, 1);
                this.save();
                redraw();
              },
            },
            zh(q.tokens[ti]),
          ),
        );
      });
      q.shuffled.forEach((ti) => {
        const used = placed.includes(ti);
        pool.appendChild(
          h(
            'button',
            {
              class: 'token' + (used ? ' used' : ''),
              type: 'button',
              disabled: used,
              onclick: () => {
                if (placed.includes(ti)) return;
                placed.push(ti);
                this.save();
                redraw();
              },
            },
            zh(q.tokens[ti]),
          ),
        );
      });
      checkBtn.disabled = placed.length !== q.tokens.length;
    };
    const checkBtn = h(
      'button',
      {
        class: 'btn-primary',
        type: 'button',
        onclick: () => {
          const words = placed.map((i) => q.tokens[i]);
          const ok = q.answers.some((ans) => ans.length === words.length && ans.every((w, i) => w === words[i]));
          this.s.orderPlaced = [];
          this.commit({ placed: words, correct: ok });
        },
      },
      '答え合わせ',
    );
    const resetBtn = h(
      'button',
      {
        class: 'btn-secondary',
        type: 'button',
        onclick: () => {
          placed.length = 0;
          this.save();
          redraw();
        },
      },
      'リセット',
    );
    this.s.orderPlaced = placed;
    body.append(answerBox, pool);
    actions.append(h('div', { class: 'row2' }, resetBtn, checkBtn));
    redraw();
  },

  renderSelf(q, a, body, actions) {
    if (a) return;
    if (!this.s.revealed) {
      actions.appendChild(
        h(
          'button',
          {
            class: 'btn-primary',
            type: 'button',
            onclick: () => {
              this.s.revealed = true;
              this.save();
              this.render(false);
              if (q.detail && q.detail.audio) TTS.speak(q.detail.audio);
            },
          },
          '答えを見る',
        ),
      );
      return;
    }
    body.appendChild(h('div', { class: 'self-answer' }, this.renderDetailLines(q.detail, true)));
    actions.appendChild(
      h(
        'div',
        { class: 'row2' },
        h('button', { class: 'btn-ng', type: 'button', onclick: () => this.commit({ self: false, correct: false }) }, 'まだ'),
        h('button', { class: 'btn-ok', type: 'button', onclick: () => this.commit({ self: true, correct: true }) }, 'わかった'),
      ),
    );
  },

  commit(record) {
    const q = this.q();
    this.s.answers[this.s.index] = record;
    this.s.revealed = false;
    Records.answer(q.kind, q.mid, record.correct);
    this.save();
    this.render(false);
    // 答えたら下の解説まで見えるように
    const fb = this.root().querySelector('.feedback');
    if (fb && fb.scrollIntoView) fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  },

  next() {
    TTS.stop();
    if (this.s.index >= this.s.questions.length - 1) {
      this.s.done = true;
      this.save();
      this.renderResult();
      return;
    }
    this.s.index++;
    this.s.orderPlaced = [];
    this.s.stepPicks = [];
    this.s.revealed = false;
    this.save();
    this.render(true);
  },

  // 解説の中身（正解・簡体字・ピンイン・訳・解説）
  renderDetailLines(d, withAnswer) {
    if (!d) return [];
    const out = [];
    if (withAnswer && d.answerText) out.push(h('div', { class: 'd-answer' }, '正解：', d.answerLang === 'zh' ? zh(d.answerText) : d.answerLang === 'py' ? py(d.answerText) : d.answerText));
    if (d.zh) out.push(h('div', { class: 'd-zh' }, zh(d.zh), d.audio ? playBtn(d.audio) : null));
    if (d.py) out.push(h('div', { class: 'd-py' }, py(d.py)));
    if (d.ja) out.push(h('div', { class: 'd-ja' }, d.ja));
    if (d.teacherPoint) out.push(h('div', { class: 'badge-teacher' }, '★先生が強調した点'));
    if (d.explanation) out.push(h('div', { class: 'd-exp' }, d.explanation));
    for (const l of d.lines || []) {
      out.push(
        h(
          'div',
          { class: 'd-line' },
          l.label ? h('div', { class: 'muted small' }, l.label) : null,
          h('div', { class: 'd-zh' }, l.speaker ? h('span', { class: 'speaker' }, l.speaker) : null, zh(l.zh), l.audio ? playBtn(l.audio, { pitch: l.pitch }) : null),
          l.py ? h('div', { class: 'd-py' }, py(l.py)) : null,
          l.ja ? h('div', { class: 'd-ja' }, l.ja) : null,
        ),
      );
    }
    if (d.meta) out.push(h('div', { class: 'muted small' }, d.meta));
    return out;
  },

  renderFeedback(q, a) {
    const ok = a.correct;
    return h(
      'section',
      { class: 'feedback ' + (ok ? 'ok' : 'ng'), 'aria-live': 'polite' },
      h('div', { class: 'fb-head' }, ok ? '正解！' : q.type === 'self' ? 'まだ — 間違いノートに入れました' : q.type === 'multi' ? `不正解（${q.steps.filter((st, j) => a.picks[j] === st.answer).length}/${q.steps.length}）` : '不正解'),
      this.renderDetailLines(q.detail, q.type !== 'self' || !ok),
    );
  },

  renderResult() {
    TTS.stop();
    const s = this.s;
    const root = this.root();
    root.innerHTML = '';
    const n = s.questions.length;
    const c = this.correctCount();
    const rate = pct(c, n);
    const wrong = s.questions.map((q, i) => ({ q, a: s.answers[i] })).filter((x) => !x.a || !x.a.correct);
    const head = h(
      'header',
      { class: 'quiz-top' },
      h('button', { class: 'btn-ghost', type: 'button', onclick: () => this.close() }, '閉じる'),
      h('div', { class: 'quiz-progress' }, h('strong', null, '結果')),
      h('div', { class: 'quiz-title muted' }, s.title || ''),
    );
    const body = h(
      'main',
      { class: 'quiz-body result' },
      h('div', { class: 'result-score' }, h('div', { class: 'big-num' }, `${c} / ${n}`), h('div', { class: 'rate' }, `正答率 ${rate}％`), rate >= 60 ? h('div', { class: 'clear' }, '🎉 6割クリア') : h('div', { class: 'muted' }, '6割まであと少し。間違えた問題を見直そう')),
    );
    if (wrong.length) {
      body.appendChild(h('h3', null, `間違えた問題（${wrong.length}）`));
      const list = h('div', { class: 'wrong-list' });
      for (const { q } of wrong) {
        const det = h('div', { class: 'wrong-detail', hidden: true }, this.renderDetailLines(q.detail, true));
        list.appendChild(
          h(
            'div',
            { class: 'wrong-item' },
            h(
              'button',
              {
                class: 'wrong-head',
                type: 'button',
                onclick: () => {
                  det.hidden = !det.hidden;
                },
              },
              h('span', { class: 'wrong-sum' }, q.summary || ''),
              h('span', { class: 'muted small' }, q.label || ''),
            ),
            det,
          ),
        );
      }
      body.appendChild(list);
    } else {
      body.appendChild(h('p', { class: 'center' }, '全問正解です！'));
    }
    const actions = h('footer', { class: 'quiz-actions col' });
    if (wrong.length) {
      actions.appendChild(
        h(
          'button',
          {
            class: 'btn-primary',
            type: 'button',
            onclick: () => {
              Quiz.start({ origin: s.origin, title: (s.title || '') + '（間違い）', questions: shuffle(wrong.map((x) => reshuffleQuestion(x.q))) });
            },
          },
          '間違えたのだけもう一度',
        ),
      );
    }
    actions.appendChild(
      h(
        'div',
        { class: 'row2' },
        h('button', { class: 'btn-secondary', type: 'button', onclick: () => this.close() }, 'メニューへ'),
        h(
          'button',
          {
            class: wrong.length ? 'btn-secondary' : 'btn-primary',
            type: 'button',
            onclick: () => {
              if (!startQuiz(s.origin.mode, s.origin.config)) this.close();
            },
          },
          '同じ設定でもう一度',
        ),
      ),
    );
    root.append(head, body, actions);
    window.scrollTo(0, 0);
  },
};
