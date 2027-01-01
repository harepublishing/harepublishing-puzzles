/* =========================================================
   HARE PUBLISHING PUZZLE PLATFORM ANALYTICS
   Version: 1.3 | 2027-01-01
   Attempt-aware reporting; records only observed meaningful changes.

   Analytics-only listener for the current platform puzzle pages.
   - Does not load or mount puzzle engines
   - Preserves anonymous IDs created by the original tracker
   - Tracks in-page puzzle changes as new loaded events
   - Adds event/session/source fields for funnel reporting
   - Deduplicates immediate repeats and terminal events
   - Sends rows matching Google Apps Script collector v2.1
   ========================================================= */

(function () {
  "use strict";

  if (window.HarePuzzleAnalytics?.track) return;
  const VERSION = "hare-puzzle-platform-analytics-v1.3";
  const ENDPOINT = window.HARE_PUZZLE_ANALYTICS_ENDPOINT || "";
  const SUPPRESSED_HOSTS = ["cone-dinosaur-dht5.squarespace.com"];
  const ANONYMOUS_ID_KEY = "hp_puzzle_analytics_id";
  const LEGACY_ANONYMOUS_ID_KEY = "hp_anonymous_player_id";
  const SESSION_ID_KEY = "hp_puzzle_analytics_session_id";
  const SESSION_DEDUPE_KEY = "hp_puzzle_analytics_session_dedupe_v2";
  const ATTEMPT_PREFIX = "hp_puzzle_analytics_attempt_v1:";
  const TRACKER_STARTED_AT = Date.now();
  const TERMINALS = new Set(["solved", "revealed", "unsolved"]);
  const SILENT_RESET_TYPES = new Set(["cryptogram", "kriss-kross", "sudoku-challenge"]);
  const FAILED_QUEUE_KEY = "hp_puzzle_analytics_failed_queue_v1";
  const MAX_STORED_KEYS = 1000;
  const persistentStorage = safeStorage("localStorage");
  const visitStorage = safeStorage("sessionStorage");

  function hostIsSuppressed(value) {
    const host = String(value || "").toLowerCase();
    return SUPPRESSED_HOSTS.some(blocked => host === blocked || host.endsWith(`.${blocked}`));
  }

  function urlIsSuppressed(value) {
    const raw = String(value || "").trim();
    if (!raw) return false;
    try {
      return hostIsSuppressed(new URL(raw, window.location.origin).hostname);
    } catch {
      return raw.toLowerCase().includes("cone-dinosaur-dht5.squarespace.com");
    }
  }

  function analyticsSuppressedForPage() {
    if (window.HARE_PUZZLE_ANALYTICS_DISABLED === true || window.HARE_PUZZLE_TEST_RELEASE) return true;
    if (/(?:^|\/)[^/]+-testing\/?$/.test(window.location.pathname || "")) return true;
    if (urlIsSuppressed(window.location.href) || urlIsSuppressed(document.referrer)) return true;

    try {
      const origins = Array.from(window.location.ancestorOrigins || []);
      if (origins.some(urlIsSuppressed)) return true;
    } catch {}

    try {
      if (window.parent && window.parent !== window && urlIsSuppressed(window.parent.location.href)) return true;
    } catch {}

    try {
      if (window.top && window.top !== window && urlIsSuppressed(window.top.location.href)) return true;
    } catch {}

    return false;
  }

  if (analyticsSuppressedForPage()) {
    window.HarePuzzleAnalytics = window.HarePuzzleAnalytics || {
      version: VERSION,
      disabled: true,
      track() {},
      recordEvent() {},
      trackEvent() {},
      logEvent() {},
      recordPuzzleEvent() {},
      trackPuzzleEvent() {}
    };
    return;
  }

  const PUZZLES = [
    {
      puzzleType: "word-scramble",
      aliases: ["word-scramble", "wordscramble", "word_scramble"],
      dataGlobals: ["HareWordScrambleData"],
      containers: ["hp-wordscramble-container"],
      storagePrefix: "hp2_wsc_",
      total(data) { return arrayLen(data.words) || arrayLen(data.entries) || arrayLen(data.items); },
      completed(state) { return uniqueCount([...(state.solvedWords || []), ...(state.revealedWords || [])]); },
      hints(state) { return boolCount(state.showHint1) + boolCount(state.showHint2) + number(state.hintsUsed); }
    },
    {
      puzzleType: "word-search",
      aliases: ["word-search", "wordsearch", "word_search"],
      dataGlobals: ["HareWordSearchData"],
      containers: ["hp-wordsearch-container"],
      storagePrefix: "hp2_ws_",
      total(data) { return arrayLen(data.words); },
      completed(state) { return uniqueCount(state.foundWords); }
    },
    {
      puzzleType: "kriss-kross",
      aliases: ["kriss-kross", "krisskross", "kriss_kross"],
      dataGlobals: ["HareKrissKrossData"],
      containers: ["hp-krisskross-container"],
      storagePrefix: "hp2_kx_",
      total(data) { return arrayLen(data.placements) || arrayLen(data.words); },
      completed(state) { return Object.values(state.assignments || {}).filter(Boolean).length || uniqueCount(state.placedWords); }
    },
    {
      puzzleType: "cryptogram",
      aliases: ["cryptogram"],
      dataGlobals: ["HareCryptogramData"],
      containers: ["hp-cryptogram-container"],
      storagePrefix: "hp2_cg_",
      total(data) { return uniqueLetters(data.puzzleText || data.ciphertext || data.quote || data.text).size; },
      completed(state) { return state.solved || state.revealed ? 100 : Object.keys(state.mappings || {}).filter(key => state.mappings[key]).length; },
      hints(state) { return uniqueCount(state.revealedLetters); }
    },
    {
      puzzleType: "wordflower",
      aliases: ["wordflower", "word-flower", "word_flower"],
      dataGlobals: ["HareWordFlowerData"],
      containers: ["hp-wordflower-container"],
      storagePrefix: "hp2_wf_",
      total(data) { return arrayLen(data.allowedWords); },
      completed(state) { return uniqueCount([...(state.found || []), ...(state.revealedWords || [])]); },
      hints(state) { return number(state.hintsUsed); }
    },
    {
      puzzleType: "wordrow",
      aliases: ["wordrow"],
      dataGlobals: ["HareWordrowData"],
      containers: ["hp-wordrow-container"],
      storagePrefix: "hp2_wr_",
      total(data) { return number(data.maxGuesses) || 6; },
      completed(state) { return arrayLen(state.guesses); }
    },
    {
      puzzleType: "sudoku-challenge",
      aliases: ["sudoku-challenge", "daily-sudoku-challenge", "sudoku_challenge"],
      dataGlobals: ["HareSudokuChallengeData", "HareSudokuData"],
      containers: ["hp-sudoku-container"],
      storagePrefixes: ["hp2_sdc_"],
      matchesPage() {
        return Boolean(window.HareSudokuChallengeData) || /sudoku-challenge/i.test(window.location.pathname || "");
      },
      total(data, state, detail) { return sudokuEditableCount(data, detail); },
      completed(state) { return countSudokuFilledCells(state); },
      elapsed(state) { return Math.round(number(state.elapsed) / 1000); }
    },
    {
      puzzleType: "sudoku",
      aliases: ["sudoku", "regular-sudoku"],
      dataGlobals: ["HareSudokuData"],
      containers: ["hp-sudoku-container"],
      storagePrefixes: ["hp2_sd_easy_", "hp2_sd_medium_", "hp2_sd_hard_"],
      total(data, state, detail) { return sudokuEditableCount(data, detail); },
      completed(state) { return countSudokuFilledCells(state); },
      elapsed(state) { return Math.round(number(state.elapsed) / 1000); }
    },
    {
      puzzleType: "knights-knaves",
      aliases: ["knights-knaves", "knights-and-knaves", "knights_knaves"],
      dataGlobals: ["HareKnightsKnavesData"],
      containers: ["hp-knights-container"],
      storagePrefixes: ["hp2_knk_easy_", "hp2_knk_medium_", "hp2_knk_hard_"],
      total(data, state, detail) {
        const mode = String(detail.mode || data.defaultMode || "easy").toLowerCase();
        return arrayLen(data[mode]?.people);
      },
      completed(state) { return Object.keys(state.answers || {}).length; }
    }
  ];

  let sessionDedupe = readStoredObject(visitStorage, SESSION_DEDUPE_KEY);
  const pageSnapshots = new Set();
  const memoryAttempts = new Map();
  let detectTimer = 0;
  let lastDetectedPuzzleKey = "";

  function arrayLen(value) {
    return Array.isArray(value) ? value.length : 0;
  }

  function boolCount(value) {
    return value ? 1 : 0;
  }

  function number(value) {
    const parsed = Number(value || 0);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function uniqueCount(value) {
    return Array.isArray(value) ? new Set(value.filter(Boolean).map(String)).size : 0;
  }

  function uniqueLetters(value) {
    return new Set(String(value || "").toUpperCase().replace(/[^A-Z]/g, "").split(""));
  }

  function countSudokuFilledCells(state = {}) {
    const cells = Array.isArray(state.cells) ? state.cells : [];
    return cells.filter(cell => {
      if (!cell || typeof cell !== "object") return false;
      return String(cell.value || "").trim() !== "";
    }).length;
  }

  function sudokuEditableCount(data, detail) {
    const mode = detail.mode || (data.challenge ? "challenge" : data.defaultMode || "easy");
    const grid = data[mode]?.puzzle ?? data.puzzle;
    if (typeof grid === "string" && /^[0-9.]{81}$/.test(grid)) return [...grid].filter(c => c === "0" || c === ".").length;
    if (Array.isArray(grid)) {
      const cells = grid.flat();
      if (cells.length === 81) return cells.filter(c => c === 0 || c === "0" || c === "" || c === ".").length;
    }
    return 0; // Do not invent a denominator.
  }

  function clampPercent(value) {
    return Math.max(0, Math.min(100, Math.round(number(value))));
  }

  function safeStorage(name) {
    try {
      const storage = window[name];
      const testKey = "__hp_analytics_storage_test__";
      storage.setItem(testKey, "1");
      storage.removeItem(testKey);
      return storage;
    } catch {
      const memory = {};
      return {
        getItem(key) { return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null; },
        setItem(key, value) { memory[key] = String(value); },
        removeItem(key) { delete memory[key]; }
      };
    }
  }

  function readStoredObject(storage, key) {
    try {
      const value = JSON.parse(storage.getItem(key) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  }

  function writeStoredObject(storage, key, value) {
    try {
      const entries = Object.entries(value || {});
      const limited = entries.length > MAX_STORED_KEYS
        ? Object.fromEntries(entries.slice(entries.length - MAX_STORED_KEYS))
        : value;
      storage.setItem(key, JSON.stringify(limited || {}));
    } catch {}
  }

  function createId(prefix = "") {
    const cryptoObj = window.crypto || window.msCrypto;
    const value = cryptoObj && typeof cryptoObj.randomUUID === "function"
      ? cryptoObj.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    return `${prefix}${value}`;
  }

  function getAnonymousId() {
    try {
      let id = persistentStorage.getItem(ANONYMOUS_ID_KEY);
      if (!id) {
        id = persistentStorage.getItem(LEGACY_ANONYMOUS_ID_KEY) || createId("hp-");
        persistentStorage.setItem(ANONYMOUS_ID_KEY, id);
      }
      return id;
    } catch {
      if (!window.__harePuzzleAnonymousId) window.__harePuzzleAnonymousId = createId("session-");
      return window.__harePuzzleAnonymousId;
    }
  }

  function getSessionId() {
    try {
      let id = visitStorage.getItem(SESSION_ID_KEY);
      if (!id) {
        id = createId("session-");
        visitStorage.setItem(SESSION_ID_KEY, id);
      }
      return id;
    } catch {
      if (!window.__harePuzzleSessionId) window.__harePuzzleSessionId = createId("session-");
      return window.__harePuzzleSessionId;
    }
  }

  function getCampaignData() {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("hp_analytics_test") === "1") {
        try { visitStorage.setItem("hp_puzzle_analytics_test_session_v1","1"); } catch {}
      }
      return {
        pagePath: `${url.pathname}${url.search}`,
        utmSource: url.searchParams.get("utm_source") || "",
        utmMedium: url.searchParams.get("utm_medium") || "",
        utmCampaign: url.searchParams.get("utm_campaign") || "",
        isTest: url.searchParams.get("hp_analytics_test") === "1" || visitStorage.getItem("hp_puzzle_analytics_test_session_v1") === "1"
      };
    } catch {
      return { pagePath: "", utmSource: "", utmMedium: "", utmCampaign: "", isTest: false };
    }
  }

  function getDeviceType() {
    const width = window.innerWidth || document.documentElement.clientWidth || 0;
    if (width && width < 768) return "mobile";
    if (width && width < 1024) return "tablet";
    return "desktop";
  }

  function pageUrlWithPuzzleId(pageUrl, puzzleId) {
    const id = String(puzzleId || "").trim();
    const raw = String(pageUrl || window.location.href || "");
    if (!id) return raw;

    try {
      const url = new URL(raw, window.location.origin);
      if (!url.searchParams.get("puzzle")) url.searchParams.set("puzzle", id);
      return url.href;
    } catch {
      return raw;
    }
  }

  function normalizeType(value) {
    const raw = String(value || "").trim().toLowerCase();
    const match = PUZZLES.find(item => item.aliases.includes(raw));
    return match ? match.puzzleType : raw;
  }

  function normalizeEventType(value) {
    const raw = String(value || "event").trim().toLowerCase().replace(/\s+/g, "_");
    const aliases = {
      puzzle_loaded: "loaded",
      puzzle_started: "started",
      puzzle_solved: "solved",
      puzzle_revealed: "revealed",
      completed: "solved"
    };
    return aliases[raw] || raw;
  }

  function getPuzzleDef(type) {
    const normalized = normalizeType(type);
    return PUZZLES.find(item => item.puzzleType === normalized || item.aliases.includes(normalized)) || null;
  }

  function getData(def) {
    if (!def) return {};
    for (const globalName of def.dataGlobals || []) {
      const data = window[globalName];
      if (data && typeof data === "object") return data;
    }
    return {};
  }

  function inferPuzzleDefFromPage() {
    return PUZZLES.find(def => {
      if (typeof def.matchesPage === "function" && !def.matchesPage()) return false;
      const hasData = (def.dataGlobals || []).some(name => window[name]);
      const hasContainer = (def.containers || []).some(id => document.getElementById(id));
      return hasData && hasContainer;
    }) || null;
  }

  function selectionMode(def, data = {}, detail = {}) {
    if (!def || !["sudoku", "knights-knaves"].includes(def.puzzleType)) return "";
    const keyMode = String(detail.storageKey || "").match(/^hp2_(?:sd|knk)_(easy|medium|hard)_/i)?.[1];
    const urlMode = new URL(window.location.href, window.location.origin).searchParams.get("mode");
    const mode = String(detail.mode || detail.difficulty || keyMode || urlMode || data.mode || data.defaultMode || "easy").toLowerCase();
    return ["easy", "medium", "hard"].includes(mode) ? mode : "easy";
  }

  function readSavedState(def, puzzleId, detail = {}, mode = "") {
    const prefixes = def?.storagePrefixes || [];
    const prefix = def?.storagePrefix || prefixes.find(p => mode && p.endsWith("_" + mode + "_")) || (prefixes.length === 1 ? prefixes[0] : "");
    const key = String(detail.storageKey || (prefix && puzzleId ? prefix + puzzleId : ""));
    if (key) {
      try {
        const core = window.HarePuzzleCore;
        const state = core?.getSavedState ? core.getSavedState(key, null) : JSON.parse(localStorage.getItem(key) || "null");
        if (state && typeof state === "object") return { state, key };
      } catch {}
    }
    return { state: detail.state && typeof detail.state === "object" ? detail.state : {}, key };
  }

  function classify(def, state, key, detail = {}) {
    const core = window.HarePuzzleCore;
    if (core?.getRecordStatus) return core.getRecordStatus(state, key || def.puzzleType);
    // Do not miscount older pages while the coordinated cutover is underway.
    const status = String(state.status || detail.puzzleStatus || detail.status || "").toLowerCase();
    if (def.puzzleType === "wordflower") {
      if (state.revealAllUsed || status === "revealed") return "revealed";
      if (state.completed || state.solved || ["complete", "completed", "solved"].includes(status)) return "solved";
    } else {
      if (state.revealed || state.revealAllUsed || status === "revealed") return "revealed";
      if (def.puzzleType === "wordrow" && (state.lost || ["finished", "lost", "unsolved"].includes(status)) && !state.solved) return "unsolved";
      if (state.solved || state.completed || ["complete", "completed", "solved"].includes(status)) return "solved";
    }
    const values = [state.mappings, state.answers, state.assignments, state.guesses, state.found, state.foundWords, state.revealedWords, state.solvedWords, state.usedLetterIds, state.foundPathKeys];
    const input = values.some(value => value && typeof value === "object" && Object.values(value).some(Boolean)) ||
      countSudokuFilledCells(state) > 0 || (Array.isArray(state.cells) && state.cells.some(c => c?.notes?.some(Boolean))) ||
      Boolean(state.current || state.currentGuess || state.usedAuthorHint || state.hintsUsed);
    return input ? "in-progress" : "not-started";
  }

  function progressPercent(def, data, state, detail, status) {
    if (status === "solved") return 100;
    if (status === "revealed" || status === "unsolved") return 0;
    const total = typeof def.total === "function" ? number(def.total(data, state, detail)) : 0;
    const completed = typeof def.completed === "function" ? number(def.completed(state, data, detail)) : 0;
    if (!total) return null;
    return Math.min(99, clampPercent((completed / total) * 100));
  }

  function engineVersionFromPage(def) {
    const slug = def?.puzzleType;
    if (!slug) return "";
    const names = [slug, slug === "wordflower" ? "word-flower" : slug];
    for (const script of Array.from(document.scripts || [])) {
      const filename = String(script.src || "").split("/").pop().split(/[?#]/)[0];
      if (names.some(n => filename.startsWith("hare-" + n + "-platform-engine-v"))) return filename.replace(/\.js$/, "");
    }
    return "";
  }

  // Only analytics-owned storage is written. No answers, puzzle state, or
  // fingerprints are transmitted; hashes are local change detectors only.
  function attemptKey(info) {
    return ATTEMPT_PREFIX + encodeURIComponent(JSON.stringify([
      info.test ? "test" : "live", getAnonymousId(), info.puzzleType, info.puzzleId, info.mode || "single"
    ]));
  }
  function readAttempt(info) {
    try {
      const key = attemptKey(info);
      if (memoryAttempts.has(key)) return {...memoryAttempts.get(key)};
      const entry = JSON.parse(persistentStorage.getItem(key) || "null");
      return entry && typeof entry === "object" ? entry : null;
    } catch { return null; }
  }
  function writeAttempt(info, entry) {
    const key = attemptKey(info);
    try { persistentStorage.setItem(key, JSON.stringify(entry)); memoryAttempts.delete(key); } catch { memoryAttempts.set(key,{...entry}); }
  }
  function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
    return value ?? null;
  }
  function fingerprint(state, status) {
    // Exclude clocks, timestamps, overlay state, selections, and UI-only saves.
    const fields = ["mappings","revealedLetters","usedAuthorHint","answers","assignments",
      "guesses","current","currentGuess","found","foundWords","foundPathKeys","revealedWords",
      "solvedWords","usedLetterIds","hintsUsed","wordLengthHintsUsed","firstLetterHintsUsed",
      "wordPatternHintsUsed","revealWordUsed","showHint1","showHint2"];
    const input = Object.fromEntries(fields.filter(k => state[k] !== undefined).map(k => [k, canonical(state[k])]));
    if (Array.isArray(state.cells)) input.cells = state.cells.map(c => [String(c?.value || ""), (c?.notes || []).map(Boolean)]);
    const value = JSON.stringify([status, input]);
    let hash = 2166136261;
    for (let i=0; i<value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(36);
  }
  function metrics(def, data, state, info, status, entry) {
    const percent = TERMINALS.has(status) && status !== "solved"
      ? (entry?.maxProgress ?? null) : progressPercent(def, data, state, info, status);
    // Only these engines expose an explicit persisted timer in milliseconds.
    const time = ["sudoku","sudoku-challenge"].includes(def.puzzleType) && typeof state.elapsed === "number"
      ? Math.max(0, Math.round(state.elapsed / 1000)) : null;
    // Word Flower has an explicit cumulative hint-use counter, but its terminal
    // compact record drops that counter. Keep the last observed value.
    const hints = def.puzzleType === "wordflower" && typeof state.hintsUsed === "number"
      ? Math.max(0, state.hintsUsed) : (entry?.maxHints ?? null);
    return { progressPercent: percent, elapsedSeconds: time, hintsUsed: hints };
  }
  function maxKnown(a,b) {
    const values = [a,b].filter(v => typeof v === "number" && Number.isFinite(v));
    return values.length ? Math.max(...values) : null;
  }
  function normalizeInfo(def, detail = {}) {
    if (!def) return null;
    const data = getData(def), puzzleId = String(detail.puzzleId || data.puzzleId || "");
    if (!puzzleId) return null;
    return { puzzleType: def.puzzleType, puzzleId,
      puzzleDate: detail.puzzleDate || data.puzzleDate || data.date || "",
      mode: selectionMode(def, data, detail), engineVersion: detail.engineVersion,
      test: getCampaignData().isTest };
  }
  function storeSnapshot(info, def, detail) {
    const { state, key } = readSavedState(def, info.puzzleId, detail, info.mode);
    const status = classify(def, state, key, detail), fp = fingerprint(state,status);
    let entry = readAttempt(info);
    if (!entry) {
      entry = { id:"", origin:status === "in-progress" ? "carried-in" : "new", blocked:TERMINALS.has(status), fp, status };
    } else {
      // Loading/restoring a previously finished state is not a new solve.
      if (TERMINALS.has(status) && !entry.terminal) entry.blocked = true;
      if ((entry.terminal || entry.blocked) && ["in-progress","not-started"].includes(status)) {
        // A restore outside the observed Start Over action: do not attribute to
        // the finished attempt. Mark as carried in, with no new start credit.
        entry = { id:"", origin:status === "in-progress" ? "carried-in" : "new", blocked:false };
      }
      if (!entry.id && status === "in-progress") entry.origin = "carried-in";
      entry.fp = fp; entry.status = status;
    }
    writeAttempt(info, entry);
    pageSnapshots.add(attemptKey(info));
    return entry;
  }
  function reportLoaded(info) {
    const key = "loaded|" + attemptKey(info);
    if (sessionDedupe[key]) return;
    sessionDedupe[key] = Date.now();
    writeStoredObject(visitStorage, SESSION_DEDUPE_KEY, sessionDedupe);
    transmit(info, "loaded", "loaded", null, {});
  }
  function trackLoaded(def, detail = {}) {
    const info = normalizeInfo(def, detail);
    if (!info || analyticsSuppressedForPage()) return;
    installResetObserver();
    storeSnapshot(info, def, detail);
    reportLoaded(info);
  }
  function trackReset(info) {
    const entry = readAttempt(info);
    // Close the old attempt, never create a fresh one merely by pressing Reset.
    if (entry?.id) transmit(info, "reset", "reset", entry, {progressPercent:entry.maxProgress ?? null, hintsUsed:entry.maxHints ?? null});
    writeAttempt(info, {id:"", origin:"new", blocked:false, fp:"", status:"not-started"});
    pageSnapshots.add(attemptKey(info));
  }
  function terminalStamp(state) {
    return Date.parse(state.solvedAt || state.completedAt || state.revealedAt || state.finishedAt || "");
  }
  function reportingDay() {
    try {
      const parts = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
      const p=Object.fromEntries(parts.map(x=>[x.type,x.value])); return p.year+"-"+p.month+"-"+p.day;
    } catch { return new Date().toISOString().slice(0,10); }
  }
  function observeState(def, detail = {}) {
    const info = normalizeInfo(def, detail);
    if (!info || analyticsSuppressedForPage()) return;
    if (typeof window.HarePuzzleCore?.getRecordStatus !== "function") return; // Do not infer play from an obsolete engine/core.
    installResetObserver();
    const action = String(detail.action || detail.status || "").toLowerCase();
    if (["loaded","load","init","mode-change","migration","restore"].includes(action)) {
      trackLoaded(def, detail); return;
    }
    reportLoaded(info);
    if (action === "reset") { trackReset(info); return; }
    const data = getData(def);
    const {state,key} = readSavedState(def, info.puzzleId, detail, info.mode);
    const status = classify(def,state,key,detail), fp = fingerprint(state,status);
    let entry = readAttempt(info);
    if (!pageSnapshots.has(attemptKey(info)) && !(TERMINALS.has(status) && terminalStamp(state) >= TRACKER_STARTED_AT)) {
      storeSnapshot(info,def,detail); return;
    }
    pageSnapshots.add(attemptKey(info));
    if (!entry) {
      // First notification can be a mount/timer save of old progress. Observe
      // the baseline conservatively. A newly timestamped result after tracker
      // startup is the exception (e.g. instant reveal before DOM polling).
      if (!TERMINALS.has(status) || !(terminalStamp(state) >= TRACKER_STARTED_AT)) {
        storeSnapshot(info,def,detail); return;
      }
      entry = {id:"",origin:"new",blocked:false,fp:"",status:"not-started"};
    }
    if (entry.fp === fp) return;
    entry.fp = fp; entry.status = status;
    if (entry.blocked || entry.terminal) { writeAttempt(info,entry); return; }
    if (status !== "in-progress" && !TERMINALS.has(status)) { writeAttempt(info,entry); return; }
    const measured = metrics(def,data,state,info,status,entry);
    entry.maxProgress = maxKnown(entry.maxProgress, measured.progressPercent);
    const hintIncrease = measured.hintsUsed !== null && measured.hintsUsed > (entry.maxHints ?? 0);
    entry.maxHints = maxKnown(entry.maxHints, measured.hintsUsed);
    const session = getSessionId();
    const first = !entry.id;
    const day = reportingDay();
    const resumed = !first && (entry.lastSession !== session || entry.lastDay !== day);
    if (first) {
      entry.id = createId("attempt-");
      entry.origin = entry.origin || "new";
      entry.milestone = 0;
    }
    entry.lastSession = session; entry.lastDay = day;
    if (TERMINALS.has(status)) entry.terminal = status;
    const milestone = Math.floor((measured.progressPercent || 0)/25)*25;
    const newMilestone = milestone > (entry.milestone || 0) && milestone < 100;
    const sendProgress = status === "in-progress" && (newMilestone || (hintIncrease && !first && !resumed));
    if (newMilestone) entry.milestone = milestone;
    // Persist before network dispatch; same tab/session reloads cannot re-emit.
    writeAttempt(info,entry);
    if (first || resumed) transmit(info, entry.origin === "carried-in" || resumed ? "resumed" : "started",
      "in-progress", entry, {...measured, progressPercent:TERMINALS.has(status) ? null : measured.progressPercent});
    if (TERMINALS.has(status)) transmit(info,status,status,entry,measured);
    else if (sendProgress) transmit(info,"progress",status,entry,measured);
  }
  function installResetObserver() {
    // The three v1.8 engines below clear the selected puzzle with Core's
    // removeSavedState but do not emit an explicit reset. Observe only a
    // successful, user-confirmed downgrade for the exact mounted puzzle.
    // The core source and return behavior remain unchanged.
    const core = window.HarePuzzleCore;
    const original = core?.removeSavedState;
    if (typeof original !== "function" || original.__hpAnalyticsResetObserver) return;
    const wrapped = function(storageKey,options,...rest) {
      const result = original.call(this,storageKey,options,...rest);
      try {
        if (result !== true || options?.allowDowngrade !== true || analyticsSuppressedForPage()) return result;
        const def = inferPuzzleDefFromPage();
        if (!def || !SILENT_RESET_TYPES.has(def.puzzleType)) return result;
        const info = normalizeInfo(def);
        if (!info) return result;
        const prefix = def.storagePrefix || def.storagePrefixes?.[0];
        if (String(storageKey) !== prefix + info.puzzleId) return result;
        trackReset(info);
      } catch {} // Analytics must never affect puzzle persistence.
      return result;
    };
    wrapped.__hpAnalyticsResetObserver = true;
    try { core.removeSavedState = wrapped; } catch {}
  }

  function readFailedQueue() {
    try {
      const value = JSON.parse(persistentStorage.getItem(FAILED_QUEUE_KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function writeFailedQueue(queue) {
    try {
      persistentStorage.setItem(FAILED_QUEUE_KEY, JSON.stringify((queue || []).slice(-100)));
    } catch {}
  }

  function enqueueFailed(payload) {
    const queue = readFailedQueue();
    if (!queue.some(item => item.eventId === payload.eventId)) queue.push(payload);
    writeFailedQueue(queue);
  }

  function send(payload, options = {}) {
    if (!ENDPOINT) return Promise.resolve(false);
    const body = JSON.stringify(payload);

    if (!options.skipBeacon) {
      try {
        if (navigator.sendBeacon) {
          const blob = new Blob([body], { type: "text/plain;charset=UTF-8" });
          if (navigator.sendBeacon(ENDPOINT, blob)) return Promise.resolve(true);
        }
      } catch {}
    }

    try {
      return fetch(ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        keepalive: true,
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body
      }).then(() => true).catch(() => {
        if (!options.fromQueue) enqueueFailed(payload);
        return false;
      });
    } catch {
      if (!options.fromQueue) enqueueFailed(payload);
      return Promise.resolve(false);
    }
  }

  async function flushFailedQueue() {
    if (!ENDPOINT || !navigator.onLine) return;
    const queue = readFailedQueue();
    if (!queue.length) return;

    const remaining = [];
    for (const payload of queue) {
      const sent = await send(payload, { skipBeacon: true, fromQueue: true });
      if (!sent) remaining.push(payload);
    }
    writeFailedQueue(remaining);
  }

  function transmit(info,eventType,status,entry,metrics) {
    if (!info || analyticsSuppressedForPage()) return;
    const def = getPuzzleDef(info.puzzleType), data = getData(def), campaign = getCampaignData();
    const payload = {
      eventType, puzzleType:info.puzzleType, puzzleId:info.puzzleId, puzzleDate:info.puzzleDate,
      status, elapsedSeconds:metrics.elapsedSeconds ?? null, progressPercent:metrics.progressPercent ?? null,
      hintsUsed:metrics.hintsUsed ?? null, revealed:eventType==="revealed", solved:eventType==="solved",
      pageUrl:pageUrlWithPuzzleId(window.location.href,info.puzzleId), deviceType:getDeviceType(),
      anonymousId:getAnonymousId(), engineVersion:String(info.engineVersion || data.engineVersion || engineVersionFromPage(def)),
      eventId:createId("event-"), clientAt:new Date().toISOString(), sessionId:getSessionId(),
      mode:info.mode, pagePath:campaign.pagePath, referrer:String(document.referrer || ""),
      utmSource:campaign.utmSource, utmMedium:campaign.utmMedium, utmCampaign:campaign.utmCampaign,
      trackerVersion:VERSION, isTest:Boolean(info.test), attemptId:entry?.id || "", attemptOrigin:entry?.origin || ""
    };
    send(payload);
  }
  function track(raw = {}) {
    if (analyticsSuppressedForPage()) return;
    const def = getPuzzleDef(raw.puzzleType);
    const event = normalizeEventType(raw.eventType || raw.eventName || raw.event);
    if (!def) return;
    // Direct event APIs remain available, but gameplay must be confirmed by
    // the canonical saved-state listener; old Word Search emits "started"
    // even before an invalid selection or a cancelled reveal.
    if (event === "loaded") trackLoaded(def,raw);
    else if (event === "reset") observeState(def,{...raw,action:"reset"});
    else if (["started","progress","solved","revealed","unsolved"].includes(event)) observeState(def,{...raw,action:event});
  }
  function handleStateChange(event) {
    if (analyticsSuppressedForPage()) return;
    const detail = event?.detail || {};
    const def = getPuzzleDef(detail.puzzleType) || inferPuzzleDefFromPage();
    if (def) observeState(def,detail);
  }

  function detectLoaded(attempt = 1) {
    installResetObserver();
    const def = inferPuzzleDefFromPage();
    if (def) {
      const data = getData(def);
      const key = `${def.puzzleType}|${data.puzzleId || ""}|${selectionMode(def, data)}`;
      if (data.puzzleId && key !== lastDetectedPuzzleKey) {
        lastDetectedPuzzleKey = key;
        trackLoaded(def);
      }
    }
    if (!def && attempt < 40) {
      window.setTimeout(() => detectLoaded(attempt + 1), 250);
    }
  }

  function scheduleDetectLoaded() {
    window.clearTimeout(detectTimer);
    detectTimer = window.setTimeout(() => detectLoaded(), 50);
  }

  function instrumentHistory() {
    ["pushState", "replaceState"].forEach(method => {
      const original = window.history && window.history[method];
      if (typeof original !== "function" || original.__hareAnalyticsWrapped) return;
      const wrapped = function (...args) {
        const result = original.apply(this, args);
        scheduleDetectLoaded();
        return result;
      };
      wrapped.__hareAnalyticsWrapped = true;
      window.history[method] = wrapped;
    });
  }

  window.HarePuzzleAnalytics = {
    version: VERSION,
    track,
    recordEvent: track,
    trackEvent: track,
    logEvent: track,
    recordPuzzleEvent: track,
    trackPuzzleEvent: track
  };

  window.addEventListener("hare:puzzle-state-change", handleStateChange);
  window.addEventListener("hare:puzzle-event", event => {
    const detail = event?.detail || {};
    const kind = normalizeEventType(detail.eventType || detail.eventName || detail.event);
    if (kind === "loaded" || kind === "reset") track({...detail,eventType:kind});
  });

  window.addEventListener("hare:puzzle-loaded", event => {
    const detail = event?.detail || {};
    const def = getPuzzleDef(detail.puzzleType) || inferPuzzleDefFromPage();
    if (def) trackLoaded(def, detail);
  });
  window.addEventListener("popstate", scheduleDetectLoaded);
  window.addEventListener("hashchange", scheduleDetectLoaded);
  window.addEventListener("online", flushFailedQueue);
  instrumentHistory();

  if (typeof MutationObserver === "function") {
    const observer = new MutationObserver(scheduleDetectLoaded);
    const observe = () => {
      if (document.body) observer.observe(document.body, { childList: true, subtree: true });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observe, { once: true });
    else observe();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => detectLoaded(), { once: true });
  } else {
    detectLoaded();
  }
  flushFailedQueue();
})();
