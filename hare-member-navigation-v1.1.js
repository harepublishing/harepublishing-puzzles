/*! Hare Publishing member navigation v1.1 — Squarespace 7.1
 * Updated: 2026-12-31
 * v1.1: Route desktop and mobile header logos to the member Puzzlers Hub
 * on protected member pages. Preserve the native Member Access button,
 * Account, cart, public navigation, preview mode, and Squarespace paywall.
 * Preview-only by default. Activate for testing with ?hp-member-nav=1.
 * After testing set window.HARE_MEMBER_NAV_PREVIEW_ONLY = false
 * before loading this file in site-wide Code Injection.
 * Navigation only: Squarespace still controls authentication and access.
 */
(() => {
  "use strict";

  const HUB = "/puzzlers-hub-member";
  const PUZZLES = [
    "cryptogram", "knights-knaves", "kriss-kross", "sudoku",
    "sudoku-challenge", "word-flower", "word-scramble",
    "word-search", "wordrow"
  ];
  const MEMBER_PATHS = new Set([
    HUB,
    ...PUZZLES.flatMap(slug => [`/${slug}-member`, `/${slug}-library`])
  ]);

  const ITEMS = [
    { label: "Puzzlers Hub", path: HUB, hash: "" },
    { label: "Today's Puzzles", path: HUB, hash: "#todays-puzzles" },
    { label: "Puzzle Library", path: HUB, hash: "#all-puzzles" },
    { label: "Main Website", path: "/", hash: "" }
  ];

  const normalize = path => path.replace(/\/+$/, "").toLowerCase() || "/";
  const previewOnly = () => window.HARE_MEMBER_NAV_PREVIEW_ONLY !== false;
  const previewRequested = () =>
    new URLSearchParams(window.location.search).get("hp-member-nav") === "1";

  function eligible() {
    return MEMBER_PATHS.has(normalize(window.location.pathname)) &&
      (!previewOnly() || previewRequested());
  }

  function linkUrl(item) {
    const test = previewOnly() && previewRequested() && item.path === HUB
      ? "?hp-member-nav=1" : "";
    return item.path + test + item.hash;
  }

  const STYLE_ID = "hp-member-navigation-style";
  const ACTIVE = "data-hp-member-navigation";
  const ORIGINAL = "data-hp-member-original";
  const ITEM = "data-hp-member-entry";
  const LOGO = "data-hp-member-logo-original";
  let activeHeader = null;
  let observer = null;
  let queued = false;

  function installStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #header[${ACTIVE}] [${ORIGINAL}] {
        display: none !important;
      }
      #header[${ACTIVE}] [${ITEM}] a:focus-visible {
        outline: 2px solid #107FBB;
        outline-offset: 4px;
        border-radius: 2px;
      }
      #header[${ACTIVE}] [${ITEM}] a[aria-current] {
        color: #107FBB;
        text-decoration: underline;
        text-underline-offset: .25em;
      }
    `;
    document.head.appendChild(style);
  }

  function restore(header) {
    if (!header) return;
    header.removeAttribute(ACTIVE);
    header.querySelectorAll(`[${ITEM}]`).forEach(el => el.remove());
    header.querySelectorAll(`[${ORIGINAL}]`).forEach(el => el.removeAttribute(ORIGINAL));
    header.querySelectorAll(`[${LOGO}]`).forEach(logo => {
      logo.setAttribute("href", logo.getAttribute(LOGO));
      logo.removeAttribute(LOGO);
    });
  }

  function closeMobileMenu(header) {
    const burger = [...header.querySelectorAll(".header-burger-btn.burger--active")]
      .find(button => button.getClientRects().length && button.getBoundingClientRect().width > 0);
    if (burger) burger.click();
  }

  function makeItem(item, mobile, header) {
    const row = document.createElement("div");
    row.setAttribute(ITEM, "");
    row.className = mobile
      ? "container header-menu-nav-item header-menu-nav-item--collection"
      : "header-nav-item header-nav-item--collection";

    const link = document.createElement("a");
    link.href = linkUrl(item);

    if (mobile) {
      const label = document.createElement("div");
      label.className = "header-menu-nav-item-content";
      label.textContent = item.label;
      link.appendChild(label);
      // For same-page anchors, allow the native menu to close first.
      // Only close it ourselves if it remains open after the click.
      link.addEventListener("click", event => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey ||
            event.shiftKey || event.altKey || event.button !== 0 ||
            item.path !== HUB || normalize(window.location.pathname) !== HUB) return;
        requestAnimationFrame(() => {
          closeMobileMenu(header);
          if (item.hash) {
            const target = document.getElementById(item.hash.slice(1));
            if (target) target.scrollIntoView({ block: "start" });
          }
        });
      });
    } else {
      link.textContent = item.label;
    }

    row.appendChild(link);
    return row;
  }

  function updateCurrent(header) {
    const isHub = normalize(window.location.pathname) === HUB;
    header.querySelectorAll(`[${ITEM}] a`).forEach(link => {
      const itemUrl = new URL(link.href, window.location.origin);
      const current = isHub && normalize(itemUrl.pathname) === HUB &&
        itemUrl.hash === window.location.hash;
      if (current) {
        const value = itemUrl.hash ? "location" : "page";
        if (link.getAttribute("aria-current") !== value) {
          link.setAttribute("aria-current", value);
        }
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function sync() {
    queued = false;
    const header = document.querySelector("header#header");
    const main = document.querySelector("main#page");

    if (activeHeader && activeHeader !== header) {
      restore(activeHeader);
      activeHeader = null;
    }

    // Leave all public, account, checkout and native paywall pages untouched.
    // A pathname is not proof of membership; the protected content must render.
    if (!eligible() || !header || !main ||
        main.querySelector(".system-page, #sqs-paywall-page-root, [data-test='paywall-page-root']")) {
      if (activeHeader) restore(activeHeader);
      activeHeader = null;
      return;
    }

    const desktop = [...header.querySelectorAll("nav.header-nav-list")];
    const mobile = [...header.querySelectorAll(
      '.header-menu-nav-folder[data-folder="root"] .header-menu-nav-wrapper'
    )];
    const menus = [...desktop, ...mobile];

    // Fail safely if Squarespace changes its header structure.
    // Never insert custom links into, or hide, the native Account control.
    if (!desktop.length || !mobile.length ||
        !header.querySelector(".user-accounts-text-link") ||
        menus.some(menu => menu.querySelector(".user-accounts-link, .user-accounts-text-link"))) {
      if (activeHeader) restore(activeHeader);
      activeHeader = null;
      return;
    }

    installStyle();
    menus.forEach(menu => {
      const existing = [...menu.children].filter(child => child.hasAttribute(ITEM));
      if (existing.length !== ITEMS.length) {
        existing.forEach(child => child.remove());
        const fragment = document.createDocumentFragment();
        ITEMS.forEach(item => fragment.appendChild(makeItem(item, mobile.includes(menu), header)));
        menu.appendChild(fragment);
      }
      [...menu.children].forEach(child => {
        if (!child.hasAttribute(ITEM) && !child.hasAttribute(ORIGINAL)) {
          child.setAttribute(ORIGINAL, "");
        }
      });
    });

    // Squarespace renders separate desktop and mobile logo containers.
    header.querySelectorAll(".header-title-logo a, .header-mobile-logo a").forEach(logo => {
      if (!logo.hasAttribute(LOGO)) logo.setAttribute(LOGO, logo.getAttribute("href") || "/");
      const destination = linkUrl(ITEMS[0]);
      if (logo.getAttribute("href") !== destination) logo.setAttribute("href", destination);
    });

    activeHeader = header;
    if (!header.hasAttribute(ACTIVE)) header.setAttribute(ACTIVE, "");
    updateCurrent(header);
  }

  function safeSync() {
    try { sync(); }
    catch (error) {
      restore(document.querySelector("header#header"));
      if (activeHeader) restore(activeHeader);
      activeHeader = null;
      console.warn("[Hare member navigation] Native navigation retained.", error);
    }
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(safeSync);
  }

  function start() {
    safeSync();
    // Observe only the site header and the immediate page container.
    // Do not watch puzzle state, storage, or the whole document subtree.
    if ("MutationObserver" in window) {
      observer = new MutationObserver(schedule);
      const header = document.querySelector("header#header");
      const main = document.querySelector("main#page");
      if (header) observer.observe(header, { childList: true, subtree: true });
      if (main) observer.observe(main, { childList: true });
    }
    window.addEventListener("pageshow", schedule);
    window.addEventListener("popstate", schedule);
    window.addEventListener("hashchange", schedule);
    window.addEventListener("load", schedule, { once: true });
  }

  if (!eligible()) return;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
