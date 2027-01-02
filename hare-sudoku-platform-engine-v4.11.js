/*
 * Hare Publishing puzzle engine
 * Version: 4.11
 * Date: 2027-01-02
 * Supersedes: hare-sudoku-platform-engine-v4.10.js
 * Changes: native vector icons at render time; preserve gameplay, state, analytics and public APIs.
 * Previous update: recovery-aware save handling remains intact.
 */
/* =========================================================
   HARE PUBLISHING SUDOKU PLATFORM ENGINE
   Version 4.11

   Platform version of the unified Sudoku engine.
   - Receives one Sudoku puzzle set from the platform page
   - Supports Easy, Medium, and Hard modes
   - Defaults to Easy in code
   - Preserves existing production localStorage keys:
     hp2_sd_easy_, hp2_sd_medium_, hp2_sd_hard_
   - Emits shared Hare Puzzle Platform state-change events
   ========================================================= */

window.HareSudokuPlatformEngine = {
  init({
    containerId = "hp-sudoku-container",
    dataId = "hp-sudoku-data",
    dataObject = window.HareSudokuData,
    pageMode
  } = {}) {
    // Hare Publishing vector icons: rendered with the owning markup, not repaired later.
    const hpGameIconPaths = Object.freeze({
      "beenhere": "<path d=\"M4.5 4h15v10l-7.5 6-7.5-6V4Z\"/><path d=\"m8 11 3 3 5-5\"/>",
      "celebration": "<path d=\"m4 20 3.5-12 8.5 8.5L4 20ZM12 5l2-2m3 5 3-1m-2 5 3 1M10 8l2-2m3 3 2-2M18 3v2m-1-1h2\"/><path d=\"M7 15l2 2\"/>",
      "close": "<path d=\"m6 6 12 12M18 6 6 18\"/>",
      "local_fire_department": "<path d=\"M12 22c-4.4 0-7-3.2-7-7 0-3 1.9-5.6 4-7.6-.2 2.2 1.1 3.1 2 3.6C10 6.3 13.8 3.7 14.2 2c2.8 3.1 4.8 6.9 4.8 12.1 0 4.6-2.8 7.9-7 7.9Z\"/><path d=\"M12 22c-1.8 0-3-1.4-3-3.1 0-1.4 1.2-2.8 3-4.5 1.8 1.7 3 3.1 3 4.5 0 1.7-1.2 3.1-3 3.1Z\"/>",
      "pending_actions": "<rect x=\"5\" y=\"5\" width=\"12\" height=\"16\" rx=\"2\"/><rect x=\"8\" y=\"3\" width=\"6\" height=\"4\" rx=\"1\"/><path d=\"M8 10h5m-5 3h3\"/><circle cx=\"17.5\" cy=\"16.5\" r=\"4.5\" fill=\"white\"/><path d=\"M17.5 14v2.5l1.5 1\"/>",
      "trophy": "<path d=\"M8 3h8v5a4 4 0 0 1-8 0V3ZM8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4M12 12v5m-4 4h8m-7 0v-4h6v4\"/>",
      "visibility": "<path d=\"M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
    });
    function hpGameIcon(name) {
      const path = Object.hasOwn(hpGameIconPaths, name) ? hpGameIconPaths[name] : "";
      return `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="display:inline-block;vertical-align:middle;flex:none;max-width:none;width:1em;height:1em">${path}</svg>`;
    }

    const container = document.getElementById(containerId);

    if (!container) {
      console.error("HareSudokuPlatformEngine: puzzle container missing.");
      return;
    }

    // Safety guard: this production engine should only mount the new unified Sudoku container.
    // It must not initialize older live Daily Sudoku Challenge or Regular Sudoku posts.
    if (!container.classList.contains("hp-sudoku")) {
      console.warn("HareSudokuPlatformEngine: container is not marked hp-sudoku. Skipping mount.");
      return;
    }

    // If this same platform container is being re-used for in-page puzzle navigation,
    // clean up the previous engine instance before mounting the next one. Without this,
    // click handlers stack up after several in-page loads and browser confirm dialogs
    // can appear to flash or require multiple clicks.
    if (typeof container.__hpSudokuPlatformCleanup === "function") {
      try {
        container.__hpSudokuPlatformCleanup();
      } catch (err) {
        console.warn("HareSudokuPlatformEngine: previous instance cleanup failed.", err);
      }
    }

    if (container.dataset.hpSudokuMounted === "true") {
      delete container.dataset.hpSudokuMounted;
    }

    container.dataset.hpSudokuMounted = "true";

    const mount = container.querySelector(".hp-mount");
    if (!mount) {
      console.error("HareSudokuPlatformEngine: .hp-mount element missing inside puzzle container.");
      return;
    }

    const yearEl = document.getElementById("hp-year");
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    const ICON_BASE_URL = "https://cdn.jsdelivr.net/gh/harepublishing/harepublishing-puzzles@images-v1.8/icons/";
    const KEYPAD_ICON_BASE_URL = "https://cdn.jsdelivr.net/gh/harepublishing/harepublishing-puzzles@images-v2.0/icons/";
    const KEYPAD_NOTES_OFF_ICON = `${KEYPAD_ICON_BASE_URL}notes-off-button.svg`;
    const KEYPAD_NOTES_ON_ICON = `${KEYPAD_ICON_BASE_URL}notes-on-button.svg`;
    const KEYPAD_ERASE_ICON = `${KEYPAD_ICON_BASE_URL}erase-button.svg`;
    const KEYPAD_UNDO_ICON = `${KEYPAD_ICON_BASE_URL}undo-button.svg`;
    const HELP_BUTTON_ICON = `${ICON_BASE_URL}help-button.svg`;
    const TIMER_PLAY_ICON = `${ICON_BASE_URL}timer-play-button.svg`;
    const TIMER_PAUSE_ICON = `${ICON_BASE_URL}timer-pause-button.svg`;
    const NOTES_OFF_ICON = `${ICON_BASE_URL}notes-off-button.svg`;
    const NOTES_ON_ICON = `${ICON_BASE_URL}notes-on-button.svg`;
    const ERASE_BUTTON_ICON = `${ICON_BASE_URL}erase-button.svg`;
    const TOOLS_CLOSED_ICON = `${ICON_BASE_URL}toolbar-closed-button.svg`;
    const TOOLS_OPEN_ICON = `${ICON_BASE_URL}toolbar-open-button.svg`;

    const dataEl = document.getElementById(dataId);
    let pageData = dataObject || null;

    if (!pageData && dataEl) {
      try {
        pageData = JSON.parse(dataEl.textContent || "{}");
      } catch (err) {
        console.error("HareSudokuPlatformEngine: puzzle data block contains invalid JSON.", err);
      }
    }

    const LINK_MORE_ONLINE = "https://harepublishing.com/online-puzzles";
    const LINK_SHOP = "https://harepublishing.com/shop";
    const Core = window.HarePuzzleCore || null;
    const DEFAULT_MODE = "easy";
    const PUZZLE_TYPE = "sudoku";

    // Use the actual page area, not access grants (e.g. a public free-access
    // promotion). The wrapper supplies its existing pageMode; retain a safe
    // pathname fallback for callers using the backward-compatible alias.
    const memberPath = String(window.HARE_SUDOKU_MEMBER_PLAY_URL || "/sudoku-member").replace(/\/+$/, "");
    const isMemberPage = pageMode === "member" || (
      pageMode == null && String(window.location.pathname || "").replace(/\/+$/, "") === memberPath
    );

    const SUDOKU_MODE_ORDER = ["easy", "medium", "hard"];

    const MODE_META = {
      easy: {
        mode: "easy",
        label: "Easy Sudoku",
        boardAria: "Easy Sudoku Board",
        schemaName: () => `Easy Sudoku Puzzle`,
        schemaDescription: "Play and solve an easy Sudoku puzzle by Hare Publishing. Includes notes, timer, checking, hints, reveal, and progress saving.",
        solvedTitle: "You Solved the Easy Sudoku Puzzle!",
        solvedStat: "Easy Sudoku Solved! 🎉 ",
        solvedText: "Congratulations — you did it! Try another difficulty in this Sudoku set, or explore more free online puzzles.",
        revealedText: "Here is the completed Easy Sudoku puzzle. Try another difficulty in this Sudoku set, or explore more free online puzzles.",
        footer: "Hare Publishing • Easy Sudoku",
        shareTitle: () => `Easy Sudoku — Hare Publishing`,
        shareSolvedText: (id, time) => `I solved Easy Sudoku #${id} in ${time}!`,
        shareRevealedText: () => `I revealed the answer for Easy Sudoku at Hare Publishing.`,
        sharePlayingText: () => `I’m playing Easy Sudoku #${id || ""} at Hare Publishing!`,
        saveKeyPrefix: "hp2_sd_easy_"
      },

      medium: {
        mode: "medium",
        label: "Medium Sudoku",
        boardAria: "Medium Sudoku Board",
        schemaName: () => `Medium Sudoku Puzzle`,
        schemaDescription: "Play and solve a medium Sudoku puzzle by Hare Publishing. Includes notes, timer, checking, hints, reveal, and progress saving.",
        solvedTitle: "You Solved the Medium Sudoku Puzzle!",
        solvedStat: "Medium Sudoku Solved! 🎉 ",
        solvedText: "Congratulations — you did it! Try another difficulty in this Sudoku set, or explore more free online puzzles.",
        revealedText: "Here is the completed Medium Sudoku puzzle. Try another difficulty in this Sudoku set, or explore more free online puzzles.",
        footer: "Hare Publishing • Medium Sudoku",
        shareTitle: () => `Medium Sudoku — Hare Publishing`,
        shareSolvedText: (id, time) => `I solved Medium Sudoku #${id} in ${time}!`,
        shareRevealedText: () => `I revealed the answer for Medium Sudoku at Hare Publishing.`,
        sharePlayingText: () => `I’m playing Medium Sudoku #${id || ""} at Hare Publishing!`,
        saveKeyPrefix: "hp2_sd_medium_"
      },

      hard: {
        mode: "hard",
        label: "Hard Sudoku",
        boardAria: "Hard Sudoku Board",
        schemaName: () => `Hard Sudoku Puzzle`,
        schemaDescription: "Play and solve a hard Sudoku puzzle by Hare Publishing. Includes notes, timer, checking, hints, reveal, and progress saving.",
        solvedTitle: "You Solved the Hard Sudoku Puzzle!",
        solvedStat: "Hard Sudoku Solved! 🎉 ",
        solvedText: "Congratulations — you did it! Try another difficulty in this Sudoku set, or explore more free online puzzles.",
        revealedText: "Here is the completed Hard Sudoku puzzle. Try another difficulty in this Sudoku set, or explore more free online puzzles.",
        footer: "Hare Publishing • Hard Sudoku",
        shareTitle: () => `Hard Sudoku — Hare Publishing`,
        shareSolvedText: (id, time) => `I solved Hard Sudoku #${id} in ${time}!`,
        shareRevealedText: () => `I revealed the answer for Hard Sudoku at Hare Publishing.`,
        sharePlayingText: () => `I’m playing Hard Sudoku #${id || ""} at Hare Publishing!`,
        saveKeyPrefix: "hp2_sd_hard_"
      },

    };

    function escapeHtml(str) {
      return String(str).replace(/[&<>"']/g, s => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[s]));
    }


    function formatPuzzleDate(value) {
      const raw = String(value || "").trim();
      if (!raw) return "";

      // Treat YYYY-MM-DD as a local date so it does not shift by timezone.
      const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const date = match
        ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
        : new Date(raw);

      if (Number.isNaN(date.getTime())) return raw;

      return date.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric"
      });
    }

    function showConfigError(message) {
      mount.innerHTML = `
        <div class="hp-panel" style="border:1px solid #ED1B24; background:#fff5f5; color:#8a1c1c; padding:18px; border-radius:12px; text-align:center;">
          <strong>Sudoku Configuration Error:</strong><br>
          ${escapeHtml(message)}
        </div>
      `;
    }

    function normalizeGrid(value) {
      return String(value || "").trim().replace(/0/g, ".");
    }

    function isValidPuzzleString(value) {
      return /^[1-9.]{81}$/.test(value);
    }

    function isValidSolutionString(value) {
      return /^[1-9]{81}$/.test(value);
    }

    function buildPuzzlesFromData(data) {
      if (!data || typeof data !== "object") return null;
      const source = data.puzzles || data.PUZZLES || data;
      const sharedPuzzleId = String(data.puzzleId || data.id || "").trim();
      const result = {};

      SUDOKU_MODE_ORDER.forEach(mode => {
        const item = source[mode];
        if (!item) return;

        const puzzleId = String(item.puzzleId || item.id || sharedPuzzleId || "").trim();
        const puzzle = normalizeGrid(item.puzzle);
        const solution = normalizeGrid(item.solution);

        result[mode] = {
          ...MODE_META[mode],
          puzzleId,
          puzzle,
          solution
        };
      });

      return result;
    }

    const PUZZLES = buildPuzzlesFromData(pageData);

    if (!PUZZLES) {
      showConfigError("Puzzle data is missing. Add window.HareSudokuData before loading the Sudoku engine.");
      return;
    }

    const availableModes = SUDOKU_MODE_ORDER.filter(mode => PUZZLES[mode]);
    if (!availableModes.length) {
      showConfigError("At least one Sudoku puzzle is required. Add easy, medium, or hard puzzle data.");
      return;
    }

    for (const mode of availableModes) {
      const cfg = PUZZLES[mode];
      if (!cfg.puzzleId) {
        showConfigError(`${cfg.label} is missing a puzzleId.`);
        return;
      }
      if (!isValidPuzzleString(cfg.puzzle)) {
        showConfigError(`${cfg.label} #${cfg.puzzleId} must have an 81-character puzzle string using digits 1-9, with 0 or periods for blanks.`);
        return;
      }
      if (!isValidSolutionString(cfg.solution)) {
        showConfigError(`${cfg.label} #${cfg.puzzleId} must have an 81-character solution string using digits 1-9 only.`);
        return;
      }
    }

    const requestedDefaultMode = String(dataObject.defaultMode || DEFAULT_MODE).toLowerCase();
    const defaultMode = availableModes.includes(requestedDefaultMode)
      ? requestedDefaultMode
      : (availableModes.includes(DEFAULT_MODE) ? DEFAULT_MODE : availableModes[0]);

    const hasMultipleModes = availableModes.length > 1;

    // =========================================================
    // STATE HELPERS
    // =========================================================
    const defaultState = () => ({
      cells: Array.from({ length: 81 }, () => ({ value: "", notes: Array(9).fill(false) })),
      elapsed: 0,
      running: false,
      solved: false,
      revealed: false,
      solvedAt: "",
      revealedAt: "",
      overlaySeen: false,
      history: []
    });

    const modesNeedingCompactMigration = new Set();

    function getSaveKey(mode) {
      const cfg = PUZZLES[mode];
      return `${cfg.saveKeyPrefix}${cfg.puzzleId}`;
    }

    function getCompletedCells(mode) {
      const cfg = PUZZLES[mode];
      return Array.from({ length: 81 }, (_, index) => ({
        value: cfg.puzzle[index] === "." ? cfg.solution[index] : "",
        notes: Array(9).fill(false)
      }));
    }

    function loadState(mode) {
      try {
        const parsed = Core?.getSavedState ? Core.getSavedState(getSaveKey(mode), null) : JSON.parse(localStorage.getItem(getSaveKey(mode)) || "null");
        const merged = parsed ? { ...defaultState(), ...parsed } : defaultState();

        // Always reopen/return to the puzzle in a paused state.
        // The timer starts again when the player presses Play or selects a cell.
        merged.running = false;

        if (typeof merged.revealed !== "boolean") merged.revealed = false;
        if (typeof merged.overlaySeen !== "boolean") merged.overlaySeen = false;
        if (typeof merged.solvedAt !== "string") merged.solvedAt = "";
        if (typeof merged.revealedAt !== "string") merged.revealedAt = "";
        if (merged.solved || merged.revealed) {
          // Finished boards are reconstructed from the puzzle's bundled solution.
          // The solution never needs to remain in browser storage.
          merged.cells = getCompletedCells(mode);
          merged.history = [];
          if (Array.isArray(parsed?.cells)) modesNeedingCompactMigration.add(mode);
        } else {
          if (!Array.isArray(merged.cells) || merged.cells.length !== 81) merged.cells = defaultState().cells;
          merged.cells = merged.cells.map(cell => ({
            value: String(cell?.value || ""),
            notes: Array.isArray(cell?.notes) && cell.notes.length === 9 ? cell.notes : Array(9).fill(false)
          }));
          if (!Array.isArray(merged.history)) merged.history = [];
          merged.history = merged.history.slice(-50);
        }
        return merged;
      } catch {
        return defaultState();
      }
    }

    function getPersistableState(state) {
      const cleanState = { ...defaultState(), ...state };

      // IMPORTANT:
      // The permanent save record must stay small and compatible with the
      // older HareRegularSudokuEngine. The old engine saves only puzzle state,
      // not the full undo history. Saving the advanced engine's 50-step history
      // inside hp2_sd_easy_ / hp2_sd_medium_ / hp2_sd_hard_ can exceed browser
      // localStorage limits on Squarespace pages, causing setItem() to fail.
      // When that happens, the puzzle appears to remember progress only until
      // the visitor leaves the page.
      delete cleanState.history;

      cleanState.running = Boolean(cleanState.running);
      cleanState.solved = Boolean(cleanState.solved);
      cleanState.revealed = Boolean(cleanState.revealed);
      cleanState.overlaySeen = Boolean(cleanState.overlaySeen);
      cleanState.elapsed = Number(cleanState.elapsed) || 0;
      cleanState.solvedAt = typeof cleanState.solvedAt === "string" ? cleanState.solvedAt : "";
      cleanState.revealedAt = typeof cleanState.revealedAt === "string" ? cleanState.revealedAt : "";

      if (cleanState.solved || cleanState.revealed) {
        // Completion records keep only the result metadata. The board can always
        // be rebuilt from the puzzle and solution already loaded by the page.
        delete cleanState.cells;
      } else {
        if (!Array.isArray(cleanState.cells) || cleanState.cells.length !== 81) {
          cleanState.cells = defaultState().cells;
        }

        cleanState.cells = cleanState.cells.map(cell => ({
          value: String(cell?.value || ""),
          notes: Array.isArray(cell?.notes) && cell.notes.length === 9 ? cell.notes.map(Boolean) : Array(9).fill(false)
        }));
      }

      return cleanState;
    }

    function saveState(mode, state, { refreshBackup = false } = {}) {
      try {
        const storageKey = getSaveKey(mode);
        const data = getPersistableState(state);
        if (Core?.setSavedState) {
          if (!Core.setSavedState(storageKey, data)) return false;
          if (refreshBackup && !Core.getRecordStatus) Core.setSavedState(storageKey, data);
        } else {
          const serialized = JSON.stringify(data);
          localStorage.setItem(storageKey, serialized);
          if (refreshBackup) localStorage.setItem(storageKey, serialized);
        }
        return true;
      } catch (err) {
        console.warn("HareSudokuPlatformEngine: unable to save puzzle progress.", err);
        return false;
      }
    }

    const states = {};
    availableModes.forEach(mode => {
      states[mode] = loadState(mode);
    });

    // Silently migrate older completed records. Do not emit a solve/reveal event:
    // migration must never add another completion to statistics or analytics.
    modesNeedingCompactMigration.forEach(mode => {
      saveState(mode, states[mode], { refreshBackup: true });
    });

    let currentMode = defaultMode;
    let selected = null;
    let notesOn = false;
    let hintsOn = false;
    let checkOn = false;
    let timerInterval = null;
    let lastTick = Date.now();
    let saveTick = 0;
    const SAVE_EVERY = 10;

    let boardEl = null;
    let statEl = null;
    let completionStatusEl = null;
    let timerEl = null;
    let timerToggleBtn = null;
    let timerToggleIcon = null;
    let notesBtn = null;
    let notesToggleIcon = null;
    let undoBtn = null;
    let overlayEl = null;
    let badgeIdEl = null;
    let badgeTimeEl = null;
    let overlayIconEl = null;
    let overlayStatusEl = null;
    let overlayTitleEl = null;
    let overlayTextEl = null;
    let overlayStatsEl = null;
    let overlayNextPanelEl = null;
    let overlayFooterEl = null;
    let helpOverlayEl = null;
    let hintsBtn = null;
    let checkToggleBtn = null;
    let toolsToggleBtn = null;
    let toolsToggleIcon = null;
    let toolsTrayEl = null;
    let cells = [];
    let toolsOpen = false;

    // A fresh or reloaded board still starts on first interaction, as before.
    // This flag is only for a deliberate interruption of an active puzzle.
    let pausePanelActive = false;
    let pausePanelEl = null;
    let pauseResumeBtn = null;
    let pauseFocusReturn = null;
    let pauseBlockedEls = [];

    let mountClickHandler = null;
    let notesClickHandler = null;
    let overlayClickHandler = null;
    let keydownHandler = null;
    let beforeUnloadHandler = null;
    let visibilityChangeHandler = null;
    let resizeHandler = null;

    function getConfig() {
      return PUZZLES[currentMode];
    }

    function getState() {
      return states[currentMode];
    }

    function getModeStatus(mode = currentMode) {
      const state = states[mode] || defaultState();
      const hasCells = Array.isArray(state.cells) && state.cells.some(cell => String(cell?.value || "").trim());
      const hasNotes = Array.isArray(state.cells) && state.cells.some(cell => Array.isArray(cell?.notes) && cell.notes.some(Boolean));

      if (state.solved) return "solved";
      if (state.revealed) return "revealed";
      if (hasCells || hasNotes || Number(state.elapsed || 0) > 0) return "in-progress";
      return "not-started";
    }

    function hasPersistableProgress(state = getState()) {
      if (state.solved || state.revealed) return true;
      if (Number(state.elapsed || 0) > 0) return true;
      return Array.isArray(state.cells) && state.cells.some(cell =>
        String(cell?.value || "").trim() ||
        (Array.isArray(cell?.notes) && cell.notes.some(Boolean))
      );
    }

    function emitSudokuStateChange(mode = currentMode, action = "save") {
      const cfg = PUZZLES[mode];
      if (!cfg) return;

      const detail = {
        puzzleType: PUZZLE_TYPE,
        puzzleId: cfg.puzzleId,
        mode,
        storageKey: `${cfg.saveKeyPrefix}${cfg.puzzleId}`,
        status: getModeStatus(mode),
        action
      };

      if (Core && typeof Core.emitStateChange === "function") {
        Core.emitStateChange(detail);
      } else {
        window.dispatchEvent(new CustomEvent("hare:puzzle-state-change", { detail }));
        window.dispatchEvent(new CustomEvent("hare:sudoku-state-change", { detail }));
      }
    }

    function saveCurrentState(action = "save") {
      saveState(currentMode, getState());
      emitSudokuStateChange(currentMode, action);
    }

    function saveCompletedState(action) {
      saveState(currentMode, getState(), { refreshBackup: true });
      emitSudokuStateChange(currentMode, action);
    }

    function formatTime(ms) {
      const s = Math.max(0, Math.floor(ms / 1000));
      return new Date(s * 1000).toISOString().substr(11, 8);
    }

    function getPuzzleDisplayName(cfg = getConfig()) {
      const id = String(cfg?.puzzleId || "").trim();
      const baseName = cfg?.label || "Sudoku";
      return id ? `${baseName} #${id}` : baseName;
    }

    function getShareMessage(cfg, state) {
      const displayName = getPuzzleDisplayName(cfg);

      if (state.solved) {
        return `I solved ${displayName} in ${formatTime(state.elapsed)}!`;
      }

      if (state.revealed) {
        return `I revealed the answer for ${displayName} at Hare Publishing.`;
      }

      return `I’m playing ${displayName}!`;
    }


    function updateCompletionStatus() {
      if (!completionStatusEl) return;

      const cfg = getConfig();
      const state = getState();
      const displayName = getPuzzleDisplayName(cfg);

      completionStatusEl.classList.remove("show", "solved", "revealed");
      completionStatusEl.setAttribute("aria-hidden", "true");
      completionStatusEl.textContent = "";

      if (state.solved) {
        completionStatusEl.textContent = `🏆 Solved • ${displayName}`;
        completionStatusEl.classList.add("show", "solved");
        completionStatusEl.setAttribute("aria-hidden", "false");
        return;
      }

      if (state.revealed) {
        completionStatusEl.textContent = `✓ Revealed • ${displayName}`;
        completionStatusEl.classList.add("show", "revealed");
        completionStatusEl.setAttribute("aria-hidden", "false");
      }
    }

    function getSelectedCellText(index = selected) {
      if (index === null || index === undefined || index < 0) return "Tap a cell to begin";
      const row = Math.floor(index / 9) + 1;
      const col = (index % 9) + 1;
      return `Selected: Row ${row}, Col ${col}`;
    }

    function getPeerIndexes(index) {
      const peers = new Set();
      const row = Math.floor(index / 9);
      const col = index % 9;
      const boxRow = Math.floor(row / 3) * 3;
      const boxCol = Math.floor(col / 3) * 3;

      for (let i = 0; i < 9; i++) {
        peers.add(row * 9 + i);
        peers.add(i * 9 + col);
      }

      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          peers.add((boxRow + r) * 9 + boxCol + c);
        }
      }

      peers.delete(index);
      return Array.from(peers);
    }

    function removePeerNotesForValue(index, num) {
      const state = getState();
      const noteIndex = num - 1;

      getPeerIndexes(index).forEach(peerIndex => {
        const peer = state.cells[peerIndex];
        if (!peer?.notes?.[noteIndex]) return;

        peer.notes[noteIndex] = false;
        renderCell(peerIndex);
      });
    }

    function isFinished() {
      const state = getState();
      return state.solved || state.revealed;
    }

    function pauseTimer(saveNow = false) {
      const state = getState();

      if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
      }

      if (state.running) {
        const now = Date.now();
        state.elapsed += (now - lastTick);
        lastTick = now;
        state.running = false;
        updateTimerUI();
        if (saveNow) saveCurrentState();
      }
    }

    function focusPausePanel() {
      if (!pausePanelActive || !pauseResumeBtn?.isConnected || document.visibilityState === "hidden") return;
      pauseResumeBtn.focus({ preventScroll: true });
      {
        // On phones, the timer buttons are below the board. Bring Resume into
        // view without a sudden animated jump or scrolling the whole page on
        // wider screens where the board is already visible.
        const card = pausePanelEl.querySelector(".hp-pause-card");
        const target = card?.getBoundingClientRect().height <= window.innerHeight
          ? card : pauseResumeBtn;
        const rect = target.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight) {
          target.scrollIntoView({ behavior: "instant", block: "center" });
        }
      }
    }

    function showPausePanel() {
      if (isFinished() || pausePanelActive || !pausePanelEl?.isConnected) return;

      pauseFocusReturn = container.contains(document.activeElement) ? document.activeElement : null;
      pausePanelActive = true;

      // Help is secondary to an interrupted game. Do not stack two dialogs.
      helpOverlayEl?.classList.remove("on");
      helpOverlayEl?.setAttribute("aria-hidden", "true");

      pausePanelEl.hidden = false;
      boardEl.closest(".hp-col-left")?.classList.add("hp-is-paused");
      focusPausePanel();

      // Conceal and disable the board, difficulty tabs and all gameplay controls.
      // The page's other navigation remains available (this is an in-game,
      // non-modal dialog, not a page-wide modal).
      pauseBlockedEls.forEach(el => {
        el.inert = true;
      });
    }

    function hidePausePanel() {
      pausePanelActive = false;
      if (pausePanelEl) pausePanelEl.hidden = true;
      boardEl?.closest(".hp-col-left")?.classList.remove("hp-is-paused");
      pauseBlockedEls.forEach(el => {
        el.inert = false;
      });
    }

    function pausePuzzle() {
      if (!getState().running || isFinished() || pausePanelActive) return;
      // Exactly the existing manual pause save/event; no new analytics event.
      pauseTimer(true);
      showPausePanel();
    }

    function resumePuzzle() {
      if (!pausePanelActive || isFinished() || document.visibilityState === "hidden") return;
      const target = pauseFocusReturn;
      hidePausePanel();
      pauseFocusReturn = null;

      // Use the original timer-start path and event; this is not a new attempt.
      startTimer();
      const previousRect = target?.isConnected ? target.getBoundingClientRect() : null;
      const previousVisible = previousRect && previousRect.top >= 0 && previousRect.bottom <= window.innerHeight;
      const focusTarget = previousVisible && target !== container
        ? target
        : cells[selected]?.el || boardEl.querySelector('.hp-cell:not(.given)') || timerToggleBtn;
      focusTarget?.focus({ preventScroll: true });
    }

    function startTimer() {
      const state = getState();
      if (state.running || isFinished() || pausePanelActive) return;

      state.running = true;
      lastTick = Date.now();

      timerInterval = setInterval(() => {
        const liveState = getState();
        if (!liveState.running || isFinished()) return;

        const now = Date.now();
        liveState.elapsed += (now - lastTick);
        lastTick = now;
        updateTimerUI();

        saveTick++;
        if (saveTick >= SAVE_EVERY) {
          saveTick = 0;
          saveCurrentState();
        }
      }, 1000);

      updateTimerUI();
      saveCurrentState();
    }

    function clearCheckMarks() {
      cells.forEach(c => c.el.classList.remove("is-wrong", "is-right"));
    }

    function clearHintMarks() {
      cells.forEach(c => c.el.classList.remove("hint-line", "hint-match", "hint-conflict"));
    }

    function getVisibleCellValue(index) {
      const cfg = getConfig();
      const state = getState();
      if (cfg.puzzle[index] !== ".") return cfg.puzzle[index];
      return String(state.cells[index]?.value || "");
    }

    // Count actual grid placements, not pencil notes, conflicts, solution
    // correctness or hint state. Givens are counted exactly once.
    function updateNumberPadCounts() {
      const counts = Array(10).fill(0);
      for (let i = 0; i < 81; i++) {
        const value = getVisibleCellValue(i);
        if (/^[1-9]$/.test(value)) counts[Number(value)]++;
      }

      mount.querySelectorAll(".hp-btn-grid button[data-n]").forEach(btn => {
        const digit = Number(btn.dataset.n);
        const placed = counts[digit];
        // Remain visually dim when nine or more copies are entered; the
        // button stays enabled so players can correct mistakes or add notes.
        btn.classList.toggle("digit-placed", placed >= 9);
        btn.setAttribute("aria-label", "Enter " + digit + ", " + placed + " of 9 placed");
      });
    }

    function getConflictIndexes() {
      const conflicts = new Set();
      const groups = [];

      for (let r = 0; r < 9; r++) groups.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
      for (let c = 0; c < 9; c++) groups.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));

      for (let br = 0; br < 3; br++) {
        for (let bc = 0; bc < 3; bc++) {
          const group = [];
          for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
              group.push((br * 3 + r) * 9 + (bc * 3 + c));
            }
          }
          groups.push(group);
        }
      }

      groups.forEach(group => {
        const seen = new Map();
        group.forEach(index => {
          const value = getVisibleCellValue(index);
          if (!value) return;
          if (!seen.has(value)) seen.set(value, []);
          seen.get(value).push(index);
        });

        seen.forEach(indexes => {
          if (indexes.length > 1) indexes.forEach(index => conflicts.add(index));
        });
      });

      return conflicts;
    }

    function applyHintHighlights() {
      clearHintMarks();
      if (!hintsOn || selected === null) return;

      const selectedValue = getVisibleCellValue(selected);
      const selectedRow = Math.floor(selected / 9);
      const selectedCol = selected % 9;

      if (selectedValue) {
        cells.forEach((cell, index) => {
          if (getVisibleCellValue(index) === selectedValue) {
            cell.el.classList.add("hint-match");
          }
        });
      } else {
        cells.forEach((cell, index) => {
          const row = Math.floor(index / 9);
          const col = index % 9;
          if (row === selectedRow || col === selectedCol) {
            cell.el.classList.add("hint-line");
          }
        });
      }

      getConflictIndexes().forEach(index => {
        cells[index]?.el.classList.add("hint-conflict");
      });
    }

    function updateInstructionText() {
      if (!statEl) return;
      if (!hintsOn) {
        statEl.textContent = "";
        statEl.classList.add("hidden");
        return;
      }

      statEl.classList.remove("hidden");

      if (selected === null) {
        statEl.textContent = "Tap a cell to begin";
        return;
      }

      if (checkOn) {
        statEl.textContent = "Correct numbers are green. Incorrect numbers are red.";
        return;
      }

      const selectedRow = Math.floor(selected / 9) + 1;
      const selectedCol = (selected % 9) + 1;
      const selectedValue = getVisibleCellValue(selected);

      if (!selectedValue) {
        statEl.textContent = `Selected cell: Row ${selectedRow}, Column ${selectedCol}.`;
        return;
      }

      const conflicts = getConflictIndexes();
      if (conflicts.has(selected)) {
        statEl.textContent = "That number already exists in this row, column, or box.";
        return;
      }

      statEl.textContent = "Matching numbers are highlighted in blue.";
    }

    function updateHintsButton() {
      if (!hintsBtn) return;
      hintsBtn.textContent = hintsOn ? "Hints: ON" : "Hints: OFF";
      hintsBtn.classList.toggle("active", hintsOn);
      hintsBtn.setAttribute("aria-pressed", hintsOn ? "true" : "false");
    }

    function updateCheckButton() {
      if (!checkToggleBtn) return;
      checkToggleBtn.textContent = checkOn ? "Check: ON" : "Check: OFF";
      checkToggleBtn.classList.toggle("active", checkOn);
      checkToggleBtn.setAttribute("aria-pressed", checkOn ? "true" : "false");
    }

    function updateNotesButton() {
      if (!notesBtn) return;
      notesBtn.classList.toggle("active", notesOn);
      notesBtn.setAttribute("aria-pressed", notesOn ? "true" : "false");
      notesBtn.setAttribute("aria-label", notesOn ? "Turn notes off" : "Turn notes on");
      notesBtn.setAttribute("title", notesOn ? "Notes on" : "Notes off");

      const icon = notesBtn.querySelector(".hp-keypad-action-icon");
      if (icon) {
        icon.src = notesOn ? KEYPAD_NOTES_ON_ICON : KEYPAD_NOTES_OFF_ICON;
      }
    }

    function cloneCellsForHistory(cellsToClone) {
      return cellsToClone.map(cell => ({
        value: String(cell?.value || ""),
        notes: Array.isArray(cell?.notes) && cell.notes.length === 9 ? [...cell.notes] : Array(9).fill(false)
      }));
    }

    function pushUndoState(label = "input") {
      const state = getState();
      if (isFinished()) return;
      if (!Array.isArray(state.history)) state.history = [];

      state.history.push({
        label,
        cells: cloneCellsForHistory(state.cells),
        selected
      });

      if (state.history.length > 50) {
        state.history = state.history.slice(-50);
      }

      updateUndoButton();
    }

    function updateUndoButton() {
      if (!undoBtn) return;
      const state = getState();
      const hasUndo = Array.isArray(state.history) && state.history.length > 0 && !isFinished();
      undoBtn.disabled = !hasUndo;
      undoBtn.classList.toggle("disabled", !hasUndo);
      undoBtn.setAttribute("aria-disabled", hasUndo ? "false" : "true");
      undoBtn.setAttribute("title", hasUndo ? "Undo" : "Nothing to undo");
    }

    function undoLastAction() {
      const state = getState();
      if (isFinished()) return;
      if (!Array.isArray(state.history) || !state.history.length) {
        updateUndoButton();
        return;
      }

      const previous = state.history.pop();
      if (!previous || !Array.isArray(previous.cells) || previous.cells.length !== 81) {
        updateUndoButton();
        return;
      }

      clearCheckMarks();

      state.cells = cloneCellsForHistory(previous.cells);
      selected = typeof previous.selected === "number" ? previous.selected : selected;

      cells.forEach((cell, index) => {
        cell.el.classList.remove("selected", "is-wrong", "is-right", "hint-line", "hint-match", "hint-conflict");
        renderCell(index);
      });

      if (selected !== null && cells[selected]?.el) {
        cells[selected].el.classList.add("selected");
      }

      applyHintHighlights();
      updateInstructionText();
      updateNumberPadCounts();
      updateUndoButton();
      if (checkOn) checkCurrentPuzzle();
      saveCurrentState();
    }

    function computeSolved() {
      const cfg = getConfig();
      const state = getState();

      for (let i = 0; i < 81; i++) {
        const givenChar = cfg.puzzle[i];
        const expected = cfg.solution[i];
        if (givenChar !== ".") continue;
        if (state.cells[i].value !== expected) return false;
      }

      return true;
    }

    function updateTimerUI() {
      const state = getState();
      if (timerEl) timerEl.textContent = formatTime(state.elapsed);
      if (timerToggleBtn && timerToggleIcon) {
        const running = state.running && !isFinished();
        timerToggleBtn.setAttribute("aria-label", running ? "Pause timer" : "Start timer");
        timerToggleBtn.setAttribute("title", running ? "Pause" : "Start");
        timerToggleBtn.dataset.a = running ? "t-pause" : "t-start";
        timerToggleIcon.src = running ? TIMER_PAUSE_ICON : TIMER_PLAY_ICON;
        timerToggleIcon.alt = "";
      }
    }

    function updateToolsTray() {
      if (!toolsToggleBtn || !toolsToggleIcon || !toolsTrayEl) return;
      toolsToggleBtn.classList.toggle("open", toolsOpen);
      toolsToggleBtn.setAttribute("aria-expanded", toolsOpen ? "true" : "false");
      toolsToggleBtn.setAttribute("aria-label", toolsOpen ? "Close tools" : "Open tools");
      toolsToggleBtn.setAttribute("title", toolsOpen ? "Close tools" : "Open tools");
      toolsToggleIcon.src = toolsOpen ? TOOLS_OPEN_ICON : TOOLS_CLOSED_ICON;
      toolsToggleIcon.alt = "";
      toolsTrayEl.classList.toggle("open", toolsOpen);
      toolsTrayEl.setAttribute("aria-hidden", toolsOpen ? "false" : "true");
    }

    function injectSchema() {
      const cfg = getConfig();
      const existing = document.getElementById("hp-schema");
      if (existing) existing.remove();

      const nowYear = new Date().getFullYear();
      const pageUrl = window.location.href;
      const collectionUrl = new URL(pageData.morePuzzlesUrl || "/sudoku-library", window.location.origin).href;
      const puzzleId = String(cfg?.puzzleId || pageData?.puzzleId || "").trim();
      const puzzleDate = String(pageData?.puzzleDate || pageData?.date || "").trim();
      const schemaName = puzzleId ? `Sudoku Puzzle #${puzzleId}` : "Sudoku Puzzle";
      const schemaDescription = puzzleId
        ? `Play Sudoku Puzzle #${puzzleId} online from Hare Publishing. Choose Easy, Medium, or Hard and save your progress as you solve.`
        : "Play Sudoku online from Hare Publishing. Choose Easy, Medium, or Hard and save your progress as you solve.";

      const schemaData = {
        "@context": "https://schema.org",
        "@type": "Game",
        "@id": `${pageUrl}#puzzle`,
        "name": schemaName,
        "description": schemaDescription,
        "genre": "Puzzle",
        "url": pageUrl,
        "mainEntityOfPage": { "@type": "WebPage", "@id": pageUrl },
        "inLanguage": "en",
        "datePublished": puzzleDate || undefined,
        "copyrightYear": String(nowYear),
        "keywords": ["Sudoku", "number puzzle", "logic puzzle", "daily puzzle", "online puzzle", "Hare Publishing"],
        "audience": {
          "@type": "PeopleAudience",
          "suggestedMinAge": "8"
        },
        "numberOfPlayers": {
          "@type": "QuantitativeValue",
          "minValue": 1,
          "maxValue": 1
        },
        "publisher": {
          "@type": "Organization",
          "name": "Hare Publishing",
          "url": "https://www.harepublishing.com/"
        },
        "isPartOf": {
          "@type": "CollectionPage",
          "name": "Sudoku",
          "url": collectionUrl
        }
      };

      Object.keys(schemaData).forEach(key => {
        if (schemaData[key] === undefined || schemaData[key] === "") delete schemaData[key];
      });

      const script = document.createElement("script");
      script.id = "hp-schema";
      script.type = "application/ld+json";
      script.textContent = JSON.stringify(schemaData);
      document.head.appendChild(script);
    }

    function getOverlayStats() {
      if (typeof window.HareSudokuGetStats === "function") {
        try {
          return window.HareSudokuGetStats();
        } catch (err) {
          console.warn("Sudoku overlay stats helper failed.", err);
        }
      }
      return { streak: 0, solved: 0, revealed: 0, played: 0 };
    }

    function getModeLabel(mode) {
      return mode.charAt(0).toUpperCase() + mode.slice(1);
    }


    function hasProgress(modeState) {
      if (!modeState || modeState.solved || modeState.revealed) return false;
      if (Number(modeState.elapsed || 0) > 0) return true;
      if (modeState.startedAt || modeState.lastPlayedAt || modeState.updatedAt) return true;
      if (Array.isArray(modeState.cells)) {
        return modeState.cells.some(cell => {
          if (!cell) return false;
          if (String(cell.value || "").trim()) return true;
          if (Array.isArray(cell.notes) && cell.notes.some(Boolean)) return true;
          return false;
        });
      }
      return false;
    }

    function getModeStatusLabel(mode) {
      const modeState = states[mode] || defaultState();
      if (modeState.solved) return "Solved";
      if (modeState.revealed) return "Revealed";
      if (hasProgress(modeState)) return "In Progress";
      return "Not Started";
    }

    function getModeStatusClass(mode) {
      return getModeStatusLabel(mode).toLowerCase().replace(/\s+/g, "-");
    }

    function getRemainingModeLabels() {
      return availableModes
        .filter(mode => {
          const modeState = states[mode] || defaultState();
          return !modeState.solved && !modeState.revealed;
        })
        .map(getModeLabel);
    }

    function joinList(items) {
      if (!items.length) return "";
      if (items.length === 1) return items[0];
      if (items.length === 2) return `${items[0]} and ${items[1]}`;
      return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
    }

    function getOverlayModeSummaryHtml() {
      return `
        <div class="hp-overlay-mode-summary" aria-label="Sudoku set status">
          ${availableModes.map(mode => {
            const label = getModeLabel(mode);
            const status = getModeStatusLabel(mode);
            const statusClass = getModeStatusClass(mode);
            return `<span class="hp-overlay-mode-pill ${statusClass}"><strong>${escapeHtml(label)}</strong><span>${escapeHtml(status)}</span></span>`;
          }).join("")}
        </div>
      `;
    }

    function renderOverlayStats() {
      if (!overlayStatsEl) return;
      const stats = getOverlayStats();
      overlayStatsEl.innerHTML = `
        <div class="hp-overlay-stat-row">
          <span class="hp-overlay-stat"><span class="hp-game-icon" aria-hidden="true">${hpGameIcon("local_fire_department")}</span><strong>${Number(stats.streak || 0).toLocaleString()}</strong> Day Streak</span>
          <span class="hp-overlay-stat"><span class="hp-game-icon" aria-hidden="true">${hpGameIcon("trophy")}</span><strong>${Number(stats.solved || 0).toLocaleString()}</strong> Solved</span>
          <span class="hp-overlay-stat"><span class="hp-game-icon" aria-hidden="true">${hpGameIcon("visibility")}</span><strong>${Number(stats.revealed || 0).toLocaleString()}</strong> Revealed</span>
          <span class="hp-overlay-stat"><span class="hp-game-icon" aria-hidden="true">${hpGameIcon("pending_actions")}</span><strong>${Number(stats.inProgress || 0).toLocaleString()}</strong> In Progress</span>
          <span class="hp-overlay-stat"><span class="hp-game-icon" aria-hidden="true">${hpGameIcon("beenhere")}</span><strong>${Number(stats.played || 0).toLocaleString()}</strong> Played</span>
        </div>
        ${getOverlayModeSummaryHtml()}
      `;
    }

    function renderOverlayNextPanel() {
      if (!overlayNextPanelEl) return;

      const cfg = getConfig();
      const remainingModes = getRemainingModeLabels();
      const hasRemainingModes = remainingModes.length > 0;
      let options = null;
      if (typeof window.HareSudokuGetNextPuzzleOptions === "function") {
        try { options = window.HareSudokuGetNextPuzzleOptions({ excludePuzzleId: cfg.puzzleId }); } catch {}
      }

      const preferred = options && options.preferredLabel ? options.preferredLabel : "your level";
      const preferredLower = String(preferred || "your level").toLowerCase();
      const nextPreferred = options && options.nextPreferred;
      const alternate = options && options.alternate;
      const anyUnfinished = options && options.anyUnfinished;
      const shareButton = `<button class="hp-sudoku-next-panel-btn secondary share-action" type="button" data-a="share">Share This Puzzle</button>`;

      if (alternate && !nextPreferred) {
        const altLabel = alternate.mode ? (alternate.mode.charAt(0).toUpperCase() + alternate.mode.slice(1)) : "Next";
        const remainingCopy = hasRemainingModes
          ? `${escapeHtml(joinList(remainingModes))} ${remainingModes.length === 1 ? "is" : "are"} still available in this puzzle set.`
          : "Another Sudoku challenge is still available.";
        overlayNextPanelEl.innerHTML = `
          <div class="hp-sudoku-overlay-next-copy">
            <strong>You're caught up on ${escapeHtml(preferred)}!</strong>
            <span>Check back tomorrow for the next ${escapeHtml(preferredLower)} puzzle.</span>
            <span>${remainingCopy}</span>
          </div>
          <div class="hp-sudoku-next-panel-actions">
            <button class="hp-sudoku-next-panel-btn primary" type="button" data-a="request-next-sudoku" data-next-kind="alternate">Try ${escapeHtml(altLabel)} #${escapeHtml(alternate.puzzleId)}</button>
            ${shareButton}
          </div>
        `;
        overlayNextPanelEl.hidden = false;
        return;
      }

      if (nextPreferred) {
        const isProgress = nextPreferred.status === "in-progress";
        const label = nextPreferred.mode ? `${nextPreferred.mode.charAt(0).toUpperCase() + nextPreferred.mode.slice(1)} Sudoku #${nextPreferred.puzzleId}` : `Sudoku #${nextPreferred.puzzleId}`;
        const messageTitle = isProgress ? "Pick up where you left off." : "Try another Sudoku puzzle.";
        const messageCopy = isProgress
          ? "Keep solving and building your Sudoku streak."
          : "Keep your Sudoku streak going with the next available puzzle.";
        const remainingCopy = hasRemainingModes
          ? `${escapeHtml(joinList(remainingModes))} ${remainingModes.length === 1 ? "is" : "are"} still available in this puzzle set.`
          : "";
        overlayNextPanelEl.innerHTML = `
          <div class="hp-sudoku-overlay-next-copy">
            <strong>${messageTitle}</strong>
            <span>${messageCopy}</span>
            ${remainingCopy ? `<span>${remainingCopy}</span>` : ""}
          </div>
          <div class="hp-sudoku-next-panel-actions">
            <button class="hp-sudoku-next-panel-btn primary" type="button" data-a="request-next-sudoku" data-next-kind="recommended">${isProgress ? "Continue " : "Play "}${escapeHtml(label)}</button>
            ${shareButton}
          </div>
        `;
        overlayNextPanelEl.hidden = false;
        return;
      }

      if (!anyUnfinished) {
        overlayNextPanelEl.innerHTML = `
          <div class="hp-sudoku-overlay-next-copy">
            <strong>You're all caught up!</strong>
            <span>Check back tomorrow for the next Sudoku puzzle.</span>
          </div>
          <div class="hp-sudoku-next-panel-actions">
            <a class="hp-sudoku-next-panel-btn primary" href="${escapeHtml((window.HarePlatformNextCta&&window.HarePlatformNextCta().url)||'/membership')}">${escapeHtml((window.HarePlatformNextCta&&window.HarePlatformNextCta().label)||'Unlock the Full Library')}</a>
            ${shareButton}
          </div>
        `;
        overlayNextPanelEl.hidden = false;
        return;
      }

      overlayNextPanelEl.innerHTML = `
        <div class="hp-sudoku-overlay-next-copy">
          <strong>Another Sudoku challenge is available.</strong>
          <span>Open the Sudoku Library to choose your next puzzle.</span>
        </div>
        <div class="hp-sudoku-next-panel-actions">
          <a class="hp-sudoku-next-panel-btn primary" href="${escapeHtml(pageData.morePuzzlesUrl || "/sudoku-library")}">Sudoku Library</a>
          ${shareButton}
        </div>
      `;
      overlayNextPanelEl.hidden = false;
    }

    function renderOverlayContent() {
      const cfg = getConfig();
      const state = getState();

      if (!badgeIdEl || !badgeTimeEl || !overlayIconEl || !overlayStatusEl || !overlayTitleEl || !overlayTextEl || !overlayFooterEl) return;

      const displayName = getPuzzleDisplayName(cfg);

      badgeIdEl.textContent = displayName;
      badgeTimeEl.textContent = `Time: ${formatTime(state.elapsed)}`;
      renderOverlayStats();
      renderOverlayNextPanel();

      overlayTitleEl.textContent = displayName;
      overlayStatusEl.textContent = state.solved ? "Solved" : state.revealed ? "Revealed" : "Complete";
      overlayTextEl.innerHTML = `
        <button class="hp-sudoku-view-finished" type="button" data-a="view-finished-puzzle">
          ${state.solved ? "View Completed Puzzle" : "View Solution"}
        </button>
      `;
      overlayFooterEl.textContent = "";

      if (state.solved) {
        overlayIconEl.innerHTML = hpGameIcon("celebration");
        return;
      }

      if (state.revealed) {
        overlayIconEl.innerHTML = hpGameIcon("visibility");
      }
    }

    function showOverlay() {
      const state = getState();
      renderOverlayContent();
      if (!overlayEl) return;
      overlayEl.classList.add("on");
      overlayEl.setAttribute("aria-hidden", "false");
      state.overlaySeen = false;
      saveCurrentState("save");
    }

    function closeOverlayWithoutSaving() {
      if (!overlayEl) return;
      overlayEl.classList.remove("on");
      overlayEl.setAttribute("aria-hidden", "true");
    }

    function hideOverlay() {
      const state = getState();
      if (!overlayEl) return;
      closeOverlayWithoutSaving();
      state.overlaySeen = true;
      saveCurrentState();
    }

    function showSolved() {
      const cfg = getConfig();
      const state = getState();

      state.solved = true;
      state.revealed = false;

      if (!state.solvedAt) {
        state.solvedAt = new Date().toISOString();
      }

      state.revealedAt = "";

      pauseTimer(false);
      state.overlaySeen = false;
      saveCompletedState("solved");
      renderOverlayContent();
      overlayEl.classList.add("on");
      overlayEl.setAttribute("aria-hidden", "false");
      statEl.textContent = cfg.solvedStat;
      updateCompletionStatus();
    }

    function renderCell(i) {
      const state = getState();
      const c = cells[i];
      if (!c || c.given) return;

      const data = state.cells[i];
      const el = c.el;

      if (data.value) {
        c.valueEl.textContent = data.value;
        el.classList.add("has-value", "user-input");
      } else {
        c.valueEl.textContent = "";
        el.classList.remove("has-value", "user-input");
      }

      const noteVals = el.querySelectorAll(".hp-n-val");
      if (noteVals.length) {
        noteVals.forEach((nEl, idx) => {
          nEl.textContent = data.notes[idx] ? String(idx + 1) : "";
        });
      }
    }

    function revealAnswer() {
      const cfg = getConfig();
      const state = getState();
      if (isFinished()) return;

      const ok = confirm("Reveal the answer? This will end the puzzle.");
      if (!ok) return;

      clearCheckMarks();

      for (let i = 0; i < 81; i++) {
        if (cfg.puzzle[i] === ".") {
          state.cells[i].value = cfg.solution[i];
          state.cells[i].notes.fill(false);
          renderCell(i);
        }
      }

      if (cells[selected]?.el) cells[selected].el.classList.remove("selected");
      selected = null;

      state.solved = false;
      state.revealed = true;

      if (!state.revealedAt) {
        state.revealedAt = new Date().toISOString();
      }

      state.overlaySeen = false;

      pauseTimer(false);
      statEl.textContent = "Answer revealed.";
      updateCompletionStatus();
      updateNumberPadCounts();
      saveCompletedState("revealed");
      showOverlay();
    }

    function revealSelectedCell() {
      const cfg = getConfig();
      const state = getState();

      if (isFinished()) return;
      if (selected === null) {
        statEl.textContent = "Select a cell to reveal.";
        return;
      }

      const c = cells[selected];
      if (!c || c.given) {
        statEl.textContent = "That cell is already given.";
        return;
      }

      startTimerOnPuzzleInteraction();

      clearCheckMarks();

      pushUndoState("reveal-cell");

      state.cells[selected].value = cfg.solution[selected];
      state.cells[selected].notes.fill(false);
      if (hintsOn) removePeerNotesForValue(selected, parseInt(cfg.solution[selected], 10));
      renderCell(selected);
      updateNumberPadCounts();
      statEl.textContent = `Revealed Row ${Math.floor(selected / 9) + 1}, Col ${selected % 9 + 1}.`;
      applyHintHighlights();
      if (checkOn) checkCurrentPuzzle();
      saveCurrentState();

      if (computeSolved()) showSolved();
    }

    function handleInput(num) {
      const state = getState();

      if (isFinished() || pausePanelActive) return;
      if (selected === null) return;

      const c = cells[selected];
      if (!c || c.given) return;

      if (!state.running && !state.solved && !state.revealed) startTimer();

      pushUndoState(num === 0 ? "erase" : notesOn ? "note" : "number");

      clearCheckMarks();

      if (notesOn && num >= 1 && num <= 9) {
        state.cells[selected].notes[num - 1] = !state.cells[selected].notes[num - 1];
      } else {
        if (num === 0) {
          state.cells[selected].value = "";
          state.cells[selected].notes.fill(false);
        } else {
          state.cells[selected].value = String(num);
          state.cells[selected].notes.fill(false);
          if (hintsOn) removePeerNotesForValue(selected, num);
        }
      }

      renderCell(selected);
      updateNumberPadCounts();
      applyHintHighlights();
      updateInstructionText();
      if (checkOn) checkCurrentPuzzle();
      saveCurrentState();

      if (computeSolved()) showSolved();
    }

    function startTimerOnPuzzleInteraction() {
      const state = getState();
      if (!state.running && !state.solved && !state.revealed) {
        startTimer();
      }
    }

    function buildBoard() {
      const cfg = getConfig();
      const state = getState();

      boardEl.innerHTML = "";
      cells = [];
      selected = null;
      notesOn = false;
      hintsOn = false;
      checkOn = false;

      cfg.puzzle.split("").forEach((char, i) => {
        const cell = document.createElement("div");
        cell.className = `hp-cell ${char !== "." ? "given" : ""}`;
        cell.setAttribute("role", "gridcell");
        cell.setAttribute("tabindex", char === "." ? "0" : "-1");
        cell.setAttribute("aria-label", char === "." ? `Cell ${i + 1}` : `Given ${char}`);

        const row = Math.floor(i / 9);
        const col = i % 9;

        if (col === 0) cell.classList.add("bL");
        if (col === 8) cell.classList.add("bR");
        if (row === 0) cell.classList.add("bT");
        if (row === 8) cell.classList.add("bB");
        if (col === 2 || col === 5) cell.classList.add("bR");
        if (row === 2 || row === 5) cell.classList.add("bB");

        const inner = document.createElement("div");
        inner.className = "hp-cell-inner";

        const valueSpan = document.createElement("span");
        valueSpan.className = "hp-value";

        if (char !== ".") {
          valueSpan.textContent = char;
        }

        const noteBox = document.createElement("div");
        noteBox.className = "hp-note-box";
        for (let n = 0; n < 9; n++) {
          const note = document.createElement("span");
          note.className = "hp-n-val";
          noteBox.appendChild(note);
        }

        inner.appendChild(valueSpan);
        if (char === ".") inner.appendChild(noteBox);
        cell.appendChild(inner);

        function selectCell() {
          if (isFinished() || pausePanelActive) return;

          startTimerOnPuzzleInteraction();

          if (cells[selected]?.el) cells[selected].el.classList.remove("selected");
          selected = i;
          cell.classList.add("selected");
          applyHintHighlights();
          updateInstructionText();
          cell.focus();
        }

        cell.addEventListener("click", selectCell);
        cell.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            selectCell();
          }
        });

        boardEl.appendChild(cell);

        cells.push({
          el: cell,
          inner,
          valueEl: valueSpan,
          given: char !== "."
        });

        if (char === ".") renderCell(i);
      });

      updateNotesButton();
      updateUndoButton();
      updateHintsButton();
      updateCheckButton();
      clearHintMarks();
      updateNumberPadCounts();

      if (state.solved || state.revealed) {
        renderOverlayContent();
        statEl.textContent = state.solved ? cfg.solvedStat : "Answer revealed.";
      } else {
        statEl.textContent = "Tap a cell to begin";
      }

      updateCompletionStatus();
    }


    function applyMobileKeypadSizing() {
      const shouldShorten = window.matchMedia("(max-width: 900px)").matches;
      const grid = mount.querySelector(".hp-btn-grid");

      if (grid) {
        if (shouldShorten) {
          grid.style.setProperty("display", "grid", "important");
          grid.style.setProperty("grid-template-columns", "repeat(4, minmax(0, 1fr))", "important");
          grid.style.setProperty("gap", "10px", "important");
          grid.style.setProperty("width", "100%", "important");
          grid.style.setProperty("align-items", "stretch", "important");
          grid.style.removeProperty("grid-auto-rows");
        } else {
          ["display", "grid-template-columns", "gap", "width", "align-items", "grid-auto-rows"].forEach(prop => {
            grid.style.removeProperty(prop);
          });
        }
      }

      mount.querySelectorAll(".hp-btn-grid .hp-btn, .hp-btn-grid .hp-keypad-btn, .hp-btn-grid button[data-n]").forEach(btn => {
        if (shouldShorten) {
          btn.style.setProperty("width", "100%", "important");
          btn.style.setProperty("min-width", "0", "important");
          btn.style.setProperty("height", "42px", "important");
          btn.style.setProperty("min-height", "42px", "important");
          btn.style.setProperty("max-height", "42px", "important");
          btn.style.setProperty("padding", "0", "important");
          btn.style.setProperty("margin", "0", "important");
          btn.style.setProperty("display", "flex", "important");
          btn.style.setProperty("align-items", "center", "important");
          btn.style.setProperty("justify-content", "center", "important");
          btn.style.setProperty("line-height", "1", "important");
          btn.style.setProperty("font-size", "20px", "important");
          btn.style.setProperty("aspect-ratio", "auto", "important");
          btn.style.setProperty("box-sizing", "border-box", "important");
        } else {
          ["width", "min-width", "height", "min-height", "max-height", "padding", "margin", "display", "align-items", "justify-content", "line-height", "font-size", "aspect-ratio", "box-sizing"].forEach(prop => {
            btn.style.removeProperty(prop);
          });
        }
      });
    }

    function renderUI() {
      const cfg = getConfig();

mount.innerHTML = `
<style>
  #hp-sudoku-container.hp-sudoku {
    --hp-green: #00A54F;
    --hp-blue: #107FBB;
    --hp-purple: #680099;
    --hp-red: #ED1B24;
    --hp-orange: #F7941C;
    --hp-text: #333;
    --hp-dark: #24323d;
    --hp-muted: #51606c;
    width: 100%;
    max-width: 1000px;
    margin: 0 auto;
    font-family: Roboto, Arial, sans-serif;
    color: var(--hp-text);
    position: relative;
    overflow: visible;
  }

  #hp-sudoku-container.hp-sudoku *,
  #hp-sudoku-container.hp-sudoku *::before,
  #hp-sudoku-container.hp-sudoku *::after {
    box-sizing: border-box;
  }

  #hp-sudoku-container.hp-sudoku:focus,
  #hp-sudoku-container.hp-sudoku:focus-visible {
    outline: none;
  }

  #hp-sudoku-container.hp-sudoku .hp-layout {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 30px;
    justify-content: center;
    align-items: flex-start;
    width: 100%;
    margin-top: 20px;
  }

  #hp-sudoku-container.hp-sudoku .hp-col-left {
    flex: 0 0 500px;
    max-width: 500px;
    width: 100%;
  }

  #hp-sudoku-container.hp-sudoku .hp-col-right {
    flex: 1;
    min-width: 300px;
    max-width: 400px;
  }

  #hp-sudoku-container.hp-sudoku .hp-grid {
    display: grid;
    grid-template-columns: repeat(9, 1fr);
    background: #000;
    border: 2px solid #000;
    gap: 1px;
    width: 100%;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell {
    background: #fff;
    position: relative;
    display: block;
    cursor: pointer;
    font-size: 24px;
    font-weight: 500;
    color: #000;
    outline: none;
    filter: none;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell::before {
    content: "";
    display: block;
    padding-bottom: 100%;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell-inner {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  #hp-sudoku-container.hp-sudoku .hp-value {
    font-size: 24px;
    line-height: 1;
    user-select: none;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.selected {
    background-color: #fff;
    box-shadow: inset 0 0 0 4px #F7941C;
    z-index: 10;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell:focus-visible {
    box-shadow: inset 0 0 0 4px #F7941C;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.user-input .hp-value {
    color: #107FBB;
    font-weight: 800;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.bL {
    border-left: 2px solid #000;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.bR {
    border-right: 2px solid #000;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.bT {
    border-top: 2px solid #000;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.bB {
    border-bottom: 2px solid #000;
  }

  #hp-sudoku-container.hp-sudoku .hp-note-box {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    font-size: 11px;
    color: #999;
    line-height: 1;
    padding: 4px;
    pointer-events: none;
  }

  #hp-sudoku-container.hp-sudoku .hp-n-val {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.has-value .hp-note-box {
    display: none;
  }

  #hp-sudoku-container.hp-sudoku .hp-btn {
    border: 1px solid #ddd;
    background: #fff;
    color: #333;
    font-size: 24px;
    min-height: 56px;
    border-radius: 6px;
    cursor: pointer;
    font-family: inherit;
  }

  #hp-sudoku-container.hp-sudoku .hp-btn-sm {
    border: 1px solid #ddd;
    background: #fff;
    color: #333;
    min-height: 42px;
    padding: 10px 12px;
    font-size: 14px;
    border-radius: 6px;
    cursor: pointer;
    font-family: inherit;
    transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease;
  }

  #hp-sudoku-container.hp-sudoku .hp-btn-sm.active {
    border-color: #00A54F;
    color: #00A54F;
    box-shadow: inset 0 0 0 2px #00A54F;
  }

  #hp-sudoku-container.hp-sudoku .hp-btn-sm.reveal {
    color: #107FBB;
    border-color: rgba(16,127,187,.4);
  }

  #hp-sudoku-container.hp-sudoku .hp-btn-sm[data-a="reset-board"] {
    color: #ED1B24;
    border-color: rgba(237,27,36,.4);
  }

  #hp-sudoku-container.hp-sudoku .hp-action-grid .hp-btn-sm:hover,
  #hp-sudoku-container.hp-sudoku .hp-action-grid .hp-btn-sm:focus-visible {
    transform: translateY(-2px);
    box-shadow: 0 10px 22px rgba(0,0,0,.10);
    outline: none;
  }

  #hp-sudoku-container.hp-sudoku .hp-action-grid .hp-btn-sm[data-a="reset-board"]:hover,
  #hp-sudoku-container.hp-sudoku .hp-action-grid .hp-btn-sm[data-a="reset-board"]:focus-visible {
    background: #ED1B24;
    border-color: #ED1B24;
    color: #fff;
  }

  #hp-sudoku-container.hp-sudoku .hp-action-grid .hp-btn-sm.reveal:hover,
  #hp-sudoku-container.hp-sudoku .hp-action-grid .hp-btn-sm.reveal:focus-visible {
    background: #107FBB;
    border-color: #107FBB;
    color: #fff;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,.45);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 20px;
    z-index: 999999;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay.on {
    display: flex;
  }

  #hp-sudoku-container.hp-sudoku .hp-modal {
    width: 100%;
    max-width: 520px;
    background: #fff;
    border-radius: 14px;
    border: 1px solid #eee;
    box-shadow: 0 20px 70px rgba(0,0,0,.25);
    padding: 18px 18px 14px;
    text-align: center;
  }

  #hp-sudoku-container.hp-sudoku .hp-modal h3 {
    margin: 6px 0 8px;
    font-size: 22px;
    line-height: 1.2;
    font-weight: 900;
    color: #111;
  }

  #hp-sudoku-container.hp-sudoku .hp-modal p,
  #hp-sudoku-container.hp-sudoku .hp-modal-subtext {
    margin: 0 0 8px;
    font-size: 14px;
    color: #555;
    line-height: 1.35;
  }

  #hp-sudoku-container.hp-sudoku .hp-modal-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  #hp-sudoku-container.hp-sudoku .hp-link-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 42px;
    padding: 10px;
    border: 1px solid #ddd;
    background: #fff;
    text-decoration: none;
    color: inherit;
    font-size: 14px;
    line-height: 1.2;
    font-weight: 800;
    cursor: pointer;
    font-family: inherit;
  }

  #hp-sudoku-container.hp-sudoku .hp-link-btn.primary {
    border-color: #00A54F;
    color: #00A54F;
  }

  #hp-sudoku-container.hp-sudoku .hp-link-btn.secondary {
    border-color: #107FBB;
    color: #107FBB;
  }

  #hp-sudoku-container.hp-sudoku .hp-link-btn.neutral {
    border-color: #ddd;
    color: #333;
  }

  #hp-sudoku-container.hp-sudoku .hp-link-btn.danger {
    border-color: #ED1B24;
    color: #ED1B24;
  }

  #hp-sudoku-container.hp-sudoku .hp-link-btn.full {
    grid-column: 1 / -1;
  }

  @media (max-width: 850px) {
    #hp-sudoku-container.hp-sudoku .hp-layout {
      flex-direction: column;
      align-items: center;
    }

    #hp-sudoku-container.hp-sudoku .hp-col-left,
    #hp-sudoku-container.hp-sudoku .hp-col-right {
      flex: 1 1 auto;
      width: 100%;
      max-width: 100%;
    }
  }

  @media (max-width: 520px) {
    #hp-sudoku-container.hp-sudoku .hp-btn {
      min-height: 52px;
      font-size: 22px;
    }

    #hp-sudoku-container.hp-sudoku .hp-cell {
      font-size: 20px;
    }

    #hp-sudoku-container.hp-sudoku .hp-value {
      font-size: 20px;
    }

    #hp-sudoku-container.hp-sudoku .hp-note-box {
      font-size: 9px;
      padding: 2px;
    }
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-top-area {
    width: 100%;
    margin: 0 0 18px;
    padding: 8px 16px;
    border: 1px solid #edf2f6;
    border-radius: 16px;
    background: #fff;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-top-area.single-mode {
    justify-content: flex-end;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 30px;
    height: 30px;
    min-height: 30px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
    box-shadow: none;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-icon-btn img {
    display: block;
    width: 100%;
    height: 100%;
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    margin: 0;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-icon-btn:hover {
    transform: translateY(-1px);
  }

  /* Help modal: keep the full window inside the viewport and scroll the content when needed. */
  #hp-sudoku-container.hp-sudoku #hp-help-overlay .hp-modal {
    box-sizing: border-box !important;
    width: min(92vw, 620px) !important;
    max-width: 92vw !important;
    max-height: min(84vh, 720px) !important;
    padding: 20px 22px 16px !important;
    display: flex !important;
    flex-direction: column !important;
    overflow: hidden !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-help-overlay .hp-modal h3 {
    margin: 0 0 12px !important;
    line-height: 1.15 !important;
    flex: 0 0 auto !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-help-overlay .hp-help-modal-content {
    overflow-y: auto !important;
    -webkit-overflow-scrolling: touch !important;
    padding: 14px 16px !important;
    margin: 0 0 14px !important;
    border: 1px solid #d9e9f6 !important;
    border-radius: 14px !important;
    background: #f8fbfe !important;
    flex: 1 1 auto !important;
    text-align: left !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-help-overlay .hp-modal-actions {
    flex: 0 0 auto !important;
    margin-top: 0 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-section-title {
    margin: 10px 0 4px !important;
    font-size: 1rem !important;
    line-height: 1.2 !important;
    font-weight: 800 !important;
    color: #24323d !important;
    text-align: left !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-modal-content p,
  #hp-sudoku-container.hp-sudoku .hp-help-modal-content li {
    font-size: 0.92rem !important;
    line-height: 1.35 !important;
    text-align: left !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-modal-content p {
    margin: 0 0 8px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-list {
    margin: 8px 0 0 !important;
    padding-left: 18px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-list li {
    margin: 4px 0 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-modal-content img.hp-help-icon {
    display: inline-block !important;
    width: 24px !important;
    height: 24px !important;
    min-width: 24px !important;
    max-width: 24px !important;
    max-height: 24px !important;
    object-fit: contain !important;
    vertical-align: middle !important;
    flex: 0 0 24px !important;
    margin: 0 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-icon-line {
    display: grid !important;
    grid-template-columns: auto minmax(0, 1fr) !important;
    align-items: start !important;
    column-gap: 10px !important;
    row-gap: 0 !important;
    margin: 8px 0 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-icon-line span:last-child {
    min-width: 0 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-icons-pair {
    display: inline-flex !important;
    align-items: center !important;
    gap: 5px !important;
    flex: 0 0 auto !important;
    margin: 0 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-help-icons-pair img.hp-help-icon {
    width: 24px !important;
    height: 24px !important;
    min-width: 24px !important;
    max-width: 24px !important;
    margin: 0 !important;
  }

  @media (max-width: 480px) {
    #hp-sudoku-container.hp-sudoku #hp-help-overlay .hp-modal {
      width: 94vw !important;
      max-width: 94vw !important;
      max-height: 82vh !important;
      padding: 16px 14px 14px !important;
    }

    #hp-sudoku-container.hp-sudoku #hp-help-overlay .hp-help-modal-content {
      padding: 12px 13px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-help-modal-content p,
    #hp-sudoku-container.hp-sudoku .hp-help-modal-content li {
      font-size: 0.88rem !important;
      line-height: 1.32 !important;
    }
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 10px;
    width: auto;
    min-width: 0;
    flex: 1 1 auto;
    margin: 0;
    padding: 0;
    height: 44px;
    border: 0;
    border-radius: 0;
    background: transparent;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-title {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    height: 44px;
    min-height: 44px;
    font-size: 15px;
    font-weight: 900;
    color: #24323d;
    line-height: 1.1;
    white-space: nowrap;
    margin: 0;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-switch-wrap {
    display: flex;
    align-items: center;
    height: 44px;
    min-height: 44px;
    width: auto;
    max-width: 100%;
    margin: 0;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-switch {
    display: grid !important;
    grid-template-columns: repeat(${availableModes.length}, minmax(82px, 1fr)) !important;
    gap: 8px !important;
    width: auto !important;
    max-width: 440px !important;
    height: 44px !important;
    align-items: center !important;
    margin: 0 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    box-sizing: border-box !important;
    height: 36px !important;
    min-height: 36px !important;
    padding: 6px 12px !important;
    border-radius: 14px !important;
    font-size: 0.82rem !important;
    line-height: 1.1 !important;
    font-weight: 800 !important;
    background: #fff !important;
    box-shadow: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn[data-mode="easy"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn[data-static-mode="easy"] {
    border: 1px solid #8fd4aa !important;
    color: #2f3337 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn[data-mode="medium"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn[data-static-mode="medium"] {
    border: 1px solid #8bc0e6 !important;
    color: #2f3337 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn[data-mode="hard"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn[data-static-mode="hard"] {
    border: 1px solid #f6c783 !important;
    color: #2f3337 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel.no-challenge .hp-mode-btn[data-mode="medium"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel.no-challenge .hp-mode-btn[data-static-mode="medium"] {
    border-color: #f6c783 !important;
    color: #2f3337 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel.no-challenge .hp-mode-btn[data-mode="hard"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel.no-challenge .hp-mode-btn[data-static-mode="hard"] {
    border-color: #f3a1a1 !important;
    color: #2f3337 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn[data-mode="challenge"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn[data-static-mode="challenge"] {
    border: 1px solid #f3a1a1 !important;
    color: #2f3337 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.active[data-mode="easy"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.active[data-static-mode="easy"] {
    background: #00A54F !important;
    border-color: #00A54F !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.active[data-mode="medium"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.active[data-static-mode="medium"] {
    background: #107FBB !important;
    border-color: #107FBB !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.active[data-mode="hard"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.active[data-static-mode="hard"] {
    background: #F7941C !important;
    border-color: #F7941C !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel.no-challenge .hp-mode-btn.active[data-mode="medium"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel.no-challenge .hp-mode-btn.active[data-static-mode="medium"] {
    background: #F7941C !important;
    border-color: #F7941C !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel.no-challenge .hp-mode-btn.active[data-mode="hard"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel.no-challenge .hp-mode-btn.active[data-static-mode="hard"] {
    background: #ED1B24 !important;
    border-color: #ED1B24 !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.active[data-mode="challenge"],
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.active[data-static-mode="challenge"] {
    background: #ED1B24 !important;
    border-color: #ED1B24 !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.static-mode {
    cursor: default !important;
    pointer-events: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 0 0 12px;
    height: 36px;
  }

  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-area {
    height: 36px;
    min-height: 36px;
    padding: 0;
    margin: 0;
    border: 0;
    box-shadow: none;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    flex-wrap: nowrap;
    flex: 1 1 auto;
  }

  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-display {
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    height: 36px;
    font-size: 19px;
    line-height: 1;
    min-width: auto;
    margin: 0;
    text-align: left;
    font-weight: 600;
    color: #6B2B84;
  }

  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-controls {
    display: flex;
    align-items: center;
    gap: 6px;
    justify-content: center;
    height: 36px;
  }

  #hp-sudoku-container.hp-sudoku .hp-toolbar-icon-controls {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    height: 36px;
    flex: 0 0 auto;
  }

  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-btn-sm,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-toggle,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-tools-toggle,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-help-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 30px;
    height: 30px;
    min-height: 30px;
    padding: 0;
    border: 0;
    border-radius: 14px;
    background: transparent;
    box-shadow: none;
    cursor: pointer;
  }

  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-toggle img,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-tools-toggle img,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-help-icon-btn img {
    display: block;
    width: 100%;
    height: 100%;
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    margin: 0;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-tools {
    display: grid !important;
    grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
    gap: 8px !important;
    width: 100% !important;
    margin: 0 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-tools-tray {
    max-height: 0;
    opacity: 0;
    overflow: hidden;
    transform: translateY(-6px);
    pointer-events: none;
    transition: max-height 0.22s ease, opacity 0.18s ease, transform 0.18s ease;
    margin: 0 0 12px;
  }

  #hp-sudoku-container.hp-sudoku .hp-tools-tray.open {
    max-height: 120px;
    opacity: 1;
    transform: translateY(0);
    pointer-events: auto;
    overflow: visible;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn {
    position: relative;
    background: #fff !important;
    border: 1px solid #b8d6ef !important;
    color: #107FBB !important;
    box-shadow: none !important;
    min-height: 42px !important;
    padding: 7px 5px !important;
    border-radius: 14px !important;
    font-size: 0.78rem !important;
    line-height: 1.08 !important;
    white-space: nowrap !important;
    transition: transform 0.18s ease, box-shadow 0.18s ease;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn:hover {
    transform: translateY(-2px);
    z-index: 1;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn.hint-toggle {
    background: #fff !important;
    border-color: #b8d6ef !important;
    color: #107FBB !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn.hint-toggle.active {
    background: #00A54F !important;
    border-color: #00A54F !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-check-toggle-btn.active {
    background: #00A54F !important;
    border-color: #00A54F !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-stat {
    min-height: 52px;
    padding: 16px 10px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    width: 100%;
  }

  #hp-sudoku-container.hp-sudoku .hp-stat.hidden {
    display: none;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-right {
    margin-top: 0;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-right .hp-stat {
    margin: 0 0 14px !important;
    min-height: auto;
    text-align: center;
    font-size: 0.95rem;
    line-height: 1.3;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.given {
    background: #e4e4e4;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.hint-line,
  #hp-sudoku-container.hp-sudoku .hp-cell.hint-match {
    background: #cce6f7 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.given.hint-line,
  #hp-sudoku-container.hp-sudoku .hp-cell.given.hint-match {
    background: #a8cde8 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.is-wrong,
  #hp-sudoku-container.hp-sudoku .hp-cell.hint-conflict,
  #hp-sudoku-container.hp-sudoku .hp-cell.is-wrong.hint-line,
  #hp-sudoku-container.hp-sudoku .hp-cell.is-wrong.hint-match,
  #hp-sudoku-container.hp-sudoku .hp-cell.hint-conflict.hint-line,
  #hp-sudoku-container.hp-sudoku .hp-cell.hint-conflict.hint-match {
    background: #ffc7cf !important;
    color: #ED1B24 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.given.is-wrong,
  #hp-sudoku-container.hp-sudoku .hp-cell.given.hint-conflict,
  #hp-sudoku-container.hp-sudoku .hp-cell.given.is-wrong.hint-line,
  #hp-sudoku-container.hp-sudoku .hp-cell.given.is-wrong.hint-match,
  #hp-sudoku-container.hp-sudoku .hp-cell.given.hint-conflict.hint-line,
  #hp-sudoku-container.hp-sudoku .hp-cell.given.hint-conflict.hint-match {
    background: #f4a3af !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.is-wrong .hp-value,
  #hp-sudoku-container.hp-sudoku .hp-cell.hint-conflict .hp-value {
    color: #ED1B24 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-cell.is-right {
    background: #e3f7ec !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-note-box,
  #hp-sudoku-container.hp-sudoku .hp-n-val {
    color: #333 !important;
    font-weight: 800 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-btn-grid {
    display: grid !important;
    grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
    gap: 10px !important;
    width: 100% !important;
    margin: 0 0 12px !important;
    align-items: stretch !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn {
    background: #eef5fb !important;
    border-color: #c9dff1 !important;
    color: #107FBB !important;
    font-size: 36px !important;
    font-weight: 900 !important;
    line-height: 1 !important;
    text-rendering: geometricPrecision;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    width: 1em !important;
    height: 1em !important;
    line-height: 1 !important;
    font-weight: 900 !important;
    transform: none !important;
    -webkit-font-smoothing: antialiased !important;
    text-rendering: geometricPrecision !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.notes-symbol {
    font-size: 38px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.erase-symbol {
    font-size: 40px !important;
    font-weight: 900 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.undo-symbol {
    font-size: 43px !important;
    font-weight: 900 !important;
    transform: translateY(-1px) scaleX(1.12) !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.active {
    background: #00A54F !important;
    border-color: #00A54F !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-undo-btn {
    font-size: 42px !important;
    font-weight: 900 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.disabled,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:disabled {
    opacity: 0.62 !important;
    cursor: not-allowed !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-btn.digit-placed {
    background: #e6e8eb !important;
    border-color: #c4cbd3 !important;
    color: #535c66 !important;
    box-shadow: none !important;
    cursor: pointer !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-action-grid {
    display: grid !important;
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    gap: 10px !important;
  }

  @media (max-width: 900px) {
    #hp-sudoku-container.hp-sudoku .hp-rs-top-area {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: start;
      justify-items: stretch;
      gap: 10px;
      padding: 10px 12px;
    }

    #hp-sudoku-container.hp-sudoku .hp-layout {
      gap: 12px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-col-left {
      margin-bottom: 0 !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row {
      margin-top: -2px;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-top-area.single-mode {
    justify-content: flex-end;
  }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-panel {
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: flex-start;
      gap: 6px;
      width: 100%;
      height: auto;
      min-height: 38px;
      min-width: 0;
      overflow: hidden;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-title {
      justify-self: auto;
      width: auto;
      text-align: left;
      font-size: 12px;
      flex: 0 0 auto;
      min-width: 0;
      white-space: nowrap;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-switch-wrap {
      justify-self: auto;
      width: auto;
      max-width: none;
      flex: 1 1 auto;
      min-width: 0;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-switch {
      grid-template-columns: repeat(${availableModes.length}, minmax(0, 1fr)) !important;
      gap: 4px !important;
      width: 100% !important;
      max-width: none !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn,
    #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn {
      min-height: 34px !important;
      padding: 5px 3px !important;
      border-radius: 12px !important;
      font-size: 0.64rem !important;
      line-height: 1.05 !important;
      white-space: nowrap !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row {
      width: 100%;
      justify-content: space-between;
      gap: 8px;
      margin: -2px 0 8px;
      height: 36px;
    }

    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-area {
      height: 36px;
      min-height: 36px;
      justify-content: flex-start;
      gap: 8px;
      flex: 0 1 auto;
    }

    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-display {
      height: 36px;
      font-size: 18px;
      min-width: auto;
      text-align: center;
    }

    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-btn-sm,
    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-toggle,
    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-notes-icon-btn,
    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-erase-icon-btn,
    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-tools-toggle,
    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-help-icon-btn {
      width: 36px;
      height: 36px;
      min-height: 36px;
    }

    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-toggle img,
    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-notes-icon-btn img,
    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-erase-icon-btn img,
    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-tools-toggle img,
    #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-help-icon-btn img {
      max-width: 28px;
      max-height: 28px;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-tools {
      justify-items: center;
      grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
      gap: 8px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn {
      width: 100%;
      max-width: 150px;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-right {
      margin-top: 0;
      align-self: flex-start;
    }

    #hp-sudoku-container.hp-sudoku .hp-btn-grid {
      display: grid !important;
      grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
      gap: 10px !important;
      width: 100% !important;
      align-items: stretch !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-btn,
    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-keypad-btn,
    #hp-sudoku-container.hp-sudoku .hp-btn-grid button.hp-btn {
      width: 100% !important;
      min-width: 0 !important;
      height: 42px !important;
      min-height: 42px !important;
      max-height: 42px !important;
      padding: 0 !important;
      margin: 0 !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      line-height: 1 !important;
      font-size: 20px !important;
      aspect-ratio: auto !important;
      box-sizing: border-box !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-keypad-action-btn {
      background: #eef5fb !important;
      border-color: #c9dff1 !important;
      color: #107FBB !important;
      font-size: 34px !important;
      font-weight: 900 !important;
      line-height: 1 !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-btn-grid #hp-undo-btn {
      font-size: 39px !important;
      font-weight: 900 !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-keypad-action-btn.disabled,
    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-keypad-action-btn:disabled {
      opacity: 0.64 !important;
    }
  }

  @media (max-width: 480px) {
    #hp-sudoku-container.hp-sudoku .hp-rs-top-area {
      padding: 10px 8px;
      gap: 8px;
      margin: 0 0 6px;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-panel {
      display: flex;
      flex-direction: row;
      justify-content: flex-start;
      align-items: center;
      gap: 5px;
      padding: 0;
      width: 100%;
      height: auto;
      min-height: auto;
      overflow: hidden;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-switch-wrap {
      order: 2;
      justify-self: auto;
      width: auto;
      max-width: none;
      flex: 1 1 auto;
      min-width: 0;
      height: auto;
      min-height: auto;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-switch {
      height: auto !important;
      gap: 4px !important;
      width: 100% !important;
      max-width: none !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-title {
      order: 1;
      font-size: 11px;
      text-align: left;
      margin-bottom: 0;
      height: auto;
      min-height: auto;
      flex: 0 0 auto;
      white-space: nowrap;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn,
    #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn {
      font-size: 0.72rem !important;
      padding-left: 4px !important;
      padding-right: 4px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn {
      height: 30px !important;
      min-height: 30px !important;
      border-radius: 11px !important;
      font-size: 0.60rem !important;
      padding-left: 2px !important;
      padding-right: 2px !important;
    }
  }


  /* =========================================================
     FINAL MOBILE POLISH OVERRIDES
     - Prevent mobile hover/tap border clipping on level buttons
     - Force larger keypad action icons on real phones
     ========================================================= */

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-switch,
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-switch-wrap,
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel {
    overflow: visible !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn {
    border-width: 1px !important;
    box-sizing: border-box !important;
    transform: none !important;
    -webkit-tap-highlight-color: transparent !important;
    transition: background-color .18s ease, color .18s ease, border-color .18s ease, box-shadow .18s ease, filter .18s ease !important;
    background-clip: padding-box !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn:not(.static-mode):hover,
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn:not(.static-mode):focus-visible {
    border-width: 1px !important;
    transform: none !important;
    box-shadow: 0 3px 9px rgba(16,127,187,.16) !important;
    filter: brightness(.985) !important;
    outline: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn:not(.static-mode):active {
    border-width: 1px !important;
    transform: none !important;
    box-shadow: 0 2px 6px rgba(16,127,187,.12) !important;
    filter: brightness(.96) !important;
    outline: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.static-mode:hover,
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.static-mode:focus,
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn.static-mode:active {
    border-width: 1px !important;
    transform: none !important;
    box-shadow: none !important;
    filter: none !important;
    outline: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-tools-toggle:hover,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-tools-toggle:focus-visible,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-help-icon-btn:hover,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-help-icon-btn:focus-visible,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-toggle:hover,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-toggle:focus-visible {
    background: #eef5fb !important;
    box-shadow: 0 3px 9px rgba(16,127,187,.14) !important;
    outline: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-tools-toggle:active,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-help-icon-btn:active,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-timer-toggle:active {
    background: #e5f0f8 !important;
    box-shadow: 0 2px 6px rgba(16,127,187,.12) !important;
  }

  @media (max-width: 768px) {
    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-keypad-action-btn,
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn {
      background: #eef5fb !important;
      border-color: #c9dff1 !important;
      color: #107FBB !important;
      font-size: 40px !important;
      font-weight: 900 !important;
      line-height: 1 !important;
      text-rendering: geometricPrecision !important;
      -webkit-font-smoothing: antialiased !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-keypad-action-btn.active,
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.active {
      background: #00A54F !important;
      border-color: #00A54F !important;
      color: #fff !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-btn-grid #hp-undo-btn,
    #hp-sudoku-container.hp-sudoku #hp-undo-btn {
      font-size: 46px !important;
      font-weight: 900 !important;
      line-height: 1 !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.notes-symbol {
      font-size: 42px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.erase-symbol {
      font-size: 44px !important;
      font-weight: 900 !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.undo-symbol {
      font-size: 48px !important;
      font-weight: 900 !important;
      transform: translateY(-1px) scaleX(1.16) !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn img,
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn svg,
    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-keypad-action-btn img,
    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-keypad-action-btn svg {
      width: 34px !important;
      height: 34px !important;
      min-width: 34px !important;
      min-height: 34px !important;
      max-width: 34px !important;
      max-height: 34px !important;
      flex-shrink: 0 !important;
      object-fit: contain !important;
      opacity: 1 !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-keypad-action-btn.disabled,
    #hp-sudoku-container.hp-sudoku .hp-btn-grid .hp-keypad-action-btn:disabled,
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.disabled,
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:disabled {
      opacity: 0.64 !important;
      cursor: not-allowed !important;
    }
  }

  /* =========================================
     FINAL MOBILE ACTION ICON + HOVER POLISH
     Keeps action symbols large on real phones and restores
     hover/focus feedback without clipping level button borders.
     ========================================= */

  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn:not(.static-mode):hover,
  #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn:not(.static-mode):focus-visible {
    box-shadow: 0 3px 9px rgba(16,127,187,.16) !important;
    filter: brightness(.985) !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-tools-toggle:hover,
  #hp-sudoku-container.hp-sudoku .hp-timer-toolbar-row .hp-tools-toggle:focus-visible {
    background: #eef5fb !important;
    box-shadow: 0 3px 9px rgba(16,127,187,.14) !important;
  }

  @media (hover: none) and (pointer: coarse) {
    #hp-sudoku-container.hp-sudoku .hp-rs-level-panel .hp-mode-btn:hover {
      box-shadow: none !important;
      filter: none !important;
    }
  }

  @media (max-width: 768px) {
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.notes-symbol {
      font-size: 42px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.erase-symbol {
      font-size: 44px !important;
      font-weight: 900 !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.undo-symbol {
      font-size: 48px !important;
      font-weight: 900 !important;
      transform: translateY(-1px) scaleX(1.16) !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.disabled,
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:disabled {
      opacity: .66 !important;
    }
  }



  /* =========================================================
     FINAL CONSISTENT HOVER + KEYPAD ACTION SVG FIX
     - One hover/glow language across buttons
     - Inline SVG action icons render consistently on iPhone
     ========================================================= */

  #hp-sudoku-container.hp-sudoku .hp-mode-btn,
  #hp-sudoku-container.hp-sudoku .hp-tools-toggle,
  #hp-sudoku-container.hp-sudoku .hp-help-icon-btn,
  #hp-sudoku-container.hp-sudoku .hp-timer-toggle,
  #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn {
    transition: background-color .18s ease, color .18s ease, border-color .18s ease, box-shadow .18s ease, filter .18s ease !important;
    transform: none !important;
    -webkit-tap-highlight-color: transparent !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-mode-btn:not(.static-mode):hover,
  #hp-sudoku-container.hp-sudoku .hp-mode-btn:not(.static-mode):focus-visible,
  #hp-sudoku-container.hp-sudoku .hp-tools-toggle:hover,
  #hp-sudoku-container.hp-sudoku .hp-tools-toggle:focus-visible,
  #hp-sudoku-container.hp-sudoku .hp-help-icon-btn:hover,
  #hp-sudoku-container.hp-sudoku .hp-help-icon-btn:focus-visible,
  #hp-sudoku-container.hp-sudoku .hp-timer-toggle:hover,
  #hp-sudoku-container.hp-sudoku .hp-timer-toggle:focus-visible,
  #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn:hover,
  #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn:focus-visible,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:hover,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:focus-visible {
    transform: none !important;
    background-color: #eef5fb !important;
    box-shadow: 0 3px 9px rgba(16,127,187,.16) !important;
    filter: brightness(.985) !important;
    outline: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.active:hover,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.active:focus-visible,
  #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn.active:hover,
  #hp-sudoku-container.hp-sudoku .hp-rs-tools .hp-tool-btn.active:focus-visible,
  #hp-sudoku-container.hp-sudoku #hp-check-toggle-btn.active:hover,
  #hp-sudoku-container.hp-sudoku #hp-check-toggle-btn.active:focus-visible {
    background-color: #00A54F !important;
    border-color: #00A54F !important;
    color: #fff !important;
    box-shadow: 0 3px 9px rgba(0,165,79,.18) !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol svg {
    display: block !important;
    width: 42px !important;
    height: 42px !important;
    min-width: 42px !important;
    min-height: 42px !important;
    max-width: 42px !important;
    max-height: 42px !important;
    overflow: visible !important;
    flex: 0 0 44px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol svg {
    fill: none !important;
    stroke: currentColor !important;
    stroke-width: 6.5 !important;
    stroke-linecap: round !important;
    stroke-linejoin: round !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.notes-symbol svg {
    width: 40px !important;
    height: 40px !important;
    min-width: 40px !important;
    min-height: 40px !important;
    max-width: 40px !important;
    max-height: 40px !important;
    flex-basis: 40px !important;
    stroke-width: 5.8 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.erase-symbol svg,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.undo-symbol svg {
    width: 46px !important;
    height: 46px !important;
    min-width: 46px !important;
    min-height: 46px !important;
    max-width: 46px !important;
    max-height: 46px !important;
    flex-basis: 46px !important;
    stroke-width: 7.2 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.disabled,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:disabled {
    opacity: .64 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.disabled .hp-keypad-action-symbol,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:disabled .hp-keypad-action-symbol,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.disabled svg,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:disabled svg {
    opacity: 1 !important;
  }

  @media (max-width: 768px) {
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol,
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol svg {
      width: 42px !important;
      height: 42px !important;
      min-width: 42px !important;
      min-height: 42px !important;
      max-width: 42px !important;
      max-height: 42px !important;
      flex-basis: 42px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.notes-symbol svg {
      width: 39px !important;
      height: 39px !important;
      min-width: 39px !important;
      min-height: 39px !important;
      max-width: 39px !important;
      max-height: 39px !important;
      flex-basis: 39px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.erase-symbol svg,
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol.undo-symbol svg {
      width: 44px !important;
      height: 44px !important;
      min-width: 44px !important;
      min-height: 44px !important;
      max-width: 44px !important;
      max-height: 44px !important;
      flex-basis: 44px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-mode-btn:not(.static-mode):hover,
    #hp-sudoku-container.hp-sudoku .hp-mode-btn:not(.static-mode):focus,
    #hp-sudoku-container.hp-sudoku .hp-mode-btn:not(.static-mode):active {
      border-width: 1px !important;
      transform: none !important;
      outline: none !important;
    }
  }


  /* =========================================================
     FINAL KEYPAD SVG ICON NORMALIZATION (images-v2.0)
     - Uses dedicated SVG image files for Notes / Erase / Undo
     - Forces consistent size on desktop and real mobile devices
     - Keeps disabled Undo visible but muted
     ========================================================= */

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn {
    background: #eef5fb !important;
    border-color: #c9dff1 !important;
    color: #107FBB !important;
    overflow: hidden !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    width: 42px !important;
    height: 42px !important;
    min-width: 42px !important;
    min-height: 42px !important;
    max-width: 42px !important;
    max-height: 42px !important;
    line-height: 1 !important;
    transform: none !important;
    opacity: 1 !important;
    pointer-events: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-icon {
    display: block !important;
    width: 36px !important;
    height: 36px !important;
    min-width: 36px !important;
    min-height: 36px !important;
    max-width: 36px !important;
    max-height: 36px !important;
    object-fit: contain !important;
    object-position: center center !important;
    flex: 0 0 auto !important;
    opacity: 1 !important;
    transform: none !important;
    margin: 0 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.active {
    background: #00A54F !important;
    border-color: #00A54F !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.active .hp-keypad-action-icon {
    filter: brightness(0) invert(1) !important;
    opacity: 1 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.disabled,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:disabled {
    opacity: 1 !important;
    cursor: not-allowed !important;
    background: #f2f7fb !important;
    border-color: #d7e7f4 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.disabled .hp-keypad-action-icon,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:disabled .hp-keypad-action-icon {
    opacity: .62 !important;
    filter: none !important;
  }

  @media (max-width: 768px) {
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-symbol {
      width: 42px !important;
      height: 42px !important;
      min-width: 42px !important;
      min-height: 42px !important;
      max-width: 42px !important;
      max-height: 42px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-icon {
      width: 36px !important;
      height: 36px !important;
      min-width: 36px !important;
      min-height: 36px !important;
      max-width: 36px !important;
      max-height: 36px !important;
    }
  }


  /* =========================================================
     KEYPAD ACTION ICONS - v2.0 FINAL CONSISTENCY OVERRIDE
     Notes / Erase / Undo use dedicated GitHub SVGs and identical sizing.
     ========================================================= */
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn {
    background: #eef5fb !important;
    border-color: #c9dff1 !important;
    overflow: hidden !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn .hp-keypad-action-symbol {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    width: 42px !important;
    height: 42px !important;
    min-width: 42px !important;
    min-height: 42px !important;
    max-width: 42px !important;
    max-height: 42px !important;
    line-height: 1 !important;
    transform: none !important;
    opacity: 1 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn .hp-keypad-action-icon {
    display: block !important;
    width: 36px !important;
    height: 36px !important;
    min-width: 36px !important;
    min-height: 36px !important;
    max-width: 36px !important;
    max-height: 36px !important;
    object-fit: contain !important;
    object-position: center center !important;
    margin: 0 !important;
    padding: 0 !important;
    flex: 0 0 auto !important;
    opacity: 1 !important;
    transform: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.active .hp-keypad-action-icon {
    filter: none !important;
    opacity: 1 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.disabled .hp-keypad-action-icon,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn:disabled .hp-keypad-action-icon {
    opacity: .65 !important;
    filter: none !important;
  }

  @media (max-width: 768px) {
    #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn .hp-keypad-action-symbol {
      width: 42px !important;
      height: 42px !important;
      min-width: 42px !important;
      min-height: 42px !important;
      max-width: 42px !important;
      max-height: 42px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn .hp-keypad-action-icon {
      width: 36px !important;
      height: 36px !important;
      min-width: 36px !important;
      min-height: 36px !important;
      max-width: 36px !important;
      max-height: 36px !important;
    }
  }


  /* =========================================================
     NOTES ON SVG FIX - v2.0
     Use dedicated notes-on-button.svg without CSS recoloring.
     Prevents the white-square artifact on the green Notes button.
     ========================================================= */
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.active .hp-keypad-action-icon,
  #hp-sudoku-container.hp-sudoku .hp-keypad-action-btn.active .hp-keypad-action-symbol img,
  #hp-sudoku-container.hp-sudoku .hp-notes-keypad-btn.active .hp-keypad-action-icon,
  #hp-sudoku-container.hp-sudoku .hp-notes-keypad-btn.active .hp-keypad-action-symbol img {
    filter: none !important;
    mix-blend-mode: normal !important;
    opacity: 1 !important;
    background: transparent !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-notes-keypad-btn.active {
    background: #00A54F !important;
    border-color: #00A54F !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-notes-keypad-btn.active .hp-keypad-action-icon {
    content: url("https://cdn.jsdelivr.net/gh/harepublishing/harepublishing-puzzles@images-v2.0/icons/notes-on-button.svg") !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-notes-keypad-btn:not(.active) .hp-keypad-action-icon {
    content: url("https://cdn.jsdelivr.net/gh/harepublishing/harepublishing-puzzles@images-v2.0/icons/notes-off-button.svg") !important;
  }


  #hp-sudoku-container.hp-sudoku .hp-completion-status {
    display: none;
    width: fit-content;
    max-width: 100%;
    margin: -4px auto 14px;
    padding: 7px 13px;
    border-radius: 999px;
    font-size: 0.92rem;
    line-height: 1.2;
    font-weight: 800;
    text-align: center;
    box-sizing: border-box;
  }

  #hp-sudoku-container.hp-sudoku .hp-completion-status.show {
    display: block;
  }

  #hp-sudoku-container.hp-sudoku .hp-completion-status.solved {
    color: #166534;
    background: #e3f7ec;
    border: 1px solid #b7e4c7;
  }

  #hp-sudoku-container.hp-sudoku .hp-completion-status.revealed {
    color: #31546f;
    background: #eef5fb;
    border: 1px solid #c9dff1;
  }

  @media (max-width: 480px) {
    #hp-sudoku-container.hp-sudoku .hp-completion-status {
      width: 100%;
      margin: 0 auto 10px;
      font-size: 0.86rem;
      padding: 7px 10px;
    }
  }



  /* =========================================================
     SINGLE-MODE LEVEL BUTTON FIX - v1.0.9
     When only one Sudoku mode is present, keep the inactive
     level button compact instead of stretching across mobile.
     ========================================================= */
  #hp-sudoku-container.hp-sudoku .hp-rs-top-area.single-mode {
    justify-content: flex-start !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-top-area.single-mode .hp-rs-level-panel {
    flex: 0 0 auto !important;
    width: auto !important;
    max-width: 100% !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-top-area.single-mode .hp-mode-switch-wrap {
    flex: 0 0 auto !important;
    width: auto !important;
    max-width: 100% !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-top-area.single-mode .hp-mode-switch {
    display: inline-grid !important;
    grid-template-columns: minmax(110px, 150px) !important;
    width: auto !important;
    max-width: 150px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-top-area.single-mode .hp-mode-btn.static-mode {
    width: 100% !important;
    min-width: 110px !important;
    max-width: 150px !important;
    padding-left: 14px !important;
    padding-right: 14px !important;
  }



  /* =========================================================
     PLATFORM OVERLAY CARD - v2.4
     Matches the Cryptogram in-puzzle overlay behavior.
     IMPORTANT: this overlay is inside the Sudoku puzzle frame,
     not a full-page blocking modal.
     ========================================================= */
  #hp-sudoku-container.hp-sudoku,
  #hp-sudoku-container.hp-sudoku .hp-mount {
    position: relative !important;
    overflow: visible !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay {
    position: absolute !important;
    inset: 0 !important;
    z-index: 50 !important;
    background: rgba(255,255,255,.76) !important;
    border-radius: 18px !important;
    padding: 16px !important;
    display: none !important;
    align-items: center !important;
    justify-content: center !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay.on {
    display: flex !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-modal {
    background: #fff !important;
    width: min(500px, 100%) !important;
    max-width: 500px !important;
    border-radius: 18px !important;
    padding: 18px 20px 18px !important;
    border: 1px solid #e9eef3 !important;
    box-shadow: 0 18px 48px rgba(0,0,0,.18) !important;
    text-align: center !important;
    color: #222 !important;
    max-height: calc(100% - 24px) !important;
    overflow-y: auto !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay-icon {
    
    font-size: 30px !important;
    line-height: 1 !important;
    color: #4B006F !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    
    margin-bottom: 8px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-status {
    margin: 0 0 8px !important;
    font-size: 24px !important;
    line-height: 1.1 !important;
    font-weight: 900 !important;
    color: #555 !important;
    text-align: center !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay-title {
    margin: 0 0 18px !important;
    font-size: 28px !important;
    line-height: 1.15 !important;
    font-weight: 900 !important;
    color: #4B006F !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-stats {
    display: block !important;
    margin: 6px auto 10px !important;
    font-size: 12px !important;
    line-height: 1.25 !important;
    font-weight: 800 !important;
    color: #555 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-stat-row {
    display: flex !important;
    flex-wrap: wrap !important;
    justify-content: center !important;
    align-items: center !important;
    gap: 6px 10px !important;
    margin: 0 auto 8px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-stat {
    display: inline-flex !important;
    align-items: center !important;
    gap: 4px !important;
    white-space: nowrap !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-stat .hp-game-icon {
    font-size: 16px !important;
    line-height: 1 !important;
    color: #4B006F !important;
    
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-stat strong {
    color: #4B006F !important;
    font-weight: 900 !important;
    font-size: inherit !important;
    line-height: inherit !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-mode-summary {
    display: flex !important;
    flex-wrap: nowrap !important;
    justify-content: center !important;
    gap: 10px !important;
    margin: 12px auto 18px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-mode-pill {
    display: inline-flex !important;
    flex-direction: column !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 3px !important;
    padding: 6px 8px !important;
    min-width: 92px !important;
    border-radius: 999px !important;
    border: 1px solid #e6c6f5 !important;
    background: #faf3ff !important;
    color: #4B006F !important;
    font-size: 12px !important;
    line-height: 1 !important;
    font-weight: 900 !important;
    white-space: nowrap !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-mode-pill.solved {
    border-color: rgba(0,165,79,.28) !important;
    background: rgba(0,165,79,.08) !important;
    color: #08783f !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-mode-pill.revealed {
    border-color: rgba(104,0,153,.25) !important;
    background: #faf3ff !important;
    color: #4B006F !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-mode-pill.in-progress {
    border-color: rgba(247,148,28,.32) !important;
    background: rgba(247,148,28,.10) !important;
    color: #9a5700 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-mode-pill.not-started {
    border-color: #e5e7eb !important;
    background: #f8fafc !important;
    color: #555 !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay-text {
    max-width: 420px !important;
    margin: 0 auto 10px !important;
    color: #555 !important;
    font-size: 13px !important;
    line-height: 1.3 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-view-finished {
    appearance: none !important;
    border: 0 !important;
    padding: 4px 6px !important;
    background: transparent !important;
    color: #4B006F !important;
    font: inherit !important;
    font-size: 14px !important;
    font-weight: 900 !important;
    text-decoration: underline !important;
    text-underline-offset: 3px !important;
    cursor: pointer !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-view-finished:hover,
  #hp-sudoku-container.hp-sudoku .hp-sudoku-view-finished:focus-visible {
    color: #680099 !important;
    outline: 2px solid rgba(104,0,153,.25) !important;
    outline-offset: 2px !important;
    border-radius: 6px !important;
  }


  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-overlay-close {
    position: absolute !important;
    top: 14px !important;
    right: 14px !important;
    width: 40px !important;
    height: 40px !important;
    border: 0 !important;
    border-radius: 999px !important;
    background: #fff !important;
    color: #4B006F !important;
    box-shadow: 0 8px 22px rgba(0,0,0,.12) !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    cursor: pointer !important;
    z-index: 2 !important;
  }
  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-overlay-close:hover,
  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-overlay-close:focus-visible {
    background: #680099 !important;
    color: #fff !important;
  }
  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-overlay-close .hp-game-icon {
    font-size: 28px !important;
    line-height: 1 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel {
    max-width: 460px !important;
    margin: 12px auto 0 !important;
    padding: 14px 16px !important;
    background: #faf3ff !important;
    border: 1px solid #e6c6f5 !important;
    border-radius: 16px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-title {
    margin: 0 0 5px !important;
    font-size: 15px !important;
    font-weight: 900 !important;
    color: #4B006F !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel p {
    margin: 0 auto 8px !important;
    color: #555 !important;
    font-size: 12px !important;
    line-height: 1.35 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-mode-buttons {
    display: flex !important;
    flex-wrap: wrap !important;
    justify-content: center !important;
    gap: 10px !important;
    margin-top: 4px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-actions {
    display: flex !important;
    justify-content: center !important;
    align-items: center !important;
    gap: 10px !important;
    flex-wrap: wrap !important;
    margin-top: 12px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn {
    border: 2px solid transparent !important;
    border-radius: 12px !important;
    min-height: 36px !important;
    padding: 8px 10px !important;
    font-weight: 900 !important;
    cursor: pointer !important;
    text-decoration: none !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    font-family: inherit !important;
    font-size: 14px !important;
    line-height: 1.1 !important;
    transition: all .18s ease !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.primary {
    background: #680099 !important;
    color: #fff !important;
    border-color: #680099 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.primary:hover,
  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.primary:focus-visible {
    background: #fff !important;
    border-color: #d9b7ed !important;
    color: #4B006F !important;
    transform: translateY(-1px) !important;
    outline: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.secondary {
    background: #fff !important;
    color: #333 !important;
    border-color: #e1e5ea !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.secondary:hover,
  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.secondary:focus-visible {
    background: #680099 !important;
    border-color: #680099 !important;
    color: #fff !important;
    transform: translateY(-1px) !important;
    outline: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.mode-easy {
    background: rgba(0,165,79,.08) !important;
    border-color: rgba(0,165,79,.32) !important;
    color: #08783f !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.mode-easy:hover,
  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.mode-easy:focus-visible {
    background: #00A54F !important;
    border-color: #00A54F !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.mode-medium {
    background: rgba(247,148,28,.10) !important;
    border-color: rgba(247,148,28,.38) !important;
    color: #9a5700 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.mode-medium:hover,
  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.mode-medium:focus-visible {
    background: #F7941C !important;
    border-color: #F7941C !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.mode-hard {
    background: rgba(237,27,36,.08) !important;
    border-color: rgba(237,27,36,.32) !important;
    color: #b11218 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.mode-hard:hover,
  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.mode-hard:focus-visible {
    background: #ED1B24 !important;
    border-color: #ED1B24 !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-badges {
    display: none !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-modal-actions {
    display: grid !important;
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    gap: 8px !important;
    max-width: none !important;
    margin: 10px 0 0 !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    min-height: 36px !important;
    padding: 8px 10px !important;
    border: 2px solid transparent !important;
    border-radius: 12px !important;
    font-family: inherit !important;
    font-size: 12px !important;
    font-weight: 900 !important;
    text-decoration: none !important;
    cursor: pointer !important;
    transition: all .18s ease !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn.primary-action {
    background: #680099 !important;
    border-color: #680099 !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn.primary-action:hover {
    background: #fff !important;
    color: #4B006F !important;
    border-color: #e6c6f5 !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn.secondary-action {
    background: #fff !important;
    border-color: #e6c6f5 !important;
    color: #4B006F !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn.secondary-action:hover,
  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn.neutral-action:hover {
    background: #680099 !important;
    border-color: #680099 !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn.share-action {
    background: #faf3ff !important;
    border-color: #e6c6f5 !important;
    color: #4B006F !important;
    box-shadow: 0 4px 12px rgba(104,0,153,.12) !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn.share-action:hover {
    background: #680099 !important;
    border-color: #680099 !important;
    color: #fff !important;
    transform: translateY(-1px) !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn.neutral-action {
    background: #fff !important;
    border-color: #e1e5ea !important;
    color: #333 !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn.danger-action {
    grid-column: 1 / -1 !important;
    width: min(220px, 100%) !important;
    justify-self: center !important;
    background: #fff !important;
    border-color: #ffb4b4 !important;
    color: #ED1B24 !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-link-btn.danger-action:hover {
    background: #ED1B24 !important;
    border-color: #ED1B24 !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay-footer {
    display: block !important;
    margin-top: 10px !important;
    color: #777 !important;
    font-size: 12px !important;
  }


  #hp-sudoku-container.hp-sudoku .hp-overlay-mode-pill span {
    display: block !important;
    font-size: 11px !important;
    line-height: 1 !important;
    font-weight: 900 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-mode-pill strong {
    display: block !important;
    font-size: 12px !important;
    line-height: 1 !important;
    font-weight: 900 !important;
  }

  @media (max-width: 640px) {
    #hp-sudoku-container.hp-sudoku #hp-overlay {
      padding: 10px !important;
    }

    #hp-sudoku-container.hp-sudoku #hp-overlay .hp-modal {
      padding: 16px 14px 16px !important;
      max-height: calc(100% - 20px) !important;
    }

    #hp-sudoku-container.hp-sudoku #hp-overlay-title {
      font-size: 22px !important;
      margin-bottom: 8px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-overlay-mode-summary {
      gap: 5px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-overlay-mode-pill {
      min-width: 0 !important;
      flex: 1 1 0 !important;
      padding: 6px 4px !important;
      font-size: 11px !important;
    }

    #hp-sudoku-container.hp-sudoku #hp-overlay .hp-modal-actions {
      grid-template-columns: 1fr !important;
    }
  }

  /* =========================================================
     SUDOKU SUCCESS / REVEAL CARD - v4.1
     Match Knights & Knaves compact overlay while preserving
     Sudoku theme color and Share This Puzzle functionality.
     ========================================================= */
  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-modal {
    width: min(720px, 100%) !important;
    max-width: 720px !important;
    padding: 30px 36px 32px !important;
    position: relative !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-overlay-close {
    top: 10px !important;
    right: 10px !important;
    width: 34px !important;
    height: 34px !important;
    z-index: 5 !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-overlay-close .hp-game-icon {
    font-size: 22px !important;
    
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay-icon {
    font-size: 30px !important;
    margin-bottom: 0 !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay-title {
    margin: 0 0 18px !important;
    font-size: 28px !important;
    line-height: 1.15 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-stats {
    margin: 12px auto 14px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-overlay-stat-row {
    flex-wrap: nowrap !important;
    gap: 0 18px !important;
    margin: 0 auto 14px !important;
    white-space: nowrap !important;
  }

  #hp-sudoku-container.hp-sudoku #hp-overlay-text,
  #hp-sudoku-container.hp-sudoku #hp-overlay-footer,
  #hp-sudoku-container.hp-sudoku #hp-overlay .hp-modal-actions {
    display: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel {
    max-width: 600px !important;
    margin: 18px auto 0 !important;
    padding: 0 !important;
    background: transparent !important;
    border: 0 !important;
    border-radius: 0 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-overlay-message {
    margin: 18px auto 16px !important;
    font-size: 22px !important;
    line-height: 1.25 !important;
    color: #222 !important;
    font-weight: 500 !important;
    text-align: center !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-overlay-next-copy {
    margin: 18px auto 16px !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    gap: 4px !important;
    color: #555 !important;
    font-size: 18px !important;
    line-height: 1.25 !important;
    font-weight: 800 !important;
    text-align: center !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-overlay-next-copy strong {
    font-size: 22px !important;
    color: #555 !important;
    font-weight: 900 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-overlay-next-copy span {
    display: block !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-actions {
    display: flex !important;
    justify-content: center !important;
    align-items: center !important;
    gap: 14px !important;
    flex-wrap: wrap !important;
    margin-top: 14px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn {
    border: 2px solid transparent !important;
    border-radius: 14px !important;
    min-height: 42px !important;
    min-width: 220px !important;
    padding: 10px 22px !important;
    font-weight: 900 !important;
    cursor: pointer !important;
    text-decoration: none !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    font-family: inherit !important;
    font-size: 14px !important;
    line-height: 1.1 !important;
    transition: all .18s ease !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.primary {
    background: #680099 !important;
    color: #fff !important;
    border-color: #680099 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.primary:hover,
  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.primary:focus-visible {
    background: #fff !important;
    border-color: #e6c6f5 !important;
    color: #4B006F !important;
    transform: translateY(-1px) !important;
    outline: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.secondary {
    background: #faf3ff !important;
    border-color: #e6c6f5 !important;
    color: #4B006F !important;
    box-shadow: 0 4px 12px rgba(104,0,153,.12) !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.secondary:hover,
  #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn.secondary:focus-visible {
    background: #680099 !important;
    border-color: #680099 !important;
    color: #fff !important;
    transform: translateY(-1px) !important;
    outline: none !important;
  }

  @media (max-width: 640px) {
    #hp-sudoku-container.hp-sudoku #hp-overlay .hp-modal {
      width: min(720px, 100%) !important;
      padding: 22px 16px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-overlay-stat-row {
      flex-wrap: wrap !important;
      gap: 6px 12px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-overlay-mode-summary {
      flex-wrap: wrap !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-actions {
      gap: 8px !important;
    }

    #hp-sudoku-container.hp-sudoku .hp-sudoku-next-panel-btn {
      min-width: min(190px, 100%) !important;
    }
  }

  /* v4.10: Pause layer stays over the board, including on narrow phones. */
  #hp-sudoku-container.hp-sudoku .hp-col-left.hp-is-paused {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "board";
    isolation: isolate;
  }

  #hp-sudoku-container.hp-sudoku .hp-col-left.hp-is-paused > .hp-grid {
    grid-area: board;
    align-self: center;
  }

  #hp-sudoku-container.hp-sudoku .hp-col-left.hp-is-paused > .hp-grid {
    filter: blur(5px);
    opacity: .44;
    pointer-events: none;
    user-select: none;
  }

  /* Blur alone could leave digits readable around the edge of the panel. */
  #hp-sudoku-container.hp-sudoku .hp-is-paused .hp-grid .hp-cell-inner {
    visibility: hidden !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-rs-top-area[inert],
  #hp-sudoku-container.hp-sudoku .hp-col-right[inert] .hp-btn-grid,
  #hp-sudoku-container.hp-sudoku .hp-col-right[inert] .hp-action-grid,
  #hp-sudoku-container.hp-sudoku .hp-col-right[inert] .hp-toolbar-icon-controls,
  #hp-sudoku-container.hp-sudoku .hp-col-right[inert] .hp-tools-tray,
  #hp-sudoku-container.hp-sudoku .hp-col-right[inert] .hp-timer-toggle,
  #hp-sudoku-platform #hp-side-help[inert] {
    opacity: .60;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-layer[hidden] {
    display: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-layer {
    grid-area: board;
    z-index: 20;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    padding: clamp(5px, 2vw, 14px);
    background: rgba(247, 236, 255, .40);
    animation: hpSudokuPauseFade .15s ease-out;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-card {
    width: 100%;
    max-width: 350px;
    min-width: 0;
    padding: clamp(12px, 3vw, 24px);
    background: #fff;
    color: #36313a;
    border: 1px solid #e6c6f5;
    border-radius: 16px;
    box-shadow: 0 14px 36px rgba(75, 0, 111, .16);
    text-align: center;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    width: 38px;
    height: 38px;
    margin: 0 auto 8px;
    background: #f7ecff;
    border-radius: 50%;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-icon::before,
  #hp-sudoku-container.hp-sudoku .hp-pause-icon::after {
    content: "";
    height: 16px;
    width: 5px;
    border-radius: 2px;
    background: #670099;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-title {
    margin: 0 0 6px !important;
    color: #670099 !important;
    font: 900 clamp(20px, 3vw, 24px)/1.2 Roboto, Arial, sans-serif !important;
    letter-spacing: normal !important;
    text-transform: none !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-copy {
    font: 400 14px/1.4 Roboto, Arial, sans-serif !important;
    color: #4b4650 !important;
    margin: 0 0 12px !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-resume,
  #hp-sudoku-container.hp-sudoku .hp-pause-membership {
    display: flex !important;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    width: 100%;
    padding: 8px 12px;
    border: 2px solid #670099 !important;
    border-radius: 8px;
    font: 800 14px/1.3 Roboto, Arial, sans-serif !important;
    letter-spacing: normal !important;
    text-decoration: none !important;
    text-transform: none !important;
    cursor: pointer;
    transition: background .15s, color .15s;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-resume {
    background: #670099 !important;
    color: #fff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-resume:hover {
    background: #4b006f !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-membership {
    background: #fff !important;
    color: #670099 !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-membership:hover {
    background: #f7ecff !important;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-resume:focus-visible,
  #hp-sudoku-container.hp-sudoku .hp-pause-membership:focus-visible {
    outline: 3px solid #4b006f !important;
    outline-offset: 3px;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-promo {
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid #e6c6f5;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-promo-title {
    display: block;
    color: #4b006f;
    font: 800 15px/1.3 Roboto, Arial, sans-serif;
    margin-bottom: 6px;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-heart {
    color: #670099;
    margin-right: 4px;
  }

  #hp-sudoku-container.hp-sudoku .hp-pause-promo .hp-pause-copy:last-child {
    margin-bottom: 0 !important;
  }

  @keyframes hpSudokuPauseFade {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  @media (max-width: 420px) {
    #hp-sudoku-container.hp-sudoku .hp-pause-icon {
      width: 32px;
      height: 32px;
      margin-bottom: 5px;
    }
    #hp-sudoku-container.hp-sudoku .hp-pause-copy {
      font-size: 13px !important;
      margin-bottom: 8px !important;
    }
    #hp-sudoku-container.hp-sudoku .hp-pause-promo {
      padding-top: 9px;
      margin-top: 10px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    #hp-sudoku-container.hp-sudoku .hp-pause-layer {
      animation: none;
    }
    #hp-sudoku-container.hp-sudoku .hp-pause-resume,
    #hp-sudoku-container.hp-sudoku .hp-pause-membership {
      transition: none;
    }
  }

</style>

        ${pageData?.puzzleDate ? `
     <div class="hp-puzzle-date">
            ${escapeHtml(formatPuzzleDate(pageData.puzzleDate))}
          </div>
        ` : ""}


        <div class="hp-completion-status" id="hp-completion-status" aria-live="polite" aria-hidden="true"></div>

        <div class="hp-rs-top-area ${hasMultipleModes ? "" : "single-mode"}">
          <div class="hp-rs-level-panel ${availableModes.includes("challenge") ? "has-challenge" : "no-challenge"}">
            <div class="hp-rs-level-title">${hasMultipleModes ? "Choose Your Level" : "Level:"}</div>
            <div class="hp-mode-switch-wrap">
              <div class="hp-mode-switch" role="tablist" aria-label="Choose Sudoku difficulty">
                ${availableModes.map(mode => {
                  const label = mode.charAt(0).toUpperCase() + mode.slice(1);
                  if (!hasMultipleModes) {
                    return `<button class="hp-mode-btn active static-mode" data-static-mode="${escapeHtml(mode)}" type="button" aria-current="true" aria-disabled="true">${escapeHtml(label)}</button>`;
                  }
                  return `<button class="hp-mode-btn ${currentMode === mode ? "active" : ""}" data-mode="${escapeHtml(mode)}" role="tab" aria-selected="${currentMode === mode ? "true" : "false"}">${escapeHtml(label)}</button>`;
                }).join("")}
              </div>
            </div>
          </div>
        </div>

        <div class="hp-layout">
          <div class="hp-col-left">
            <div class="hp-grid" id="hp-board" role="grid" aria-label="${escapeHtml(cfg.boardAria)}"></div>
            <div class="hp-pause-layer" id="hp-sudoku-pause" role="dialog"
                 aria-labelledby="hp-sudoku-pause-title" aria-describedby="hp-sudoku-pause-description" hidden>
              <div class="hp-pause-card">
                <span class="hp-pause-icon" aria-hidden="true"></span>
                <h3 class="hp-pause-title" id="hp-sudoku-pause-title">Puzzle Paused</h3>
                <p class="hp-pause-copy" id="hp-sudoku-pause-description">Take your time. Your puzzle will be here.</p>
                <button class="hp-pause-resume" type="button" data-a="resume-puzzle">Resume Puzzle</button>
                ${isMemberPage ? `
                  <div class="hp-pause-promo">
                    <strong class="hp-pause-promo-title"><span class="hp-pause-heart" aria-hidden="true">♥</span> Thank you for being a member!</strong>
                    <p class="hp-pause-copy">Your support helps us bring you fresh puzzles every day.</p>
                  </div>
                ` : `
                  <div class="hp-pause-promo">
                    <strong class="hp-pause-promo-title">Make Every Day a Puzzle Day!</strong>
                    <p class="hp-pause-copy">Unlock thousands of brain-teasing puzzles with a Hare Publishing membership.</p>
                    <a class="hp-pause-membership" href="/membership" target="_blank" rel="noopener noreferrer"
                       aria-label="Explore Membership (opens in a new tab)">Explore Membership</a>
                  </div>
                `}
              </div>
            </div>
          </div>

          <div class="hp-col-right hp-rs-right">
            <div class="hp-timer-toolbar-row">
              <div class="hp-timer-area" aria-label="Timer">
                <span class="hp-timer-display" id="hp-timer">00:00:00</span>
                <div class="hp-timer-controls">
                  <button class="hp-btn-sm hp-timer-toggle" id="hp-timer-toggle" data-a="t-start" aria-label="Start timer" title="Start" type="button">
                    <img id="hp-timer-toggle-icon" src="${TIMER_PLAY_ICON}" alt="">
                  </button>
                </div>
              </div>
              <div class="hp-toolbar-icon-controls" aria-label="Sudoku quick controls">
                <button class="hp-help-icon-btn" data-a="help" type="button" aria-label="Help" title="Help">
                  <img src="${HELP_BUTTON_ICON}" alt="">
                </button>
                <button class="hp-tools-toggle" id="hp-tools-toggle" data-a="tools-toggle" type="button" aria-expanded="false" aria-controls="hp-tools-tray" aria-label="Open tools" title="Open tools">
                  <img id="hp-tools-toggle-icon" src="${TOOLS_CLOSED_ICON}" alt="">
                </button>
              </div>
            </div>

            <div class="hp-tools-tray" id="hp-tools-tray" aria-hidden="true">
              <div class="hp-puzzle-tools hp-rs-tools" aria-label="Sudoku tools">
                <button class="hp-tool-btn hint-toggle" id="hp-hints-btn" data-a="hints-toggle" type="button" aria-pressed="false">Hints: OFF</button>
                <button class="hp-tool-btn reveal" id="hp-check-toggle-btn" data-a="check-toggle" type="button" aria-pressed="false">Check: OFF</button>
                <button class="hp-tool-btn reveal" data-a="reveal-cell" type="button">Reveal Cell</button>
              </div>
              <div class="hp-stat hidden" id="hp-stat" aria-live="polite">Tap a cell to begin</div>
            </div>

            <div class="hp-btn-grid" aria-label="Number pad">
              <button class="hp-btn hp-keypad-btn" data-n="1" aria-label="Enter 1">1</button>
              <button class="hp-btn hp-keypad-btn" data-n="2" aria-label="Enter 2">2</button>
              <button class="hp-btn hp-keypad-btn" data-n="3" aria-label="Enter 3">3</button>
              <button class="hp-btn hp-keypad-action-btn hp-notes-keypad-btn" id="hp-notes-btn" type="button" aria-pressed="false" aria-label="Turn notes on" title="Notes off"><span class="hp-keypad-action-symbol notes-symbol" aria-hidden="true"><img class="hp-keypad-action-icon" src="${KEYPAD_NOTES_OFF_ICON}" alt=""></span></button>

              <button class="hp-btn hp-keypad-btn" data-n="4" aria-label="Enter 4">4</button>
              <button class="hp-btn hp-keypad-btn" data-n="5" aria-label="Enter 5">5</button>
              <button class="hp-btn hp-keypad-btn" data-n="6" aria-label="Enter 6">6</button>
              <button class="hp-btn hp-keypad-action-btn" data-a="erase" type="button" aria-label="Erase cell" title="Erase"><span class="hp-keypad-action-symbol erase-symbol" aria-hidden="true"><img class="hp-keypad-action-icon" src="${KEYPAD_ERASE_ICON}" alt=""></span></button>

              <button class="hp-btn hp-keypad-btn" data-n="7" aria-label="Enter 7">7</button>
              <button class="hp-btn hp-keypad-btn" data-n="8" aria-label="Enter 8">8</button>
              <button class="hp-btn hp-keypad-btn" data-n="9" aria-label="Enter 9">9</button>
              <button class="hp-btn hp-keypad-action-btn" id="hp-undo-btn" data-a="undo" type="button" aria-label="Undo last action" title="Nothing to undo" disabled><span class="hp-keypad-action-symbol undo-symbol" aria-hidden="true"><img class="hp-keypad-action-icon" src="${KEYPAD_UNDO_ICON}" alt=""></span></button>
            </div>

            <div class="hp-action-grid">
              <button class="hp-btn-sm" data-a="reset-board" aria-label="Start over">Start Over</button>
              <button class="hp-btn-sm reveal" data-a="reveal-answer" aria-label="Reveal answers">Reveal Answers</button>
            </div>

            <p style="text-align:center; font-size:11px; color:#999; margin-top:10px;">
              Use Keyboard Arrows or Numbers
            </p>
          </div>
        </div>

        <div class="hp-overlay" id="hp-help-overlay" aria-hidden="true">
          <div class="hp-modal" role="dialog" aria-modal="true" aria-label="How to play Sudoku">
            <h3>Welcome to Sudoku!</h3>
            <div class="hp-help-modal-content">
              <div>
                <div class="hp-help-section-title">The Goal</div>
                <p>Fill every empty cell with a number from 1 to 9.</p>
              </div>

              <div>
                <div class="hp-help-section-title">The Rules</div>
                <p>Each row, column, and 3×3 box must contain the numbers 1 through 9 only once.</p>
              </div>

              <div>
                <div class="hp-help-section-title">Getting Started</div>
                <p>The puzzle begins with some numbers already filled in. These are called givens and cannot be changed.</p>
                <p>Tap any empty cell to begin solving.</p>
              </div>

              <div>
                <div class="hp-help-section-title">Puzzle Controls</div>

                <p class="hp-help-icon-line double-icon">
                  <span class="hp-help-icons-pair">
                    <img class="hp-help-icon" src="${TIMER_PLAY_ICON}" alt="">
                    <img class="hp-help-icon" src="${TIMER_PAUSE_ICON}" alt="">
                  </span>
                  <span>The timer starts automatically when you begin. Use Pause to take a break and Resume Puzzle to continue.</span>
                </p>

                <p class="hp-help-icon-line">
                  <img class="hp-help-icon" src="${NOTES_OFF_ICON}" alt="">
                  <span><strong>Notes Mode</strong> lets you add small candidate numbers to help track possible answers.</span>
                </p>

                <p class="hp-help-icon-line">
                  <img class="hp-help-icon" src="${ERASE_BUTTON_ICON}" alt="">
                  <span><strong>Erase</strong> removes the entry from the selected cell.</span>
                </p>

                <p class="hp-help-icon-line">
                  <img class="hp-help-icon" src="${KEYPAD_UNDO_ICON}" alt="">
                  <span><strong>Undo Mode</strong> undoes your last actions.</span>
                </p>

                <p class="hp-help-icon-line">
                  <img class="hp-help-icon" src="${TOOLS_CLOSED_ICON}" alt="">
                  <span><strong>Toolbar</strong> opens extra Sudoku tools:</span>
                </p>
              </div>

              <div>
                <ul class="hp-help-list">
                  <li><strong>Number pad:</strong> A number turns gray once nine or more copies are on the board, including givens. This does not check whether they are correct, and the number remains selectable.</li>
                  <li><strong>Hints:</strong> Highlights the selected rows and columns of the selected cell. It will also highlight errors in red.</li>
                  <li><strong>Check:</strong> Shows correct entries in green and mistakes in red.</li>
                  <li><strong>Reveal Cell:</strong> Shows the correct answer for the selected cell.</li>
                  <li><strong>Start Over:</strong> Clears the puzzle and resets the timer.</li>
                  <li><strong>Reveal Answers:</strong> Ends the puzzle and shows the full solution.</li>
                </ul>
              </div>
            </div>
            <div class="hp-modal-actions">
              <button class="hp-link-btn full secondary" data-a="close-help">Back to Puzzle</button>
            </div>
          </div>
        </div>

        <div class="hp-overlay" id="hp-overlay" aria-hidden="true">
          <div class="hp-modal" role="dialog" aria-modal="true" aria-label="Puzzle complete">
            <button class="hp-overlay-close" type="button" data-a="close-solved" aria-label="Close success card"><span class="hp-game-icon" aria-hidden="true">${hpGameIcon("close")}</span></button>
            <div id="hp-overlay-icon" class="hp-game-icon">${hpGameIcon("celebration")}</div>
            <div id="hp-overlay-status" class="hp-overlay-status">Solved</div>
            <h3 id="hp-overlay-title">${escapeHtml(cfg.solvedTitle)}</h3>

            <div class="hp-badges">
              <span class="hp-badge" id="hp-badge-id"></span>
              <span class="hp-badge" id="hp-badge-time"></span>
            </div>

            <div class="hp-overlay-stats" id="hp-overlay-stats" aria-label="Sudoku statistics"></div>

            <p id="hp-overlay-text">${escapeHtml(cfg.solvedText)}</p>

            <div class="hp-sudoku-next-panel" id="hp-overlay-next-panel"></div>

            <small id="hp-overlay-footer">${escapeHtml(cfg.footer)}</small>
          </div>
        </div>
      `;
      boardEl = mount.querySelector("#hp-board");
      pausePanelEl = mount.querySelector("#hp-sudoku-pause");
      pauseResumeBtn = pausePanelEl.querySelector('[data-a="resume-puzzle"]');
      pauseBlockedEls = [
        boardEl,
        mount.querySelector(".hp-col-right"),
        mount.querySelector(".hp-rs-top-area"),
        container.closest("#hp-sudoku-platform")?.querySelector("#hp-side-help")
      ].filter(Boolean);
      pausePanelActive = false;
      pauseFocusReturn = null;
      statEl = mount.querySelector("#hp-stat");
      completionStatusEl = mount.querySelector("#hp-completion-status");
      timerEl = mount.querySelector("#hp-timer");
      timerToggleBtn = mount.querySelector("#hp-timer-toggle");
      timerToggleIcon = mount.querySelector("#hp-timer-toggle-icon");
      notesBtn = mount.querySelector("#hp-notes-btn");
      notesToggleIcon = null;
      undoBtn = mount.querySelector("#hp-undo-btn");
      overlayEl = mount.querySelector("#hp-overlay");
      helpOverlayEl = mount.querySelector("#hp-help-overlay");
      hintsBtn = mount.querySelector("#hp-hints-btn");
      checkToggleBtn = mount.querySelector("#hp-check-toggle-btn");
      toolsToggleBtn = mount.querySelector("#hp-tools-toggle");
      toolsToggleIcon = mount.querySelector("#hp-tools-toggle-icon");
      toolsTrayEl = mount.querySelector("#hp-tools-tray");
      badgeIdEl = mount.querySelector("#hp-badge-id");
      badgeTimeEl = mount.querySelector("#hp-badge-time");
      overlayIconEl = mount.querySelector("#hp-overlay-icon");
      overlayStatusEl = mount.querySelector("#hp-overlay-status");
      overlayTitleEl = mount.querySelector("#hp-overlay-title");
      overlayTextEl = mount.querySelector("#hp-overlay-text");
      overlayStatsEl = mount.querySelector("#hp-overlay-stats");
      overlayNextPanelEl = mount.querySelector("#hp-overlay-next-panel");
      overlayFooterEl = mount.querySelector("#hp-overlay-footer");

      toolsOpen = false;
      updateToolsTray();
      updateTimerUI();
      buildBoard();
      bindUIEvents();
      updateInstructionText();
      applyMobileKeypadSizing();

      const state = getState();
      if (state.solved || state.revealed) {
        showOverlay();
      }
    }

    function resetCurrentPuzzle() {
      const wasFinished = isFinished();
      const prompt = wasFinished
        ? "Start over? This will erase this level's completed result and make it a new puzzle again."
        : "Clear Board?";
      if (!confirm(prompt)) return;

      pauseTimer(false);
      states[currentMode] = defaultState();
      const storageKey = getSaveKey(currentMode);

      // Start Over is an intentional downgrade from finished/in-progress to new.
      // Remove both the active record and the protected recovery copy so the
      // level behaves exactly as if it had never been opened.
      try {
        if (Core && typeof Core.removeSavedState === "function") {
          Core.removeSavedState(storageKey, { allowDowngrade: true });
        } else {
          window.HarePuzzleProgressCore?.allowDowngradeOnce?.(storageKey);
          localStorage.removeItem(storageKey);
        }
        localStorage.removeItem(`hp_backup__${storageKey}`);
      } catch (err) {
        console.warn("HareSudokuPlatformEngine: unable to erase puzzle progress.", err);
      }

      cells.forEach((c, i) => {
        renderCell(i);
        c.el.classList.remove("is-wrong", "is-right", "selected", "hint-line", "hint-match", "hint-conflict");
      });

      selected = null;
      updateTimerUI();
      closeOverlayWithoutSaving();

      notesOn = false;
      hintsOn = false;
      checkOn = false;
      updateHintsButton();
      updateCheckButton();
      updateNotesButton();
      updateUndoButton();
      updateNumberPadCounts();

      statEl.textContent = "Tap a cell to begin";
      updateCompletionStatus();
      emitSudokuStateChange(currentMode, "reset");
    }

    function checkCurrentPuzzle() {
      const state = getState();
      if (isFinished()) return;

      clearCheckMarks();

      cells.forEach((c, i) => {
        if (!c.given && state.cells[i].value) {
          if (state.cells[i].value === getConfig().solution[i]) {
            c.el.classList.add("is-right");
          } else {
            c.el.classList.add("is-wrong");
          }
        }
      });

      if (computeSolved()) showSolved();
    }

    function shareCurrentPuzzle() {
      const cfg = getConfig();
      const state = getState();

      const shareText = getShareMessage(cfg, state);
      const baseUrl = `${window.location.origin}${window.location.pathname}`;
      const shareUrl = `${baseUrl}?puzzle=${encodeURIComponent(cfg.puzzleId)}`;

      const shareData = {
        title: `${getPuzzleDisplayName(cfg)} — Hare Publishing`,
        // Put the URL inside the text instead of using the separate url field.
        // Some share targets, especially Messages on iOS/macOS, show only the URL
        // when the url field is provided separately.
        text: `${shareText}\n${shareUrl}`
      };

      if (navigator.share) {
        navigator.share(shareData).catch(() => {});
      } else {
        try {
          navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
          statEl.textContent = "Share text copied! 📋 ";
        } catch {
          statEl.textContent = "Copy the link from your address bar 🙂 ";
        }
      }
    }

    function switchMode(nextMode) {
      if (pausePanelActive || !PUZZLES[nextMode] || nextMode === currentMode) return;

      pauseTimer(true);

      if (cells[selected]?.el) cells[selected].el.classList.remove("selected");
      selected = null;

      currentMode = nextMode;
      hintsOn = false;
      checkOn = false;
      saveTick = 0;
      injectSchema();
      renderUI();

    }

    window.HareSudokuSelectMode = function(mode) {
      if (mode) switchMode(String(mode).toLowerCase());
    };

    function bindUIEvents() {
      mount.querySelectorAll("[data-mode]").forEach(btn => {
        btn.addEventListener("click", () => {
          switchMode(btn.dataset.mode);
        });
      });

      if (mountClickHandler) {
        mount.removeEventListener("click", mountClickHandler);
      }

      mountClickHandler = (e) => {
        if (pausePanelActive) {
          if (e.target.closest('[data-a="resume-puzzle"]')) {
            resumePuzzle();
          }
          // The new-tab CTA is a native link. All other puzzle actions are
          // blocked (including synthetic clicks from the platform's Help button).
          return;
        }

        const link = e.target.closest("a[href]");
        if (link) return;

        const nBtn = e.target.closest("[data-n]");
        if (nBtn) {
          handleInput(parseInt(nBtn.dataset.n, 10));
          return;
        }

        const aBtn = e.target.closest("[data-a]");
        if (!aBtn) return;

        const state = getState();
        const a = aBtn.dataset.a;

        if (a === "tools-toggle") {
          toolsOpen = !toolsOpen;
          updateToolsTray();
          return;
        }

        if (a === "erase") {
          handleInput(0);
          return;
        }

        if (a === "undo") {
          undoLastAction();
          return;
        }

        if (a === "clear") {
          clearCheckMarks();
          checkOn = false;
          updateCheckButton();
          statEl.textContent = isFinished() ? "Answer revealed." : "Check highlights cleared.";
          return;
        }

        if (a === "help") {
          if (helpOverlayEl) {
            helpOverlayEl.classList.add("on");
            helpOverlayEl.setAttribute("aria-hidden", "false");
          }
          return;
        }

        if (a === "close-help") {
          if (helpOverlayEl) {
            helpOverlayEl.classList.remove("on");
            helpOverlayEl.setAttribute("aria-hidden", "true");
          }
          return;
        }

        if (a === "hints-toggle") {
          hintsOn = !hintsOn;
          updateHintsButton();
          applyHintHighlights();
          updateInstructionText();
          return;
        }

        if (a === "check-toggle") {
          checkOn = !checkOn;
          updateCheckButton();
          if (checkOn) {
            checkCurrentPuzzle();
            statEl.textContent = "Check turned on.";
          } else {
            clearCheckMarks();
            statEl.textContent = "Check turned off.";
          }
          updateInstructionText();
          return;
        }

        if (a === "reveal-cell") {
          revealSelectedCell();
          return;
        }

        if (a === "t-start") {
          startTimer();
          return;
        }

        if (a === "t-pause") {
          pausePuzzle();
          return;
        }

        if (a === "t-reset") {
          pauseTimer(false);
          state.elapsed = 0;
          updateTimerUI();
          saveCurrentState();
          return;
        }

        if (a === "reset-board") {
          resetCurrentPuzzle();
          return;
        }

        if (a === "reveal-answer") {
          revealAnswer();
          return;
        }

        if (a === "check") {
          checkOn = true;
          updateCheckButton();
          checkCurrentPuzzle();
          return;
        }

        if (a === "close-solved") {
          hideOverlay();
          return;
        }

        if (a === "view-finished-puzzle") {
          hideOverlay();
          window.requestAnimationFrame(() => {
            boardEl?.scrollIntoView({ behavior: "smooth", block: "center" });
          });
          return;
        }

        if (a === "share") {
          shareCurrentPuzzle();
          return;
        }

        if (a === "request-next-sudoku") {
          hideOverlay();
          if (typeof window.HareSudokuRequestNextSudoku === "function") {
            window.HareSudokuRequestNextSudoku({ source: "overlay", kind: aBtn.dataset.nextKind || "recommended" });
          }
          return;
        }

        if (a === "overlay-next-puzzle") {
          const nextId = aBtn.getAttribute("data-puzzle-id");
          const nextMode = aBtn.getAttribute("data-mode");
          const cfg = getConfig();
          const currentId = String(cfg && cfg.puzzleId ? cfg.puzzleId : "");
          hideOverlay();

          // If the next unfinished puzzle for that level is this same Sudoku set,
          // stay on the page and switch to the requested difficulty.
          if (nextId && String(nextId) === currentId && nextMode) {
            switchMode(nextMode);
            return;
          }

          // Otherwise load the target Sudoku set and ask the page layer to open
          // the requested difficulty after the new set has mounted.
          if (nextId && typeof window.HareSudokuLoadPuzzle === "function") {
            window.HareSudokuLoadPuzzle(nextId, { scroll: true, mode: nextMode || undefined });
          } else if (nextId) {
            const url = new URL(window.location.href);
            url.searchParams.set("puzzle", nextId);
            if (nextMode) url.searchParams.set("mode", nextMode);
            window.location.href = url.toString();
          }
          return;
        }
      };

      mount.addEventListener("click", mountClickHandler);

      if (notesClickHandler && notesBtn) {
        notesBtn.removeEventListener("click", notesClickHandler);
      }

      notesClickHandler = () => {
        if (isFinished() || pausePanelActive) return;
        notesOn = !notesOn;
        updateNotesButton();
      };

      notesBtn.addEventListener("click", notesClickHandler);

      if (overlayClickHandler && overlayEl) {
        overlayEl.removeEventListener("click", overlayClickHandler);
      }

      overlayClickHandler = (e) => {
        if (e.target === overlayEl) hideOverlay();
        if (e.target === helpOverlayEl) {
          helpOverlayEl.classList.remove("on");
          helpOverlayEl.setAttribute("aria-hidden", "true");
        }
      };

      overlayEl.addEventListener("click", overlayClickHandler);
      if (helpOverlayEl) helpOverlayEl.addEventListener("click", overlayClickHandler);
    }

    keydownHandler = (e) => {
      if (!container.isConnected) return;
      if (!boardEl || pausePanelActive) return;

      if (helpOverlayEl && helpOverlayEl.classList.contains("on")) {
        if (e.key === "Escape") {
          helpOverlayEl.classList.remove("on");
          helpOverlayEl.setAttribute("aria-hidden", "true");
        }
        return;
      }

      if (overlayEl && overlayEl.classList.contains("on")) {
        if (e.key === "Escape") hideOverlay();
        return;
      }

      if (isFinished()) return;
      if (selected === null) return;
      if (!container.contains(document.activeElement) && !container.contains(e.target)) return;

      if (e.key >= "1" && e.key <= "9") {
        e.preventDefault();
        handleInput(parseInt(e.key, 10));
      }

      if (e.key === "Backspace" || e.key === "0" || e.key === "Delete") {
        e.preventDefault();
        handleInput(0);
      }

      const r = Math.floor(selected / 9);
      const c = selected % 9;

      if (e.key === "ArrowUp") {
        e.preventDefault();
        cells[Math.max(0, r - 1) * 9 + c].el.click();
      }

      if (e.key === "ArrowDown") {
        e.preventDefault();
        cells[Math.min(8, r + 1) * 9 + c].el.click();
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        cells[r * 9 + Math.max(0, c - 1)].el.click();
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        cells[r * 9 + Math.min(8, c + 1)].el.click();
      }
    };

    document.addEventListener("keydown", keydownHandler);

    beforeUnloadHandler = () => {
      const state = getState();
      if (state.running) {
        const now = Date.now();
        state.elapsed += (now - lastTick);
        lastTick = now;
      }

      // Return visits should always begin paused with the Play icon.
      state.running = false;

      // Do not recreate an empty record after Start Over. A save begins only
      // after the player has actually interacted with this level again.
      // Save directly without broadcasting a state-change event. Dispatching
      // while the browser is hiding/freezing the page causes other components
      // (notably the Sudoku carousel) to rebuild their DOM during BFCache entry,
      // which can leave newly-created lazy images blank after Back navigation.
      if (hasPersistableProgress(state)) saveState(currentMode, state);
    };

    window.addEventListener("beforeunload", beforeUnloadHandler);
    window.addEventListener("pagehide", beforeUnloadHandler);

    visibilityChangeHandler = () => {
      if (document.visibilityState === "hidden") beforeUnloadHandler();
    };
    document.addEventListener("visibilitychange", visibilityChangeHandler);

    resizeHandler = applyMobileKeypadSizing;
    window.addEventListener("resize", resizeHandler);

    // =========================================================
    // INIT
    // =========================================================
    injectSchema();
    renderUI();

    container.__hpSudokuPlatformCleanup = () => {
      try {
        // The external platform Help button can outlive this engine instance.
        // Always release its inert state when navigating to another puzzle.
        if (pausePanelActive) hidePausePanel();
        if (timerInterval) {
          clearInterval(timerInterval);
          timerInterval = null;
        }

        if (mountClickHandler) mount.removeEventListener("click", mountClickHandler);
        if (notesClickHandler && notesBtn) notesBtn.removeEventListener("click", notesClickHandler);
        if (overlayClickHandler && overlayEl) overlayEl.removeEventListener("click", overlayClickHandler);
        if (overlayClickHandler && helpOverlayEl) helpOverlayEl.removeEventListener("click", overlayClickHandler);
        if (keydownHandler) document.removeEventListener("keydown", keydownHandler);
        if (beforeUnloadHandler) {
          window.removeEventListener("beforeunload", beforeUnloadHandler);
          window.removeEventListener("pagehide", beforeUnloadHandler);
        }
        if (visibilityChangeHandler) document.removeEventListener("visibilitychange", visibilityChangeHandler);
        if (resizeHandler) window.removeEventListener("resize", resizeHandler);
      } finally {
        delete container.dataset.hpSudokuMounted;
        delete container.__hpSudokuPlatformCleanup;
      }
    };

  }
};

// Backward-compatible alias for pages that still call HareSudokuEngine directly.
window.HareSudokuEngine = window.HareSudokuPlatformEngine;
