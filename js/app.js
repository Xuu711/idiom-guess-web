/* 看图猜成语网页版 · 界面与游戏流程 */
(function () {
  'use strict';

  const core = window.IdiomCore;
  const BANK = Array.isArray(window.IDIOMS) ? window.IDIOMS.slice() : [];
  const BANK_BY_ID = new Map(BANK.map((item) => [item.id, item]));
  const QUESTION_MS = 60000;
  const PER_ROUND = 10;
  const ROUTES = ['home', 'game', 'result', 'history', 'idioms'];

  let storage = null;
  try {
    storage = window.localStorage;
  } catch (error) {
    storage = window.IdiomStore.createMemoryStorage();
  }
  const store = window.IdiomStore.createStore(storage, 'idiom_guess_web_v1');

  const viewRoot = document.getElementById('view-root');
  const toastEl = document.getElementById('toast');

  let game = null;
  let timerId = null;
  let toastTimer = null;
  let idiomQuery = '';
  let idiomExpanded = null;

  function esc(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (char) => {
      if (char === '&') return '&amp;';
      if (char === '<') return '&lt;';
      if (char === '>') return '&gt;';
      if (char === '"') return '&quot;';
      return '&#39;';
    });
  }

  function scoreText(value) {
    return core.formatScore(value);
  }

  function shareUrl() {
    try {
      const base = window.location.origin && window.location.origin !== 'null'
        ? window.location.origin + window.location.pathname
        : window.location.href.split('#')[0];
      return base;
    } catch (error) {
      return window.location.href.split('#')[0];
    }
  }

  function showToast(message, tone) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.dataset.tone = tone || 'default';
    toastEl.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 2400);
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (error) {
        // 继续走 textarea 兜底。
      }
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (error) {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  async function shareGame() {
    const text = '一张图，猜一个成语。每回合 10 题，60 秒一题，来试试你能猜对几个：';
    const url = shareUrl();
    if (navigator.share) {
      try {
        await navigator.share({ title: '图谜成语屋 · 看图猜成语', text, url });
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }
    const ok = await copyText(text + url);
    showToast(ok ? '分享文案已复制，发给朋友吧' : '复制失败，请手动复制地址栏链接', ok ? 'success' : 'error');
  }

  async function shareResult() {
    const round = store.getLastRound();
    const score = round ? scoreText(round.totalScore) : '0';
    const correct = round ? round.correctCount : 0;
    const perfect = round && round.perfect ? '，还是满分！' : '';
    const text = `我在「图谜成语屋」拿到 ${score} 分，答对 ${correct}/10${perfect}。来挑战一下：`;
    const url = shareUrl();
    if (navigator.share) {
      try {
        await navigator.share({ title: '图谜成语屋 · 我的回合成绩', text, url });
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }
    const ok = await copyText(text + url);
    showToast(ok ? '成绩和链接已复制，发给朋友吧' : '复制失败，请手动复制地址栏链接', ok ? 'success' : 'error');
  }

  function currentRoute() {
    const raw = (window.location.hash || '#home').replace(/^#/, '');
    return ROUTES.indexOf(raw) >= 0 ? raw : 'home';
  }

  function setPageTitle(route) {
    if (route === 'game' && game) {
      document.title = `第 ${game.index + 1}/${game.questions.length} 题 · 图谜成语屋`;
    } else if (route === 'result') {
      document.title = '回合结算 · 图谜成语屋';
    } else if (route === 'history') {
      document.title = '历史记录 · 图谜成语屋';
    } else if (route === 'idioms') {
      document.title = '我的成语本 · 图谜成语屋';
    } else {
      document.title = '图谜成语屋 · 看图猜成语';
    }
  }

  function updateHeader(route) {
    document.body.dataset.view = route;
    document.querySelectorAll('.site-nav [data-nav]').forEach((link) => {
      if (link.dataset.nav === route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    setPageTitle(route);
  }

  function confirmLeaveGame() {
    if (!game || game.phase === 'finished') return true;
    const ok = window.confirm('本回合还没结束，退出后本回合成绩不会保存。确定退出吗？');
    if (!ok) return false;
    stopTimer();
    game = null;
    return true;
  }

  function navigate(name) {
    if (name === 'game' && !game) name = 'home';
    if (name !== 'game' && !confirmLeaveGame()) return;
    if (name === 'home' || name === 'history' || name === 'idioms') {
      if (game && game.phase === 'finished') game = null;
    }
    if (window.location.hash === '#' + name) {
      render(name);
    } else {
      window.location.hash = name;
    }
  }

  function handleRoute() {
    let route = currentRoute();
    if (game && game.phase !== 'finished' && route !== 'game') {
      const ok = window.confirm('本回合还没结束，退出后本回合成绩不会保存。确定退出吗？');
      if (!ok) {
        window.history.replaceState(null, '', '#game');
        route = 'game';
      } else {
        stopTimer();
        game = null;
      }
    }
    if (route === 'game' && !game) {
      window.history.replaceState(null, '', '#home');
      route = 'home';
    }
    if (route === 'game' && game && game.phase === 'finished') {
      window.history.replaceState(null, '', '#result');
      route = 'result';
    }
    render(route);
  }

  function beginQuestion() {
    if (!game) return;
    game.phase = 'answering';
    game.hintUsed = false;
    game.feedback = null;
    game.inputValue = '';
    game.questionStartedAt = Date.now();
    game.deadline = game.questionStartedAt + QUESTION_MS;
    game.remainingMs = QUESTION_MS;
    renderGame();
    startTimer();
  }

  function startRound() {
    if (BANK.length < PER_ROUND) {
      showToast('题库没有加载完整，请刷新页面再试', 'error');
      return;
    }
    stopTimer();
    const questions = core.pickQuestions(BANK, PER_ROUND);
    game = {
      questions,
      index: 0,
      results: [],
      roundScore: 0,
      streak: 0,
      maxCombo: 0,
      phase: 'answering',
      startedAt: Date.now(),
      questionStartedAt: 0,
      deadline: 0,
      remainingMs: QUESTION_MS,
      hintUsed: false,
      inputValue: '',
      feedback: null,
    };
    idiomQuery = '';
    idiomExpanded = null;
    if (window.location.hash !== '#game') window.location.hash = 'game';
    beginQuestion();
  }

  function startTimer() {
    stopTimer();
    updateTimer();
    timerId = window.setInterval(updateTimer, 100);
  }

  function stopTimer() {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  }

  function updateTimer() {
    if (!game || game.phase !== 'answering') return;
    const now = Date.now();
    const remaining = Math.max(0, game.deadline - now);
    game.remainingMs = remaining;
    const seconds = Math.max(0, Math.ceil(remaining / 1000));
    const progress = Math.max(0, Math.min(100, (remaining / QUESTION_MS) * 100));
    const urgent = seconds <= 10;
    const ring = document.getElementById('timer-ring');
    const number = document.getElementById('timer-number');
    const fill = document.getElementById('timer-fill');
    const label = document.getElementById('timer-label');
    const strip = document.getElementById('timer-strip');

    if (ring) {
      ring.style.setProperty('--progress', progress.toFixed(1) + '%');
      ring.setAttribute('aria-valuenow', String(seconds));
      ring.classList.toggle('is-urgent', urgent);
    }
    if (number && number.textContent !== String(seconds)) number.textContent = String(seconds);
    if (fill) fill.style.width = progress.toFixed(1) + '%';
    if (label) label.textContent = urgent ? '时间不多了，快提交' : '认真看图，别超时';
    if (strip) strip.classList.toggle('is-urgent', urgent);

    if (remaining <= 0) {
      stopTimer();
      submitAnswer(true);
    }
  }

  function buildBreakdown(parts, correct, timedOut) {
    if (!correct) return timedOut ? '超时，本题 0 分' : '答错，本题 0 分';
    const pieces = ['基础 10'];
    if (parts.speed) pieces.push('速度 +' + scoreText(parts.speed));
    if (parts.combo) pieces.push('连击 +' + scoreText(parts.combo));
    if (parts.hintPenalty) pieces.push('提示 -3');
    return pieces.join(' · ') + ' = ' + scoreText(parts.total) + ' 分';
  }

  function submitAnswer(timedOut) {
    if (!game || game.phase !== 'answering') return;
    const inputEl = document.getElementById('answer-input');
    const raw = timedOut ? '' : (inputEl ? inputEl.value : game.inputValue);
    const remainingMs = Math.max(0, game.deadline - Date.now());
    const isTimeout = Boolean(timedOut || remainingMs <= 0);

    if (!isTimeout && !String(raw || '').trim()) {
      showToast('先输入你猜到的成语');
      if (inputEl) {
        inputEl.classList.remove('is-shaking');
        void inputEl.offsetWidth;
        inputEl.classList.add('is-shaking');
        inputEl.focus();
        window.setTimeout(() => inputEl.classList.remove('is-shaking'), 420);
      }
      return;
    }

    const question = game.questions[game.index];
    const correct = !isTimeout && core.isAnswerCorrect(raw, question.idiom);
    const elapsed = Math.min(
      QUESTION_MS / 1000,
      Math.max(0, (Date.now() - game.questionStartedAt) / 1000)
    );
    const streakBefore = game.streak;
    const parts = core.calcQuestionScore({
      correct,
      remainingMs,
      streakBefore,
      usedHint: game.hintUsed,
    });
    const status = correct ? 'correct' : (isTimeout ? 'timeout' : 'wrong');
    const result = {
      id: question.id,
      idiom: question.idiom,
      image: question.image,
      difficulty: question.difficulty,
      input: isTimeout ? '' : String(raw || '').trim(),
      status,
      correct,
      timedOut: isTimeout,
      elapsed: core.round1(elapsed),
      score: parts.total,
      usedHint: game.hintUsed,
      meaning: question.meaning,
      hint: question.hint,
    };

    game.remainingMs = remainingMs;
    game.results.push(result);
    game.roundScore = core.round1(game.roundScore + parts.total);
    if (correct) {
      game.streak += 1;
      game.maxCombo = Math.max(game.maxCombo, game.streak);
    } else {
      game.streak = 0;
    }

    let subtitle;
    if (correct) {
      subtitle = game.streak > 1 ? `连对 ${game.streak} 题，手感正热` : '开局顺利，继续保持';
    } else if (isTimeout) {
      subtitle = streakBefore > 0 ? '连击已中断，下一题追回来' : '60 秒用完，下一题快一点';
    } else {
      subtitle = streakBefore > 0 ? '连击已中断，下一题追回来' : '别急，看看正确答案';
    }

    game.feedback = Object.assign({}, result, {
      streak: game.streak,
      comboBroken: !correct && streakBefore > 0,
      scoreParts: parts,
      title: correct ? '答对了' : (isTimeout ? '时间到' : '差一点'),
      subtitle,
      breakdownText: buildBreakdown(parts, correct, isTimeout),
    });
    game.phase = 'feedback';
    game.inputValue = result.input;
    stopTimer();
    renderGame();

    if (navigator.vibrate) {
      try {
        navigator.vibrate(correct ? 18 : [22, 40, 22]);
      } catch (error) {
        // 忽略不支持振动的环境。
      }
    }

    window.requestAnimationFrame(() => {
      const feedback = document.getElementById('feedback');
      if (feedback) {
        feedback.scrollIntoView({ behavior: 'smooth', block: 'center' });
        feedback.focus({ preventScroll: true });
      }
    });
  }

  function nextQuestion() {
    if (!game || game.phase !== 'feedback') return;
    if (game.index + 1 >= game.questions.length) {
      finishRound();
      return;
    }
    game.index += 1;
    beginQuestion();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function finishRound() {
    if (!game) return;
    stopTimer();
    const summary = core.buildRoundSummary(game.results, {
      id: core.createRoundId(),
      startedAt: game.startedAt,
      finishedAt: Date.now(),
    });
    store.recordRound(summary);
    game = null;
    if (window.location.hash === '#result') {
      render('result');
    } else {
      window.location.hash = 'result';
    }
  }

  function useHint() {
    if (!game || game.phase !== 'answering' || game.hintUsed) return;
    const input = document.getElementById('answer-input');
    game.inputValue = input ? input.value : game.inputValue;
    game.hintUsed = true;
    renderGame();
    const hint = document.getElementById('hint-box');
    if (hint) {
      hint.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      hint.focus({ preventScroll: true });
    }
  }

  function toggleIdiom(id) {
    idiomExpanded = idiomExpanded === id ? null : id;
    renderIdiomList();
  }

  function getLearnedEntries() {
    const learned = store.getLearned();
    const entries = [];
    Object.keys(learned).forEach((id) => {
      const idiom = BANK_BY_ID.get(id);
      if (!idiom) return;
      const record = learned[id] || {};
      entries.push(Object.assign({}, idiom, {
        attempts: Number(record.attempts) || 0,
        correct: Number(record.correct) || 0,
        firstSeen: Number(record.firstSeen) || 0,
        lastSeen: Number(record.lastSeen) || 0,
        mastered: Number(record.correct) > 0,
      }));
    });
    entries.sort((a, b) => b.lastSeen - a.lastSeen);
    return entries;
  }

  function getFilteredIdioms(entries) {
    const query = idiomQuery.trim().toLowerCase();
    if (!query) return entries;
    return entries.filter((item) => {
      const haystack = [item.idiom, item.meaning, item.hint && item.hint.story]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.indexOf(query) >= 0;
    });
  }

  function idiomListHtml(entries) {
    if (!entries.length) {
      return `
        <div class="empty-state compact">
          <div class="empty-mark">?</div>
          <h2>没有找到相关成语</h2>
          <p>换一个关键词试试，或清空搜索框。</p>
        </div>`;
    }
    return entries.map((item) => {
      const open = idiomExpanded === item.id;
      const difficulty = core.difficultyClass(item.difficulty);
      const difficultyLabel = core.difficultyLabel(item.difficulty);
      const pinyin = item.hint && item.hint.firstPinyin ? item.hint.firstPinyin : '';
      const story = item.hint && item.hint.story ? item.hint.story : '';
      return `
        <article class="idiom-card card${open ? ' is-open' : ''}">
          <button type="button" class="idiom-summary" data-action="toggle-idiom" data-id="${esc(item.id)}" aria-expanded="${open ? 'true' : 'false'}">
            <span class="idiom-thumb-wrap">
              <img class="idiom-thumb" src="${esc(item.image)}" alt="" loading="lazy" draggable="false">
            </span>
            <span class="idiom-copy">
              <span class="idiom-title-row">
                <strong>${esc(item.idiom)}</strong>
                <span class="pill pill-${difficulty}">${difficultyLabel}</span>
              </span>
              <span class="idiom-stats">
                <span class="${item.mastered ? 'is-mastered' : ''}">${item.mastered ? '已答对' : '未答对'}</span>
                <span>出现 ${item.attempts} 次</span>
                <span>答对 ${item.correct} 次</span>
              </span>
              <span class="idiom-preview">${esc(item.meaning)}</span>
            </span>
            <span class="idiom-arrow" aria-hidden="true">${open ? '⌃' : '⌄'}</span>
          </button>
          ${open ? `
          <div class="idiom-detail">
            <div class="detail-block">
              <span>释义</span>
              <p>${esc(item.meaning)}</p>
            </div>
            <div class="detail-block">
              <span>典故线索</span>
              <p>${esc(story)}</p>
            </div>
            <div class="detail-chips">
              <span>${item.hint && item.hint.length ? item.hint.length : 4} 字成语</span>
              ${pinyin ? `<span>首字拼音 ${esc(pinyin)}</span>` : ''}
              <span>出现 ${item.attempts} 次</span>
              <span>答对 ${item.correct} 次</span>
            </div>
          </div>` : ''}
        </article>`;
    }).join('');
  }

  function renderIdiomList() {
    const list = document.getElementById('idiom-list');
    if (!list) return;
    const entries = getLearnedEntries();
    const filtered = getFilteredIdioms(entries);
    list.innerHTML = idiomListHtml(filtered);
    const count = document.getElementById('idiom-result-count');
    if (count) {
      count.textContent = idiomQuery.trim()
        ? `找到 ${filtered.length} 个`
        : `共收录 ${entries.length} 个`;
    }
  }

  function emptyState(mark, title, desc, label, action, nav) {
    const attr = nav ? `data-nav="${esc(nav)}"` : `data-action="${esc(action)}"`;
    return `
      <section class="empty-state card">
        <div class="empty-mark">${esc(mark)}</div>
        <h2>${esc(title)}</h2>
        <p>${esc(desc)}</p>
        <button class="btn btn-primary" ${attr}>${esc(label)}</button>
      </section>`;
  }

  function renderHome() {
    const state = store.getState();
    const profile = state.profile;
    const history = state.history;
    const learnedCount = Object.keys(state.learned).length;
    const latest = history.length ? history[0].dateLabel : '';
    return `
      <section class="view home-view">
        <div class="hero">
          <div class="hero-kicker"><span></span> 看图猜成语 · 单人回合制</div>
          <h1>一张图，<br><em>猜一个成语</em></h1>
          <p class="hero-lead">每回合 10 题，每题 60 秒。答得越快分越高，连对还有连击奖励。</p>
          <div class="hero-tags"><span>100 个成语</span><span>本地题库</span><span>无需登录</span></div>
          <div class="hero-mark" aria-hidden="true"><strong>猜</strong><small>成语</small></div>
        </div>

        <section class="score-card card">
          <div class="score-main">
            <span class="eyebrow">我的总积分</span>
            <div class="score-number">${scoreText(profile.totalScore)}<small>分</small></div>
            <div class="score-note">${latest ? `最近一回合：${esc(latest)}` : '还没有回合记录，从第一局开始吧'}</div>
          </div>
          <div class="score-side">
            <div class="mini-stat"><strong>${scoreText(profile.highestRound)}</strong><span>最高单回合</span></div>
            <div class="mini-stat"><strong>${profile.highestCombo}</strong><span>最高连击</span></div>
            <div class="mini-stat"><strong>${learnedCount}</strong><span>已积累成语</span></div>
            <div class="mini-stat"><strong>${history.length}</strong><span>完成回合</span></div>
          </div>
        </section>

        <button class="btn btn-primary btn-hero" data-action="start">
          <span>开始新回合</span><span class="btn-arrow">→</span>
        </button>

        <div class="quick-grid">
          <button class="quick-card card" data-nav="history">
            <span class="quick-icon quick-icon-history">录</span>
            <span class="quick-copy"><strong>历史记录</strong><small>看看每回合表现</small></span>
            <span class="quick-arrow">›</span>
          </button>
          <button class="quick-card card" data-nav="idioms">
            <span class="quick-icon quick-icon-book">本</span>
            <span class="quick-copy"><strong>我的成语本</strong><small>复习做过的成语</small></span>
            <span class="quick-arrow">›</span>
          </button>
        </div>

        <section class="rules-card card">
          <div class="rules-head"><span class="eyebrow">怎么玩</span><span class="rules-tag">每回合 10 题</span></div>
          <div class="rule-row"><span>01</span><p>每题 60 秒，看图输入成语，答对基础得 10 分。</p></div>
          <div class="rule-row"><span>02</span><p>剩余时间有速度奖励，连续答对从第 2 题起有连击奖励。</p></div>
          <div class="rule-row"><span>03</span><p>提示含字数、首字拼音和典故线索，使用一次扣 3 分。</p></div>
          <div class="perfect-tip">
            <span class="perfect-seal">满</span>
            <div><strong>满分条件</strong><p>10 题全对 · 0 提示 · 连击不断 · 平均用时低于 30 秒</p></div>
          </div>
        </section>

        <p class="home-footnote"><span>数据只保存在本机</span><span>·</span><span>把链接分享给朋友</span></p>
      </section>`;
  }

  function renderHint(question) {
    return `
      <div class="hint-box" id="hint-box" tabindex="-1" role="status">
        <div class="hint-head"><span class="hint-badge">线索</span><span>本题提示</span></div>
        <div class="hint-grid">
          <div><span>字数</span><strong>${question.hint.length} 个字</strong></div>
          <div><span>首字拼音</span><strong class="pinyin">${esc(question.hint.firstPinyin)}</strong></div>
        </div>
        <div class="hint-story"><span>典故线索</span><p>${esc(question.hint.story)}</p></div>
      </div>`;
  }

  function renderAnswerForm(question) {
    return `
      <div class="answer-card card">
        <form id="answer-form" autocomplete="off" novalidate>
          <label class="sr-only" for="answer-input">输入成语</label>
          <input id="answer-input" class="answer-input" type="text" name="answer" maxlength="20"
            placeholder="输入你猜到的成语" value="${esc(game.inputValue)}" enterkeyhint="done"
            autocapitalize="off" spellcheck="false" aria-describedby="answer-help">
          <div class="answer-help" id="answer-help">四个字，想到就直接写</div>
          <div class="answer-actions">
            <button type="submit" class="btn btn-primary btn-submit">提交答案</button>
            <button type="button" class="btn btn-hint${game.hintUsed ? ' is-used' : ''}"
              data-action="hint" ${game.hintUsed ? 'disabled' : ''}>${game.hintUsed ? '提示已用' : '提示 -3 分'}</button>
          </div>
        </form>
        ${game.hintUsed ? renderHint(question) : ''}
      </div>`;
  }

  function renderFeedback() {
    const feedback = game.feedback;
    const userAnswer = feedback.timedOut
      ? '未在 60 秒内提交'
      : `你的答案：${esc(feedback.input) || '（空）'}`;
    return `
      <div class="feedback-card card feedback-${feedback.status}" id="feedback" tabindex="-1" role="status" aria-live="polite">
        <div class="feedback-head">
          <div class="feedback-icon">${feedback.correct ? '对' : (feedback.timedOut ? '时' : '误')}</div>
          <div class="feedback-copy"><strong>${feedback.title}</strong><span>${feedback.subtitle}</span></div>
          <div class="feedback-score">${feedback.score > 0 ? '+' : ''}${scoreText(feedback.score)}<small>分</small></div>
        </div>
        <div class="answer-reveal">
          <span>正确答案</span>
          <strong>${esc(feedback.idiom)}</strong>
          ${!feedback.correct ? `<small>${userAnswer}</small>` : ''}
        </div>
        <div class="breakdown">${esc(feedback.breakdownText)}</div>
        ${feedback.usedHint ? `<div class="hint-note">${feedback.correct ? '本题使用了提示，扣 3 分' : '本题使用了提示'}</div>` : ''}
        <div class="meaning-box"><span>成语释义</span><p>${esc(feedback.meaning)}</p></div>
        <button class="btn btn-primary btn-next" data-action="next">
          ${game.index + 1 >= game.questions.length ? '查看本回合结算' : '下一题'}<span>→</span>
        </button>
      </div>`;
  }

  function renderGame() {
    if (!game || !game.questions[game.index]) {
      renderHomeIntoView();
      return;
    }
    const question = game.questions[game.index];
    const total = game.questions.length;
    const remainingSeconds = Math.max(0, Math.ceil(game.remainingMs / 1000));
    const progress = Math.max(0, Math.min(100, (game.remainingMs / QUESTION_MS) * 100));
    const urgent = remainingSeconds <= 10;
    const difficulty = core.difficultyClass(question.difficulty);
    const difficultyLabel = core.difficultyLabel(question.difficulty);
    const feedback = game.phase === 'feedback' && game.feedback;
    viewRoot.innerHTML = `
      <section class="view game-view">
        <div class="game-topbar">
          <div class="counter-pill"><span>第</span><strong>${game.index + 1}</strong><span>/ ${total} 题</span></div>
          <div class="round-score"><span>本回合</span><strong>${scoreText(game.roundScore)}</strong><small>分</small></div>
        </div>

        <div class="timer-strip${urgent ? ' is-urgent' : ''}" id="timer-strip">
          <div class="timer-ring${urgent ? ' is-urgent' : ''}" id="timer-ring" role="timer"
            aria-valuemin="0" aria-valuemax="60" aria-valuenow="${remainingSeconds}"
            style="--progress:${progress.toFixed(1)}%">
            <div class="timer-core"><strong id="timer-number">${remainingSeconds}</strong><span>秒</span></div>
          </div>
          <div class="timer-copy">
            <div class="timer-label" id="timer-label">${urgent ? '时间不多了，快提交' : '认真看图，别超时'}</div>
            <div class="timer-track"><i id="timer-fill" style="width:${progress.toFixed(1)}%"></i></div>
          </div>
        </div>

        <div class="quiz-card card">
          <div class="quiz-meta">
            <span class="pill pill-${difficulty}">${difficultyLabel}</span>
            <span class="streak-pill${game.streak > 0 ? ' is-hot' : ''}">${game.streak > 0 ? `连对 ${game.streak} 题` : '连击待命'}</span>
          </div>
          <div class="quiz-image-wrap">
            <img class="quiz-image" src="${esc(question.image)}" alt="看图猜成语题目" draggable="false">
          </div>
        </div>

        ${feedback ? renderFeedback() : renderAnswerForm(question)}
        <p class="game-footnote">答案忽略空格与简繁差异 · 提示每题限用一次</p>
      </section>`;
    updateHeader('game');
  }

  function renderHomeIntoView() {
    game = null;
    if (window.location.hash !== '#home') {
      window.history.replaceState(null, '', '#home');
    }
    render('home');
  }

  function renderResult() {
    const round = store.getLastRound();
    if (!round) {
      return emptyState('?', '还没有回合数据', '先完成一个回合，再来查看结算。', '开始第一回合', 'start');
    }
    const totalAfter = round.totalAfter === undefined ? store.getProfile().totalScore : round.totalAfter;
    const stats = [
      { label: '答对', value: `${round.correctCount}/${round.questionCount}`, tone: 'mint' },
      { label: '错题', value: String(round.wrongCount), tone: 'coral' },
      { label: '超时', value: String(round.timeoutCount), tone: 'gold' },
      { label: '提示', value: String(round.hintCount), tone: 'ink' },
      { label: '平均用时', value: scoreText(round.averageTime) + 's', tone: 'ink' },
      { label: '最高连击', value: String(round.maxCombo), tone: 'mint' },
    ];
    const review = (round.questionResults || []).map((item, index) => {
      const statusLabel = item.status === 'correct' ? '答对' : (item.status === 'timeout' ? '超时' : '答错');
      const answer = item.status === 'correct' ? '' : `<div class="review-answer">你的答案：${esc(item.input) || '未作答'}</div>`;
      return `
        <div class="review-item">
          <img src="${esc(item.image)}" alt="" loading="lazy" draggable="false">
          <div class="review-copy">
            <div class="review-title"><strong>${esc(item.idiom)}</strong><span class="review-status status-${item.status}">${statusLabel}</span></div>
            <div class="review-meta">第 ${index + 1} 题 · 用时 ${scoreText(item.elapsed)} 秒 · 本题 ${scoreText(item.score)} 分</div>
            ${answer}
          </div>
        </div>`;
    }).join('');
    return `
      <section class="view result-view">
        <section class="result-hero card${round.perfect ? ' is-perfect' : ''}">
          <div class="eyebrow">回合结算 · ${esc(round.dateLabel || '')}</div>
          <h1>${round.perfect ? '完美满分' : '本回合结束'}</h1>
          <div class="result-score">${scoreText(round.totalScore)}<small>分</small></div>
          <p>累计总积分 ${scoreText(totalAfter)} 分</p>
          <div class="perfect-banner${round.perfect ? ' is-on' : ''}">
            <span>${round.perfect ? '满' : '未'}</span>
            ${round.perfect ? '10 题全对 · 0 提示 · 连击不断 · 平均用时低于 30 秒' : '本回合未达到满分条件，继续挑战'}
          </div>
        </section>

        <section class="summary-card card">
          <div class="section-head"><h2>本回合数据</h2><span class="${round.perfect ? 'is-perfect-text' : ''}">${round.perfect ? '满分' : '未满分'}</span></div>
          <div class="stats-grid">
            ${stats.map((stat) => `<div class="stats-cell"><strong class="tone-${stat.tone}">${stat.value}</strong><span>${stat.label}</span></div>`).join('')}
          </div>
        </section>

        <section class="review-card card">
          <div class="section-head"><h2>本回合回顾</h2><span>答对 ${round.correctCount} / ${round.questionCount}</span></div>
          <div class="review-list">${review}</div>
        </section>

        <button class="btn btn-primary btn-wide" data-action="start">再来一回合<span>→</span></button>
        <button class="btn btn-share-result" data-action="share-result">分享本回合成绩</button>
        <div class="result-actions">
          <button class="btn btn-ghost" data-nav="idioms">查看成语本</button>
          <button class="btn btn-ghost" data-nav="home">返回首页</button>
        </div>
      </section>`;
  }

  function renderHistory() {
    const history = store.getHistory();
    const profile = store.getProfile();
    if (!history.length) {
      return `
        <section class="view history-view">
          <div class="page-head"><div><span class="eyebrow">回合档案</span><h1>历史记录</h1><p>每一回合的成绩都保存在本机</p></div><span class="page-seal">录</span></div>
          ${emptyState('录', '还没有回合记录', '完成一个回合后，成绩与错题数会显示在这里。', '开始第一回合', 'start')}
        </section>`;
    }
    const perfectCount = history.filter((item) => item.perfect).length;
    return `
      <section class="view history-view">
        <div class="page-head"><div><span class="eyebrow">回合档案</span><h1>历史记录</h1><p>每一回合的成绩都保存在本机</p></div><span class="page-seal">录</span></div>

        <section class="history-summary card">
          <div><strong>${history.length}</strong><span>总回合</span></div>
          <div><strong class="tone-mint">${scoreText(profile.totalScore)}</strong><span>累计积分</span></div>
          <div><strong class="tone-gold">${perfectCount}</strong><span>满分回合</span></div>
        </section>

        <div class="history-list">
          ${history.map((item, index) => `
            <article class="history-card card${item.perfect ? ' is-perfect' : ''}">
              <div class="history-top">
                <div><strong>${esc(item.dateLabel)}</strong><span>第 ${history.length - index} 回合</span></div>
                ${item.perfect ? '<span class="perfect-tag">满分</span>' : `<span class="history-correct">${item.correctCount}/${item.questionCount}</span>`}
              </div>
              <div class="history-score"><strong>${scoreText(item.totalScore)}</strong><span>分</span>${item.maxCombo > 1 ? `<em>最高 ${item.maxCombo} 连</em>` : ''}</div>
              <div class="history-meta">
                <span>错 ${item.wrongCount}</span><span>超时 ${item.timeoutCount}</span>
                <span>提示 ${item.hintCount}</span><span>均时 ${scoreText(item.averageTime)} 秒</span>
              </div>
            </article>`).join('')}
        </div>
        <p class="home-footnote"><span>最多保留最近 100 个回合</span><span>·</span><span>最高单回合 ${scoreText(profile.highestRound)} 分</span></p>
      </section>`;
  }

  function renderIdioms() {
    const entries = getLearnedEntries();
    if (!entries.length) {
      return `
        <section class="view idioms-view">
          <div class="page-head"><div><span class="eyebrow">成语积累</span><h1>我的成语本</h1><p>做过的成语自动收进这里，点开看释义</p></div><span class="page-seal">本</span></div>
          ${emptyState('本', '成语本还是空的', '完成一个回合后，遇到的成语会自动收录在这里。', '去猜成语', 'start')}
        </section>`;
    }
    const masteredCount = entries.filter((item) => item.mastered).length;
    const filtered = getFilteredIdioms(entries);
    return `
      <section class="view idioms-view">
        <div class="page-head"><div><span class="eyebrow">成语积累</span><h1>我的成语本</h1><p>做过的成语自动收进这里，点开看释义</p></div><span class="page-seal">本</span></div>

        <section class="book-progress card">
          <div class="progress-copy"><strong>已收录 ${entries.length} 个成语</strong><span>答对过 ${masteredCount} 个 · 题库共 ${BANK.length} 个</span></div>
          <div class="progress-ring"><strong>${entries.length}</strong><span>/${BANK.length}</span></div>
        </section>

        <div class="search-box">
          <span aria-hidden="true">⌕</span>
          <input id="idiom-search" type="search" placeholder="搜索成语、释义或典故" value="${esc(idiomQuery)}" autocomplete="off">
        </div>
        <div class="idiom-result-count" id="idiom-result-count">${idiomQuery.trim() ? `找到 ${filtered.length} 个` : `共收录 ${entries.length} 个`}</div>
        <div class="idiom-list" id="idiom-list">${idiomListHtml(filtered)}</div>
        <p class="home-footnote"><span>按最近一次出现排序</span><span>·</span><span>数据仅保存在本机</span></p>
      </section>`;
  }

  function render(route) {
    const resolved = route || currentRoute();
    if (resolved === 'game' && !game) {
      viewRoot.innerHTML = renderHome();
      updateHeader('home');
      return;
    }
    let html = '';
    if (resolved === 'game') html = '';
    else if (resolved === 'result') html = renderResult();
    else if (resolved === 'history') html = renderHistory();
    else if (resolved === 'idioms') html = renderIdioms();
    else html = renderHome();

    if (resolved === 'game') {
      renderGame();
    } else {
      viewRoot.innerHTML = html;
      updateHeader(resolved);
      window.scrollTo({ top: 0, behavior: 'auto' });
      if (resolved === 'home' || resolved === 'result' || resolved === 'history' || resolved === 'idioms') {
        // 首页/结算/列表页不自动聚焦，避免手机键盘弹出。
      }
    }
  }

  document.addEventListener('click', (event) => {
    const nav = event.target.closest('[data-nav]');
    if (nav) {
      event.preventDefault();
      navigate(nav.dataset.nav);
      return;
    }
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'start') {
      event.preventDefault();
      startRound();
    } else if (action === 'hint') {
      event.preventDefault();
      useHint();
    } else if (action === 'next') {
      event.preventDefault();
      nextQuestion();
    } else if (action === 'share') {
      event.preventDefault();
      shareGame();
    } else if (action === 'share-result') {
      event.preventDefault();
      shareResult();
    } else if (action === 'toggle-idiom') {
      event.preventDefault();
      toggleIdiom(actionEl.dataset.id);
    }
  });

  document.addEventListener('submit', (event) => {
    if (event.target && event.target.id === 'answer-form') {
      event.preventDefault();
      submitAnswer(false);
    }
  });

  document.addEventListener('input', (event) => {
    if (event.target.id === 'answer-input' && game) {
      game.inputValue = event.target.value;
    }
    if (event.target.id === 'idiom-search') {
      idiomQuery = event.target.value;
      renderIdiomList();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && game && game.phase === 'answering') updateTimer();
  });

  window.addEventListener('hashchange', handleRoute);

  window.addEventListener('beforeunload', (event) => {
    if (game && game.phase !== 'finished') {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  if (!window.location.hash) {
    window.history.replaceState(null, '', '#home');
  }
  if (currentRoute() === 'game' && !game) {
    window.history.replaceState(null, '', '#home');
  }
  if (currentRoute() === 'result' && !store.getLastRound()) {
    // 保留 #result，页面会显示空状态。
  }
  handleRoute();
})();
