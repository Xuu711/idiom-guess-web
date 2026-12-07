/* 看图猜成语网页版 · localStorage 存档（浏览器 + Node 测试共用） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./core'));
  } else {
    root.IdiomStore = factory(root.IdiomCore);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (core) {
  'use strict';

  const STORAGE_KEY = 'idiom_guess_web_v1';
  const HISTORY_LIMIT = 100;

  function createDefaultState() {
    return {
      version: 1,
      profile: {
        totalScore: 0,
        highestRound: 0,
        highestCombo: 0,
      },
      history: [],
      learned: {},
      lastRound: null,
    };
  }

  function toNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : 0;
  }

  function normalizeState(raw) {
    const state = createDefaultState();
    if (!raw) return state;

    let source = raw;
    if (typeof source === 'string') {
      try {
        source = JSON.parse(source);
      } catch (error) {
        return state;
      }
    }
    if (!source || typeof source !== 'object') return state;

    if (source.profile && typeof source.profile === 'object') {
      state.profile.totalScore = core.round1(toNumber(source.profile.totalScore));
      state.profile.highestRound = core.round1(toNumber(source.profile.highestRound));
      state.profile.highestCombo = Math.floor(toNumber(source.profile.highestCombo));
    }
    if (Array.isArray(source.history)) {
      state.history = source.history
        .filter((item) => item && typeof item === 'object')
        .slice(0, HISTORY_LIMIT);
    }
    if (source.learned && typeof source.learned === 'object' && !Array.isArray(source.learned)) {
      Object.keys(source.learned).forEach((id) => {
        const item = source.learned[id];
        if (item && typeof item === 'object') {
          state.learned[id] = {
            attempts: Math.floor(toNumber(item.attempts)),
            correct: Math.floor(toNumber(item.correct)),
            firstSeen: toNumber(item.firstSeen),
            lastSeen: toNumber(item.lastSeen),
          };
        }
      });
    }
    if (source.lastRound && typeof source.lastRound === 'object') {
      state.lastRound = source.lastRound;
    }
    return state;
  }

  function createMemoryStorage() {
    const values = {};
    return {
      getItem(key) {
        return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null;
      },
      setItem(key, value) {
        values[key] = String(value);
      },
      removeItem(key) {
        delete values[key];
      },
    };
  }

  function createStore(storageLike, key) {
    const storage = storageLike || createMemoryStorage();
    const storageKey = key || STORAGE_KEY;
    let memoryFallback = null;

    function readState() {
      let raw = null;
      try {
        raw = storage.getItem(storageKey);
      } catch (error) {
        raw = memoryFallback;
      }
      if (raw === null || raw === undefined) raw = memoryFallback;
      return normalizeState(raw);
    }

    function writeState(state) {
      const raw = JSON.stringify(state);
      memoryFallback = raw;
      try {
        storage.setItem(storageKey, raw);
        return true;
      } catch (error) {
        return false;
      }
    }

    function getState() {
      return readState();
    }

    function getProfile() {
      return readState().profile;
    }

    function getHistory() {
      return readState().history;
    }

    function getLearned() {
      return readState().learned;
    }

    function getLastRound() {
      return readState().lastRound;
    }

    function recordRound(round) {
      const state = readState();
      if (!round || !round.id) return state;

      // 防止同一回合被重复写入。
      if (state.history.some((item) => item.id === round.id)) {
        return state;
      }

      const finishedAt = toNumber(round.finishedAt) || Date.now();
      const totalScore = core.round1(toNumber(round.totalScore));

      state.profile.totalScore = core.round1(state.profile.totalScore + totalScore);
      state.profile.highestRound = Math.max(state.profile.highestRound, totalScore);
      state.profile.highestCombo = Math.max(
        state.profile.highestCombo,
        Math.floor(toNumber(round.maxCombo))
      );

      const historyItem = {
        id: round.id,
        finishedAt,
        dateLabel: core.formatDate(finishedAt),
        questionCount: Math.floor(toNumber(round.questionCount)),
        totalScore,
        correctCount: Math.floor(toNumber(round.correctCount)),
        wrongCount: Math.floor(toNumber(round.wrongCount)),
        timeoutCount: Math.floor(toNumber(round.timeoutCount)),
        hintCount: Math.floor(toNumber(round.hintCount)),
        averageTime: core.round1(toNumber(round.averageTime)),
        maxCombo: Math.floor(toNumber(round.maxCombo)),
        perfect: Boolean(round.perfect),
      };
      state.history.unshift(historyItem);
      state.history = state.history.slice(0, HISTORY_LIMIT);

      const results = Array.isArray(round.questionResults) ? round.questionResults : [];
      results.forEach((result) => {
        if (!result || !result.id) return;
        const previous = state.learned[result.id] || {
          attempts: 0,
          correct: 0,
          firstSeen: finishedAt,
          lastSeen: finishedAt,
        };
        previous.attempts += 1;
        if (result.status === 'correct') previous.correct += 1;
        previous.lastSeen = finishedAt;
        state.learned[result.id] = previous;
      });

      state.lastRound = Object.assign({}, round, {
        finishedAt,
        dateLabel: core.formatDate(finishedAt),
        totalAfter: state.profile.totalScore,
      });

      writeState(state);
      return state;
    }

    return {
      key: storageKey,
      getState,
      getProfile,
      getHistory,
      getLearned,
      getLastRound,
      recordRound,
    };
  }

  return {
    STORAGE_KEY,
    HISTORY_LIMIT,
    createDefaultState,
    normalizeState,
    createMemoryStorage,
    createStore,
  };
});
