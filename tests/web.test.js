/* 网页版核心逻辑、存档、题库与静态资源测试：node tests/web.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const core = require('../js/core.js');
const { createStore, createMemoryStorage, normalizeState } = require('../js/store.js');

const root = path.resolve(__dirname, '..');
let checks = 0;

function test(name, fn) {
  try {
    fn();
    checks += 1;
    console.log('ok ' + checks + ' - ' + name);
  } catch (error) {
    console.error('not ok - ' + name);
    console.error(error.stack || error);
    process.exitCode = 1;
    throw error;
  }
}

function roundResults(options) {
  const opts = options || {};
  const count = opts.count || 10;
  const status = opts.status || 'correct';
  return Array.from({ length: count }, (_, index) => ({
    id: String(index + 1).padStart(3, '0'),
    idiom: '测试成语',
    image: 'images/idioms/001.png',
    difficulty: 1,
    input: status === 'correct' ? '测试成语' : '错误答案',
    status,
    correct: status === 'correct',
    timedOut: status === 'timeout',
    elapsed: opts.elapsed === undefined ? 12 : opts.elapsed,
    score: status === 'correct' ? 15 : 0,
    usedHint: Boolean(opts.usedHint),
    meaning: '测试释义',
  }));
}

test('速度奖励按剩余秒数计算并封顶 5 分', () => {
  assert.strictEqual(core.speedBonus(60000), 5);
  assert.strictEqual(core.speedBonus(8000), 4);
  assert.strictEqual(core.speedBonus(1000), 0.5);
  assert.strictEqual(core.speedBonus(0), 0);
});

test('连击奖励从第 2 连对开始，封顶 6 分', () => {
  assert.strictEqual(core.comboBonus(0), 0);
  assert.strictEqual(core.comboBonus(1), 2);
  assert.strictEqual(core.comboBonus(2), 4);
  assert.strictEqual(core.comboBonus(3), 6);
  assert.strictEqual(core.comboBonus(99), 6);
});

test('单题计分：基础、速度、连击、提示扣分', () => {
  assert.deepStrictEqual(core.calcQuestionScore({
    correct: true,
    remainingMs: 8000,
    streakBefore: 2,
    usedHint: true,
  }), { base: 10, speed: 4, combo: 4, hintPenalty: 3, total: 15 });
  assert.strictEqual(core.calcQuestionScore({ correct: false, remainingMs: 50000, streakBefore: 9 }).total, 0);
  assert.strictEqual(core.calcQuestionScore({ correct: true, remainingMs: 0, streakBefore: 0, usedHint: true }).total, 7);
});

test('答案忽略空白、全角空格与常见简繁差异', () => {
  assert.strictEqual(core.isAnswerCorrect(' 画 蛇\t添 足 ', '画蛇添足'), true);
  assert.strictEqual(core.isAnswerCorrect('畫蛇添足', '画蛇添足'), true);
  assert.strictEqual(core.isAnswerCorrect('一葉知秋', '一叶知秋'), true);
  assert.strictEqual(core.isAnswerCorrect('画蛇添足啊', '画蛇添足'), false);
});

test('每回合抽 10 道不重复题目', () => {
  const bank = Array.from({ length: 100 }, (_, index) => ({ id: String(index + 1).padStart(3, '0') }));
  const picked = core.pickQuestions(bank, 10, () => 0.42);
  assert.strictEqual(picked.length, 10);
  assert.strictEqual(new Set(picked.map((item) => item.id)).size, 10);
});

test('回合汇总统计答对、错题、超时、提示、平均用时和最高连击', () => {
  const results = [
    ...roundResults({ count: 3, status: 'correct', elapsed: 10 }),
    ...roundResults({ count: 1, status: 'wrong', elapsed: 20 }).map((item, index) => ({ ...item, id: 'w' + index })),
    ...roundResults({ count: 1, status: 'timeout', elapsed: 60 }).map((item, index) => ({ ...item, id: 't' + index })),
    ...roundResults({ count: 5, status: 'correct', elapsed: 15, usedHint: true }).map((item, index) => ({ ...item, id: 'h' + index })),
  ];
  const summary = core.buildRoundSummary(results, { id: 'round_test', startedAt: 1, finishedAt: 2 });
  assert.strictEqual(summary.questionCount, 10);
  assert.strictEqual(summary.correctCount, 8);
  assert.strictEqual(summary.wrongCount, 1);
  assert.strictEqual(summary.timeoutCount, 1);
  assert.strictEqual(summary.hintCount, 5);
  assert.strictEqual(summary.maxCombo, 5);
  assert.strictEqual(summary.averageTime, 18.5);
  assert.strictEqual(summary.perfect, false);
});

test('满分条件：全对、0 提示、连击不断、平均用时严格低于 30 秒', () => {
  const perfect = core.buildRoundSummary(roundResults({ elapsed: 20 }), {});
  assert.strictEqual(perfect.perfect, true);
  const withHint = core.buildRoundSummary(roundResults({ elapsed: 20, usedHint: true }), {});
  assert.strictEqual(withHint.perfect, false);
  const slow = core.buildRoundSummary(roundResults({ elapsed: 30 }), {});
  assert.strictEqual(slow.perfect, false);
});

test('存档累计总积分、最高单回合、最高连击并写入成语本', () => {
  const storage = createMemoryStorage();
  const store = createStore(storage, 'test_state');
  const summary = core.buildRoundSummary(roundResults({ count: 2, elapsed: 10 }), { id: 'round_a', finishedAt: 1000 });
  store.recordRound(summary);
  let state = store.getState();
  assert.strictEqual(state.profile.totalScore, 30);
  assert.strictEqual(state.profile.highestRound, 30);
  assert.strictEqual(state.profile.highestCombo, 2);
  assert.strictEqual(state.history.length, 1);
  assert.strictEqual(state.learned['001'].attempts, 1);
  assert.strictEqual(state.learned['001'].correct, 1);

  store.recordRound(summary);
  state = store.getState();
  assert.strictEqual(state.profile.totalScore, 30, '同一回合不能重复加分');
  assert.strictEqual(state.history.length, 1);
});

test('损坏的存档自动回退为默认状态', () => {
  const storage = createMemoryStorage();
  storage.setItem('test_state', '{oops');
  const store = createStore(storage, 'test_state');
  assert.strictEqual(store.getProfile().totalScore, 0);
  assert.deepStrictEqual(store.getHistory(), []);
});

test('localStorage 写入失败时仍可在内存中完成本回合', () => {
  const broken = {
    getItem() { return null; },
    setItem() { throw new Error('quota'); },
  };
  const store = createStore(broken, 'test_state');
  const summary = core.buildRoundSummary(roundResults({ count: 1 }), { id: 'round_mem', finishedAt: 2000 });
  store.recordRound(summary);
  assert.strictEqual(store.getProfile().totalScore, 15);
  assert.strictEqual(store.getLastRound().id, 'round_mem');
});

test('存档结构归一化会清掉非法负数', () => {
  const state = normalizeState({
    profile: { totalScore: -10, highestRound: 'abc', highestCombo: 2.8 },
    history: [null, { id: 'a' }],
    learned: { '001': { attempts: -2, correct: 1.9, firstSeen: -1, lastSeen: 3 } },
  });
  assert.strictEqual(state.profile.totalScore, 0);
  assert.strictEqual(state.profile.highestRound, 0);
  assert.strictEqual(state.profile.highestCombo, 2);
  assert.strictEqual(state.history.length, 1);
  assert.strictEqual(state.learned['001'].attempts, 0);
  assert.strictEqual(state.learned['001'].correct, 1);
});

function pngSize(file) {
  const buffer = fs.readFileSync(file);
  assert.strictEqual(buffer.toString('ascii', 1, 4), 'PNG', file + ' 不是 PNG');
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

test('题库包含 100 个唯一成语，字段与图片完整', () => {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'data/idioms.json'), 'utf8'));
  assert.strictEqual(data.length, 100);
  assert.strictEqual(new Set(data.map((item) => item.id)).size, 100);
  assert.strictEqual(new Set(data.map((item) => item.idiom)).size, 100);
  data.forEach((item) => {
    assert.ok(item.id && /^\d{3}$/.test(item.id), 'id 格式');
    assert.ok(item.idiom && item.idiom.length === 4, item.id + ' 成语应为四字');
    assert.ok([1, 2, 3].includes(item.difficulty), item.id + ' 难度');
    assert.ok(item.meaning && item.meaning.length > 4, item.id + ' 释义');
    assert.ok(item.hint && item.hint.length === 4 && item.hint.firstPinyin && item.hint.story, item.id + ' 提示');
    assert.ok(item.image === 'images/idioms/' + item.id + '.png', item.id + ' 图片路径');
    const file = path.join(root, item.image);
    assert.ok(fs.existsSync(file), item.id + ' 图片存在');
    const size = pngSize(file);
    assert.deepStrictEqual(size, { width: 720, height: 540 }, item.id + ' 图片尺寸');
  });
});

test('网页入口按顺序加载核心、存档、题库和界面脚本', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const order = ['js/core.js', 'js/store.js', 'js/idioms.js', 'js/app.js'].map((file) => html.indexOf(file));
  assert.ok(order.every((index) => index > 0), '脚本齐全');
  assert.deepStrictEqual(order, order.slice().sort((a, b) => a - b), '脚本顺序正确');
  assert.ok(html.includes('viewport-fit=cover'));
  assert.ok(!html.includes('src="/images/'), '不能使用站点根路径，GitHub Pages 子路径会失效');
});

test('浏览器题库脚本与 data/idioms.json 保持一致', () => {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'data/idioms.json'), 'utf8'));
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'js/idioms.js'), 'utf8'), sandbox);
  const bundled = JSON.parse(JSON.stringify(sandbox.window.IDIOMS));
  assert.deepStrictEqual(bundled, data, '请运行 node tools/build-idioms.js 重新生成');
});

test('分享封面、图标和 manifest 齐全', () => {
  ['assets/og-cover.png', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/apple-touch-icon.png'].forEach((file) => {
    assert.ok(fs.existsSync(path.join(root, file)), file + ' 存在');
  });
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'site.webmanifest'), 'utf8'));
  assert.strictEqual(manifest.name, '图谜成语屋 · 看图猜成语');
  manifest.icons.forEach((icon) => assert.ok(fs.existsSync(path.join(root, icon.src)), icon.src + ' 存在'));
});

console.log('\n' + checks + ' tests passed');
