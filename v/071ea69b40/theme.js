"use strict";
// Light or dark, on every page. Loaded in the head, so the page never flashes in the wrong theme.
// Until the reader chooses, the page follows the device; the choice stays in the browser.
(() => {
  const root = document.documentElement, dark = matchMedia("(prefers-color-scheme: dark)"), host = root.dataset.theme;
  let saved = null;
  try { saved = localStorage.getItem("theme"); } catch { /* private mode */ }
  if (saved !== "light" && saved !== "dark") saved = null;
  const show = () => {
    const now = saved || host || (dark.matches ? "dark" : "light"), bar = document.querySelector("meta[name=theme-color]");
    root.dataset.theme = now;
    if (bar) bar.content = now === "dark" ? "#1d1e24" : "#faf7f0";
    for (const b of document.querySelectorAll(".theme")) b.setAttribute("aria-pressed", now === "dark");
  };
  show();
  dark.addEventListener("change", show);
  document.addEventListener("DOMContentLoaded", show);
  document.addEventListener("click", (ev) => {
    if (!ev.target.closest(".theme")) return;
    saved = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("theme", saved); } catch { /* lives until the page closes */ }
    show();
  });
})();
