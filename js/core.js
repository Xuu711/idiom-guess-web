/* 看图猜成语网页版 · 纯逻辑模块（浏览器 + Node 共用） */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.IdiomCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 常见简繁对应。判题时把玩家输入的繁体字归一为简体，再去掉空白。
  const TRAD_TO_SIMP = {
    萬: '万', 亂: '乱', 爭: '争', 雲: '云', 鳳: '凤', 鑿: '凿',
    劍: '剑', 勢: '势', 衛: '卫', 雙: '双', 發: '发', 髮: '发',
    變: '变', 葉: '叶', 圓: '圆', 頭: '头', 誇: '夸', 孫: '孙',
    寧: '宁', 對: '对', 廢: '废', 開: '开', 彈: '弹', 歸: '归',
    驚: '惊', 戰: '战', 數: '数', 鬥: '斗', 鬭: '斗', 無: '无',
    條: '条', 澆: '浇', 湧: '涌', 濫: '滥', 燈: '灯', 點: '点',
    熱: '热', 貓: '猫', 電: '电', 畫: '画', 盜: '盗', 離: '离',
    紅: '红', 紙: '纸', 綠: '绿', 腳: '脚', 藥: '药', 補: '补',
    語: '语', 調: '调', 談: '谈', 貧: '贫', 轅: '辕', 轍: '辙',
    過: '过', 針: '针', 鈞: '钧', 鐵: '铁', 鈴: '铃', 錦: '锦',
    長: '长', 門: '门', 閃: '闪', 難: '难', 順: '顺', 風: '风',
    飛: '飞', 飢: '饥', 餅: '饼', 馬: '马', 魚: '鱼', 鳥: '鸟',
    雞: '鸡', 鷄: '鸡', 鳴: '鸣', 鶴: '鹤', 齒: '齿', 龍: '龙',
    羣: '群', 嚥: '咽', 脣: '唇', 鵰: '雕', 沈: '沉', 樑: '梁',
    裏: '里', 裡: '里', 盡: '尽', 為: '为', 與: '与', 於: '于',
    時: '时', 實: '实', 麼: '么', 嗎: '吗', 們: '们', 來: '来',
    愛: '爱', 聽: '听', 說: '说', 見: '见', 覺: '觉', 會: '会',
    還: '还', 這: '这', 個: '个', 東: '东', 車: '车', 師: '师',
    義: '义', 習: '习', 書: '书', 學: '学', 問: '问', 間: '间',
    關: '关', 帶: '带', 張: '张', 給: '给', 將: '将', 軍: '军',
    農: '农', 醫: '医', 處: '处', 號: '号', 歲: '岁', 歷: '历',
    護: '护', 邊: '边', 連: '连', 運: '运', 達: '达', 選: '选',
  };

  function round1(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.round(number * 10) / 10;
  }

  function normalizeAnswer(value) {
    let text = value === null || value === undefined ? '' : String(value);
    if (typeof text.normalize === 'function') {
      try {
        text = text.normalize('NFKC');
      } catch (error) {
        // 老浏览器不支持 normalize 时保持原字符串。
      }
    }
    text = text.replace(/\s+/g, '');
    let result = '';
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      result += TRAD_TO_SIMP[char] || char;
    }
    return result;
  }

  function isAnswerCorrect(input, idiom) {
    if (!idiom) return false;
    return normalizeAnswer(input) === normalizeAnswer(idiom);
  }

  function shuffle(list, random) {
    const array = list.slice();
    const randomFn = typeof random === 'function' ? random : Math.random;
    for (let index = array.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(randomFn() * (index + 1));
      const temp = array[index];
      array[index] = array[swapIndex];
      array[swapIndex] = temp;
    }
    return array;
  }

  function pickQuestions(bank, count, random) {
    const desired = typeof count === 'number' && count > 0 ? count : 10;
    const seen = new Set();
    const unique = [];
    (bank || []).forEach((item) => {
      if (item && item.id && !seen.has(item.id)) {
        seen.add(item.id);
        unique.push(item);
      }
    });
    return shuffle(unique, random).slice(0, Math.min(desired, unique.length));
  }

  function speedBonus(remainingMs) {
    const seconds = Math.max(0, Math.ceil(Number(remainingMs || 0) / 1000));
    return round1(Math.min(5, seconds * 0.5));
  }

  function comboBonus(streakBefore) {
    const streak = Math.max(0, Number(streakBefore) || 0);
    return Math.min(6, streak * 2);
  }

  function calcQuestionScore(options) {
    const params = options || {};
    if (!params.correct) {
      return { base: 0, speed: 0, combo: 0, hintPenalty: 0, total: 0 };
    }
    const base = 10;
    const speed = speedBonus(params.remainingMs);
    const combo = comboBonus(params.streakBefore);
    const hintPenalty = params.usedHint ? 3 : 0;
    return {
      base,
      speed,
      combo,
      hintPenalty,
      total: Math.max(0, round1(base + speed + combo - hintPenalty)),
    };
  }

  function buildRoundSummary(questionResults, meta) {
    const results = (questionResults || []).slice();
    const questionCount = results.length;
    let correctCount = 0;
    let wrongCount = 0;
    let timeoutCount = 0;
    let hintCount = 0;
    let scoreSum = 0;
    let elapsedSum = 0;
    let streak = 0;
    let maxCombo = 0;

    results.forEach((result) => {
      if (result.status === 'correct') {
        correctCount += 1;
        streak += 1;
        maxCombo = Math.max(maxCombo, streak);
      } else {
        if (result.status === 'timeout') timeoutCount += 1;
        else wrongCount += 1;
        streak = 0;
      }
      if (result.usedHint) hintCount += 1;
      scoreSum += Number(result.score) || 0;
      elapsedSum += Number(result.elapsed) || 0;
    });

    const averageTime = questionCount ? round1(elapsedSum / questionCount) : 0;
    const perfect = Boolean(
      questionCount > 0 &&
        correctCount === questionCount &&
        hintCount === 0 &&
        maxCombo === questionCount &&
        averageTime < 30
    );

    const info = meta || {};
    return {
      id: info.id || createRoundId(),
      startedAt: info.startedAt || 0,
      finishedAt: info.finishedAt || Date.now(),
      questionCount,
      totalScore: round1(scoreSum),
      correctCount,
      wrongCount,
      timeoutCount,
      hintCount,
      averageTime,
      maxCombo,
      perfect,
      questionResults: results,
    };
  }

  function formatScore(value) {
    const number = round1(value);
    return number % 1 === 0 ? String(number) : number.toFixed(1);
  }

  function difficultyLabel(difficulty) {
    if (Number(difficulty) === 1) return '简单';
    if (Number(difficulty) === 2) return '中等';
    if (Number(difficulty) === 3) return '困难';
    return '未分类';
  }

  function difficultyClass(difficulty) {
    if (Number(difficulty) === 1) return 'easy';
    if (Number(difficulty) === 2) return 'medium';
    if (Number(difficulty) === 3) return 'hard';
    return 'unknown';
  }

  function formatDate(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    const pad = (value) => (value < 10 ? '0' + value : String(value));
    return (
      date.getFullYear() +
      '-' +
      pad(date.getMonth() + 1) +
      '-' +
      pad(date.getDate()) +
      ' ' +
      pad(date.getHours()) +
      ':' +
      pad(date.getMinutes())
    );
  }

  function createRoundId() {
    return 'round_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  }

  return {
    TRAD_TO_SIMP,
    round1,
    normalizeAnswer,
    isAnswerCorrect,
    shuffle,
    pickQuestions,
    speedBonus,
    comboBonus,
    calcQuestionScore,
    buildRoundSummary,
    formatScore,
    difficultyLabel,
    difficultyClass,
    formatDate,
    createRoundId,
  };
});
