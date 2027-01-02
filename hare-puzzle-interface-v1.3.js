/*
 * Hare Publishing | Shared Puzzle Interface
 * Version: 1.3
 * Date: 2027-01-02
 * Supersedes: hare-puzzle-interface-v1.2.js.
 * Changes: supported across nine puzzle types; disabled Wordrow Print; level-aware
 * navigation and stats; font-independent action/help/result icons.
 * No gameplay, storage or analytics changes.
 * Adapter contract v1: a puzzle wrapper supplies read-only context and callbacks.
 */
(function () {
  "use strict";
  if (window.HarePuzzleInterface) return;
  const VERSION = "1.3";
  const scriptURL = document.currentScript?.src;
  const REPO = "https://cdn.jsdelivr.net/gh/harepublishing/harepublishing-puzzles";
  // Central policy: "accessible", "members", or "disabled". Never grants access.
  const PRINT_POLICY = "accessible";
  const SUPPORT_URL = "https://script.google.com/macros/s/AKfycbwb0uiowxfn8f_bTTPqI3jVBYRu8l96SVRqdS_0tg7FESslgVHA6j0lyKMApXnMhx9X/exec";
  const types = {
    cryptogram: ["Cryptogram", "#F7941C", "#995300", "#FFF4E6"],
    sudoku: ["Sudoku", "#670099", "#670099", "#F6EFFA"],
    sudokuChallenge: ["Daily Sudoku Challenge", "#ED1B24", "#B31920", "#FFF1F1"],
    wordrow: ["Wordrow", "#00A54F", "#00723A", "#ECF8F0"],
    wordflower: ["Word Flower", "#F68D91", "#9E3E48", "#FFF0F1"],
    wordSearch: ["Word Search", "#0F7FBB", "#08638F", "#EBF6FC"],
    wordScramble: ["Word Scramble", "#25A28D", "#146E60", "#EAF8F5"],
    krissKross: ["Kriss Kross", "#476695", "#476695", "#F0F4FA"],
    knightsKnaves: ["Knights & Knaves", "#AB8C50", "#765C2C", "#FAF5E9"]
  };
  const instances = new WeakMap();
  let printPromise;
  const text = (value) => String(value ?? "");
  const count = (value) => Math.max(0, Math.floor(Number(value) || 0));
  const fmt = (value) => count(value).toLocaleString("en-CA");
  const el = (tag, cls, value) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value != null) node.textContent = value;
    return node;
  };
  const icons = {
    hub: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    stats: '<path d="M3 20h18M5 16V9h3v7M11 16V4h3v12M17 16v-5h3v5"/>',
    print: '<path d="M7 8V3h10v5M7 17H4a1 1 0 0 1-1-1v-5a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v5a1 1 0 0 1-1 1h-3M7 14h10v7H7zM17 11h1"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.2 1.8c-1 .9-1.7 1.5-1.7 3M12 17h.01"/>',
    library: '<rect x="4" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><path d="m17 5 4 14-4 1-4-14z"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    visibility: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    backspace: '<path d="M22 6H9l-7 6 7 6h13V6Z"/><path d="m12 9 6 6m0-6-6 6"/>',
    undo: '<path d="m9 14-6-6 6-6M3 8h11a6 6 0 0 1 0 12h-3"/>',
    celebration: '<path d="m4 20 3.5-12 8.5 8.5L4 20ZM12 5l2-2m3 5 3-1m-2 5 3 1M10 8l2-2m3 3 2-2M18 3v2m-1-1h2"/><path d="M7 15l2 2"/>',
    local_fire_department: '<path d="M12 22c-4.4 0-7-3.2-7-7 0-3 1.9-5.6 4-7.6-.2 2.2 1.1 3.1 2 3.6C10 6.3 13.8 3.7 14.2 2c2.8 3.1 4.8 6.9 4.8 12.1 0 4.6-2.8 7.9-7 7.9Z"/><path d="M12 22c-1.8 0-3-1.4-3-3.1 0-1.4 1.2-2.8 3-4.5 1.8 1.7 3 3.1 3 4.5 0 1.7-1.2 3.1-3 3.1Z"/>',
    trophy: '<path d="M8 3h8v5a4 4 0 0 1-8 0V3ZM8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4M12 12v5m-4 4h8m-7 0v-4h6v4"/>',
    pending_actions: '<rect x="5" y="5" width="12" height="16" rx="2"/><rect x="8" y="3" width="6" height="4" rx="1"/><path d="M8 10h5m-5 3h3"/><circle cx="17.5" cy="16.5" r="4.5" fill="white"/><path d="M17.5 14v2.5l1.5 1"/>',
    sports_score:'<path d="M5 21V3m0 2h14l-3 4 3 4H5m5-8v4m5 0v4"/>',
    home_and_garden:'<path d="M12 14v8m0-4c-5 0-7-3-7-5 4 0 7 2 7 5m0 1c5 0 7-3 7-5-4 0-7 2-7 5"/><circle cx="12" cy="8" r="2.5"/><path d="M12 5c-5-8-9 0-4 3-6 4 1 9 4 3 3 6 10 1 4-3 5-3 1-11-4-3Z"/>',
    verified:'<path d="m12 2 3 2.5 4-.1.6 4 2.4 3.6-2.4 3.6-.6 4-4-.1-3 2.5-3-2.5-4 .1-.6-4L2 12l2.4-3.6.6-4 4 .1z"/><path d="m8 12 3 3 5-6"/>',
    keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m3 0h1m3 0h1m3 0h1M5 13h1m3 0h1m3 0h1m3 0h1M7 16h10"/>',
    block:'<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
    check_circle:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    error:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
    sync_problem:'<path d="M20 7a8 8 0 0 0-14-1L3 9m0-5v5h5M4 17a8 8 0 0 0 14 1l3-3m-5 0h5v5M12 8v5m0 3h.01"/>',
    restart_alt:'<path d="M3 12a9 9 0 1 1 3 7M3 5v7h7"/>',
    tips_and_updates:'<path d="M9 18h6m-5 3h4M9 15c0-2-4-3-4-7a7 7 0 1 1 14 0c0 4-4 5-4 7zM20 2v4m-2-2h4"/>',
    pause:'<path d="M8 5v14M16 5v14"/>',
    play_arrow:'<path d="m8 5 12 7-12 7z"/>',
    lightbulb:'<path d="M9 18h6m-5 3h4M9 15c0-2-4-3-4-7a7 7 0 1 1 14 0c0 4-4 5-4 7z"/>',
    beenhere: '<path d="M4.5 4h15v10l-7.5 6-7.5-6V4Z"/><path d="m8 11 3 3 5-5"/>'
  };
  function icon(name) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    node.setAttribute("viewBox", "0 0 24 24");
    node.setAttribute("fill", "none");
    node.setAttribute("stroke", "currentColor");
    node.setAttribute("stroke-width", "1.8");
    node.setAttribute("stroke-linecap", "round");
    node.setAttribute("stroke-linejoin", "round");
    node.setAttribute("aria-hidden", "true");
    node.innerHTML = icons[name] || "";
    return node;
  }
  // Cryptogram replaces the game DOM on each render, then writes the
  // result icon and stat chips later when it opens the result overlay.
  // Replace only known decorative icon ligatures in these game controls;
  // keep their original host elements, sizes, colours and click handlers.
  const legacyCryptogramIconNames = new Set([
    "visibility", "backspace", "undo", "close", "celebration",
    "local_fire_department", "trophy", "pending_actions", "beenhere"
  ]);
  function repairCryptogramIcons(root) {
    if (root.harePuzzleInterfaceAdapter?.type !== "cryptogram") return;
    root.querySelectorAll(
      ".hp-crypto-function-key .material-symbols-outlined, " +
      ".hp-help-icon .material-symbols-outlined, " +
      "#hp-crypto-overlay .material-symbols-outlined"
    ).forEach(span => {
      const name = span.textContent.trim().toLowerCase();
      if (!legacyCryptogramIconNames.has(name)) return;
      const svg = icon(name);
      svg.setAttribute("width", "1em");
      svg.setAttribute("height", "1em");
      svg.setAttribute("focusable", "false");
      span.classList.add("hpi-action-icon");
      span.setAttribute("aria-hidden", "true");
      span.replaceChildren(svg);
    });
  }
  function repairRenderedCryptogramIcons() {
    document.querySelectorAll("[data-hp-puzzle-interface]").forEach(repairCryptogramIcons);
  }
  function observeCryptogramResultIcons(root) {
    if (root.harePuzzleInterfaceAdapter?.type !== "cryptogram" ||
        typeof MutationObserver !== "function") return null;
    const gameplay = root.querySelector("#hp-cryptogram-container .hp-mount");
    if (!gameplay) return null;
    // The result overlay writes its contents AFTER the normal render event,
    // including on reload of a completed puzzle. Observe the stable mount,
    // processing only changes inside the result card. Replacing text with
    // vectors is idempotent; observer callbacks from our own changes no-op.
    const observer = new MutationObserver(records => {
      const resultChanged = records.some(record => {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        return Boolean(target?.closest("#hp-crypto-overlay"));
      });
      if (resultChanged) repairCryptogramIcons(root);
    });
    observer.observe(gameplay, {childList:true, subtree:true, characterData:true});
    return observer;
  }
  // The existing game engines render action and result icons using font
  // ligatures. Replace only exact known icon tokens, never puzzle text.
  const engineIconAliases={emoji_events:"trophy",help_outline:"help",highlight_off:"close",check:"check_circle",cancel:"block"};
  function repairOtherIcons(root){
    if(root.harePuzzleInterfaceAdapter?.type==="cryptogram")return;
    root.querySelectorAll(".material-symbols-outlined").forEach(span=>{
      if(span.children.length)return;
      const raw=span.textContent.trim().toLowerCase(),name=engineIconAliases[raw]||raw;
      if(!Object.hasOwn(icons,name))return;
      const svg=icon(name);
      svg.setAttribute("width","1em");svg.setAttribute("height","1em");svg.setAttribute("focusable","false");
      span.classList.add("hpi-action-icon");
      span.setAttribute("aria-hidden","true");
      span.replaceChildren(svg);
    });
  }
  function observeOtherIcons(root){
    if(root.harePuzzleInterfaceAdapter?.type==="cryptogram"||typeof MutationObserver!=="function")return null;
    const observer=new MutationObserver(records=>{
      if(records.some(r=>!(r.target.nodeType===1?r.target:r.target.parentElement)?.closest("[data-hp-interface-toolbar],[data-hp-interface-next]")))repairOtherIcons(root);
    });
    observer.observe(root,{childList:true,subtree:true,characterData:true});
    return observer;
  }
  function btn(label, action, cls = "hpi-button") {
    const node = el("button", cls, label);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }
  function link(label, url, cls) {
    const node = el("a", cls, label);
    node.href = url;
    return node;
  }
  function installCSS() {
    if (document.getElementById("hare-puzzle-interface-css")) return;
    const css = el("style");
    css.id = "hare-puzzle-interface-css";
    css.textContent = `
.hpi-root,.hpi-dialog,.hpi-next{font-family:Roboto,Arial,sans-serif;color:#212936;font-size:15px;line-height:1.45}
.hpi-root *, .hpi-dialog *, .hpi-next *{box-sizing:border-box}
.hpi-toolbar{display:flex;align-items:stretch;justify-content:space-between;gap:8px;padding:5px 0 12px;margin:0 auto 15px;border-bottom:1px solid #e5e8ec;max-width:100%;width:100%}
.hpi-tool{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;flex:1 1 0;min-width:0;min-height:52px;border:1px solid transparent;border-radius:11px;background:#fff;color:var(--hpi-ink);font:inherit;font-size:13px;font-weight:700;text-decoration:none!important;cursor:pointer;padding:5px 3px;text-align:center;white-space:nowrap}
.hpi-tool svg{width:24px;height:24px;flex:none}
[data-hp-puzzle-interface] .hpi-action-icon svg{display:block;width:1em;height:1em;max-width:none;flex:none;overflow:visible}
/* Keep the original one-line appearance when there is enough room. */
#hp-cryptogram-platform #hp-cryptogram-container #hp-crypto-overlay .hp-result-stats-line{flex-wrap:wrap!important;white-space:normal!important;row-gap:6px!important}
.hpi-tool:hover,.hpi-tool:focus-visible{background:var(--hpi-tint);border-color:var(--hpi-accent);color:var(--hpi-ink)}
.hpi-tool:disabled{opacity:.45;cursor:not-allowed}
.hpi-tool:disabled:hover{background:#fff;border-color:transparent}
.hpi-tool[data-unavailable=true]{color:#787878;opacity:.65}
[data-hp-puzzle-interface] [id$="-container"] .hp-result-stats-line{flex-wrap:wrap!important;white-space:normal!important;row-gap:6px!important}
.hpi-tool[hidden],.hpi-status[hidden],.hpi-next[hidden]{display:none!important}
.hpi-tool:focus-visible,.hpi-button:focus-visible,.hpi-dialog button:focus-visible,.hpi-dialog textarea:focus-visible{outline:2px solid var(--hpi-ink);outline-offset:3px}
.hpi-status{font-size:13px;color:#545e69;text-align:center;margin:0 0 8px;overflow-wrap:anywhere}
.hpi-status[data-error=true]{color:#9b2222}
.hpi-dialog{border:1px solid #e1e6eb;border-radius:20px;padding:0;width:min(520px,calc(100vw - 32px));max-width:100%;max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);overflow:auto;background:#fff;box-shadow:0 20px 80px #0003}
.hpi-dialog::backdrop{background:rgba(18,46,76,.48)}
.hpi-modal-inner{padding:24px}
.hpi-modal-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 20px}
.hpi-modal-heading h2{font:800 23px/1.25 Roboto,Arial,sans-serif;color:var(--hpi-ink);margin:0;letter-spacing:0;text-transform:none}
.hpi-close{display:grid;place-items:center;width:44px;height:44px;min-width:44px;border:1px solid #e3e7ec;border-radius:12px;background:white;color:#23364b;cursor:pointer}
.hpi-close svg{width:22px;height:22px}
.hpi-progress{padding:17px;border-radius:14px;background:var(--hpi-tint);margin-bottom:14px;color:var(--hpi-ink)}
.hpi-progress strong{display:block;font-size:26px;line-height:1.3;color:var(--hpi-ink)}
.hpi-progress progress{width:100%;height:9px;accent-color:var(--hpi-accent);display:block;margin:10px 0}
.hpi-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.hpi-stat{border:1px solid #e4e8ec;border-radius:13px;padding:14px 8px;text-align:center}
.hpi-stat strong{display:block;color:var(--hpi-ink);font-size:27px;line-height:1.2;font-weight:800}
.hpi-stat span{font-size:13px;color:#46515d}
.hpi-stat-wide{grid-column:1/-1}
.hpi-button{display:block;width:100%;padding:12px 16px;border:1px solid var(--hpi-ink);border-radius:10px;background:white;color:var(--hpi-ink);font:700 15px/1.3 Roboto,Arial,sans-serif;text-decoration:none!important;text-align:center;cursor:pointer;min-height:44px}
.hpi-button:hover{background:var(--hpi-tint);color:var(--hpi-ink)}
.hpi-button-primary{background:var(--hpi-ink);color:white!important}
.hpi-button-primary:hover{background:#122e4c}
.hpi-button:disabled{opacity:.55;cursor:wait}
.hpi-actions{display:grid;gap:10px;margin-top:18px}
.hpi-dialog p{font:inherit;margin:0 0 14px}
.hpi-dialog textarea{display:block;width:100%;min-height:125px;border:1px solid #aeb7c2;border-radius:10px;padding:12px;font:inherit;color:#212936;background:white;resize:vertical}
.hpi-next{margin:20px auto 0;padding:13px 16px;border:1px solid #e1e6eb;border-radius:14px;background:var(--hpi-tint);display:flex;align-items:center;justify-content:space-between;gap:14px}
.hpi-next strong{font-size:15px;color:var(--hpi-ink)}
.hpi-next .hpi-button{width:auto;min-width:160px}
@media(max-width:560px){.hpi-toolbar{gap:2px;margin-bottom:9px;padding-bottom:8px}.hpi-tool{font-size:11px;padding:5px 1px;min-height:52px}.hpi-tool svg{width:22px;height:22px}.hpi-dialog{width:calc(100vw - 16px);max-height:calc(100dvh - 16px);border-radius:16px}.hpi-modal-inner{padding:18px}.hpi-modal-heading h2{font-size:20px}.hpi-next{flex-direction:column;align-items:stretch;text-align:center}.hpi-next .hpi-button{width:100%}}
@media(prefers-reduced-motion:reduce){.hpi-root *,.hpi-dialog *,.hpi-next *{transition:none!important;animation:none!important}}
`;
    document.head.append(css);
  }
  function getPrintModule() {
    if (window.HarePuzzlePrint) return Promise.resolve(window.HarePuzzlePrint);
    if (printPromise) return printPromise;
    const config = window.HARE_PUZZLE_RELEASES || {};
    const version = config.puzzlePrintVersion || "1.1";
    const filename = "hare-puzzle-print-v" + version + ".js";
    const url = config.puzzlePrint
      ? REPO + "@" + config.puzzlePrint + "/" + filename
      : new URL(filename, scriptURL).href;
    printPromise = new Promise((resolve, reject) => {
      const script = el("script");
      let timer;
      const fail = () => {
        clearTimeout(timer); script.remove(); printPromise = null;
        reject(new Error("Could not load PDF printing. Please try again."));
      };
      script.onload = () => {
        clearTimeout(timer);
        if (window.HarePuzzlePrint) resolve(window.HarePuzzlePrint);
        else fail();
      };
      script.onerror = fail;
      timer = setTimeout(fail, 15000);
      script.src = url;
      document.head.append(script);
    });
    return printPromise;
  }

  // Presentation is independent of wrapper internals. Adapters are read-only.
  function mount(root) {
    const adapter = root.harePuzzleInterfaceAdapter;
    if (!adapter || adapter.version !== 1 || instances.has(root)) return;
    const type = types[adapter.type];
    if (!type) return;
    const [name, accent, ink, tint] = type;
    const brand = node => {
      node.style.setProperty("--hpi-accent", accent);
      node.style.setProperty("--hpi-ink", ink);
      node.style.setProperty("--hpi-tint", tint);
    };
    installCSS();
    const host = root.querySelector("[data-hp-interface-toolbar]");
    const next = root.querySelector("[data-hp-interface-next]");
    if (!host || !next) return;
    repairCryptogramIcons(root);
    repairOtherIcons(root);
    const resultIconObserver = observeCryptogramResultIcons(root) || observeOtherIcons(root);
    host.classList.add("hpi-root");
    next.classList.add("hpi-next");
    brand(host); brand(next);
    const nav = el("nav", "hpi-toolbar");
    nav.setAttribute("aria-label", name + " puzzle tools");
    const status = el("div", "hpi-status");
    status.setAttribute("role", "status");
    status.hidden = true;
    const dialog = el("dialog", "hpi-dialog");
    dialog.setAttribute("aria-label", name + " puzzle information");
    brand(dialog);
    document.body.append(dialog);
    let currentPanel = "", opener = null, printing = false, oldOverflow = null;
    let printUrl = null, lastIdentity = null;
    const read = () => adapter.getContext() || {};
    function notify(message, error = false) {
      if (printUrl) { const previous = printUrl; printUrl = null; setTimeout(()=>URL.revokeObjectURL(previous),60000); }
      status.textContent = message;
      status.hidden = !message;
      status.dataset.error = String(error);
    }
    function tool(key, label, action, url) {
      const node = url ? link("", url, "hpi-tool") : btn("", action, "hpi-tool");
      node.append(icon(key), el("span", "", label));
      node.setAttribute("aria-label", key === "print" ? "Print Puzzle (download PDF)" : key === "stats" ? name + " statistics" : label);
      nav.append(node);
      return node;
    }
    const hub = tool("hub", "Hub", null, read().hubUrl || "/puzzlers-hub");
    const stats = tool("stats", "Stats", () => openPanel("stats", stats));
    const print = tool("print", "Print", download);
    const help = tool("help", "Help", () => openPanel("help", help));
    const library = tool("library", "Library", null, read().libraryUrl || "/membership");
    for (const control of [stats, help]) control.setAttribute("aria-haspopup", "dialog");
    host.replaceChildren(nav, status);
    const supportsPrint = () => adapter.printSupported === true && typeof adapter.getPrintData === "function";
    const mayPrint = context => supportsPrint() && context.ready && context.canPrint &&
      PRINT_POLICY !== "disabled" && (PRINT_POLICY !== "members" || context.member);

    function closePanel() { if (dialog.open) dialog.close(); }
    dialog.addEventListener("close", () => {
      currentPanel = "";
      if (oldOverflow !== null) { document.body.style.overflow = oldOverflow; oldOverflow = null; }
      if (opener?.isConnected) opener.focus({preventScroll:true});
      opener = null;
    });
    dialog.addEventListener("click", event => {
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closePanel();
      }
    });
    function panel(title) {
      const inner = el("div", "hpi-modal-inner");
      const heading = el("div", "hpi-modal-heading");
      const h2 = el("h2", "", title);
      const x = btn("", closePanel, "hpi-close");
      x.setAttribute("aria-label", "Close");
      x.append(icon("close"));
      heading.append(h2,x); inner.append(heading);
      dialog.setAttribute("aria-label", title);
      dialog.replaceChildren(inner);
      return inner;
    }
    function statsBody() {
      const inner = panel("Your " + name + " Stats");
      const c = read(), s = c.stats || {};
      const total = count(c.total), complete = count(s.complete ?? s.rankCompleted);
      const pct = total ? Math.min(100, Math.round(100 * complete / total)) : 0;
      const card = el("section","hpi-progress");
      const progress = el("progress"); progress.max = 100; progress.value = pct;
      progress.setAttribute("aria-label", pct + "% library completed");
      card.append(el("div","",c.statsUnit ? "Library Progress · "+c.statsUnit : "Library Progress"), el("strong","",fmt(complete) + " of " + fmt(total)), progress,
        el("div","",pct + "% complete · " + fmt(Math.max(0,total-complete)) + " left to solve"));
      const grid = el("div","hpi-grid");
      const entries = [["Day Streak",s.streak],["Solved",s.solved],
        ["Revealed",s.revealed], ...(c.showUnsolved ? [["Unsolved",s.unsolved]] : []),
        ["In Progress",s.inProgress],["Played",s.played]];
      for (const [label,value] of entries) {
        const tile = el("div","hpi-stat" + (label === "Played" && !c.showUnsolved ? " hpi-stat-wide" : ""));
        tile.append(el("strong","",fmt(value)),el("span","",label));
        grid.append(tile);
      }
      inner.append(card,grid);
    }
    function helpBody() {
      const inner = panel(name + " Help");
      inner.append(el("p","","Need help with this puzzle? Choose how to play or send us a message."));
      const actions = el("div","hpi-actions");
      const how = btn("How to Play", () => {
        // The existing gameplay engine owns its detailed help modal.
        // Hand off focus instead of restoring it to the toolbar.
        opener = null;
        closePanel();
        adapter.openHelp?.();
      });
      how.disabled = !read().ready;
      actions.append(how,btn("Share Feedback",()=>openPanel("feedback")),btn("Report a Bug",()=>openPanel("bug")));
      inner.append(actions);
    }
    function messageBody(kind) {
      const inner = panel(kind === "bug" ? "Report a Bug" : "Share Feedback");
      inner.append(el("p","",kind === "bug" ? "Tell us what went wrong with this puzzle." : "Tell us what you think about this puzzle or the Puzzlers Hub."));
      const area = el("textarea"); area.placeholder="Type your message here…"; area.setAttribute("aria-label","Your message");
      const result = el("p"); result.setAttribute("role","status");
      const send = btn("Send", async () => {
        const message = area.value.trim();
        if (!message) { result.textContent="Please enter a short message first."; area.focus(); return; }
        send.disabled = true; result.textContent = "Sending…";
        try {
          // The existing feedback endpoint accepts cross-origin submissions.
          await fetch(SUPPORT_URL,{method:"POST",mode:"no-cors",headers:{"Content-Type":"application/json"},body:JSON.stringify({
            submissionType:kind === "bug" ? "BUG" : "FEEDBACK",
            ...adapter.getSupportMeta(),message
          })});
          result.textContent="Thank you — your message was submitted.";
          area.value="";
        } catch (_) { result.textContent="Sorry, your message could not be sent. Please try again."; }
        finally { send.disabled=false; }
      },"hpi-button hpi-button-primary");
      const actions = el("div","hpi-actions");
      actions.append(send,btn("Back to Help",()=>openPanel("help")));
      inner.append(area,actions,result);
    }
    function openPanel(kind, button) {
      if (button) opener = button;
      currentPanel = kind;
      if (kind === "stats") statsBody();
      else if (kind === "help") helpBody();
      else messageBody(kind);
      if (!dialog.open) {
        oldOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        try { dialog.showModal(); }
        catch (error) { document.body.style.overflow = oldOverflow; oldOverflow=null; throw error; }
      }
    }
    async function download() {
      const context = read();
      if (printing || !mayPrint(context)) return;
      const data = adapter.getPrintData();
      if (!data) return;
      printing = true;
      print.disabled = true;
      notify("Preparing your puzzle PDF…");
      try {
        const module = await getPrintModule();
        if (!mayPrint(read()) || adapter.getPrintData()?.identity !== data.identity) throw new Error("The puzzle changed. Please select Print again.");
        const file = await module.createPDF(data);
        if (!mayPrint(read()) || adapter.getPrintData()?.identity !== data.identity) throw new Error("The puzzle changed. Please select Print again.");
        // A normal click starts the download. Retain a direct PDF link
        // as a fallback for mobile browsers that block delayed downloads.
        const url = module.download(file);
        notify("PDF ready. ");
        printUrl = url;
        const retry = link("Download again",url,"");
        retry.download = file.filename;
        status.append(retry);
      } catch (error) {
        notify(error?.message || "Could not prepare your PDF. Please try again.",true);
      } finally { printing = false; refresh(); }
    }
    function refresh() {
      const c = read();
      if (lastIdentity !== c.identity) {
        lastIdentity = c.identity;
        if (!printing) notify("");
      }
      hub.href = c.hubUrl || "/puzzlers-hub";
      library.href = c.libraryUrl || "/membership";
      stats.disabled = !c.statsReady;
      print.hidden = false;
      const printUnavailable = !supportsPrint();
      print.dataset.unavailable = String(printUnavailable);
      print.title = printUnavailable ? "Printing is not available for " + name + "." :
        !mayPrint(c) ? "Printing is unavailable for this puzzle." : "Download a printable PDF";
      print.setAttribute("aria-label",printUnavailable ? print.title : "Print Puzzle (download PDF)");
      print.disabled = printing || !mayPrint(c);
      help.disabled = !c.ready;
      const rec = c.next;
      next.replaceChildren();
      next.hidden = !rec;
      if (rec) {
        next.append(el("strong","",rec.title));
        const action = rec.puzzleId != null
          ? btn(rec.label,()=>adapter.loadPuzzle(rec.puzzleId,rec.mode),"hpi-button hpi-button-primary")
          : link(rec.label,rec.url,"hpi-button hpi-button-primary");
        next.append(action);
      }
      if (dialog.open && currentPanel === "stats") {
        // Preserve close-button focus when refreshing the numbers.
        const previousFocus = document.activeElement;
        const focusWasClose = previousFocus?.classList.contains("hpi-close");
        statsBody();
        if (focusWasClose) dialog.querySelector(".hpi-close")?.focus();
      }
    }
    instances.set(root,{refresh,resultIconObserver});
    refresh();
  }
  function scan() {
    document.querySelectorAll("[data-hp-puzzle-interface]").forEach(root => {
      if (!instances.has(root)) mount(root);
      else instances.get(root).refresh();
    });
  }
  window.HarePuzzleInterface = Object.freeze({version:VERSION,scan});
  window.addEventListener("hare:puzzle-interface-ready",scan);
  window.addEventListener("hare:puzzle-interface-change",scan);
  window.addEventListener("hare:cryptogram-rendered",repairRenderedCryptogramIcons);
  window.addEventListener("storage",scan);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",scan,{once:true});
  scan();
})();
