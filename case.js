"use strict";
// The video of a case page. Nothing is asked from YouTube until the reader presses play.
const box = document.getElementById("player"), poster = box.querySelector(".poster");
let shown = null;
function play(id, at) {
  const f = document.createElement("iframe");
  f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&cc_load_policy=1&start=${at || 0}`;
  f.title = poster.dataset.title;
  f.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
  f.allowFullscreen = true;
  f.referrerPolicy = "strict-origin-when-cross-origin";
  box.replaceChildren(f);
  shown = id;
}
function choose(id) {
  for (const b of document.querySelectorAll(".films button")) b.setAttribute("aria-pressed", b.dataset.id === id);
  for (const s of document.querySelectorAll(".film")) s.hidden = s.dataset.id !== id;
  const b = document.querySelector(`.films button[data-id="${id}"]`);
  poster.dataset.id = id;
  poster.querySelector("b").textContent = b.dataset.by;
  poster.querySelector("small").textContent = b.dataset.min;
}
poster.onclick = () => play(poster.dataset.id);
for (const b of document.querySelectorAll(".films button")) b.onclick = () => { const on = shown; choose(b.dataset.id); if (on) play(b.dataset.id); };
for (const b of document.querySelectorAll(".film button")) b.onclick = () => { play(b.closest(".film").dataset.id, b.dataset.s); box.scrollIntoView({ block: "nearest", behavior: "smooth" }); };

const share = document.getElementById("share"), said = share.textContent;
share.onclick = async () => {
  const url = document.querySelector("link[rel=canonical]").href;
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ title: document.querySelector("h1").textContent, url });
    await navigator.clipboard.writeText(url);
    share.textContent = share.dataset.done;
    setTimeout(() => { share.textContent = said; }, 2200);
  } catch (err) { if (err.name !== "AbortError") share.textContent = url; }
};
