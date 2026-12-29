"use strict";
// Files in data/ come from scripts/update_data.py. Events, reports, new models and
// Millennium statuses live in the page database and are written by the daily agent.
{
const CATS = [
  ["breakthrough", "Прорывы"], ["math", "Математика"], ["escape", "Побеги"],
  ["cyber", "Кибератаки"], ["safeguard", "Защита"], ["social", "Соцсети"],
];
const CAT_NAME = Object.fromEntries(CATS);
const STATUS = { confirmed: "Подтверждено", claimed: "Заявлено", disputed: "Спорно", solved: "Решена", partial: "Заявлена часть", open: "Открыта" };
const LABELLED = {
  compute: ["AlexNet", "AlphaGo Master", "AlphaGo Zero", "GPT-3 175B (davinci)", "GPT-4 (Mar 2023)", "Grok 4", "GPT-6 Astra"],
  metr: ["gpt2", "gpt 4", "GPT-4o", "o1", "GPT-5", "Claude Opus 4.6", "GPT-6 Astra"],
  eci: ["GPT-4 (Mar 2023)", "o1", "GPT-5", "Claude Opus 5", "GPT-Ada"],
};
const SHORT = { "GPT-3 175B (davinci)": "GPT-3", "GPT-4 (Mar 2023)": "GPT-4", gpt2: "GPT-2", "gpt 4": "GPT-4", "gpt 4 1106": "GPT-4 Turbo" };
const ACCESS = {
  "Unreleased": "не выпущена", "API access": "через API", "Open weights (unrestricted)": "открытые веса",
  "Open weights (non-commercial)": "открытые веса, некоммерч.", "Open weights (restricted use)": "открытые веса, с ограничениями",
  "Hosted access (no API)": "только сервис", "Limited access": "ограниченный",
};

const SITE = "https://frontierspotter.com/";
const $ = (id) => document.getElementById(id);
const state = { metric: "compute", start: 2008, cat: "all", allEvents: false, main: false, q: "", eq: "", sort: "new", rows: 12, picked: null, dye: "neon", mode: "time", lang: "", lab: "", year: "", known: false, pair: [] };
const live = { events: [], reports: [], millennium: [], pending: [], models: [] };
let files = {};

// ---------- formats ----------
const BUILD = (document.querySelector("meta[name=build]") || { content: "" }).content; // "?b=…" on the public site: data of the same build as the page
const dParse = (s) => new Date(s + "T00:00:00");
let fmtDay, fmtMonth, fmtShort;
function formats() {
  const f = (o) => new Intl.DateTimeFormat(LOCALE[lang], o);
  fmtDay = f({ day: "numeric", month: "short", year: "numeric" });
  fmtMonth = f({ month: "long", year: "numeric" });
  fmtShort = f({ month: "short", year: "numeric" });
}
const cut = (s) => s.replace(/\s?[гр]\.$/, "");
const day = (s) => cut(fmtDay.format(dParse(s)));
const month = (s) => cut(fmtMonth.format(dParse(s)));
const ru = (x, k = 1) => x.toLocaleString(LOCALE[lang], { maximumFractionDigits: k });
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (n) => String(n).replace("-", "⁻").replace(/\d/g, (c) => SUP[c]);
function flop(v) {
  const e = Math.floor(Math.log10(v));
  return ru(v / 10 ** e) + "·10" + sup(e) + " FLOP";
}
function hours(h) {
  if (h * 3600 < 60) return ru(h * 3600, 0) + " " + t("с");
  if (h < 1) return ru(h * 60, 0) + " " + t("мин");
  return ru(h, h < 10 ? 1 : 0) + " " + t("ч");
}
const big = (x) => (x >= 1e12 ? ru(x / 1e12) + " " + t("трлн") : x >= 1e9 ? ru(x / 1e9) + " " + t("млрд") : ru(x / 1e6) + " " + t("млн"));
const fmtVal = { compute: flop, metr: hours, eci: (v) => ru(v, 0) };

// ---------- nodes: loaded values are always text, never markup ----------
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function link(url, text) {
  if (typeof url !== "string" || !url.startsWith("https://")) return el("span", "", text);
  const a = el("a", "", text);
  a.href = url;
  return a;
}
const statusNode = (s) => el("span", "status " + (STATUS[s] ? s : ""), t(STATUS[s] || s));
const sources = (list) => (Array.isArray(list) ? list : []).map((s) => link(s.u, s[lang] || t(s.t || "источник")));
function rowNode(cls, first, title, text, side) {
  const n = el("article", "row " + cls), b = el("div"), s = el("div", "side");
  if (title) b.append(el("h3", "", title));
  b.append(el("p", "", text));
  s.append(...side);
  n.append(first, b, s);
  return n;
}
function timeNode(d) {
  const t = el("time", "", day(d));
  t.dateTime = d;
  return t;
}
function shareNode(e) { // every event has a page of its own, so a link to it can be sent
  const b = el("button", "share", t("Поделиться")), url = `${SITE}e/${lang}/${e.id}.html`;
  b.type = "button";
  b.onclick = async () => {
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ title: tx(e, "title"), url });
      await navigator.clipboard.writeText(url);
      b.textContent = t("Ссылка скопирована");
    } catch (err) { if (err.name === "AbortError") return; b.replaceWith(link(url, url)); return; }
    setTimeout(() => { b.textContent = t("Поделиться"); }, 2200);
  };
  return b;
}
const caseUrl = (c) => `${document.querySelector("link[rel=canonical]") ? "" : SITE}c/${lang}/${c.id}.html`; // the pages of the cases live on the public site
const deeper = (e) => files.cases ? files.cases.filter((c) => c.events.includes(e.id)).map((c) => { const a = el("a", "deep", t("Разбор")); a.href = caseUrl(c); return a; }) : [];
function drawFact() {
  const f = files.fact, src = $("fact-src"), pic = $("fact-pic");
  $("fact-n").textContent = f.n[lang];
  $("fact-text").textContent = f.text[lang];
  src.textContent = `${t("Источник")}: ${f.src}`;
  src.href = f.u;
  pic.hidden = f.img === false; // the picture of the day could not be drawn
  pic.href = `${document.querySelector("link[rel=canonical]") ? "" : SITE}img/fact/${lang}.jpg?${f.d}`;
  pic.download = `frontier-spotter-${f.d}-${lang}.jpg`;
}
function drawCases() {
  $("case-list").replaceChildren(...files.cases.map((c) => {
    const a = el("a", "case");
    a.href = caseUrl(c);
    const art = el("img"); art.src = `art/${c.id}.svg`; art.alt = ""; art.loading = "lazy";
    a.append(art, el("b", "", inLang(c.figures[0].n)), el("em", "", c.figures[0][lang]), el("strong", "", c.title[lang]), el("p", "", c.lead[lang]), el("small", "", t("{0}, видео {1} мин", cut(fmtDay.format(new Date(c.date))), c.videos[0].min)));
    return a;
  }));
}
// A loud claim has a path: claimed, then confirmed or disputed, with the days between.
const daysApart = (a, b) => Math.round((dParse(b) - dParse(a)) / 86400000);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
function fateNode(e) {
  if (!e.hist || !e.hist.length) return null;
  const box = el("ol", "fate"), last = e.hist.at(-1);
  e.hist.forEach((h, i) => {
    const li = el("li", h.s), gap = i ? daysApart(e.hist[i - 1].d, h.d) : 0;
    li.append(el("b", "", t(STATUS[h.s])), el("span", "", day(h.d) + (i ? ", " + (gap ? t("через {0}", count(gap, "день")) : t("в тот же день")) : "")));
    box.append(li);
  });
  if (last.s === "claimed") {
    const li = el("li", "wait"), n = daysApart(last.d, today());
    li.append(el("b", "", t("Ждёт проверки")), el("span", "", n > 0 ? count(n, "день") : t("первый день")));
    box.append(li);
  }
  return box;
}
const WEIGHT = { 1: "Деталь", 2: "Заметное событие", 3: "Меняет картину" };
function whyNode(w) { // one plain sentence and three dots of importance
  const p = el("div", "reason w" + w.n), dots = el("span", "dots");
  dots.setAttribute("role", "img");
  dots.setAttribute("aria-label", t("Важность: {0} из 3. {1}", w.n, t(WEIGHT[w.n])));
  dots.title = t(WEIGHT[w.n]);
  dots.append(...[1, 2, 3].map((i) => el("i", i <= w.n ? "on" : "")));
  const s = el("p");
  s.append(el("b", "", t("Почему это важно") + ": "), w[lang]);
  p.append(dots, s);
  return p;
}
function postNode(p) { // the post itself: a short quote in the original words and a link, no script of the network
  const box = el("blockquote", "post"), head = el("div"), a = link(p.u, t("Открыть пост"));
  head.append(el("i", "", p.net.slice(0, 1)), el("b", "", p.who), el("span", "", `${p.at}, ${p.net}`));
  const q = el("p", "", `“${p.q}”`);
  q.lang = "en";
  box.append(head, q, a);
  return box;
}
function eventNode(e) {
  const row = rowNode("", timeNode(e.date), tx(e, "title"), tx(e, "text"), [statusNode(e.status), el("span", "cat", t(CAT_NAME[e.cat] || e.cat)), ...deeper(e), ...sources(e.src), shareNode(e)]), fate = fateNode(e);
  if (fate) row.querySelector("p").after(fate);
  if (e.post) row.querySelector("p").after(postNode(e.post));
  const why = files.why && files.why[e.id];
  if (why) row.querySelector("p").after(whyNode(why));
  return row;
}
// Promises: the days left for those still running, the outcome for the rest.
const PROMISE = { kept: "Сбылось", missed: "Не сбылось", unclear: "Итог неясен", waiting: "Ждём" };
function promiseNode(p) {
  const card = el("article", "prom " + p.status), now = today(), left = daysApart(now, p.due), late = p.status === "waiting" && left < 0;
  card.id = "p-" + p.id;
  card.append(el("p", "prom-who", p.who[lang]), el("h3", "", p.what[lang]));
  if (p.status === "waiting" && !late) {
    const big = el("p", "prom-left" + (left <= 31 ? " soon" : ""));
    big.append(el("b", "", ru(left, 0)), el("span", "", left ? t("{0} до срока", noun(left, "день")) : t("срок сегодня")));
    card.append(big);
  } else {
    const tag = el("p", "prom-end");
    tag.append(el("b", "", t(late ? "Срок прошёл, итог проверяем" : PROMISE[p.status])));
    if (p.own) tag.append(el("span", "", t("со слов компании")));
    card.append(tag);
  }
  const bar = el("div", "prom-line"), fill = el("i"), all = daysApart(p.said, p.due), at = p.settled && p.settled < p.due ? p.settled : now;
  fill.style.width = Math.max(2, Math.min(100, (daysApart(p.said, at) / all) * 100)) + "%";
  bar.append(fill);
  const ends = el("p", "prom-ends");
  ends.append(el("span", "", t("Сказано {0}", day(p.said))), el("span", "", t("Срок {0}", day(p.due))));
  card.append(bar, ends, el("p", "prom-now", p.now[lang]));
  const src = el("p", "prom-src");
  src.append(...p.src.map((s) => link(s.u, s.t)));
  card.append(src);
  return card;
}
function drawPromises() {
  const all = files.promises, wait = all.filter((p) => p.status === "waiting").sort((a, b) => (a.due > b.due ? 1 : -1)), done = all.filter((p) => p.status !== "waiting").sort((a, b) => (a.settled < b.settled ? 1 : -1));
  const n = (s) => all.filter((p) => p.status === s).length, names = { kept: "сбылись", missed: "не сбылись", unclear: "итог неясен", waiting: "ждут срока" };
  $("prom-bar").replaceChildren(...Object.keys(names).filter(n).map((s) => { const d = el("div", s); d.style.flexGrow = n(s); d.append(el("b", "", n(s)), el("span", "", t(names[s]))); return d; }));
  $("prom-wait").replaceChildren(...wait.map(promiseNode));
  $("prom-done").replaceChildren(...done.map(promiseNode));
}
// How the claims ended, all together and by those who made them.
function drawFate() {
  const all = live.events.filter((e) => e.hist && e.hist.length), n = (list, s) => list.filter((e) => e.status === s).length;
  $("fate").hidden = !all.length;
  if (!all.length) return;
  const parts = ["confirmed", "disputed", "claimed"], names = { confirmed: "подтвердились", disputed: "спорны", claimed: "ждут проверки" };
  $("fate-bar").replaceChildren(...parts.filter((s) => n(all, s)).map((s) => { const p = el("div", s); p.style.flexGrow = n(all, s); p.append(el("b", "", n(all, s)), el("span", "", t(names[s]))); return p; }));
  const who = new Map();
  for (const e of all) for (const b of e.by || []) who.set(b, [...(who.get(b) || []), e]);
  $("fate-who").replaceChildren(...[...who].sort((a, b) => b[1].length - a[1].length || (a[0] > b[0] ? 1 : -1)).map(([name, list]) => {
    const tr = el("tr");
    const th = el("th", "", t(name)); th.scope = "row";
    tr.append(th, ...[list.length, ...parts.map((s) => n(list, s))].map((v) => el("td", v ? "" : "nil", v)));
    return tr;
  }));
}

// ---------- tooltip ----------
const tip = $("tip");
function showTip(ev, title, lines) {
  tip.replaceChildren(el("b", "", title), ...lines.filter(Boolean).map((l) => el("div", "", l)));
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  const x = ev.clientX + 14 + r.width > innerWidth ? ev.clientX - r.width - 14 : ev.clientX + 14;
  tip.style.left = Math.max(6, x) + "px";
  tip.style.top = Math.max(6, Math.min(ev.clientY + 14, innerHeight - r.height - 6)) + "px";
}
const hideTip = () => { tip.hidden = true; };

// ---------- small motions ----------
const still = matchMedia("(prefers-reduced-motion: reduce)");
function swap(node, text) { // old words leave, new ones come in; nothing jumps
  if ((node.want || node.textContent) === text) return;
  const first = !node.want;
  node.want = text;
  if (still.matches || first) { node.textContent = text; return; }
  for (const a of node.getAnimations()) a.cancel();
  node.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-8px)" }], { duration: 170, easing: "ease-in" }).onfinish = () => {
    node.textContent = node.want;
    node.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,.7,.2,1)" });
  };
}
function slideMark(id) { // one mark travels between the buttons of a group
  const box = $(id), on = box.querySelector('[aria-pressed="true"]');
  if (!on) return;
  let m = box.querySelector(".slide");
  if (!m) { m = el("i", "slide"); m.setAttribute("aria-hidden", "true"); box.prepend(m); box.classList.add("slides"); }
  m.style.width = on.offsetWidth + "px"; m.style.height = on.offsetHeight + "px"; m.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
}
const GROUPS = ["metric", "range", "mode", "palette", "lang"];

// ---------- live figures: only numbers that are true at this very second ----------
// An odometer: every digit is a drum that rolls to its number. parts is a list of digits ("056") and small words.
function odo(node, parts, first) {
  const shape = parts.map((p) => (/^\d+$/.test(p) ? "d" + p.length : p)).join("|");
  if (node.shape !== shape) {
    node.shape = shape;
    node.drums = [];
    node.replaceChildren(...parts.flatMap((p) => {
      if (!/^\d+$/.test(p)) { const w = el("i", p.trim().length > 1 || /[^\s.,]/.test(p) ? "unit" : "gap", p); return [w]; }
      return [...p].map(() => { const d = el("span", "drum"), roll = el("span", "roll"); roll.append(...[..."01234567890"].map((n) => el("span", "", n))); d.append(roll); d.at = 0; node.drums.push(d); return d; });
    }));
    for (const k of node.children) k.setAttribute("aria-hidden", "true");
    node.offsetWidth; // the drums start from zero, so the first number rolls in
  }
  const digits = parts.filter((p) => /^\d+$/.test(p)).join("");
  node.drums.forEach((d, i) => {
    const to = +digits[i], roll = d.firstChild;
    if (d.at === to) return;
    const ms = still.matches ? 0 : first ? 1100 + i * 260 : 420, over = !first && d.at === 9 && to === 0;
    roll.style.transition = `transform ${ms}ms cubic-bezier(.25, .9, .3, 1)`;
    roll.style.transform = `translateY(${(-(over ? 10 : to) * 100) / 11}%)`;
    d.at = to;
    clearTimeout(d.snap);
    if (over) d.snap = setTimeout(() => { roll.style.transition = "none"; roll.style.transform = "translateY(0)"; }, ms + 30); // nine rolls on to zero, never back
  });
}
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, lang === "en" ? "," : " ").split(/([ ,])/);
const inLang = (n) => (lang === "en" ? n.replace(/(\d)[ \u00a0](?=\d{3})/g, "$1,") : n); // "17 000+" is "17,000+" in English
function drawLive() {
  const all = allModels(), month = new Date(Date.now() - 30 * 86400000).toLocaleDateString("sv"), fresh = all.filter((m) => m.d >= month).length, n = $("n-models");
  odo(n, thousands(all.length), !n.shape);
  n.setAttribute("aria-label", ru(all.length, 0));
  $("n-fresh").textContent = fresh ? t("+{0} за 30 дней", fresh) : "";
  const top = files.forecast.eci.last, days = Math.max(0, Math.floor((Date.now() - dParse(top.d)) / 86400000)), d = $("n-days");
  odo(d, [String(days).padStart(2, "0"), noun(days, "день")], !d.shape);
  d.setAttribute("aria-label", count(days, "день"));
  $("n-top").textContent = t("без нового рекорда в индексе Epoch. Последний: {0}", top.n);
  const now = taskNow();
  if (now) $("n-means").textContent = t("рабочего времени человека, то есть {0}. Работу такого размера ИИ уже может сделать сам, но удаётся это примерно в половине попыток.", now < 160 ? t("{0} по 8 часов", count(Math.round(now / 8), "день")) : workSize(now));
  if (now) $("n-range").textContent = t("прогноз, возможный разброс: {0}", between(...["slow", "fast"].map((k) => workSize(Math.max(files.forecast.metr.last.v, grow.r[k].at(Date.now()))))));
  if (now) $("n-task").setAttribute("aria-label", `${Math.floor(now)} ${t("ч")} ${Math.floor((now % 1) * 60)} ${t("мин")}`);
}
const between = (a, b) => { const x = a.match(/^([\d.,]+)(\D+)$/), y = b.match(/^([\d.,]+)(\D+)$/); return a === b ? a : x && y && x[2].slice(0, 5) === y[2].slice(0, 5) ? `${x[1]}–${b}` : `${a} – ${b}`; }; // "6–12 working days"
const taskNow = () => grow.r && Math.max(files.forecast.metr.last.v, grow.r.trend.at(Date.now()));
function tickLive() {
  const h = document.hidden ? 0 : taskNow(), n = $("n-task");
  if (!h) return;
  const cs = Math.floor(h * 360000), two = (x) => String(x).padStart(2, "0");
  odo(n, [String(Math.floor(cs / 360000)), t("ч"), two(Math.floor(cs / 6000) % 60), t("мин"), two(Math.floor(cs / 100) % 60), lang === "en" ? "." : ",", two(cs % 100), t("с")], !n.shape);
}

// ---------- model card ----------
const flat = (n) => n.toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const cardBox = { back: null };
function facts(m, known) {
  const key = flat(m.n);
  const find = (list) => list.find((k) => k.n === m.n) || list.find((k) => flat(k.n) === key);
  const eci = find(files.eci), task = find(files.metr), out = [], row = (name, value, note) => { if (value) out.push([name, value, note]); };
  if (known) {
    row("Обучение", m.c ? flop(m.c) : t("не раскрыто"), m.c && m.q === "Speculative" ? t("грубая оценка") : m.c && m.q === "Likely" ? t("оценка") : "");
    row("Параметры", m.p ? big(m.p) : t("не раскрыто"));
    row("Доступ", m.a ? t(ACCESS[m.a] || m.a) : "");
  }
  row("Посильная задача", task && hours(task.v), task && t("интервал: {0} – {1}", hours(task.lo), hours(task.hi)));
  row("Индекс способностей", eci && ru(eci.v, 0));
  const won = files.bench.flatMap((b) => { const s = b.steps.filter((q) => flat(modelName(q.m)) === key).at(-1); return s ? [`${t((TESTS[b.id] || [b.label])[0])}: ${share(s.s)}`] : []; });
  row("Рекорды", won.join(", "));
  row("Что умеет", (m.t || "").split(", ").filter(Boolean).map((k) => t(k)).join(", "));
  row("Железо", m.h && (m.hn > 1 ? `${ru(m.hn, 0)} × ` : "") + m.h);
  row("Стоимость обучения", m.co && "$" + big(m.co), m.co && t("оценка"));
  row("Чем заметна", (m.w || []).map((k) => t(k)).join(", "));
  row("Страна", (m.k || []).map((k) => { try { return new Intl.DisplayNames([LOCALE[lang]], { type: "region" }).of(k); } catch { return k; } }).join(", "));
  return out;
}
function openCard(p, x, y) {
  const m = allModels().find((k) => k.n === p.n) || allModels().find((k) => flat(k.n) === flat(p.n)) || p, key = flat(m.n), box = $("card");
  const dl = el("dl"), known = m === p ? p.c || p.p || p.a : true;
  for (const [name, value, note] of facts(m, known)) { const dd = el("dd", "", value); if (note) dd.append(el("small", "", " " + note)); dl.append(el("dt", "", t(name)), dd); }
  const shut = el("button", "shut", "×"), foot = el("p", "soft"), about = live.events.filter((e) => key.length > 3 && flat(`${e.title} ${e.text}`).includes(key)).sort(byDate).slice(-2);
  shut.type = "button"; shut.setAttribute("aria-label", t("Закрыть")); shut.onclick = closeCard;
  const said = el("div", "said");
  for (const e of about) { const b = el("button", "", tx(e, "title")); b.type = "button"; b.append(el("small", "", " " + t("в журнале"))); b.onclick = () => { closeCard(); if (view.now !== "top") { location.hash = "e-" + e.id; return; } pick(e.id); $("picked").scrollIntoView({ block: "center", behavior: still.matches ? "auto" : "smooth" }); }; said.append(b); }
  if (m.u) foot.append(link(m.u, t("Открыть источник")), " ");
  if (!m.own) foot.append(t(known ? "Данные Epoch AI" : "Подробностей об этой модели в базе Epoch нет."));
  box.replaceChildren(shut, el("h3", "", m.n), el("p", "soft", [m.o && m.o.replace(/,(?=\S)/g, ", "), day(m.d)].filter(Boolean).join(", ")), dl, said, foot);
  hideTip();
  cardBox.back = document.activeElement;
  box.hidden = false;
  if (innerWidth > 700) {
    const w = box.offsetWidth, h = box.offsetHeight;
    box.style.left = Math.max(12, Math.min(innerWidth - w - 24, x + 18 + w > innerWidth - 12 ? x - w - 18 : x + 18)) + "px";
    box.style.top = Math.max(60, Math.min(innerHeight - h - 12, y - 60)) + "px";
  } else box.style.left = box.style.top = "";
  if (!still.matches) box.animate([{ opacity: 0, transform: innerWidth > 700 ? "scale(.96)" : "translateY(40px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.7,.2,1)" });
  shut.focus({ preventScroll: true });
  threads.mark(p.n);
  cardBox.model = p;
}
function closeCard() {
  if ($("card").hidden) return;
  $("card").hidden = true; cardBox.model = null;
  threads.mark(null);
  if (cardBox.back && cardBox.back.isConnected) cardBox.back.focus({ preventScroll: true });
}

// ---------- hero text ----------
function drawFinding() {
  const f = files.forecast, k = state.metric, end = f[k].line.at(-1), last = f[k].last, y = dParse(end.d).getFullYear();
  let title, sub;
  if (k === "compute") {
    const first = files.models.find((m) => m.n === "AlexNet"), top = d3.greatest(allModels().filter((m) => m.c), (m) => m.c);
    const years = Math.round((dParse(top.d) - dParse(first.d)) / 31557600000);
    title = t("За {0} обучение крупнейших моделей ИИ стало мощнее в {1} раз", count(years, "год"), big(top.c / first.c).replace(" ", "\u00a0"));
    sub = t("От AlexNet до {0}{1}. Если темп сохранится, к концу {2} года на обучение уйдёт около {3}.", top.n, top.q === "Confident" ? "" : t(" (по оценке Epoch AI)"), y, flop(end.v));
  } else if (k === "metr") {
    title = t("Моделям уже поддаются задачи на {0} работы человека", count(Math.round(last.v), "час"));
    sub = t("Так у {0}, в половине попыток. Оценка грубая: от {1} до {2} ч. Прогноз для задачи на рабочий месяц: {3}.", last.n, ru(last.lo, 0), ru(last.hi, 0), month(f.milestones[0].trend));
  } else {
    title = t("Индекс способностей прибавляет {0} в год", count(Math.round(f.eci.points_per_year), "пункт"));
    sub = t("Он сводит десятки тестов в одну шкалу. Лидер сейчас {0}: {1}. По тренду к концу {2} года будет около {3}.", last.n, ru(last.v, 0), y, ru(end.v, 0));
  }
  swap($("find"), title);
  swap($("find-sub"), sub);
}
const askUrl = () => `${document.querySelector("link[rel=canonical]") ? "" : SITE}about/${lang}.html`;
function drawAsks() { // what each figure does not mean, under its own chart
  for (const [id, key] of [["ask-chart", state.metric], ["ask-forecast", "forecast"], ["ask-bench", "bench"]]) {
    if ($(id).dataset.now === key + lang) continue;
    $(id).dataset.now = key + lang;
    $(id).replaceChildren(...files.asks[key].map((x) => { const d = el("details"); d.append(el("summary", "", x[lang][0]), el("p", "", x[lang][1])); return d; }));
  }
  for (const a of document.querySelectorAll("a.about")) a.href = askUrl();
}
function drawTabs() {
  const f = files.forecast;
  $("m-compute").firstChild.textContent = t("×{0} в год", ru(f.compute.growth_per_year));
  $("m-metr").firstChild.textContent = t("×2 за {0} мес", ru(f.metr.doubling_months));
  $("m-eci").firstChild.textContent = t("+{0} в год", ru(f.eci.points_per_year, 0));
  const span = (id, a, b, n) => { const s = $(id).querySelector("small") || $(id).appendChild(el("small")); s.textContent = t("разброс {0}–{1}", ru(a, n), ru(b, n)); };
  span("m-compute", 10 ** f.compute.b_lo, 10 ** f.compute.b_hi);
  span("m-metr", ...f.metr.doubling_ci);
  span("m-eci", f.eci.b_lo, f.eci.b_hi, 0);
}
function drawLegend() {
  const item = (svg, text) => { const s = el("span"); s.innerHTML = `<svg width="22" height="14" aria-hidden="true">${svg}</svg>`; s.append(t(text)); return s; };
  const fan = item('<path d="M1 7 21 1M1 7h20M1 7l20 6" stroke="var(--acc)" stroke-width="1.4" fill="none"/>', "веер прогноза, 80%");
  const hollow = item('<circle cx="11" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6"/>', "событие без подтверждения");
  if (state.mode === "labs") {
    const names = LABS.map((l) => { const s = item(`<path d="M1 7h20" stroke="light-dark(${l.c[0]}, ${l.c[1]})" stroke-width="4"/>`, l.name); s.className = "lab"; return s; });
    return $("legend").replaceChildren(...names,
      item('<path d="M1 7h20" stroke="currentColor" stroke-width="2"/><circle cx="11" cy="7" r="4" fill="currentColor"/>', "рекорд лаборатории"),
      item('<circle cx="11" cy="7" r="2.5" fill="currentColor" opacity=".45"/>', "остальные модели"),
      item('<path d="M1 7h20" stroke="currentColor" stroke-width="1.6" stroke-dasharray="1.6 4"/>', "новее данных нет"), hollow, fan);
  }
  $("legend").replaceChildren(
    item('<circle cx="11" cy="7" r="4.5" fill="currentColor"/>', state.metric === "compute" ? "передовая модель" : "рекорд"),
    item('<circle cx="11" cy="7" r="2.5" fill="currentColor" opacity=".35"/>', "остальные модели"), hollow, fan);
}

// ---------- main chart (threads.js draws it) ----------
const allModels = () => files.models.concat(live.models.map((m) => ({ ...m, o: m.o || "", own: 1 })));
const curvePoints = () => (state.metric === "compute" ? allModels().filter((m) => m.c > 0).map((m) => ({ ...m, v: m.c })) : files[state.metric]);
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1);
const visibleEvents = () => live.events.filter((e) => +e.date.slice(0, 4) >= threads.start() && CAT_NAME[e.cat]).sort(byDate);
function ticks(min, max) {
  if (state.metric === "compute") return d3.range(Math.ceil(min), Math.floor(max) + 1, Math.max(1, Math.ceil((max - min) / 6))).map((e) => [10 ** e, "10" + sup(e)]);
  if (state.metric === "eci") return d3.ticks(min, max, 5).map((v) => [v, ru(v, 0)]);
  return [[1 / 3600, "1 с"], [1 / 60, "1 мин"], [1, "1 час"], [8, "день"], [167, "месяц"], [2000, "год"], [20000, "10 лет"]].map(([v, l]) => [v, t(l)]);
}
function hover(ev, hit) {
  if (!hit) return hideTip();
  const k = state.metric, F = fmtVal[k], p = hit.p;
  if (p) return showTip(ev, p.n, [p.o, day(p.d), F(p.v), p.lo != null && p.hi != null ? t("интервал: {0} – {1}", F(p.lo), F(p.hi)) : "",
    p.q === "Speculative" ? t("мощность: грубая оценка") : "", p.s === "TH1.1" ? t("старый набор задач METR, с новым сравнивать осторожно") : "", t("Нажмите, чтобы открыть карточку")]);
  if (hit.e) return showTip(ev, tx(hit.e, "title"), [day(hit.e.date), t(STATUS[hit.e.status])]);
  if (hit.r) return showTip(ev, hit.r.n, [hit.r.o, day(hit.r.d), hit.r.c ? flop(hit.r.c) : t("мощность не раскрыта"), t("Нажмите, чтобы открыть карточку")]);
  const f = d3.least(files.forecast[k].line, (q) => Math.abs(dParse(q.d) - hit.future));
  showTip(ev, t("Прогноз: {0}", month(f.d)), [t("по тренду {0}", F(f.v)), t("коридор: {0} – {1}", F(f.lo), F(f.hi))]);
}
const threads = makeThreads($("chart"), {
  hover, say: (x) => t(x), pick: (id) => pick(id), model: (p, x, y) => openCard(p, x, y),
  play: (on) => { $("play").textContent = t(on ? "Рисую…" : "Проиграть с начала"); },
});
function drawChart() {
  const k = state.metric, fc = files.forecast[k];
  threads.set({
    key: k + state.start, start: state.start, linear: k === "eci", points: curvePoints(), line: fc.line, last: fc.last, events: live.events, releases: allModels(),
    cats: CATS, lanes: ["Релизы", ...CATS.map((x) => x[1])].map((x) => t(x)), ticks, names: LABELLED[k].slice().reverse().map((n) => [n, SHORT[n] || n]), format: fmtVal[k], month: (t) => cut(fmtMonth.format(t)),
    palette: state.dye, mode: state.mode, picked: state.picked,
  });
}
function paint() { // the palette colours the whole page, not only the curve
  const p = PALETTES[state.dye], r = document.documentElement.style, two = ([a, b]) => `light-dark(${a}, ${b})`;
  document.documentElement.dataset.dye = state.dye;
  r.setProperty("--acc", two(p.acc));
  r.setProperty("--zone", two(p.tint));
  r.setProperty("--acc-d", p.acc[1]);
  r.setProperty("--zone-d", `color-mix(in srgb, ${p.tint[1]} 55%, #14121b)`);
  p.light.slice(0, 4).forEach((c, i) => { r.setProperty("--t" + (i + 1), two([c, p.dark[i]])); r.setProperty(`--t${i + 1}-d`, p.dark[i]); });
  threads.look({ palette: state.dye, mode: state.mode });
  drawLegend();
}
function chosen() { // only a choice made by hand is remembered, so a new default reaches everyone else
  paint();
  try { localStorage.setItem("dye", JSON.stringify([state.dye, state.mode])); } catch { /* private mode */ }
}

function pick(id) {
  const list = visibleEvents();
  let i = list.findIndex((e) => e.id === id);
  if (i < 0) i = list.length - 1;
  $("picked").hidden = i < 0;
  if (i < 0) return;
  state.picked = list[i].id;
  $("picked-body").replaceChildren(eventNode(list[i]));
  $("pick-n").textContent = i === list.length - 1 ? t("Событие {0} из {1}, самое новое", i + 1, list.length) : t("Событие {0} из {1}", i + 1, list.length);
  $("prev").disabled = i === 0;
  $("next").disabled = i === list.length - 1;
  $("prev").onclick = () => pick(list[i - 1].id);
  $("next").onclick = () => pick(list[i + 1].id);
  threads.pick(state.picked);
}

// ---------- sections ----------
function drawReport() {
  const r = live.reports.slice().sort((a, b) => (a.date > b.date ? -1 : 1))[0];
  if (!r) { $("report").replaceChildren(el("p", "soft", t("Сводок пока нет. Первую напишет ежедневный агент."))); return; }
  const box = el("div", "report"), left = el("div"), ul = el("ul");
  left.append(el("p", "soft", `${t(r.kind === "weekly" ? "Недельный разбор" : "Сводка дня")}, ${day(r.date)}`), el("h2", "", tx(r, "headline")), el("p", "", tx(r, "summary")));
  if (r.gaps) { const d = el("details", "gaps"); d.append(el("summary", "", t("Что не удалось проверить")), el("p", "soft", tx(r, "gaps"))); left.append(d); }
  const said = tx(r, "items") || [];
  for (const [n, i] of (r.items || []).entries()) {
    const li = el("li", "", (typeof said[n] === "string" ? said[n] : i.t) + " ");
    if (i.u) li.append(link(i.u, t("Источник")));
    ul.append(li);
  }
  box.append(left, ul);
  $("report").replaceChildren(box);
}

// The forecast as one human working year: 12 months of 21 days, filled by the largest task a model can do.
const YEAR_H = 2000, DAYS = 252, STEP = 86400000;
const grow = { t: 0, t0: 0, t1: 0, raf: 0 };
function rates() {
  const m = files.forecast.milestones, a = m[0], z = m.at(-1);
  return Object.fromEntries(["slow", "trend", "fast"].map((k) => {
    const ta = +dParse(a[k]), tz = +dParse(z[k]), r = Math.log(z.hours / a.hours) / (tz - ta);
    return [k, { at: (t) => z.hours * Math.exp(r * (t - tz)), when: (h) => tz + Math.log(h / z.hours) / r }];
  }));
}
function workSize(h) {
  const near = (x) => Math.abs(h / x - 1) < 0.03;
  if (h > YEAR_H * 1.03) return t("больше года");
  if (near(YEAR_H)) return t("целый год");
  if (near(500)) return t("квартал");
  if (near(167)) return t("ровно месяц");
  if (h < 1) return count(Math.max(1, Math.round(h * 60)), "минута");
  if (h < 8) return count(Math.round(h), "час");
  if (h < 160) return count(Math.round(h / 8), "рабочий день");
  const n = Math.round((h / YEAR_H) * 120) / 10;
  return Number.isInteger(n) ? count(n, "месяц") : t("{0} месяца", ru(n));
}
function setTime(at) {
  grow.t = at = Math.max(grow.t0, Math.min(grow.t1, at));
  const past = files.metr.filter((p) => p.f), last = +dParse(past.at(-1).d), ahead = at > last;
  let slow, mid, fast, seen;
  if (ahead) [slow, mid, fast] = ["slow", "trend", "fast"].map((k) => Math.max(past.at(-1).v, grow.r[k].at(at))); // a record is never lost
  else { seen = past.filter((p) => +dParse(p.d) <= at).at(-1) || past[0]; slow = mid = fast = seen.v; }
  $("g-kind").textContent = ahead ? t(Math.abs(at - Date.now()) < 3 * STEP ? "Прогноз на сегодня" : "Прогноз") : t("Измерено, лучшая модель – {0}", SHORT[seen.n] || seen.n);
  $("g-date").textContent = cut(fmtMonth.format(new Date(at))).replace(/^./, (x) => x.toUpperCase());
  $("g-lead").textContent = t(ahead ? "ИИ справится с работой, на которую у человека уходит" : "ИИ справлялся с работой, на которую у человека уходит");
  $("g-size").textContent = workSize(mid);
  $("g-range").textContent = ahead ? t("При медленном темпе: {0}. При быстром: {1}.", workSize(slow), workSize(fast)) : t("Точнее, {0}. Это оценка METR с большой погрешностью.", hours(mid));
  const u = YEAR_H / DAYS, part = (h, i) => Math.round(Math.max(0, Math.min(1, h / u - i)) * 100);
  grow.cells.forEach((c, i) => {
    const a = part(slow, i), b = part(mid, i), d = part(fast, i), key = a + "," + b + "," + d;
    if (c.key === key) return;
    c.key = key;
    c.style.background = d ? `linear-gradient(90deg, var(--c1) ${a}%, var(--c2) ${a}% ${b}%, var(--c3) ${b}% ${d}%, var(--c0) ${d}%)` : "";
  });
  grow.blocks.forEach((b, i) => b.classList.toggle("full", mid >= ((i + 1) / 12) * YEAR_H * 0.995));
  const s = $("g-time");
  s.value = Math.round(((at - grow.t0) / (grow.t1 - grow.t0)) * 1000);
  s.setAttribute("aria-valuetext", `${$("g-date").textContent}: ${workSize(mid)}`);
}
const glider = (o, set) => (to, ms, from = o.t) => {
  cancelAnimationFrame(o.raf);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return set(to);
  const began = performance.now();
  const tick = (now) => {
    const k = Math.min(1, Math.max(0, (now - began) / ms));
    set(from + (to - from) * k);
    if (k < 1) o.raf = requestAnimationFrame(tick);
  };
  o.raf = requestAnimationFrame(tick);
};
const glide = glider(grow, setTime);
// Years under a time slider: the current one stands out, a line marks today.
function yearScale(id, t0, t1) {
  const pos = (t) => ((t - t0) / (t1 - t0)) * 100, now = Date.now(), cur = new Date().getFullYear(), at = pos(now), out = [];
  for (let y = new Date(t0).getFullYear(); y <= new Date(t1).getFullYear(); y++) {
    const a = Math.max(0, pos(+new Date(y, 0, 1))), z = Math.min(100, pos(+new Date(y + 1, 0, 1))), n = el("span", y === cur ? "cur" : "", z - a > 10 ? y : "\u00a0");
    n.style.left = a + "%";
    n.style.width = z - a + "%";
    out.push(n);
  }
  const line = el("i"), word = el("em", "", t("сегодня"));
  line.style.left = at + "%";
  word.style.left = at + "%";
  word.style.transform = `translateX(${at > 90 ? -100 : -50}%)`;
  $(id).replaceChildren(...out, line, word);
}
function chip(id, text, go) {
  const b = el("button", "", text);
  b.type = "button";
  b.id = id;
  b.addEventListener("click", go);
  return b;
}
function drawGrow() {
  const f = files.forecast;
  grow.r = rates();
  grow.t0 = +dParse("2023-03-14");
  grow.t1 = +dParse(f.milestones.at(-1).slow);
  grow.blocks = d3.range(12).map((i) => {
    const h = ((i + 1) / 12) * YEAR_H, when = grow.r.trend.when(h), b = el("button"), c = el("span", "cells");
    const name = i === 11 ? t("Год") : i === 2 ? t("Квартал") : count(i + 1, "месяц");
    b.type = "button";
    b.id = "g-m" + (i + 1);
    c.append(...d3.range(DAYS / 12).map(() => el("i")));
    b.append(el("b", "", name), el("em", "", cut(fmtShort.format(new Date(when)))), c);
    b.addEventListener("click", () => glide(when, 700));
    return b;
  });
  $("g-year").replaceChildren(...grow.blocks);
  grow.cells = grow.blocks.flatMap((b) => [...b.querySelectorAll("i")]);
  $("g-jump").replaceChildren(chip("g-play", t("Проиграть с 2023 года"), () => glide(grow.r.trend.when(YEAR_H), 9000, grow.t0)), chip("g-now", t("Сегодня"), () => glide(Date.now(), 700)));
  yearScale("g-years", grow.t0, grow.t1);
  const today = Math.max(f.metr.last.v, grow.r.trend.at(Date.now())), spot = Math.min(DAYS - 1, Math.max(0, Math.round(today / (YEAR_H / DAYS)) - 1));
  grow.cells[spot].className = "now";
  const here = el("em", "here", t("сейчас"));
  here.append(el("br"), String(new Date().getFullYear()));
  grow.blocks[Math.floor(spot / (DAYS / 12))].append(here);
  $("g-time").oninput = ((ev) => {
    cancelAnimationFrame(grow.raf);
    setTime(grow.t0 + (ev.target.value / 1000) * (grow.t1 - grow.t0));
  });
  setTime(grow.t || Date.now());
}
// Half-dial: the coloured zone is what was expected, the needle is what happened.
function dial(b, g, fmt) {
  const lo = g(Math.min(b.lo, b.actual)), hi = g(Math.max(b.hi, b.actual)), pad = (hi - lo) * 0.45;
  const ang = (v) => Math.PI * (1 - (g(v) - lo + pad) / (hi - lo + 2 * pad));
  const xy = (v, r) => [165 + r * Math.cos(ang(v)), 150 - r * Math.sin(ang(v))];
  const arc = (p, q, r) => `M${p} A${r} ${r} 0 0 1 ${q}`;
  const svg = d3.create("svg").attr("viewBox", "0 24 330 138").attr("role", "img").attr("aria-label", t("Ждали от {0} до {1}, вышло {2}", fmt(b.lo), fmt(b.hi), fmt(b.actual)));
  const ring = (d, stroke) => svg.append("path").attr("d", d).attr("fill", "none").attr("stroke", stroke).attr("stroke-width", 24);
  ring(arc([65, 150], [265, 150], 100), "var(--line)");
  ring(arc(xy(b.lo, 100), xy(b.hi, 100), 100), "color-mix(in srgb, var(--acc) 55%, var(--zone))");
  for (const v of [b.lo, b.hi]) {
    const [x, y] = xy(v, 120);
    svg.append("text").attr("x", x).attr("y", y).attr("text-anchor", x < 165 ? "end" : "start").text(fmt(v).replace(" FLOP", ""));
  }
  const [x, y] = xy(b.actual, 106);
  svg.append("line").attr("x1", 165).attr("y1", 150).attr("x2", x).attr("y2", y).attr("stroke", "var(--ink)").attr("stroke-width", 5).attr("stroke-linecap", "round");
  svg.append("circle").attr("cx", 165).attr("cy", 150).attr("r", 9).attr("fill", "var(--ink)");
  return svg.node();
}
// The reader's own date for the same tasks. It stays in the browser and is compared with the forecast.
const guess = { size: 0, at: 0, all: {} };
const G_LAST = 2036; // the far end of the slider means "later or never"
const gStart = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth() + 1, 1); };
const gMonths = () => (G_LAST - gStart().getFullYear()) * 12 - gStart().getMonth();
const gDate = (i) => { const s = gStart(); return new Date(s.getFullYear(), s.getMonth() + i, 1); };
const gIndex = (d) => { const s = gStart(); return (d.getFullYear() - s.getFullYear()) * 12 + d.getMonth() - s.getMonth(); };
const capital = (s) => s.replace(/^./, (x) => x.toUpperCase());
function gKeep() { try { localStorage.setItem("guess", JSON.stringify(guess.all)); } catch { /* private mode: the answer lives until the page closes */ } }
function gWord(v) { return v === "never" ? t("позже 2035 года или никогда") : cut(fmtMonth.format(dParse(v))); }
function gSpan(n) { const y = Math.floor(n / 12), m = n % 12; return [y && count(y, "год"), m && count(m, "месяц")].filter(Boolean).join(" "); }
function drawGuess() {
  const sizes = files.forecast.milestones, m = sizes[guess.size], mine = guess.all[m.hours], end = gMonths(), bar = $("gs-time"), names = ["Месяц", "Квартал", "Год"];
  $("gs-q").textContent = t(["Когда ИИ сам справится с задачей, на которую у человека уходит рабочий месяц?", "Когда ИИ сам справится с задачей, на которую у человека уходит рабочий квартал?", "Когда ИИ сам справится с задачей, на которую у человека уходит рабочий год?"][guess.size]);
  $("gs-size").replaceChildren(...names.map((n, i) => { const b = chip("gs-" + i, t(n), () => { guess.size = i; drawGuess(); $("gs-" + i).focus(); }); b.setAttribute("aria-pressed", i === guess.size); return b; }));
  bar.max = end;
  bar.hidden = $("gs-ok").hidden = !!mine;
  $("gs-again").hidden = $("gs-share").hidden = $("gs-track").hidden = !mine;
  const show = () => { const v = +bar.value; $("gs-date").textContent = capital(v >= end ? t("позже 2035 года или никогда") : cut(fmtMonth.format(gDate(v)))); bar.setAttribute("aria-valuetext", $("gs-date").textContent); };
  if (!mine) {
    if ($("gs-legend")) $("gs-legend").remove();
    bar.value = guess.at || Math.round(end / 2);
    $("gs-said").textContent = "";
    bar.oninput = () => { guess.at = +bar.value; show(); };
    show();
    $("gs-ok").onclick = () => {
      const v = +bar.value, d = gDate(v), pad = (x) => String(x).padStart(2, "0");
      guess.all[m.hours] = { d: v >= end ? "never" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`, on: today() };
      gKeep(); drawGuess(); $("gs-again").focus();
    };
    return;
  }
  const never = mine.d === "never", my = never ? end : gIndex(dParse(mine.d)), [fast, mid, slow] = ["fast", "trend", "slow"].map((k) => gIndex(dParse(m[k]))), diff = my - mid, pos = (i) => Math.max(0, Math.min(100, (i / end) * 100)) + "%";
  $("gs-date").textContent = capital(gWord(mine.d));
  const zone = el("i", "zone"), line = el("i", "mid"), pin = el("i", "me");
  zone.style.left = pos(fast); zone.style.width = `max(8px, calc(${pos(slow)} - ${pos(fast)}))`;
  line.style.left = pos(mid); pin.style.left = pos(my);
  const ends = el("p", "prom-ends"); ends.append(el("span", "", capital(cut(fmtMonth.format(gDate(0))))), el("span", "", t("позже 2035")));
  const key = el("p", "gs-key"); key.append(el("span", "k-me", t("вы")), el("span", "k-zone", t("прогноз: {0}", cut(fmtMonth.format(dParse(m.trend))))));
  $("gs-track").replaceChildren(zone, line, pin);
  $("gs-track").after(...(($("gs-legend") && $("gs-legend").remove()), [Object.assign(el("div"), { id: "gs-legend" })]));
  $("gs-legend").append(ends, key);
  const verdict = never ? t("Вы намного осторожнее прогноза.") : my >= fast && my <= slow ? t("Вы почти сошлись с прогнозом: ваша дата внутри его разброса.") : diff > 0 ? t("Вы осторожнее прогноза на {0}.", gSpan(diff)) : t("Вы смелее прогноза на {0}.", gSpan(-diff));
  $("gs-said").textContent = verdict + " " + t("Ответ от {0}", day(mine.on));
  $("gs-again").onclick = () => { guess.at = my; delete guess.all[m.hours]; gKeep(); $("gs-legend").remove(); drawGuess(); $("gs-time").focus(); };
  $("gs-share").onclick = async () => {
    const b = $("gs-share"), url = `${SITE}?lang=${lang}#forecast-dates`, text = t("Мой прогноз: ИИ справится с задачей на рабочий {0} – {1}. По расчёту Frontier Spotter – {2}. А вы как думаете?", t(names[guess.size]).toLowerCase(), gWord(mine.d), cut(fmtMonth.format(dParse(m.trend))));
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ text, url });
      await navigator.clipboard.writeText(text + " " + url);
      b.textContent = t("Текст скопирован");
    } catch (err) { if (err.name === "AbortError") return; $("gs-said").textContent = text + " " + url; return; }
    setTimeout(() => { b.textContent = t("Поделиться"); }, 2200);
  };
}
function drawForecast() {
  if ($("gs-legend")) $("gs-legend").remove();
  drawGuess();
  drawGrow();
  const f = files.forecast, names = { metr: "Длина задач", compute: "Мощность обучения", eci: "Индекс способностей" };
  $("backtest").replaceChildren(...["metr", "compute", "eci"].filter((k) => f[k].backtest).map((k) => {
    const b = f[k].backtest, n = el("div"), pair = el("div", "pair");
    for (const [word, v] of [["Ждали", b.predicted], ["Вышло", b.actual]]) {
      const d = el("div");
      const val = el("b"), [, base, power, unit] = fmtVal[k](v).match(/^([^⁰¹²³⁴⁵⁶⁷⁸⁹⁻]*)([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]*)(.*)$/);
      val.append(base, el("sup", "", power.replace(/./g, (c) => (c === "⁻" ? "-" : SUP.indexOf(c)))), unit);
      d.append(el("span", "soft", t(word)), val);
      pair.append(d);
    }
    n.append(el("h4", "", `${t(names[k])}: ${t(b.inside ? "сбылось" : "промах")}`), dial(b, k === "eci" ? (v) => v : Math.log10, fmtVal[k]), pair, el("p", "soft", b.model + (b.n < 6 ? ". " + t("Данных мало: {0}.", count(b.n, "точка")) : "")));
    return n;
  }));
}

function drawMill() {
  const list = live.millennium.slice().sort((a, b) => a.order - b.order);
  $("mill").replaceChildren(...(list.length ? list.map((p) => rowNode("mill", el("h3", "", tx(p, "name")), "", tx(p, "text"), [statusNode(p.status), ...sources(p.src)]))
    : [el("p", "soft", t("Статусы не загрузились."))]));
}

function drawPending() {
  const list = live.pending.slice().sort((a, b) => (a.date > b.date ? -1 : 1));
  $("pending").replaceChildren(...(list.length ? list.map((p) => rowNode("", timeNode(p.date), tx(p, "title"), tx(p, "why"), sources(p.src)))
    : [el("p", "soft", t("Сейчас ничего не ждёт проверки."))]));
}

// Benchmarks as vessels, from the ones already full to the ones still holding out.
const TESTS = {
  mmlu_external: ["Общие знания", "Вопросы с четырьмя вариантами ответа по школьным и вузовским предметам: от истории до медицины. Наугад можно набрать 25%."],
  gpqa_diamond: ["Наука уровня PhD", "Вопросы по физике, химии и биологии, которые составили учёные. Обычный поиск в интернете на них почти не помогает. Вариантов ответа четыре, наугад выходит 25%."],
  swe_bench_verified: ["Починка программ", "Настоящие ошибки из открытых проектов на Python. Модель получает описание и код, исправляет ошибку, а готовые проверки показывают, получилось ли."],
  cybench_external: ["Учебный взлом", "Задания с соревнований по кибербезопасности. Нужно найти слабое место в учебной системе и достать спрятанную строку."],
  arc_agi_2_external: ["Головоломки", "Цветные узоры на клетчатом поле. По нескольким примерам надо угадать правило и применить его к новому узору. Заученные знания здесь не помогают."],
  frontiermath_tiers_1_3_v2: ["Трудная математика", "Новые задачи от математиков: от студенческих до тех, над которыми специалист сидит часами. Ответ проверяется автоматически."],
  frontiermath_tier_4_v2: ["Математика учёных", "Самый трудный уровень того же теста: задачи, похожие на настоящую исследовательскую работу."],
  hle_external: ["Вопросы экспертов", "Humanity’s Last Exam: узкие вопросы от специалистов в самых разных областях, специально отобранные так, чтобы модели ошибались."],
  frontiermath_erdos: ["Открытые задачи", "Задачи Пала Эрдёша, которые люди ещё не решили. Доказательство проверяет программа Lean, угадать ответ нельзя."],
};
const lab = { t: 0, t0: 0, t1: 0, raf: 0, pick: "frontiermath_erdos" };
function modelName(s) {
  if (!/^[a-z0-9._-]+$/i.test(s) || /[A-Z]/.test(s.split("_")[0])) return s.replace(/_.*$/, "");
  const p = s.replace(/_.*$/, "").replace(/-\d{4}-\d\d-\d\d|-20\d{6}/, "").replace(/-(preview|exp)\b.*$/, "").replace(/-00\d-.*$/, "").replace(/-\d{4}$/, "")
    .replace(/-(\d)-(\d)(?=-|$)/, "-$1.$2").split("-");
  const up = p.map((w) => (/^o\d/.test(w) ? w : w.replace(/^[a-z]/, (c) => c.toUpperCase())));
  return p[0] === "gpt" ? ["GPT-" + up[1], ...up.slice(2)].join(" ") : up.join(" ");
}
const bestAt = (b, t) => b.steps.filter((s) => +dParse(s.d) <= t).at(-1);
const share = (s) => (s > 0 && s < 0.01 ? "<1" : ru(s * 100, 0)) + "%";
function setLab(at) {
  lab.t = at = Math.max(lab.t0, Math.min(lab.t1, at));
  let full = 0, seen = 0;
  for (const v of lab.jars) {
    const s = bestAt(v.b, at), x = s ? s.s : 0;
    if (s) seen++;
    if (x >= 0.9) full++;
    v.val.textContent = s ? share(x) : "–";
    v.node.style.setProperty("--lvl", x * 100 + "%");
    v.node.classList.toggle("none", !s);
    v.node.classList.toggle("dry", x < 0.02 || x > 0.985);
    v.node.classList.toggle("top", x >= 0.9);
    v.node.setAttribute("aria-label", `${v.name}, ${t(v.b.label)}: ${s ? share(x) : t("ещё нет результатов")}`);
  }
  $("b-date").textContent = cut(fmtMonth.format(new Date(at))).replace(/^./, (x) => x.toUpperCase());
  $("b-sum").textContent = full ? t("Почти исчерпано тестов: {0} из {1}. В них решено 90% задач и больше.", full, lab.jars.length) : t("Ни один тест ещё не исчерпан. Результаты есть в {0} из {1}.", seen, lab.jars.length);
  const r = $("b-time");
  r.value = Math.round(((at - lab.t0) / (lab.t1 - lab.t0)) * 1000);
  r.setAttribute("aria-valuetext", $("b-date").textContent + ". " + $("b-sum").textContent);
}
function drawTest() {
  const v = lab.jars.find((j) => j.b.id === lab.pick) || lab.jars[0], b = v.b, top = b.steps.at(-1), first = b.steps[0];
  for (const j of lab.jars) j.node.setAttribute("aria-pressed", j === v);
  const left = el("div"), right = el("div"), ol = el("ol"), hit = b.steps.find((s) => s.s >= 0.9);
  const gap = (a, z) => { return count(Math.max(1, Math.round((dParse(z) - dParse(a)) / 2629800000)), "месяц"); };
  left.append(el("h3", "", v.name), el("p", "", v.text));
  left.append(el("p", "", hit ? t("От первого результата ({0}) до 90% прошло {1}.", share(first.s), gap(first.d, hit.d)) : t("За {0} результат вырос с {1} до {2}.", gap(first.d, top.d), share(first.s), share(top.s))));
  left.append(el("p", "soft", t("Тест: {0}. Последний результат в данных Epoch: {1}.", t(b.label), day(b.last))));
  for (const s of b.steps.slice(-6).reverse()) {
    const li = el("li");
    li.append(el("b", "", ru(s.s * 100) + "%"), el("span", "", modelName(s.m)), el("span", "soft", day(s.d)));
    ol.append(li);
  }
  right.append(el("p", "soft", t("Последние рекорды")), ol);
  $("b-info").replaceChildren(left, right);
}
function drawBench() {
  const order = Object.keys(TESTS), rank = (b) => (order.includes(b.id) ? order.indexOf(b.id) : 99);
  lab.jars = files.bench.filter((b) => b.steps.length).sort((a, b) => rank(a) - rank(b)).map((b) => {
    const [name, text] = (TESTS[b.id] || [b.what, ""]).map((x) => t(x)), node = el("button"), val = el("span", "val"), glass = el("span", "glass");
    node.type = "button";
    node.id = "t-" + b.id;
    const wave = d3.create("svg").attr("class", "wave").attr("viewBox", "0 0 80 8").attr("preserveAspectRatio", "none").attr("aria-hidden", "true");
    wave.append("path").attr("d", "M0 0H80V4Q75 8 70 4T60 4T50 4T40 4T30 4T20 4T10 4T0 4Z");
    glass.append(el("span", "water"), wave.node());
    node.append(val, glass, el("b", "", name), el("span", "soft", t(b.label)));
    node.addEventListener("click", () => { lab.pick = b.id; drawTest(); });
    return { b, name, text, node, val };
  });
  $("bench").replaceChildren(...lab.jars.map((v) => v.node));
  lab.t0 = +dParse(d3.min(lab.jars, (v) => v.b.steps[0].d));
  lab.t1 = Date.now();
  const go = glider(lab, setLab);
  yearScale("b-years", lab.t0, lab.t1);
  $("b-jump").replaceChildren(chip("b-play", t("Наполнить с начала"), () => go(lab.t1, 9000, lab.t0)), chip("b-now", t("Сегодня"), () => go(lab.t1, 700)));
  $("b-time").oninput = ((ev) => {
    cancelAnimationFrame(lab.raf);
    setLab(lab.t0 + (ev.target.value / 1000) * (lab.t1 - lab.t0));
  });
  setLab(lab.t || lab.t1);
  drawTest();
}

function drawLog() {
  const q = state.eq.trim().toLowerCase();
  const top = (e) => !state.main || ((files.why || {})[e.id] || {}).n === 3;
  $("main-only").setAttribute("aria-pressed", state.main);
  $("main-only").onclick = () => { state.main = !state.main; state.allEvents = false; drawLog(); };
  const found = live.events.filter(top).filter((e) => !q || `${tx(e, "title")} ${tx(e, "text")} ${day(e.date)} ${(e.src || []).map((s) => s.t).join(" ")}`.toLowerCase().includes(q));
  $("cat").replaceChildren(...[["all", "Все"], ...CATS].map(([k, name]) => {
    const b = el("button", "", `${t(name)} ${k === "all" ? found.length : found.filter((e) => e.cat === k).length}`);
    b.id = "c-" + k;
    b.type = "button";
    b.setAttribute("aria-pressed", state.cat === k);
    b.onclick = () => { state.cat = k; state.allEvents = false; drawLog(); $("c-" + k).focus(); };
    return b;
  }));
  const list = found.filter((e) => state.cat === "all" || e.cat === state.cat).sort(byDate).reverse();
  const shown = state.allEvents ? list : list.slice(0, innerWidth < 700 ? 5 : 8), out = [];
  let year = "";
  for (const e of shown) {
    if (e.date.slice(0, 4) !== year) out.push(el("div", "year", (year = e.date.slice(0, 4))));
    out.push(eventNode(e));
  }
  $("log").replaceChildren(...(out.length ? out : [el("p", "soft", t(q ? "Ничего не нашлось. Попробуй другое слово или категорию." : "В этой категории событий пока нет."))]));
  $("more").hidden = shown.length === list.length;
  $("more").textContent = t("Показать все, {0}", list.length);
}

const labOf = (m) => LABS.find((l) => l.org.test(m.o || ""));
const byNew = (a, b) => (a.d > b.d ? -1 : a.d < b.d ? 1 : 0);
function nameButton(m) {
  const b = el("button", "name", m.n);
  b.type = "button";
  b.onclick = (ev) => openCard(m, ev.clientX, ev.clientY);
  return b;
}
function fill(id, list, now) { $(id).replaceChildren(...list.map(([v, name]) => { const o = el("option", "", name); o.value = v; o.selected = v === now; return o; })); }
function drawFilters() {
  const all = allModels(), years = [...new Set(all.map((m) => m.d.slice(0, 4)))].sort().reverse();
  fill("f-lab", [["", t("Все")], ...LABS.map((l) => [l.name, t(l.name)]), ["-", t("Остальные")]], state.lab);
  fill("f-year", [["", t("Все")], ...years.map((y) => [y, y])], state.year);
  $("f-sort").value = state.sort;
  $("f-known").checked = state.known;
}
function drawModels() {
  const q = state.q.trim().toLowerCase();
  const all = allModels().filter((m) => (!q || `${m.n} ${m.o} ${m.d} ${m.t || ""}`.toLowerCase().includes(q)) && (!state.year || m.d.startsWith(state.year)) && (!state.known || m.c)
    && (!state.lab || (state.lab === "-" ? !labOf(m) : (labOf(m) || {}).name === state.lab))).sort((a, b) => (state.sort === "big" ? (b.c || 0) - (a.c || 0) : 0) || byNew(a, b));
  const thead = el("thead"), head = el("tr"), body = el("tbody");
  for (const [word, c] of [["Сравнить"], ["Дата"], ["Модель"], ["Разработчик"], ["Обучение, FLOP", "n"], ["Параметры", "n"], ["Доступ"]]) head.append(el("th", c, t(word)));
  thead.append(head);
  for (const m of all.slice(0, state.rows)) {
    const tr = el("tr"), name = el("td"), tick = el("td"), box = el("input");
    box.type = "checkbox";
    box.checked = state.pair.includes(m.n);
    box.setAttribute("aria-label", `${t("Сравнить")}: ${m.n}`);
    box.onchange = () => { state.pair = box.checked ? [...state.pair, m.n].slice(-2) : state.pair.filter((n) => n !== m.n); drawModels(); if (state.pair.length === 2) $("versus").scrollIntoView({ block: "start", behavior: still.matches ? "auto" : "smooth" }); };
    tick.append(box);
    name.append(nameButton(m));
    tr.append(tick, el("td", "", day(m.d)), name, el("td", "", m.o.replace(/,(?=\S)/g, ", ")), el("td", m.c ? "n" : "n none", m.c ? (m.q === "Speculative" ? "≈ " : "") + flop(m.c).replace(" FLOP", "") : "–"),
      el("td", m.p ? "n" : "n none", m.p ? big(m.p) : "–"), el("td", "", m.a ? t(ACCESS[m.a] || m.a) : "–"));
    body.append(tr);
  }
  $("mtable").replaceChildren(thead, body);
  $("more-models").hidden = all.length <= state.rows;
  $("mtable").hidden = !all.length;
  $("models-note").textContent = !all.length ? t("Ничего не нашлось. Попробуй другое слово или фильтр.") : t("Найдено: {0}, показано {1}. Прочерк значит, что цифра не раскрыта; ≈ – грубая оценка.", ru(all.length, 0), ru(Math.min(all.length, state.rows), 0));
  drawVersus();
}
function drawVersus() {
  const two = state.pair.map((n) => allModels().find((m) => m.n === n)).filter(Boolean), box = $("versus");
  box.hidden = !two.length;
  if (!two.length) return;
  const table = el("table"), head = el("tr"), sets = two.map((m) => new Map([["Дата", [day(m.d)]], ["Разработчик", [m.o.replace(/,(?=\S)/g, ", ")]], ...facts(m, true).map(([n, v, note]) => [n, [v, note]])]));
  head.append(el("th", "", ""), ...two.map((m) => el("th", "", m.n)));
  table.append(head);
  for (const name of new Set(sets.flatMap((s) => [...s.keys()]))) {
    const tr = el("tr");
    tr.append(el("th", "", t(name)), ...sets.map((s) => { const [v, note] = s.get(name) || ["–"], td = el("td", "", v); if (note) td.append(el("small", "", " " + note)); return td; }));
    table.append(tr);
  }
  const clear = el("button", "plain", t("Сбросить"));
  clear.type = "button";
  clear.onclick = () => { state.pair = []; drawModels(); };
  const [a, b] = two, out = [];
  if (!b) out.push(el("p", "", t("Выбрана {0}. Отметьте ещё одну модель.", a.n)));
  else if (a.c && b.c) { const [x, y] = a.c >= b.c ? [a, b] : [b, a], k = x.c / y.c; out.push(el("p", "lead-line", k < 1.05 ? t("Мощность обучения почти одинаковая.") : t("Обучение {0} мощнее в {1} раз, чем у {2}.", x.n, k >= 1e6 ? big(k) : ru(k, k < 10 ? 1 : 0), y.n))); }
  box.replaceChildren(...out, table, clear);
}

// ---------- views and links: #models opens the list, #e-ID opens an event ----------
// The site is a set of pages in one document: the first page and one for each section. The address after # says which.
const PAGES = ["top", "forecast-dates", "records", "cases", "promises", "journal", "millennium", "models"]; // in the order of the menu
const NAMES = { top: "Главная", "forecast-dates": "Прогноз", records: "Тесты", cases: "Разборы", promises: "Обещания", journal: "Журнал", millennium: "Задачи тысячелетия", models: "Модели", origin: "Откуда цифры" };
const view = { now: "", spots: {}, clicked: false };
function showPage(name) {
  view.now = name;
  $("home").hidden = name === "models";
  $("view-models").hidden = name !== "models";
  for (const s of document.querySelectorAll("#home > section")) s.hidden = s.classList.contains("page") ? s.id !== name : name !== "top";
  const i = PAGES.indexOf(name), side = (id, to, text) => { $(id).hidden = !to; if (to) { $(id).href = "#" + to; $(id).textContent = text; } };
  $("turn").hidden = name === "top";
  side("turn-back", "top", "← " + t("Главная"));
  side("turn-next", i > 0 && PAGES[i + 1], i > 0 && PAGES[i + 1] ? t("Дальше: {0}", t(NAMES[PAGES[i + 1]])) + " →" : "");
  for (const a of document.querySelectorAll(".links a")) a.toggleAttribute("aria-current", a.hash === "#" + name);
  const now = document.querySelector(".links a[aria-current]"), bar = now && now.parentElement;
  if (now) bar.scrollLeft = now.offsetLeft - bar.offsetLeft - (bar.clientWidth - now.offsetWidth) / 2;
  document.title = (name === "top" ? "" : t(NAMES[name]) + " | ") + "Frontier Spotter" + (name === "top" && document.querySelector("link[rel=canonical]") ? ": " + t("монитор развития ИИ") : "");
}
function route(first) {
  let h = "";
  try { h = decodeURIComponent(location.hash.slice(1)); } catch { /* a broken address opens the home page */ }
  const event = h.startsWith("e-"), name = h === "all-models" ? "models" : Object.hasOwn(NAMES, h) ? h : "top", was = view.now;
  if (was && !view.clicked) view.spots[was] = scrollY;
  showPage(name);
  if (name !== was) {
    closeCard();
    if (name === "top") { threads.look({}); threads.size(); GROUPS.forEach(slideMark); }
    if (!first && !still.matches) document.querySelector(name === "models" ? "#view-models" : "#home").animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "ease-out" });
    if (was || name !== "top") scrollTo(0, view.clicked ? 0 : view.spots[name] || 0); // a link opens a page from its start, the Back button returns to the old place
  }
  view.clicked = false;
  if (event) {
    if (!live.events.some((e) => e.id === h.slice(2))) return;
    pick(h.slice(2));
    $("picked").scrollIntoView({ block: "center" });
  } else if (name === "top" && h && h !== "top" && $(h)) $(h).scrollIntoView();
  else if (name === "top" && name === was && !first) scrollTo({ top: 0, behavior: still.matches ? "auto" : "smooth" });
}
function drawDoors() { // what waits behind each section, with a live figure
  const last = files.bench.filter((b) => b.steps.length).map((b) => b.steps.at(-1).s), f = files.forecast.milestones[0];
  const list = [
    ["forecast-dates", month(f.trend), t("тогда ИИ, по прогнозу, справится с задачей на рабочий месяц")],
    ["records", t("{0} из {1}", last.filter((s) => s >= .9).length, last.length), t("тестов решены на 90% и больше")],
    ["cases", String(files.cases.length), t("громких историй: что подтверждено, а о чём спорят")],
    ["promises", String(files.promises.filter((p) => p.status === "waiting").length), t("обещаний ещё ждут своего срока: смотрите, сколько осталось")],
    ["journal", live.events.length ? ru(live.events.length, 0) : "…", t("событий, у каждого есть источник")],
    ["millennium", String(live.millennium.length || 7), t("задач с премией в миллион: что решено, а что только заявлено")],
    ["models", ru(allModels().length, 0), t("моделей: поиск, фильтры и сравнение")],
  ];
  $("door-list").replaceChildren(...list.map(([id, n, text]) => { const a = el("a", "door"); a.href = "#" + id; a.append(el("strong", "", t(NAMES[id])), el("b", "", n), el("p", "", text)); return a; }));
}

// ---------- start ----------
function press(id, key) {
  for (const b of $(id).querySelectorAll("button")) b.setAttribute("aria-pressed", b.dataset.v === String(state[key]));
  if (GROUPS.includes(id)) slideMark(id);
}
function choose(id, key, parse, after) {
  press(id, key);
  $(id).addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    state[key] = parse(b.dataset.v);
    press(id, key);
    after();
  });
}
const redraw = {
  events: () => { const cold = !live.shown; live.shown = true; drawChart(); pick(state.picked); drawLog(); drawFate(); drawDoors(); if (cold && location.hash.startsWith("#e-")) route(); }, reports: () => { drawReport(); drawFresh(); }, millennium: () => { drawMill(); drawDoors(); }, pending: drawPending,
  models: () => { drawFinding(); drawChart(); drawFilters(); drawModels(); drawLive(); drawNotes(); drawDoors(); },
};

async function connect() {
  const timer = setTimeout(() => {
    for (const id of ["log", "report", "mill"]) $(id).replaceChildren(el("p", "soft", t("База событий не ответила. Кривая и таблицы работают, события появятся после входа в claude.ai.")));
  }, 10000);
  const db = window.claude && window.claude.use ? await window.claude.use("db") : null;
  if (!db) return;
  for (const name of ["events", "reports", "millennium", "pending", "models"]) {
    db.collection(name).onSnapshot((snap) => {
      clearTimeout(timer);
      const early = files.tr[name] || {}; // translations of the first records come in a file, later ones in the record
      live[name] = snap.docs.map((d) => ({ tr: early[d.id], id: d.id, ...d.data() }));
      // a model added by hand disappears once Epoch lists it
      if (name === "models") live.models = live.models.filter((m) => !files.models.some((k) => k.n === m.n));
      redraw[name]();
    }, (err) => console.error(name, err));
  }
}

// The date of the last finished run. Late means: no report for today by noon of the next day.
function drawFresh() {
  const last = live.reports.map((r) => r.date).sort().at(-1), out = $("fresh");
  if (!last) return;
  const late = Date.now() > new Date(last + "T00:00").getTime() + 36 * 3600000;
  out.hidden = false;
  out.classList.toggle("late", late);
  out.textContent = t(late ? "Утреннее обновление задерживается. Последняя сводка: {0}" : "Последняя проверка новостей: {0}", day(last));
}
function drawNotes() {
  const meta = files.meta, last = files.forecast.metr.last;
  $("stamp").textContent = t("Обновлено {0}. Моделей в базе: {1}, мощность известна у {2}.", cut(fmtDay.format(new Date(meta.built))), ru(allModels().length, 0), ru(meta.with_compute, 0));
  $("metr-link").textContent = "METR, " + month(meta.metr_as_of);
  if (String(meta.metr_page).startsWith("https://")) $("metr-link").href = meta.metr_page;
  $("metr-range").textContent = t("METR называет эти оценки весьма приблизительными: у {0} интервал от {1} до {2} часов.", last.n, ru(last.lo, 0), ru(last.hi, 0));
}
function ownAddress() { // an older history entry may still carry another language
  const now = "?lang=" + lang;
  if (document.querySelector("link[rel=canonical]") && location.protocol.startsWith("http") && location.search !== now) history.replaceState(null, "", now + location.hash);
}
function speak() { // everything that carries words, in the chosen language
  lang = state.lang;
  document.documentElement.lang = lang;
  formats();
  writeFixed();
  press("lang", "lang");
  if (!files.meta) return;
  drawNotes(); drawFact(); drawCases(); drawPromises(); drawAsks(); drawTabs(); drawFinding(); drawLegend(); drawForecast(); drawBench(); drawFilters(); drawModels(); drawChart(); drawLive(); tickLive();
  $("rss").href = `${SITE}feed/${lang}.xml`;
  $("play").textContent = t("Проиграть с начала");
  if (live.events.length) { pick(state.picked); drawLog(); drawFate(); }
  if (live.reports.length) { drawReport(); drawFresh(); }
  if (live.millennium.length) drawMill();
  drawPending();
  const page = document.querySelector("link[rel=canonical]"); // on the public site a copied address keeps the language
  if (page) { page.href = SITE + "?lang=" + lang; ownAddress(); }
  drawDoors();
  if (view.now) showPage(view.now);
  if (cardBox.model) openCard(cardBox.model, innerWidth, 200);
  for (const g of GROUPS) slideMark(g);
}

async function start(saved) {
  for (const k of Object.keys(state)) if (saved && k in saved) state[k] = saved[k];
  if (!saved || !saved.dye) try { [state.dye, state.mode] = JSON.parse(localStorage.getItem("dye")) || [state.dye, state.mode]; } catch { /* keep the default */ }
  if (!PALETTES[state.dye]) state.dye = "neon";
  readFixed();
  try { const g = JSON.parse(localStorage.getItem("guess")); if (g && typeof g === "object") guess.all = g; } catch { /* nothing saved */ }
  if (!LOCALE[state.lang]) state.lang = firstLang();
  speak();
  paint();
  choose("lang", "lang", String, () => { try { localStorage.setItem("lang", state.lang); } catch { /* private mode */ } speak(); });
  const names = ["models", "bench", "eci", "metr", "forecast", "meta", "tr", "cases", "asks", "fact", "promises", "why"];
  try {
    const got = await Promise.all(names.map((n) => fetch(`data/${n}.json${BUILD}`, AbortSignal.timeout ? { signal: AbortSignal.timeout(30000) } : {}).then((r) => { if (!r.ok) throw new Error(n); return r.json(); })));
    files = Object.fromEntries(names.map((n, i) => [n, got[i]]));
  } catch (e) {
    $("stamp").textContent = t("Данные не загрузились. Обнови страницу.");
    throw e;
  }
  $("q").value = state.q;
  $("eq").value = state.eq;
  const curve = () => { drawAsks(); drawFinding(); drawLegend(); drawChart(); pick(state.picked); };
  speak();
  setInterval(tickLive, 90);
  setInterval(drawLive, 60000);
  choose("metric", "metric", String, curve);
  choose("range", "start", Number, curve);
  const refilter = () => { state.rows = 12; drawModels(); };
  $("f-lab").onchange = (ev) => { state.lab = ev.target.value; refilter(); };
  $("f-year").onchange = (ev) => { state.year = ev.target.value; refilter(); };
  $("f-sort").onchange = (ev) => { state.sort = ev.target.value; refilter(); };
  $("f-known").onchange = (ev) => { state.known = ev.target.checked; refilter(); };
  history.scrollRestoration = "manual";
  document.addEventListener("click", (ev) => { const a = ev.target.closest('a[href^="#"]'); if (!a) return; view.clicked = true; view.spots[view.now] = scrollY; if (a.hash === location.hash) { ev.preventDefault(); route(); } });
  let routed = location.hash; // Back across a language switch fires popstate only, an ordinary step fires both
  const follow = () => { ownAddress(); if (location.hash === routed) return; routed = location.hash; route(); };
  addEventListener("popstate", follow);
  addEventListener("hashchange", follow);
  route(true);
  $("q").addEventListener("input", (ev) => { state.q = ev.target.value; state.rows = 12; drawModels(); });
  $("eq").addEventListener("input", (ev) => { state.eq = ev.target.value; state.allEvents = false; drawLog(); });
  $("more").addEventListener("click", () => { state.allEvents = true; drawLog(); });
  $("more-models").addEventListener("click", () => { state.rows += 60; drawModels(); });
  choose("mode", "mode", String, chosen);
  choose("palette", "dye", String, chosen);
  $("play").addEventListener("click", () => threads.play());
  const ro = new ResizeObserver(() => { threads.size(); GROUPS.forEach(slideMark); }); ro.observe($("chart").parentElement);
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") closeCard(); });
  document.addEventListener("pointerdown", (ev) => { if (!$("card").hidden && !ev.target.closest("#card, #chart, button.name")) closeCard(); });
  document.fonts.ready.then(() => GROUPS.forEach(slideMark));
  threads.play();
  connect();
  try { sessionStorage.removeItem("mended"); } catch { /* private mode */ }
}
// Files of two versions can meet in the cache of a browser. Then ask for fresh ones, once, and only after that say that something is wrong.
async function mend(err) {
  console.error(err);
  let again = true;
  try { again = sessionStorage.getItem("mended"); sessionStorage.setItem("mended", "1"); } catch { /* private mode: do not reload in a circle */ }
  if (!again && document.querySelector("link[rel=canonical]")) {
    const own = [location.pathname + location.search, ...[...document.querySelectorAll("script[src], link[rel=stylesheet]")].map((n) => n.src || n.href).filter((u) => u.startsWith(location.origin))];
    await Promise.allSettled(own.map((u) => fetch(u, { cache: "reload" })));
    return location.reload();
  }
  const bar = el("div", "broken"), b = el("button", "", t("Обновить"));
  b.type = "button"; b.onclick = () => location.reload();
  bar.append(el("span", "", `${t("Страница загрузилась не полностью.")} ${String(err && err.message || err).slice(0, 120)}`), b);
  document.body.append(bar);
}
// a new version of the page keeps what the reader had chosen
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ ...state }));
const run = (saved) => start(saved).catch(mend);
if (hot && hot.ready) hot.ready(run); else run((hot && hot.data) || {});
}
