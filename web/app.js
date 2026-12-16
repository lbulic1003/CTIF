/* Cancer Transcriptomic Intelligence Framework — no dependencies, no build step. */

// Cohorts come from data/meta.json (set in boot), so a cohort added to the analysis
// appears here after rerunning tools/build_data.py. Colors follow the cohort's position.
let COHORTS = [];
let CVAR = {};
const NUMWORD = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const nword = n => NUMWORD[n] ?? String(n);
const SEQ = ["--seq-100","--seq-150","--seq-200","--seq-250","--seq-300","--seq-350","--seq-400",
             "--seq-450","--seq-500","--seq-550","--seq-600","--seq-650","--seq-700"];

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

function el(tag, props = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k === "html") n.innerHTML = v;
    else if (k === "style") n.setAttribute("style", v);
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k.startsWith("data") || k.startsWith("aria") || k === "role") n.setAttribute(k, v);
    else n[k] = v;
  }
  for (const c of [].concat(kids)) if (c != null) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
}

/* p-values: 3 s.f. with a scientific tail */
const SUP = { "-": "\u207b", 0:"\u2070",1:"\u00b9",2:"\u00b2",3:"\u00b3",4:"\u2074",
              5:"\u2075",6:"\u2076",7:"\u2077",8:"\u2078",9:"\u2079" };
const sup = s => [...String(s)].map(ch => SUP[ch] ?? ch).join("");
const fmtQ = q => {
  if (q == null) return "\u2014";
  if (q === 0) return "0";
  if (q >= 1e-3) return q.toFixed(q < 0.01 ? 4 : 3);
  const [m, e] = q.toExponential(1).split("e");
  return `${m} \u00d7 10${sup(Number(e))}`;
};
const fmtQplain = q => q == null ? "" : q === 0 ? "0" : q < 1e-3 ? q.toExponential(2) : q.toFixed(4);
const pct = v => v == null ? "—" : (v * 100).toFixed(1) + "%";
const yrs = d => d == null ? "—" : (d / 365.25).toFixed(1) + " y";

/* ---------------- tooltip ---------------- */
const tipEl = $("#tip");
function tipShow(html, ev) {
  tipEl.innerHTML = html;
  tipEl.setAttribute("data-show", "1");
  tipEl.setAttribute("aria-hidden", "false");
  const r = tipEl.getBoundingClientRect();
  let x = (ev.clientX ?? 0) + 14, y = (ev.clientY ?? 0) + 16;
  if (ev.target && ev.clientX === undefined) {            // keyboard focus
    const b = ev.target.getBoundingClientRect(); x = b.right + 8; y = b.top;
  }
  tipEl.style.left = Math.min(x, innerWidth - r.width - 10) + "px";
  tipEl.style.top  = Math.min(y, innerHeight - r.height - 10) + "px";
}
const tipHide = () => { tipEl.setAttribute("data-show", "0"); tipEl.setAttribute("aria-hidden", "true"); };
function bindTip(node, html) {
  node.addEventListener("mousemove", e => tipShow(html, e));
  node.addEventListener("mouseleave", tipHide);
  node.addEventListener("focus", e => tipShow(html, e));
  node.addEventListener("blur", tipHide);
}

/* ---------------- table twin ---------------- */
/* ---------- export helpers, shared by every table ---------- */
const safeName = s => String(s).replace(/[^A-Za-z0-9._-]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");

function toDelimited(cols, rows, sep) {
  const cell = v => {
    const s = v == null ? "" : String(v);
    if (sep === "\t") return s.replace(/[\t\n\r]/g, " ");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map(c => cell(c.h)).join(sep),
          ...rows.map(r => cols.map(c => cell(c.get(r))).join(sep))].join("\n") + "\n";
}

/* platform downloads inside the claude.ai viewer, an ordinary browser download elsewhere */
async function saveFile(filename, text, msg) {
  const say = t => { if (msg) msg.textContent = t; };
  try {
    if (window.claude?.use) {
      const dl = await window.claude.use("downloads");
      if (!dl) { say("Downloads aren't available in this view — use Copy."); return; }
      try { await dl.save({ filename, data: text }); say("Saved."); }
      catch (e) {
        const code = e?.code || "unavailable";
        say(code === "declined" ? ""
          : code === "rate_limited" ? "A save prompt is already open — try again in a moment."
          : code === "host_unavailable" ? "This app can't save files — open the page in a browser, or use Copy."
          : "Downloads aren't available in this view — use Copy.");
      }
      return;
    }
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    const a = el("a", { href: url, download: filename });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say("Downloaded.");
  } catch { say("Couldn't save the file."); }
}

async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); if (msg) msg.textContent = "Copied — paste into a spreadsheet."; }
  catch { if (msg) msg.textContent = "Copy was blocked by the browser — try Download."; }
}

function exportButtons(cols, rows, file) {
  const msg = el("span", { class: "hint xmsg", role: "status" });
  return el("span", { class: "xbtns" }, [
    el("button", { class: "toggle-table", type: "button", text: "Download CSV",
      onclick: () => saveFile(`ctif_${safeName(file)}.csv`, toDelimited(cols, rows, ","), msg) }),
    el("button", { class: "toggle-table", type: "button", text: "Copy",
      onclick: () => copyText(toDelimited(cols, rows, "\t"), msg) }),
    msg
  ]);
}

/* ---------------- table twin ---------------- */
function tableTwin(cols, rows, label = "table", file = null) {
  const wrap = el("div");
  const tbl = el("div", { class: "tablewrap", hidden: true }, [
    el("table", { class: "dt" }, [
      el("thead", {}, [el("tr", {}, cols.map(c => el("th", { text: c.h })))]),
      el("tbody", {}, rows.map(r => el("tr", {}, cols.map(c =>
        el("td", { class: c.num ? "num" : "", text: String(c.get(r) ?? "—") })))))
    ])
  ]);
  const btn = el("button", { class: "toggle-table", type: "button", text: `Show ${label}`,
    "aria-expanded": "false",
    onclick() {
      const open = tbl.hidden;
      tbl.hidden = !open;
      btn.textContent = (open ? "Hide " : "Show ") + label;
      btn.setAttribute("aria-expanded", String(open));
    } });
  wrap.append(el("div", { class: "twinbar" }, [btn, file ? exportButtons(cols, rows, file) : null]), tbl);
  return wrap;
}

/* ================= boot ================= */
const DATA = {};
let PROG_BY_ID = {};
let CANON = new Map();
const canon = s => CANON.get(String(s).trim().toUpperCase());

async function boot() {
  const [meta, programs, genes, cross, pipe] = await Promise.all(
    ["meta", "programs", "genes", "cross", "pipeline"].map(f =>
      fetch(`./data/${f}.json`).then(r => {
        if (!r.ok) throw new Error(`${f}.json → HTTP ${r.status}`);
        return r.json();
      })));
  Object.assign(DATA, { meta, programs, genes, cross, pipe });
  COHORTS = meta.cohorts.map(c => c.id);
  CVAR = Object.fromEntries(COHORTS.map((c, i) => [c, `var(--series-${i + 1})`]));
  pipeCohort = projCohort = COHORTS[0];
  $$("[data-n-programs]").forEach(e => { e.textContent = nword(meta.n_programs); });
  $$("[data-n-cohorts]").forEach(e => { e.textContent = nword(COHORTS.length); });
  PROG_BY_ID = Object.fromEntries(programs.map(p => [p.id, p]));
  // symbols such as C1orf116 and psiTPTE22 are mixed case: match case-insensitively everywhere
  CANON = new Map(genes.index.map(g => [g.toUpperCase(), g]));

  $("#headstats").append(
    stat("Programs", meta.n_programs),
    stat("Cohorts", meta.cohorts.length),
    stat("Patients", meta.n_samples_total.toLocaleString("en-US")));

  $("#foot-prov").textContent =
    `${meta.n_programs} programs from ${meta.cohorts.length} TCGA cohorts, ` +
    `${meta.n_samples_total.toLocaleString("en-US")} patients, ` +
    `${meta.cohorts[0].n_genes.toLocaleString("en-US")} variance-selected genes per cohort. ` +
    `Consensus NMF, 50 runs per rank. Data built ${meta.built}.`;

  renderAtlas(); renderPipe(); renderGene(); renderGeneSet(); renderProjector(); renderCross(); wireChrome();
}
const stat = (k, v) => el("div", {}, [el("dt", { text: k }), el("dd", { text: String(v) })]);

/* ---------------- deep links ----------------
   #atlas #genes #geneset #projector #cross-cancer #pipeline   a tab
   #ctif-br3                                                   a program, opened in the atlas
   #gene-esr1                                                  a gene in the lookup
   #pipeline-rank                                              a pipeline stage
   (#geneset has no hyphen because #gene-set would mean the gene SET.) */
const TAB_HASH = { atlas: "atlas", gene: "genes", set: "geneset", proj: "projector", cross: "cross-cancer", pipe: "pipeline" };
const PANEL_BY_HASH = Object.fromEntries(Object.entries(TAB_HASH).map(([k, v]) => [v, k]));
let hashFromApp = null;

function setHash(h) {
  if (location.hash.slice(1).toLowerCase() === h) return;
  hashFromApp = h;
  location.hash = h;
}

function activateTab(panel) {
  $$(".tab").forEach(o => {
    const on = o.dataset.panel === panel;
    o.setAttribute("aria-selected", String(on));
    $("#panel-" + o.dataset.panel).hidden = !on;
  });
  closeDetail(false);
  tipHide();
  const t = $(`.tab[data-panel="${panel}"]`);
  $("#live").textContent = t.querySelector(".lg").textContent + " panel";
  t.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  if (panel === "proj") loadProj().then(syncProjPanelNote).catch(e => console.error("projector data:", e));
}

function route(raw) {
  const h = (raw || "").replace(/^#/, "").toLowerCase();
  let m;
  if (!h) return activateTab("atlas");
  if (PANEL_BY_HASH[h]) return activateTab(PANEL_BY_HASH[h]);
  if ((m = h.match(/^ctif-([a-z]{2}\d+)$/))) {
    activateTab("atlas");
    const p = DATA.programs.find(x => x.code === "CTIF-" + m[1].toUpperCase());
    if (!p) return;
    if (atlasFilter !== "ALL" && atlasFilter !== p.cohort) setAtlasFilter("ALL");
    if (openId !== p.id) openDetail(p);
    return;
  }
  if ((m = h.match(/^gene-([a-z0-9-]+)$/))) {
    activateTab("gene");
    const g = canon(m[1]) || m[1].toUpperCase();
    $("#gene-input").value = g;
    return drawGene(g);
  }
  if ((m = h.match(/^pipeline-([a-z]+)$/))) {
    activateTab("pipe");
    if (DATA.pipe.stages.some(s => s.id === m[1])) { pipeStage = m[1]; drawRail(); drawStage(); }
    return;
  }
  activateTab("atlas");
}

function wireChrome() {
  $$(".tab").forEach(t => t.addEventListener("click", () => {
    activateTab(t.dataset.panel);
    setHash(TAB_HASH[t.dataset.panel]);
  }));
  addEventListener("hashchange", () => {
    const h = location.hash.slice(1).toLowerCase();
    if (h === hashFromApp) { hashFromApp = null; return; }   // our own update, already shown
    hashFromApp = null;
    route(h);
  });
  route(location.hash);
  // fade the tab strip's edges only while there are hidden tabs that way
  const strip = $(".tabs");
  const edge = () => {
    const more = strip.scrollWidth - strip.clientWidth;
    strip.classList.toggle("more-r", more > 2 && strip.scrollLeft < more - 2);
    strip.classList.toggle("more-l", strip.scrollLeft > 2);
  };
  strip.addEventListener("scroll", edge, { passive: true });
  addEventListener("resize", edge);
  edge();
  const root = document.documentElement, btn = $("#theme");
  btn.addEventListener("click", () => {
    const dark = matchMedia("(prefers-color-scheme: dark)").matches;
    const cur = root.dataset.theme;
    root.dataset.theme = cur === "auto" ? (dark ? "light" : "dark") : cur === "dark" ? "light" : "dark";
  });
  addEventListener("keydown", e => { if (e.key === "Escape") { tipHide(); closeDetail(); } });
}

/* ================= atlas ================= */
let atlasFilter = "ALL";

function renderAtlas() {
  const chips = $("#atlas-chips");
  chips.append(chip("All", "ALL", null));
  COHORTS.forEach(c => chips.append(chip(c, c, CVAR[c])));
  drawAtlasGrid();

  function chip(label, key, color) {
    const b = el("button", { class: "chip", type: "button",
      "aria-pressed": String(key === atlasFilter),
      style: color ? `--c:${color}` : null,
      "data-key": key,
      onclick() { setAtlasFilter(key); } }, color ? [el("span", { class: "dot" }), label] : [label]);
    return b;
  }
}

const MAP_OPEN = new Set();
function mapToggle(c) {
  const b = el("button", { class: "toggle-table", type: "button", text: "Patient map", "aria-expanded": "false",
    "aria-controls": "map-" + c, id: "maptg-" + c,
    async onclick() {
      const box = $("#map-" + c), open = box.hidden;
      b.setAttribute("aria-expanded", String(open));
      b.textContent = open ? "Hide map" : "Patient map";
      if (open) MAP_OPEN.add(c); else MAP_OPEN.delete(c);
      if (!open) { box.hidden = true; return; }
      if (!box.firstChild) {
        box.append(el("p", { class: "empty", text: "Loading…" })); box.hidden = false;
        try { await loadMap(); box.replaceChildren(patientMap(c)); }
        catch { box.replaceChildren(el("p", { class: "empty", text: "Couldn't load the map data." })); }
      }
      box.hidden = false;
    } });
  return b;
}

function setAtlasFilter(key) {
  atlasFilter = key;
  $$("#atlas-chips .chip").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.key === key)));
  drawAtlasGrid();
}

function drawAtlasGrid() {
  const host = $("#atlas-grid");
  host.replaceChildren();
  host.setAttribute("aria-busy", "false");
  const shown = COHORTS.filter(c => atlasFilter === "ALL" || c === atlasFilter);

  shown.forEach(c => {
    const meta = DATA.meta.cohorts.find(x => x.id === c);
    const progs = DATA.programs.filter(p => p.cohort === c);
    const block = el("section", { class: "cohort-block", style: `--c:${CVAR[c]}`,
      "aria-labelledby": "ch-" + c }, [
      el("div", { class: "cohort-head" }, [
        el("h3", { id: "ch-" + c }, [
          el("span", { class: "cohort-code", text: c }),
          el("span", { class: "cohort-name", text: meta.name })
        ]),
        el("span", { class: "cohort-side" }, [
          el("span", { class: "cohort-meta",
            text: `${meta.k} programs · ${meta.n.toLocaleString("en-US")} patients` }),
          mapToggle(c)
        ])
      ]),
      el("div", { class: "cohort-map", id: "map-" + c, hidden: true }),
      el("div", { class: "card-grid" }, progs.map(progCard))
    ]);
    host.append(block);
  });
  // reopen maps that were open before the grid was rebuilt
  shown.filter(c => MAP_OPEN.has(c)).forEach(c => { MAP_OPEN.delete(c); $("#maptg-" + c)?.click(); });
}

function progCard(p) {
  const c = CVAR[p.cohort];
  const hmax = Math.max(...p.loading.hist);
  const card = el("button", {
    class: "card", type: "button", style: `--c:${c}`,
    "aria-expanded": "false", id: "card-" + p.id,
    onclick: () => openDetail(p)
  }, [
    el("div", { class: "card-top" }, [
      el("span", { class: "code", text: p.code }),
      el("span", { class: "card-meta", text: p.cohort })
    ]),
    el("h3", { class: "card-label", text: p.label }),
    el("p", { class: "card-meta",
      text: `${p.n_members} patients · ${pct(p.member_frac)} of cohort` }),
    el("div", { class: "spark", "aria-hidden": "true" },
      p.loading.hist.map(v => el("i", { style: `height:${hmax ? (v / hmax) * 100 : 0}%` }))),
    el("div", { class: "genechips" },
      p.top10.slice(0, 6).map(g => el("span", { class: "gchip", text: g })))
  ]);
  bindTip(card, `<b>${p.code}</b> · ${p.label}<br>
    <span class="k">Loading distribution across ${p.cohort}; median</span> ${p.loading.q[2]}`);
  return card;
}

let openId = null;
function closeDetail(updateHash = true) {
  const d = $("#detail");
  if (d) d.remove();
  const was = openId;
  if (openId) { const c = $("#card-" + openId); if (c) c.setAttribute("aria-expanded", "false"); }
  openId = null;
  if (was && updateHash) setHash("atlas");
}

function openDetail(p) {
  const same = openId === p.id;
  closeDetail(same);          // only a toggle-close rewrites the address; switching goes straight to the new program
  if (same) return;
  openId = p.id;
  const card = $("#card-" + p.id);
  card.setAttribute("aria-expanded", "true");
  const c = CVAR[p.cohort];
  const node = el("section", { class: "detail", id: "detail", style: `--c:${c}`, tabIndex: -1 });

  node.append(el("div", { class: "detail-head" }, [
    el("div", {}, [
      el("span", { class: "code", text: p.code }),
      el("h3", { text: p.label }),
      el("p", { class: "card-meta",
        text: `${p.cohort} · ${p.n_members} of ${DATA.meta.cohorts.find(x => x.id === p.cohort).n} patients `
            + `(${pct(p.member_frac)}) · consensus ${p.factor.replace("_", " ")}` })
    ]),
    el("button", { class: "close-btn", type: "button", text: "Close", onclick: closeDetail })
  ]));

  const cols = el("div", { class: "detail-cols" });

  /* --- genes --- */
  const gmax = p.genes[0].w;
  const gBars = el("div", { class: "bars" });
  p.genes.slice(0, 12).forEach(g => {
    const row = el("div", { class: "bar-row" }, [
      el("span", { class: "bar-name", text: g.gene }),
      el("span", { class: "bar-val", text: g.w.toFixed(2) }),
      el("span", { class: "bar-track" }, [el("span", { class: "bar-fill", style: `width:${(g.w / gmax) * 100}%` })])
    ]);
    bindTip(row, `<b>${g.gene}</b><br><span class="k">H weight in ${p.code}</span> ${g.w}`);
    gBars.append(row);
  });
  cols.append(el("div", {}, [
    el("p", { class: "sub", text: `Gene signature — top 12 of ${p.genes.length} by H weight` }),
    gBars,
    tableTwin([{ h: "Gene", get: r => r.gene }, { h: "H weight", num: true, get: r => r.w }],
      p.genes, `all ${p.genes.length} as a table`, `${p.code}_gene_signature`)
  ]));

  /* --- hallmarks --- */
  const hBlock = el("div", {});
  hBlock.append(el("p", { class: "sub", text: "Hallmark enrichment — MSigDB Hallmark 2020, hypergeometric against the cohort's 1,500 genes, BH-FDR" }));
  if (p.hallmarks.length) {
    const smax = Math.max(...p.hallmarks.map(h => h.score));
    const hb = el("div", { class: "bars" });
    p.hallmarks.slice(0, 8).forEach(h => {
      const row = el("div", { class: "bar-row" }, [
        el("span", { class: "bar-name", text: h.term }),
        el("span", { class: "bar-val", text: "q " + fmtQ(h.q) }),
        el("span", { class: "bar-track" }, [el("span", { class: "bar-fill", style: `width:${(h.score / smax) * 100}%` })])
      ]);
      bindTip(row, `<b>${h.term}</b><br><span class="k">odds ratio</span> ${h.score}
        <br><span class="k">overlap</span> ${h.overlap}
        <br><span class="k">genes</span> ${h.genes.join(", ")}`);
      hb.append(row);
    });
    hBlock.append(hb, tableTwin([
      { h: "Hallmark", get: r => r.term }, { h: "Overlap", get: r => r.overlap },
      { h: "Odds ratio", num: true, get: r => r.score }, { h: "q (FDR)", num: true, get: r => fmtQplain(r.q) }
    ], p.hallmarks, "enrichment table", `${p.code}_hallmark_enrichment`));
  } else hBlock.append(el("p", { class: "empty", text: "No Hallmark term reached FDR < 0.05." }));
  cols.append(hBlock);

  /* --- clinical + survival --- */
  const cBlock = el("div", {});
  cBlock.append(el("p", { class: "sub",
    text: `Consensus-subtype associations — all ${p.clinical.length} at FDR < 0.05` }));
  if (p.clinical.length) {
    cBlock.append(el("div", { class: "bars clinbars" }, p.clinical.map(v => {
      const row = el("div", { class: "bar-row" }, [
        el("span", { class: "bar-name" }, [
          v.label,
          v.merged.length ? el("span", { class: "flag",
            text: `+${v.merged.length} field${v.merged.length > 1 ? "s" : ""}` }) : null,
          v.same_assay ? el("span", { class: "flag sameassay", text: "same RNA-seq" }) : null
        ]),
        el("span", { class: "bar-val", text: "q " + fmtQ(v.q) })
      ]);
      bindTip(row, `<b>${v.label}</b><br>
        <span class="k">TCGA field</span> ${v.variable}
        <br><span class="k">${v.test.replace(/_/g, " ")}, n =</span> ${v.n}
        ${v.value != null ? `<br><span class="k">median in this subtype</span> ${v.value}` : ""}
        ${v.same_assay ? `<br><span class="k">Derived from the same RNA-seq the programs were factorized from, so an association is expected — it is not independent evidence the way an IHC or clinical measurement is.</span>` : ""}
        ${v.merged.length ? `<br><span class="k">same measure, fewer patients assessed, so not shown separately:</span> `
          + v.merged.map(o => `${o.variable} (n = ${o.n})`).join(", ") : ""}`);
      return row;
    })));
    cBlock.append(tableTwin([
      { h: "Variable", get: r => r.label },
      { h: "TCGA field", get: r => r.variable },
      { h: "Test", get: r => r.test },
      { h: "n", num: true, get: r => r.n },
      { h: "q (FDR)", num: true, get: r => fmtQplain(r.q) },
      { h: "Median here", num: true, get: r => r.value },
      { h: "Merged fields", get: r => r.merged.map(o => o.variable).join(" ") || "—" },
      { h: "Same assay as programs", get: r => r.same_assay ? "yes" : "no" }
    ], p.clinical, "association table", `${p.code}_clinical_associations`));
    cBlock.append(el("p", { class: "empty", style: "margin-top:8px",
      text: "q is the cohort-wide test of the variable against all subtypes, so it is the same for "
          + "every program in this cohort; what differs per program is this subtype's own value, "
          + "shown on hover. Fields measuring the same thing are merged, keeping the one assessed in "
          + "more patients." }));
  } else cBlock.append(el("p", { class: "empty", text: "No clinical variable reached FDR < 0.05." }));

  if (p.survival.length) {
    cBlock.append(el("p", { class: "sub", style: "margin-top:22px", text: "Survival — this subtype" }));
    const t = el("table", { class: "dt" }, [
      el("thead", {}, [el("tr", {}, ["Endpoint", "5-year", "Median", "q (cohort)"].map(h => el("th", { text: h })))]),
      el("tbody", {}, p.survival.map(s => el("tr", {}, [
        el("td", { text: s.endpoint }),
        el("td", { class: "num", text: s.surv5yr == null ? "—" : pct(s.surv5yr) }),
        el("td", { class: "num", text: yrs(s.median_days) }),
        el("td", { class: "num", text: fmtQplain(s.q) + (s.significant ? " *" : "") })
      ])))
    ]);
    cBlock.append(el("div", { class: "tablewrap" }, [t]));
    cBlock.append(el("div", { class: "twinbar" }, [exportButtons([
      { h: "Endpoint", get: s => s.endpoint },
      { h: "Survival at 5 years", get: s => s.surv5yr ?? "" },
      { h: "Median survival (days)", get: s => s.median_days ?? "" },
      { h: "q (cohort-wide log-rank)", get: s => s.q ?? "" },
      { h: "Significant at FDR 0.05", get: s => s.significant },
      { h: "n", get: s => s.n }
    ], p.survival, `${p.code}_survival`)]));
    cBlock.append(el("p", { class: "empty", style: "margin-top:8px",
      text: "q is the cohort-wide log-rank test across all subtypes, not a test of this subtype alone. * FDR < 0.05." }));
  }
  cols.append(cBlock);

  node.append(cols);
  card.after(node);
  node.focus({ preventScroll: true });
  node.scrollIntoView({ block: "nearest", behavior: "smooth" });
  setHash(p.code.toLowerCase());
}

/* ================= gene lookup ================= */
function renderGene() {
  const input = $("#gene-input"), box = $("#gene-listbox"), hint = $("#gene-hint");
  const index = DATA.genes.index;
  hint.textContent = `${index.length.toLocaleString("en-US")} genes across the ${nword(COHORTS.length)} cohorts`;
  let active = -1, matches = [];

  const close = () => { box.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };

  function search(q) {
    q = q.trim().toUpperCase();
    if (!q) { close(); return; }
    const starts = [], has = [];
    for (const g of index) {
      const G = g.toUpperCase();
      if (G.startsWith(q)) starts.push(g);
      else if (G.includes(q)) has.push(g);
      if (starts.length >= 12) break;
    }
    matches = [...starts, ...has].slice(0, 12);
    if (!matches.length) { close(); return; }
    box.replaceChildren(...matches.map((g, i) => {
      const n = DATA.genes.data[g];
      const li = el("li", { role: "option", "aria-selected": String(i === active), id: "opt-" + i }, [
        g, el("small", { text: Object.keys(n).join(" · ") })]);
      li.addEventListener("mousedown", e => { e.preventDefault(); pick(g); });
      return li;
    }));
    box.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function move(d) {
    if (box.hidden) return;
    active = (active + d + matches.length) % matches.length;
    $$("#gene-listbox li").forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
    input.setAttribute("aria-activedescendant", "opt-" + active);
    box.children[active]?.scrollIntoView({ block: "nearest" });
  }

  function pick(g) {
    input.value = g; close(); drawGene(g);
    setHash(/^[A-Za-z0-9-]+$/.test(g) ? "gene-" + g.toLowerCase() : "genes");
  }

  input.addEventListener("input", () => { active = -1; input.removeAttribute("aria-activedescendant"); search(input.value); });
  input.addEventListener("focus", () => { if (input.value) search(input.value); });
  input.addEventListener("blur", () => setTimeout(close, 120));
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const typed = input.value.trim();
      if (!typed) return;
      const exact = canon(typed);
      const g = active >= 0 ? matches[active] : DATA.genes.data[exact] ? exact : !box.hidden ? matches[0] : null;
      if (g && DATA.genes.data[g]) pick(g);
      else { close(); drawGene(typed.toUpperCase()); setHash("genes"); }
    } else if (e.key === "Escape") close();
  });

  drawGene("ESR1");
  input.value = "ESR1";
}

function drawGene(gene) {
  const out = $("#gene-out");
  out.replaceChildren();
  const rec = DATA.genes.data[gene];
  if (!rec) {
    out.append(el("p", { class: "empty", text: `${gene} is not among the variance-selected genes in any cohort.` }));
    return;
  }

  const rows = [];
  for (const p of DATA.programs) {
    const r = rec[p.cohort];
    if (!r) continue;
    rows.push({ p, w: r.w[p.index - 1], rank: r.r[p.index - 1] });
  }
  const present = COHORTS.filter(c => rec[c]);
  const absent = COHORTS.filter(c => !rec[c]);
  const wmax = Math.max(...rows.map(r => r.w), 1e-9);
  const best = rows.reduce((a, b) => b.w > a.w ? b : a);

  const head = el("div", { class: "gene-head" }, [
    el("h3", { text: gene }),
    el("span", { class: "card-meta",
      text: `present in ${present.length} of ${COHORTS.length} cohorts${absent.length ? " · absent from " + absent.join(", ") : ""}` })
  ]);

  const chart = el("div", { class: "barchart" });
  let lastCohort = null;
  rows.forEach(r => {
    const c = CVAR[r.p.cohort];
    const row = el("div", { class: "bc-row", tabIndex: 0, style: `--c:${c}`,
      ...(r.p.cohort !== lastCohort ? { "data-group": "1" } : {}) }, [
      el("span", { class: "bc-lab", text: r.p.code, style: `color:${c}` }),
      el("span", { class: "bc-track" }, [el("span", { class: "bc-fill", style: `width:${(r.w / wmax) * 100}%` })]),
      el("span", { class: "bc-val", text: r.w.toFixed(2) })
    ]);
    bindTip(row, `<b>${r.p.code}</b> · ${r.p.label}<br>
      <span class="k">cohort</span> ${r.p.cohort}
      <br><span class="k">H weight</span> ${r.w}
      <br><span class="k">rank in this program</span> ${r.rank} of ${DATA.meta.cohorts.find(x => x.id === r.p.cohort).n_genes}`);
    if (r.p.cohort !== lastCohort) row.style.marginTop = lastCohort ? "10px" : "0";
    lastCohort = r.p.cohort;
    chart.append(row);
  });

  const legend = el("div", { class: "legend" },
    present.map(c => el("span", {}, [el("b", { style: `background:${CVAR[c]}` }), c])));

  const block = el("div", { class: "panel-block" }, [
    el("p", { class: "sub", text: "H weight by program" }),
    legend, chart,
    el("p", { class: "empty", style: "margin-top:14px",
      text: `Highest in ${best.p.code} (${best.p.label}), rank ${best.rank} of that cohort's ${DATA.meta.cohorts.find(x => x.id === best.p.cohort).n_genes} genes. `
          + `A weight of 0 means the factorization assigned this gene no loading on that program.` }),
    tableTwin([
      { h: "Program", get: r => r.p.code }, { h: "Cohort", get: r => r.p.cohort },
      { h: "Label", get: r => r.p.label }, { h: "H weight", num: true, get: r => r.w },
      { h: "Rank", num: true, get: r => r.rank }
    ], rows, "table", `gene_${gene}_weights`)
  ]);

  out.append(head, block);
}

/* ================= cross-cancer ================= */
let metric = "jaccard", selPair = null;

function renderCross() {
  $$("#cross-chips .chip").forEach(b => b.addEventListener("click", () => {
    metric = b.dataset.metric;
    $$("#cross-chips .chip").forEach(o => o.setAttribute("aria-pressed", String(o === b)));
    selPair = null;
    drawCross();
  }));
  drawCross();
}

function drawCross() {
  const { labels, shared, recurrence, jaccard_n } = DATA.cross;
  const out = $("#cross-out");
  out.replaceChildren();
  drawMeta();
  if (metric === "coherence") { drawCoherence(out); drawRecurrence(recurrence); return; }
  const M = DATA.cross.jaccard;

  $("#cross-hint").textContent = `Jaccard index of the top-${jaccard_n} genes, counted within genes both cohorts retain`;

  let max = 0;
  for (let i = 0; i < labels.length; i++)
    for (let j = 0; j < labels.length; j++)
      if (i !== j && M[i][j] != null) max = Math.max(max, M[i][j]);

  const color = v => `var(${SEQ[Math.min(SEQ.length - 1, Math.max(0, Math.round((v / max) * (SEQ.length - 1))))]})`;

  const tbl = el("table", { class: "hm" });

  const groups = [];
  labels.forEach(l => {
    const c = PROG_BY_ID[l].cohort;
    if (groups.length && groups[groups.length - 1].cohort === c) groups[groups.length - 1].n++;
    else groups.push({ cohort: c, n: 1 });
  });

  const bandRow = el("tr", {}, [el("th", {}),
    ...groups.map(g => {
      const th = el("th", { class: "cohort", colSpan: g.n, scope: "colgroup",
        style: `--ch:${CVAR[g.cohort]}` }, [el("span", { "aria-hidden": "true" }), g.cohort]);
      return th;
    })]);

  const thead = el("thead", {}, [bandRow, el("tr", {}, [el("th", {}),
    ...labels.map((l, j) => el("th", { class: "col" + (isGroupStart(j) ? " hm-grp" : ""),
      style: `--ch:${CVAR[PROG_BY_ID[l].cohort]}`,
      text: PROG_BY_ID[l].code.replace("CTIF-", ""), scope: "col" }))])]);
  const tbody = el("tbody", {});

  labels.forEach((la, i) => {
    const pa = PROG_BY_ID[la];
    const tr = el("tr", {}, [
      el("th", { class: "row", scope: "row" }, [
        el("span", { style: `color:${CVAR[pa.cohort]}`, text: pa.code.replace("CTIF-", "") + " " }),
        el("span", { class: "nm", text: pa.label })
      ])
    ]);
    labels.forEach((lb, j) => {
      const pb = PROG_BY_ID[lb], v = M[i][j], self = i === j || pa.cohort === pb.cohort, na = false;
      const cell = el("button", {
        class: "hm-cell" + (self ? " self" : "") + (na ? " na" : "") + (isGroupStart(j) ? " hm-grp" : ""),
        type: "button", disabled: self,
        "aria-pressed": String(!!selPair && selPair.i === i && selPair.j === j),
        "aria-label": `${pa.code} versus ${pb.code}: ${na ? "undefined" : v}`,
        style: self || na ? "" : `background:${color(v)}`,
        onclick: self ? null : () => { selPair = { i, j }; drawCross(); }
      }, self ? ["—"] : []);
      if (!self) bindTip(cell, `<b>${pa.code}</b> × <b>${pb.code}</b><br>
        <span class="k">${pa.cohort} ${pa.label}</span><br>
        <span class="k">${pb.cohort} ${pb.label}</span><br>
        <span class="k">Jaccard</span> ${v} · <span class="k">Bonferroni p</span> ${DATA.cross.jaccard_p[i][j]}`);
      tr.append(el("td", {}, [cell]));
    });
    tbody.append(tr);
  });
  tbl.append(thead, tbody);

  const ramp = el("div", { class: "legend-scale" }, [
    el("span", { text: "0" }),
    el("div", { class: "legend-ramp", "aria-hidden": "true" },
      SEQ.map(s => el("i", { style: `background:var(${s})` }))),
    el("span", { text: max.toFixed(2) }),
    el("span", { text: "— overlap within shared genes (— same cohort, not compared)" })
  ]);

  const flat = [];
  labels.forEach((la, i) => labels.forEach((lb, j) => {
    if (i < j && M[i][j] != null) flat.push({ a: PROG_BY_ID[la], b: PROG_BY_ID[lb], v: M[i][j], p: DATA.cross.jaccard_p[i][j] });
  }));
  flat.sort((x, y) => (y.v ?? -1) - (x.v ?? -1));

  out.append(
    el("div", { class: "hm-scroll" }, [tbl]),
    ramp,
    tableTwin([
      { h: "Program A", get: r => r.a.code }, { h: "Label A", get: r => r.a.label },
      { h: "Program B", get: r => r.b.code }, { h: "Label B", get: r => r.b.label },
      { h: "Jaccard", num: true, get: r => r.v }, { h: "Bonferroni p", num: true, get: r => r.p }
    ], flat, `all ${flat.length} cross-cohort pairs as a table`, "cross_cancer_overlap_pairs"));

  if (selPair) {
    const { i, j } = selPair;
    const pa = PROG_BY_ID[labels[i]], pb = PROG_BY_ID[labels[j]];
    const key = i < j ? `${labels[i]}|${labels[j]}` : `${labels[j]}|${labels[i]}`;
    const sh = shared[key] || { genes: [], hallmarks: [] };
    out.append(el("div", { class: "pairbox" }, [
      el("h4", { text: `${pa.code} ${pa.label}  ×  ${pb.code} ${pb.label}` }),
      el("p", { class: "pair-meta",
        text: `${pa.cohort} versus ${pb.cohort} · Jaccard ${DATA.cross.jaccard[i][j]} within ${sh.universe} shared genes · Bonferroni p ${DATA.cross.jaccard_p[i][j]}` }),
      el("div", { class: "pair-cols" }, [
        el("div", {}, [
          el("p", { class: "sub", text: `Shared genes — ${sh.genes.length} (top ${jaccard_n}, within shared genes)` }),
          sh.genes.length
            ? el("div", { class: "genechips" }, sh.genes.map(g => el("span", { class: "gchip", text: g })))
            : el("p", { class: "empty", text: "No gene appears in both top-100 sets." })
        ]),
        el("div", {}, [
          el("p", { class: "sub", text: `Shared Hallmark terms — ${sh.hallmarks.length}` }),
          sh.hallmarks.length
            ? el("div", { class: "genechips" }, sh.hallmarks.map(t => el("span", { class: "gchip", text: t })))
            : el("p", { class: "empty", text: "No Hallmark term is enriched in both at FDR < 0.05." })
        ])
      ])
    ]));
  }

  drawRecurrence(recurrence);
}

function drawRecurrence(recurrence) {
  const rout = $("#recurrence-out");
  rout.replaceChildren();
  const multi = recurrence.filter(r => r.n_cohorts >= 2);
  rout.append(el("div", { class: "panel-block" }, [
    el("p", { class: "sub", text: `Hallmark recurrence — terms enriched in two or more cohorts (${multi.length} of ${recurrence.length}). Counts depend on the enrichment background and gene filter, so the comparison above rests on genes, not terms; the estrogen-response sets reflect luminal-secretory genes they contain.` }),
    el("div", { class: "bars" }, multi.slice(0, 12).map(r => {
      const row = el("div", { class: "bar-row", style: "--c:var(--seq-450)" }, [
        el("span", { class: "bar-name", text: r.hallmark }),
        el("span", { class: "bar-val", text: `${r.n_cohorts}/${COHORTS.length}` }),
        el("span", { class: "bar-track" }, [el("span", { class: "bar-fill", style: `width:${(r.n_cohorts / COHORTS.length) * 100}%` })])
      ]);
      bindTip(row, `<b>${r.hallmark}</b><br><span class="k">enriched in</span> ${r.n_factors} of ${DATA.meta.n_programs} programs
        <br><span class="k">cohorts</span> ${r.cohorts.join(", ")}`);
      return row;
    })),
    tableTwin([
      { h: "Hallmark", get: r => r.hallmark }, { h: "Cohorts", num: true, get: r => r.n_cohorts },
      { h: "Programs", num: true, get: r => r.n_factors }, { h: "Which", get: r => r.cohorts.join(" ") }
    ], recurrence, `all ${recurrence.length} enriched terms`, "hallmark_recurrence")
  ]));
}

function drawMeta() {
  const mout = $("#meta-out");
  mout.replaceChildren();
  const groups = {};
  DATA.cross.meta_programs.forEach(m => {
    if (m.meta === "cancer-specific") return;
    (groups[m.meta] = groups[m.meta] || { members: m.members, support: m.support });
  });
  const specific = DATA.cross.meta_programs.filter(m => m.meta === "cancer-specific")
    .map(m => PROG_BY_ID[m.program].code.replace("CTIF-", ""));
  mout.append(el("div", { class: "panel-block" }, [
    el("p", { class: "sub", text: "Groups of programs that share genes across cohorts (average linkage on 1 − Jaccard, cut at 0.80)" }),
    el("ul", { class: "meta-list" }, Object.entries(groups).map(([g, v]) =>
      el("li", {}, [el("b", { text: g }), document.createTextNode(` — ${v.members} · ${v.support}`)]))),
    tableTwin([
      { h: "Group", get: r => r[0] }, { h: "Programs", get: r => r[1].members }, { h: "Support", get: r => r[1].support }
    ], Object.entries(groups), "groups as a table", "meta_programs"),
    el("p", { class: "hint", text: `No cross-cohort partner: ${specific.join(", ")}. Shared bulk signals do not show a shared cell of origin or mechanism.` })
  ]));
}

function drawCoherence(out) {
  $("#cross-hint").textContent = "z of each program's genes as a co-expression module, against 2,000 random gene sets";
  const by = {};
  DATA.cross.coherence.forEach(c => { (by[c.program] = by[c.program] || {})[c.target] = c; });
  const tbl = el("table", { class: "hm" });
  tbl.append(el("thead", {}, [el("tr", {}, [el("th", {}),
    ...COHORTS.map(c => el("th", { class: "col", scope: "col", style: `--ch:${CVAR[c]}`, text: "in " + c }))])]));
  const tb = el("tbody", {});
  const color = z => `var(${SEQ[Math.min(SEQ.length - 1, Math.max(0, Math.round((Math.min(z, 15) / 15) * (SEQ.length - 1))))]})`;
  const flat = [];
  DATA.cross.labels.forEach(l => {
    const pa = PROG_BY_ID[l], rec = by[l] || {};
    const tr = el("tr", {}, [el("th", { class: "row", scope: "row" }, [
      el("span", { style: `color:${CVAR[pa.cohort]}`, text: pa.code.replace("CTIF-", "") + " " }),
      el("span", { class: "nm", text: pa.label })])]);
    COHORTS.forEach(c => {
      const x = rec[c];
      if (!x) { tr.append(el("td", {})); return; }
      flat.push({ a: pa, t: c, z: x.z, p: x.p, ok: x.coherent, self: x.self });
      const cell = el("button", { class: "hm-cell" + (x.self ? " self" : ""), type: "button", disabled: true,
        "aria-label": `${pa.code} in ${c}: z ${x.z}${x.coherent ? ", coherent" : ""}`,
        style: x.self ? "" : `background:${color(Math.max(0, x.z))};color:${x.z > 7 ? "#fff" : "inherit"};font-size:15px` },
        [x.self ? "own" : (x.coherent ? "•" : "")]);
      bindTip(cell, `<b>${pa.code}</b> genes in <b>${c}</b><br><span class="k">z</span> ${x.z} · <span class="k">empirical p</span> ${x.p}`
        + `<br>${x.coherent ? "coherent (p < 0.05/42)" : "not coherent"}${x.self ? " · own cohort (control)" : ""}`);
      tr.append(el("td", {}, [cell]));
    });
    tb.append(tr);
  });
  tbl.append(tb);
  out.append(el("div", { class: "hm-scroll" }, [tbl]),
    el("p", { class: "hint", text: "• coherent: empirical p < 0.05/42 (Bonferroni over the cross-cohort tests); own: the program's own cohort, a positive control." }),
    tableTwin([
      { h: "Program", get: r => r.a.code }, { h: "Label", get: r => r.a.label }, { h: "In cohort", get: r => r.t },
      { h: "z", num: true, get: r => r.z }, { h: "Empirical p", num: true, get: r => r.p },
      { h: "Coherent", get: r => r.self ? "own cohort" : (r.ok ? "yes" : "no") }
    ], flat, "coherence as a table", "cross_cancer_coherence"));
}

const isGroupStart = j => [0, 4, 8, 11].includes(j);

/* ================= gene-set query ================= */

/* Hypergeometric survival P(X >= k) via log-factorials.
   Validated against scipy.stats.hypergeom.sf to a relative error of 1e-11. */
const LF = [0];
for (let i = 1; i <= 2048; i++) LF[i] = LF[i - 1] + Math.log(i);
const lchoose = (n, k) => (k < 0 || k > n) ? -Infinity : LF[n] - LF[k] - LF[n - k];

function hyperSF(k, N, K, n) {
  if (k <= 0) return 1;
  const hi = Math.min(K, n);
  if (k > hi) return 0;
  const denom = lchoose(N, n);
  let s = 0;
  for (let i = k; i <= hi; i++) s += Math.exp(lchoose(K, i) + lchoose(N - K, n - i) - denom);
  return Math.min(1, s);
}

/* Benjamini-Hochberg */
function bh(ps) {
  const idx = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]);
  const m = ps.length, out = new Array(m);
  let prev = 1;
  for (let r = m - 1; r >= 0; r--) {
    const [p, i] = idx[r];
    prev = Math.min(prev, (p * m) / (r + 1));
    out[i] = Math.min(1, prev);
  }
  return out;
}

const LOW_POWER_N = 10;   // below this many background matches, a null result means nothing

const EXAMPLES = [
  { name: "Luminal / ER", genes: "ESR1 PGR GATA3 FOXA1 XBP1 TFF1 TFF3 AR SPDEF AGR2 KRT8 KRT18" },
  { name: "Goblet / mucinous", genes: "MUC2 SPINK4 AGR2 FCGBP CLCA1 ITLN1 TFF3 REG4" },
  { name: "Surfactant / alveolar", genes: "SFTPC SFTPB SFTPA1 SFTPA2 NAPSA SLC34A2 PGC" },
  { name: "Basal / squamous", genes: "KRT5 KRT14 KRT6A TP63 SOX2 DSG3 PKP1 KRT17 SERPINB3" },
  { name: "Cytotoxic immune", genes: "CD3D CD8A PTPRC CXCL9 CXCL10 GZMB IL7R LCK CD2 GZMA PRF1",
    note: "thinly covered by the background — shows what low power looks like" },
];

let BG = {};   // cohort -> Set of its background genes

function renderGeneSet() {
  COHORTS.forEach(c => {
    BG[c] = new Set();
    for (const g of DATA.genes.index) if (DATA.genes.data[g][c]) BG[c].add(g);
  });

  const chips = $("#set-examples");
  EXAMPLES.forEach(ex => {
    const b = el("button", { class: "chip", type: "button", text: ex.name,
      onclick() { $("#set-input").value = ex.genes; runSet(); } });
    if (ex.note) bindTip(b, `<b>${ex.name}</b><br><span class="k">${ex.note}</span>`);
    chips.append(b);
  });

  $("#set-run").addEventListener("click", runSet);
  $("#set-size").addEventListener("change", () => { if ($("#set-input").value.trim()) runSet(); });
  $("#set-clear").addEventListener("click", () => {
    $("#set-input").value = ""; $("#set-out").replaceChildren();
  });
  $("#set-input").addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); runSet(); }
  });
}

function parseGenes(raw) {
  const out = raw.split(/[\s,;|]+/).map(x => x.trim()).filter(Boolean)
    .map(x => canon(x) || x.toUpperCase());
  return [...new Set(out)];
}

function runSet() {
  const out = $("#set-out");
  out.replaceChildren();
  const asked = parseGenes($("#set-input").value);
  if (!asked.length) {
    out.append(el("p", { class: "empty", text: "Paste some gene symbols first." }));
    return;
  }
  const SET_N = Number($("#set-size").value);
  const known = asked.filter(g => DATA.genes.data[g]);
  const unknown = asked.filter(g => !DATA.genes.data[g]);

  /* --- per-cohort background matches --- */
  const nByCohort = {};
  COHORTS.forEach(c => { nByCohort[c] = known.filter(g => BG[c].has(g)).length; });

  /* --- test every program --- */
  const rows = DATA.programs.map(p => {
    const c = p.cohort, i = p.index - 1;
    const hits = known.filter(g => BG[c].has(g));
    const overlap = hits.filter(g => DATA.genes.data[g][c].r[i] <= SET_N).sort();
    const n = hits.length, N = BG[c].size, K = SET_N, k = overlap.length;
    const pv = n ? hyperSF(k, N, K, n) : 1;
    return { p, k, n, N, K, overlap, pv,
             fold: (n && k) ? (k / n) / (K / N) : 0, thin: n < LOW_POWER_N };
  });
  const qs = bh(rows.map(r => r.pv));
  // "low power" is only meaningful for a null result: a significant hit proves its own power
  rows.forEach((r, i) => { r.q = qs[i]; r.lowPower = r.thin && r.q >= 0.05; });
  const ranked = [...rows].sort((a, b) => a.pv - b.pv || b.k - a.k);
  const nSig = ranked.filter(r => r.q < 0.05).length;

  /* ---------- input summary ---------- */
  const summary = el("div", { class: "panel-block" }, [
    el("p", { class: "sub", text: "Your list" }),
    el("p", { class: "setq-sum" }, [
      el("b", { text: String(asked.length) }), ` symbol${asked.length === 1 ? "" : "s"} pasted · `,
      el("b", { text: String(known.length) }), " matched a cohort background",
      unknown.length ? ` · ${unknown.length} not found` : ""
    ]),
    el("div", { class: "bgrow" }, COHORTS.map(c => {
      const n = nByCohort[c];
      const sp = el("span", { class: "bgpill" + (n < LOW_POWER_N ? " thin" : ""),
        style: `--c:${CVAR[c]}` }, [
        el("b", { text: c }), ` ${n} of ${known.length}` ]);
      bindTip(sp, `<b>${c}</b><br><span class="k">${n} of your ${known.length} recognized genes are among this cohort's ${BG[c].size.toLocaleString("en-US")} variance-selected genes</span>`
        + (n < LOW_POWER_N ? "<br><span class='k'>too few for a null result to mean anything</span>" : ""));
      return sp;
    }))
  ]);
  if (unknown.length) {
    summary.append(el("p", { class: "empty", style: "margin-top:10px",
      text: `Not in any cohort's background: ${unknown.slice(0, 18).join(", ")}`
        + (unknown.length > 18 ? ` and ${unknown.length - 18} more` : "")
        + ". A gene is absent if it was not among a cohort's 1,500 most variable, or the symbol is an alias this data does not use." }));
  }
  out.append(summary);

  if (!known.length) {
    out.append(el("p", { class: "empty", style: "margin-top:14px",
      text: "None of these symbols are in any cohort's background, so there is nothing to test. "
          + "Check the symbols are current HGNC gene names — this data uses the symbols shipped with "
          + "the TCGA expression matrices and does not resolve aliases." }));
    $("#live").textContent = "No genes matched any cohort background";
    return;
  }

  /* ---------- results ---------- */
  const maxL = Math.max(...ranked.map(r => -Math.log10(Math.max(r.q, 1e-300))), 2);
  const sigX = (-Math.log10(0.05) / maxL) * 100;

  const bars = el("div", { class: "bars setbars" });
  ranked.forEach(r => {
    const L = -Math.log10(Math.max(r.q, 1e-300));
    const sig = r.q < 0.05;
    const row = el("div", { class: "bar-row" + (sig ? "" : " dim"), tabIndex: 0,
      style: `--c:${CVAR[r.p.cohort]}` }, [
      el("span", { class: "bar-name" }, [
        el("span", { class: "rescode", text: r.p.code.replace("CTIF-", "") }),
        r.p.label,
        r.lowPower ? el("span", { class: "flag", text: "low power" }) : null
      ]),
      el("span", { class: "bar-val", text: r.k ? `${r.k}/${r.n} · q ${fmtQ(r.q)}` : "no overlap" }),
      el("span", { class: "bar-track" }, [
        el("span", { class: "bar-fill", style: `width:${(L / maxL) * 100}%` }),
        el("span", { class: "sigline", style: `left:${sigX}%` })
      ])
    ]);
    bindTip(row, `<b>${r.p.code}</b> · ${r.p.label}<br>
      <span class="k">${r.p.cohort} · overlap</span> ${r.k} of your ${r.n} genes in this cohort's background
      <br><span class="k">expected by chance</span> ${(r.n * r.K / r.N).toFixed(1)}
      ${r.fold ? `<br><span class="k">fold enrichment</span> ${r.fold.toFixed(1)}×` : ""}
      <br><span class="k">q (BH)</span> ${fmtQplain(r.q)}
      ${r.overlap.length ? `<br><span class="k">genes</span> ${r.overlap.join(", ")}` : ""}
      ${r.lowPower ? `<br><span class="k">only ${r.n} of your genes are in this cohort's background — a null result here is uninformative</span>` : ""}`);
    bars.append(row);
  });

  const head = el("div", { class: "panel-block" }, [
    el("p", { class: "sub",
      text: `Enrichment — ${nSig} of ${rows.length} programs at FDR < 0.05, top ${SET_N} genes per program` }),
    el("p", { class: "setq-legend" }, [
      "Bar length is −log", el("sub", { text: "10" }), " q. The hairline marks q = 0.05." ]),
    bars,
    tableTwin([
      { h: "Program", get: r => r.p.code }, { h: "Label", get: r => r.p.label },
      { h: "Cohort", get: r => r.p.cohort },
      { h: "Overlap", num: true, get: r => r.k }, { h: "Your genes in background", num: true, get: r => r.n },
      { h: "Expected", num: true, get: r => (r.n * r.K / r.N).toFixed(2) },
      { h: "Fold", num: true, get: r => r.fold ? r.fold.toFixed(2) : "0" },
      { h: "p", num: true, get: r => fmtQplain(r.pv) },
      { h: "q (BH)", num: true, get: r => fmtQplain(r.q) },
      { h: "Overlapping genes", get: r => r.overlap.join(" ") || "—" }
    ], ranked, "full results as a table", `gene_set_enrichment_top${SET_N}`)
  ]);
  out.append(head);

  /* ---------- caveat ---------- */
  out.append(el("p", { class: "empty", style: "margin-top:14px", text:
    `The background is each cohort's 1,500 most variable genes, not the whole transcriptome, so a gene `
    + `absent from that background cannot contribute. Programs are tested independently and are not `
    + `disjoint — a gene can rank highly in several — so the ${rows.length} tests are correlated and BH is `
    + `conservative here. "Low power" marks a program that came back null on `
    + `fewer than ${LOW_POWER_N} of your genes — there, a null means too little was testable, not that `
    + `the program is unrelated.` }));

  $("#live").textContent = `${nSig} programs enriched at FDR below 0.05`;
}

/* ================= pipeline ================= */

const NS = "http://www.w3.org/2000/svg";
function sv(tag, props = {}, kids = []) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of [].concat(kids)) if (c != null) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
}

/* metric hues deliberately outside the cohort set, so a reader never reads
   "blue" here as BRCA. Validated light and dark, all pairs. */
const METRIC = [
  { key: "cophenetic", name: "Cophenetic", v: "var(--m1)" },
  { key: "dispersion", name: "Dispersion", v: "var(--m2)" },
  { key: "silhouette", name: "Silhouette", v: "var(--m3)" },
];

let pipeCohort = "BRCA", pipeStage = "source";
const nf = n => n == null ? "—" : n.toLocaleString("en-US");

function renderPipe() {
  const chips = $("#pipe-chips");
  COHORTS.forEach(c => {
    const b = el("button", { class: "chip", type: "button", style: `--c:${CVAR[c]}`,
      "aria-pressed": String(c === pipeCohort),
      onclick() {
        pipeCohort = c;
        $$("#pipe-chips .chip").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
        drawRail(); drawStage();
      } }, [el("span", { class: "dot" }), c]);
    chips.append(b);
  });
  drawRail(); drawStage();
}

function stageHeadline(id) {
  const P = DATA.pipe.cohorts[pipeCohort], Q = DATA.pipe.params;
  return {
    source: nf(P.n) + " patients",
    filter: nf(P.n_genes) + " genes",
    nmf: nf(P.fits) + " fits",
    rank: "k = " + P.k,
    decompose: "W · H",
    characterize: P.hallmark_sig + " terms",
    compare: DATA.meta.n_programs + " programs",
  }[id];
}

function drawRail() {
  const rail = $("#pipe-rail");
  rail.replaceChildren();

  const ST = DATA.pipe.stages;
  const P = 130, X0 = 18, RY = 36, CRY = 45, CY = 60;
  const endX = X0 + ST.length * P;
  const W = endX + 26, H = 152;
  const c = CVAR[pipeCohort];

  const defs = sv("defs", {}, [
    sv("linearGradient", { id: "tube", x1: "0", y1: "0", x2: "0", y2: "1" }, [
      sv("stop", { offset: "0",   "stop-color": "#000", "stop-opacity": ".34" }),
      sv("stop", { offset: ".13", "stop-color": "#fff", "stop-opacity": ".12" }),
      sv("stop", { offset: ".30", "stop-color": "#fff", "stop-opacity": ".46" }),
      sv("stop", { offset: ".46", "stop-color": "#fff", "stop-opacity": ".16" }),
      sv("stop", { offset: ".70", "stop-color": "#000", "stop-opacity": ".10" }),
      sv("stop", { offset: "1",   "stop-color": "#000", "stop-opacity": ".36" }),
    ]),
    sv("pattern", { id: "circuit", patternUnits: "userSpaceOnUse", width: 52, height: 26 }, [
      sv("path", { d: "M0 5 H16 M16 5 V13 M16 13 H52 M0 21 H34 M34 21 V13 M34 13 H44",
        fill: "none", stroke: "#fff", "stroke-width": 1, "stroke-linecap": "round" }),
      sv("circle", { cx: 16, cy: 5, r: 1.9, fill: "#fff" }),
      sv("circle", { cx: 34, cy: 21, r: 1.9, fill: "#fff" }),
      sv("circle", { cx: 44, cy: 13, r: 1.5, fill: "#fff" }),
    ]),
    sv("filter", { id: "glow", x: "-30%", y: "-45%", width: "160%", height: "190%" }, [
      sv("feGaussianBlur", { stdDeviation: 6, result: "b" }),
      sv("feMerge", {}, [sv("feMergeNode", { in: "b" }), sv("feMergeNode", { in: "SourceGraphic" })]),
    ]),
    sv("linearGradient", { id: "collar", x1: "0", y1: "0", x2: "0", y2: "1" }, [
      sv("stop", { offset: "0",   "stop-color": "#000", "stop-opacity": ".40" }),
      sv("stop", { offset: ".16", "stop-color": "#fff", "stop-opacity": ".20" }),
      sv("stop", { offset: ".33", "stop-color": "#fff", "stop-opacity": ".52" }),
      sv("stop", { offset: ".52", "stop-color": "#fff", "stop-opacity": ".10" }),
      sv("stop", { offset: "1",   "stop-color": "#000", "stop-opacity": ".42" }),
    ]),
  ]);

  const g = [defs];

  // bore at the inlet — reads as an open pipe rather than a bar
  const inlet = ST[0].id === pipeStage ? c : "var(--pipe-off)";
  g.push(sv("ellipse", { cx: X0, cy: CY, rx: 12, ry: RY, fill: inlet }));
  g.push(sv("ellipse", { cx: X0, cy: CY, rx: 12, ry: RY, fill: "url(#tube)" }));
  g.push(sv("ellipse", { cx: X0 + 1.5, cy: CY, rx: 7, ry: 25, class: "bore" }));

  const hits = [];
  ST.forEach((st, i) => {
    const on = st.id === pipeStage;
    const x = X0 + i * P;
    const base = on ? c : "var(--pipe-off)";

    if (on) g.push(sv("rect", { x: x + 2, y: CY - RY + 3, width: P - 4, height: RY * 2 - 6,
      fill: c, filter: "url(#glow)", class: "halo" }));
    g.push(sv("rect", { x, y: CY - RY, width: P, height: RY * 2, fill: base, class: "barrel" }));
    g.push(sv("rect", { x, y: CY - RY, width: P, height: RY * 2, fill: "url(#circuit)",
      class: "trace" + (on ? " lit" : "") }));
    g.push(sv("rect", { x, y: CY - RY, width: P, height: RY * 2, fill: "url(#tube)" }));
    g.push(sv("text", { x: x + P / 2, y: CY + 9, class: "segnum" + (on ? " on" : ""),
      "text-anchor": "middle" }, String(i + 1)));
    g.push(sv("text", { x: x + P / 2, y: CY + RY + 28, class: "segt" + (on ? " on" : ""),
      "text-anchor": "middle" }, st.title));
    g.push(sv("text", { x: x + P / 2, y: CY + RY + 44, class: "segv",
      "text-anchor": "middle" }, stageHeadline(st.id)));

    const hit = sv("rect", { x, y: CY - CRY, width: P, height: CRY * 2,
      fill: "transparent", class: "seghit", tabindex: "0", role: "button",
      "aria-pressed": String(on),
      "aria-label": `Stage ${i + 1}, ${st.title}, ${stageHeadline(st.id)}`,
      onclick() { selectStage(st.id); },
      onkeydown(e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectStage(st.id); }
        else if (e.key === "ArrowRight" && i < ST.length - 1) { e.preventDefault(); selectStage(ST[i + 1].id); }
        else if (e.key === "ArrowLeft" && i > 0) { e.preventDefault(); selectStage(ST[i - 1].id); }
      } });
    bindTip(hit, `<b>${i + 1}. ${st.title}</b><br><span class="k">${st.blurb}</span>
      <br><span class="k">${pipeCohort}</span> ${stageHeadline(st.id)}`);
    hits.push(hit);
  });

  // rings last, so the lit segment owns the ring at each of its ends
  const sel = ST.findIndex(s => s.id === pipeStage);
  for (let i = 0; i <= ST.length; i++) {
    const lit = i === sel || i === sel + 1;
    const cx = X0 + i * P;
    g.push(sv("rect", { x: cx - 8, y: CY - CRY, width: 16, height: CRY * 2, rx: 5,
      fill: lit ? c : "var(--pipe-off)" }));
    g.push(sv("rect", { x: cx - 8, y: CY - CRY, width: 16, height: CRY * 2, rx: 5,
      fill: "url(#collar)" }));
    g.push(sv("rect", { x: cx - 1.5, y: CY - CRY + 7, width: 3, height: CRY * 2 - 14, rx: 1.5,
      class: "led" + (lit ? " lit" : "") }));
  }

  g.push(sv("ellipse", { cx: endX, cy: CY, rx: 12, ry: RY,
    fill: sel === ST.length - 1 ? c : "var(--pipe-off)" }));
  g.push(sv("ellipse", { cx: endX, cy: CY, rx: 12, ry: RY, fill: "url(#tube)" }));
  // data flowing through the bore
  g.push(sv("line", { x1: X0, y1: CY, x2: endX, y2: CY, class: "flow" }));
  if (sel >= 0) g.push(sv("line", { x1: X0 + sel * P, y1: CY, x2: X0 + (sel + 1) * P, y2: CY,
    class: "flow lit" }));

  g.push(...hits);

  const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, class: "pipe", role: "group",
    "aria-label": "Pipeline stages" }, g);
  rail.append(svg);

  // keep the selected ring in view when the pipe overflows
  const idx = ST.findIndex(s => s.id === pipeStage);
  requestAnimationFrame(() => {
    const scale = svg.getBoundingClientRect().width / W;
    const mid = (X0 + idx * P + P / 2) * scale;
    const want = mid - rail.clientWidth / 2;
    const overflows = rail.scrollWidth > rail.clientWidth + 1;
    rail.classList.toggle("scrolls", overflows);
    if (overflows) rail.scrollTo({ left: Math.max(0, want), behavior: "smooth" });
  });
}

function selectStage(id) {
  const rail = $("#pipe-rail");
  const keepFocus = rail.contains(document.activeElement);
  pipeStage = id;
  drawRail(); drawStage();
  setHash("pipeline-" + id);
  // focus stays on the pipe so arrow keys keep working, and preventScroll
  // stops the browser yanking the page to the newly drawn node
  if (keepFocus) {
    const i = DATA.pipe.stages.findIndex(s => s.id === id);
    rail.querySelectorAll(".seghit")[i]?.focus({ preventScroll: true });
  }
  const st = DATA.pipe.stages.find(s => s.id === id);
  $("#live").textContent = `${st.title} — ${stageHeadline(id)}`;
}

function drawStage() {
  const box = $("#pipe-detail");
  box.replaceChildren();
  const st = DATA.pipe.stages.find(s => s.id === pipeStage);
  const P = DATA.pipe.cohorts[pipeCohort], Q = DATA.pipe.params;

  box.append(el("div", { class: "stage-head" }, [
    el("h3", { text: st.title }),
    el("span", { class: "card-meta", text: pipeCohort + " · " + st.blurb })
  ]));
  box.append(el("p", { class: "stage-prose", text: st.detail }));

  const fig = el("div", { class: "stage-fig" });

  if (pipeStage === "source") {
    fig.append(statRow([
      ["Patients", nf(P.n)], ["Cohorts", String(COHORTS.length)],
      ["All cohorts", nf(DATA.meta.n_samples_total)]]));
    const mx = Math.max(...COHORTS.map(c => DATA.pipe.cohorts[c].n));
    fig.append(el("div", { class: "bars", style: "margin-top:16px" }, COHORTS.map(c => {
      const n = DATA.pipe.cohorts[c].n;
      return el("div", { class: "bar-row" + (c === pipeCohort ? "" : " dim"), style: `--c:${CVAR[c]}` }, [
        el("span", { class: "bar-name", text: `${c} — ${DATA.meta.cohorts.find(x => x.id === c).name}` }),
        el("span", { class: "bar-val", text: nf(n) }),
        el("span", { class: "bar-track" }, [el("span", { class: "bar-fill", style: `width:${(n / mx) * 100}%` })])
      ]);
    })));
  }

  if (pipeStage === "filter") {
    fig.append(statRow([
      ["Blocked", String(Q.blocklist.total)],
      ["Sex-chromosome", String(Q.blocklist.sex)],
      ["Muscle", String(Q.blocklist.muscle)],
      ["Kept per cohort", nf(Q.top_n_genes)]]));
    fig.append(el("p", { class: "empty", style: "margin-top:14px",
      text: `The ${Q.blocklist.total} blocked genes are removed from every cohort before ranking, so `
          + `none of them can be selected by variance anywhere. The ${nf(Q.top_n_genes)} kept are `
          + `the most variable of what remains, chosen per cohort — which is why a gene can be in `
          + `one cohort's matrix and absent from another's.` }));
  }

  if (pipeStage === "nmf") {
    fig.append(statRow([
      ["Runs per rank", String(Q.n_runs)],
      ["Ranks tried", `${Q.k_min}–${Q.k_max}`],
      ["Factorizations", nf(P.fits)]]));
    const grid = el("div", { class: "runs" });
    for (let k = Q.k_min; k <= Q.k_max; k++) {
      const col = el("div", { class: "runcol" + (k === P.k ? " chosen" : ""),
        style: `--c:${CVAR[pipeCohort]}` }, [
        el("div", { class: "dots" }, Array.from({ length: Q.n_runs }, () => el("i"))),
        el("span", { class: "runk", text: "k" + k })
      ]);
      bindTip(col, `<b>k = ${k}</b><br><span class="k">${Q.n_runs} factorizations from different random starts</span>`
        + (k === P.k ? "<br><span class='k'>the rank chosen for this cohort</span>" : ""));
      grid.append(col);
    }
    fig.append(grid);
  }

  if (pipeStage === "rank") {
    fig.append(statRow([
      ["Chosen k", String(P.k)],
      ["Cophenetic would pick", String(P.auto_k)],
      ["Rule", P.rule]]));
    fig.append(stabilityChart(P, Q));
    fig.append(tableTwin([
      { h: "k", num: true, get: r => r.k },
      { h: "Cophenetic", num: true, get: r => r.cophenetic },
      { h: "Dispersion", num: true, get: r => r.dispersion },
      { h: "Silhouette", num: true, get: r => r.silhouette }
    ], P.metrics, "stability metrics as a table", `${pipeCohort}_rank_stability`));
  }

  if (pipeStage === "decompose") {
    fig.append(matrixFigure(P));
    fig.append(statRow([
      ["Patients", nf(P.n)], ["Genes", nf(P.n_genes)],
      ["Programs", String(P.k)],
      ["Values in W", nf(P.n * P.k)], ["Values in H", nf(P.k * P.n_genes)]]));
  }

  if (pipeStage === "characterize") {
    fig.append(statRow([
      ["Enriched Hallmark terms", String(P.hallmark_sig)],
      ["Classifier panel", P.panel_genes + " genes"],
      ["Macro OvR AUC", String(P.macro_auc)],
      ["Balanced accuracy", String(P.balanced_acc)]]));
    fig.append(el("p", { class: "empty", style: "margin-top:14px",
      text: `The panel is the number of genes a sparse logistic model needed to recover this `
          + `cohort's consensus subtype assignment. It is a measure of how compactly the subtypes `
          + `are encoded, not a validated assay.` }));
  }

  if (pipeStage === "compare") {
    fig.append(miniMatrix());
    fig.append(el("p", { class: "empty", style: "margin-top:12px",
      text: `Gene overlap between every pair of programs. The full version, with the genes and `
          + `Hallmark terms each pair shares, is on the Cross-cancer tab.` }));
  }

  box.append(fig);
}

function statRow(pairs) {
  return el("dl", { class: "statrow" }, pairs.map(([k, v]) =>
    el("div", {}, [el("dt", { text: k }), el("dd", { text: v })])));
}

/* --- rank-selection chart --- */
function stabilityChart(P, Q) {
  const W = 660, H = 280, m = { t: 16, r: 96, b: 36, l: 44 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const ks = P.metrics.map(d => d.k), k0 = ks[0], k1 = ks[ks.length - 1];
  const X = k => m.l + ((k - k0) / (k1 - k0)) * iw;
  const Y = v => m.t + (1 - v) * ih;

  const g = [];
  for (let t = 0; t <= 1.0001; t += 0.25) {
    g.push(sv("line", { x1: m.l, x2: m.l + iw, y1: Y(t), y2: Y(t), class: "gridline" }));
    g.push(sv("text", { x: m.l - 9, y: Y(t) + 4, class: "axlab", "text-anchor": "end", }, t.toFixed(2)));
  }
  ks.forEach(k => g.push(sv("text", { x: X(k), y: m.t + ih + 22, class: "axlab", "text-anchor": "middle" }, String(k))));
  g.push(sv("text", { x: m.l + iw / 2, y: H - 2, class: "axttl", "text-anchor": "middle" }, "rank k"));

  // chosen / automated markers
  const rule = (k, cls, label) => {
    g.push(sv("line", { x1: X(k), x2: X(k), y1: m.t, y2: m.t + ih, class: cls }));
    g.push(sv("text", { x: X(k), y: m.t - 4, class: "kmark", "text-anchor": "middle" }, label));
  };
  if (P.auto_k !== P.k) rule(P.auto_k, "krule auto", "cophenetic max");
  rule(P.k, "krule chosen", "chosen k = " + P.k);

  METRIC.forEach((M, mi) => {
    const pts = P.metrics.map(d => [X(d.k), Y(d[M.key])]);
    g.push(sv("polyline", { points: pts.map(p => p.join(",")).join(" "),
      fill: "none", stroke: M.v, "stroke-width": 2,
      "stroke-linejoin": "round", "stroke-linecap": "round" }));
    pts.forEach(([px, py]) => {
      g.push(sv("circle", { cx: px, cy: py, r: 4.5, fill: M.v, stroke: "var(--surface-1)", "stroke-width": 2 }));
    });
    const last = pts[pts.length - 1];
    g.push(sv("text", { x: last[0] + 10, y: last[1] + 4, class: "sline", fill: M.v }, M.name));
  });

  // hover bands
  ks.forEach(k => {
    const d = P.metrics.find(x => x.k === k);
    const bw = iw / (k1 - k0);
    const band = sv("rect", { x: X(k) - bw / 2, y: m.t, width: bw, height: ih,
      fill: "transparent", class: "hband" });
    bindTip(band, `<b>k = ${k}</b>` + METRIC.map(M =>
      `<br><span class="k">${M.name}</span> ${d[M.key].toFixed(4)}`).join(""));
    g.push(band);
  });

  return el("figure", { class: "chartwrap" }, [
    el("div", { class: "legend" }, METRIC.map(M =>
      el("span", {}, [el("b", { style: `background:${M.v}` }), M.name]))),
    sv("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img",
      "aria-label": `Stability metrics against rank for ${pipeCohort}; chosen k is ${P.k}` }, g)
  ]);
}

/* --- X = W . H --- */
function matrixFigure(P) {
  const c = CVAR[pipeCohort];
  const blk = (w, h, label, dims, fill, op) => el("div", { class: "mblk" }, [
    el("div", { class: "mslot" }, [
      el("div", { class: "mbox", style: `width:${w}px;height:${h}px;background:${fill};opacity:${op}` })]),
    el("span", { class: "mlab", text: label }),
    el("span", { class: "mdim", text: dims })
  ]);
  return el("div", { class: "matfig" }, [
    blk(104, 118, "X", `${nf(P.n)} × ${nf(P.n_genes)}`, c, .26),
    el("span", { class: "mop", text: "≈" }),
    blk(26, 118, "W", `${nf(P.n)} × ${P.k}`, c, .9),
    el("span", { class: "mop", text: "·" }),
    blk(104, 26, "H", `${P.k} × ${nf(P.n_genes)}`, c, .9),
  ]);
}

/* --- compact cross-cohort matrix --- */
function miniMatrix() {
  const { labels, jaccard } = DATA.cross;
  let max = 0;
  labels.forEach((_, i) => labels.forEach((__, j) => { if (i !== j) max = Math.max(max, jaccard[i][j]); }));
  const grid = el("div", { class: "mini", style: `grid-template-columns:repeat(${labels.length},1fr)` });
  labels.forEach((la, i) => labels.forEach((lb, j) => {
    const v = jaccard[i][j], self = i === j;
    const step = SEQ[Math.min(SEQ.length - 1, Math.round((v / max) * (SEQ.length - 1)))];
    const cell = el("span", { class: "minicell" + (self ? " self" : ""),
      style: self ? "" : `background:var(${step})` });
    if (!self) bindTip(cell, `<b>${PROG_BY_ID[la].code}</b> × <b>${PROG_BY_ID[lb].code}</b>
      <br><span class="k">gene overlap</span> ${v}`);
    grid.append(cell);
  }));
  return el("div", {}, [grid]);
}

/* ================= projector ================= */

let PROJ = null, projCohort = "BRCA", projLast = null, projDemoTruth = null, projSource = "";
const projText = () => $("#proj-input").value.trim() ? $("#proj-input").value : projSource;
const PCOL = ["var(--p1)", "var(--p2)", "var(--p3)", "var(--p4)"];
const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function loadProj() {
  if (!PROJ) {
    const r = await fetch("./data/projector.json");
    if (!r.ok) throw new Error(`projector.json → HTTP ${r.status}`);
    PROJ = await r.json();
  }
  return PROJ;
}

function syncProjPanelNote() {
  if (!PROJ) return;
  $(".panelmode").hidden = Object.values(PROJ.cohorts).every(c => c.panel);
  if (PROJ.accuracy && !$("#proj-acc")) { const b = accuracyBlock(); if (b) $("#proj-out").after(b); }
}

/* ---- exact NNLS, k <= 4: enumerate supports (validated against scipy to 3e-14) ---- */
function solveSmall(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let j = r + 1; j < n; j++) s -= M[r][j] * x[j];
    x[r] = s / M[r][r];
  }
  return x;
}
function nnls(Hcols, x) {             // Hcols[g] = k-vector for gene g; x[g] = value
  const k = Hcols[0].length, m = x.length;
  const G = Array.from({ length: k }, () => new Array(k).fill(0)), b = new Array(k).fill(0);
  let xx = 0;
  for (let g = 0; g < m; g++) {
    const xg = x[g], h = Hcols[g]; xx += xg * xg;
    for (let i = 0; i < k; i++) { b[i] += h[i] * xg; for (let j = i; j < k; j++) G[i][j] += h[i] * h[j]; }
  }
  for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) G[i][j] = G[j][i];
  let best = new Array(k).fill(0), bestRss = xx;
  for (let mask = 1; mask < (1 << k); mask++) {
    const S = [];
    for (let i = 0; i < k; i++) if (mask & (1 << i)) S.push(i);
    const w = solveSmall(S.map(i => S.map(j => G[i][j])), S.map(i => b[i]));
    if (!w || w.some(v => !(v > 0))) continue;
    let dot = 0; S.forEach((i, t) => { dot += w[t] * b[i]; });
    if (xx - dot < bestRss - 1e-12 * Math.max(1, xx)) {
      bestRss = xx - dot; best = new Array(k).fill(0); S.forEach((i, t) => { best[i] = w[t]; });
    }
  }
  let rss = 0;
  for (let g = 0; g < m; g++) {
    let r = x[g]; const h = Hcols[g];
    for (let i = 0; i < k; i++) r -= best[i] * h[i];
    rss += r * r;
  }
  return { w: best, rss, xx };
}

/* ---- seeded RNG for the demo, so it is the same every time ---- */
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rnd) { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

/* ---- parsing ---- */
const NA = /^(na|nan|n\/a|null|none|-|)$/i;
// TCGA writes genes as SYMBOL|EntrezID; unnamed ones are ?|EntrezID and must keep the ID
const cleanSym = s => {
  const t = String(s).trim().replace(/^"(.*)"$/, "$1").trim();
  const [sym] = t.split("|");
  return (sym.trim() === "?" || !sym.trim() ? t : sym).trim().toUpperCase();
};

function parseMatrix(text, universe) {
  const lines = text.split(/\r?\n/).filter(l => l.trim().length);
  if (lines.length < 2) throw new Error("Need at least two lines: a header or gene row, plus data.");
  // European Excel saves CSV as semicolon-separated with decimal commas, so look for ';'
  // before ',' and, when the delimiter isn't a comma, read "5,13" as 5.13
  const first = lines.slice(0, 5).join("\n");
  const delim = first.includes("\t") ? "\t" : first.includes(";") ? ";" : first.includes(",") ? "," : null;
  const DECIMAL_COMMA = /^[+-]?\d*,\d+(?:[eE][+-]?\d+)?$/;
  const split = l => (delim ? l.split(delim) : l.trim().split(/\s+/))
    .map(f => { f = f.trim().replace(/^"(.*)"$/, "$1").trim();
                return delim !== "," && DECIMAL_COMMA.test(f) ? f.replace(",", ".") : f; });
  const rows = lines.map(split);
  const width = Math.max(...rows.slice(0, 50).map(r => r.length));
  if (width < 2) throw new Error("Couldn't find more than one column — check the delimiter.");

  const firstCol = rows.slice(1).map(r => cleanSym(r[0]));
  const header = rows[0].slice(1).map(cleanSym);
  const colHits = firstCol.filter(g => universe.has(g)).length;
  const rowHits = header.filter(g => universe.has(g)).length;
  const genesAsRows = colHits >= rowHits;

  // Ensembl IDs instead of symbols?
  const probe = genesAsRows ? firstCol : header;
  const ensembl = probe.filter(g => /^ENS[A-Z]*G\d{6,}/.test(g)).length;

  const isNum = v => !NA.test(v) && Number.isFinite(Number(v));
  const genes = new Map();       // symbol -> { sum: Float64Array, n: Uint16Array }
  let sampleIds, dupes = 0, totalGenes = 0;

  const add = (sym, vals) => {
    totalGenes++;
    if (!universe.has(sym)) return;
    let e = genes.get(sym);
    if (!e) { e = { sum: new Float64Array(vals.length), n: new Uint16Array(vals.length) }; genes.set(sym, e); }
    else dupes++;
    vals.forEach((v, i) => { if (Number.isFinite(v)) { e.sum[i] += v; e.n[i]++; } });
  };
  const num = v => NA.test(v) ? NaN : Number(v);

  if (genesAsRows) {
    const hasHeader = !rows[0].slice(1).every(isNum);
    const body = hasHeader ? rows.slice(1) : rows;
    const ns = Math.max(...body.slice(0, 50).map(r => r.length)) - 1;
    sampleIds = hasHeader ? rows[0].slice(1, ns + 1) : Array.from({ length: ns }, (_, i) => `sample_${i + 1}`);
    body.forEach(r => add(cleanSym(r[0]), Array.from({ length: ns }, (_, i) => num(r[i + 1] ?? ""))));
  } else {
    const syms = rows[0].slice(1).map(cleanSym);
    const body = rows.slice(1);
    sampleIds = body.map((r, i) => r[0] || `sample_${i + 1}`);
    const cols = syms.map(() => new Array(body.length));
    body.forEach((r, s) => syms.forEach((_, g) => { cols[g][s] = num(r[g + 1] ?? ""); }));
    syms.forEach((sym, g) => add(sym, cols[g]));
  }
  sampleIds = sampleIds.map((s, i) => String(s || `sample_${i + 1}`));
  const mat = new Map();
  for (const [sym, e] of genes) mat.set(sym, Array.from(e.sum, (v, i) => e.n[i] ? v / e.n[i] : NaN));
  return { sampleIds, mat, genesAsRows, dupes, totalGenes, ensembl, probeN: probe.length };
}

function scaleProfile(vals) {
  const f = vals.filter(Number.isFinite);
  if (!f.length) return { n: 0 };
  const sorted = [...f].sort((a, b) => a - b);
  const q = p => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  return { n: f.length, neg: f.filter(v => v < 0).length / f.length, p99: q(0.99), max: sorted[sorted.length - 1], med: q(0.5) };
}

const TRANSFORM = {
  log2: v => v,
  ln: v => v / Math.LN2,
  log10: v => v * (Math.LN10 / Math.LN2),
  linear: v => Math.log2(v + 1),
};

function pctFromQ(q, v) {           // q: 201 quantiles at 0.5% steps; mid-rank on ties
  if (v <= q[0]) { let j = 0; while (j < q.length - 1 && q[j + 1] <= v) j++; return (j / 2) * 0.5; }
  if (v >= q[q.length - 1]) return 100;
  let lo = 0, hi = q.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (q[mid] <= v) lo = mid; else hi = mid; }
  const span = q[hi] - q[lo];
  return (lo + (span > 0 ? (v - q[lo]) / span : 0.5)) * 0.5;
}

function expectedError(cover) {     // interpolate the calibration curve
  const c = PROJ.error_curve;
  if (cover >= c[0][0]) return c[0][1];
  for (let i = 0; i < c.length - 1; i++)
    if (cover <= c[i][0] && cover >= c[i + 1][0]) {
      const t = (cover - c[i + 1][0]) / (c[i][0] - c[i + 1][0]);
      return c[i + 1][1] + t * (c[i][1] - c[i + 1][1]);
    }
  return c[c.length - 1][1];
}

/* ---- run ---- */
let projScaleChosen = false;   // true once the person picks an input scale; until then it is inferred per dataset
async function runProjection(text, opts = {}) {
  const out = $("#proj-out");
  out.replaceChildren(el("p", { class: "empty", text: "Projecting…" }));
  await new Promise(r => setTimeout(r, 20));
  await Promise.all([loadProj(), loadMap().catch(() => null)]);   // the map is a bonus; never block a projection on it
  const B = PROJ.cohorts[projCohort], T = PROJ.thresholds;
  const k = B.H.length;
  const universe = new Set(Object.values(PROJ.cohorts).flatMap(c => c.genes.map(g => g.toUpperCase())));
  const checks = [];

  let P;
  try { P = parseMatrix(text, universe); }
  catch (e) { renderProjFail(e.message); return; }

  const basisIdx = new Map(B.genes.map((g, i) => [g, i]));
  const matched = B.genes.filter(g => P.mat.has(g.toUpperCase()));
  const nS = P.sampleIds.length;

  checks.push({ s: "pass", t: "Matrix read",
    d: `${nS.toLocaleString("en-US")} sample${nS === 1 ? "" : "s"}, genes as ${P.genesAsRows ? "rows" : "columns"}`
      + `${P.dupes ? `, ${P.dupes} duplicated gene rows averaged` : ""}.` });

  if (!matched.length) {
    const hint = P.ensembl > P.probeN * 0.3
      ? "These look like Ensembl IDs — the basis is indexed by HGNC gene symbols, so convert IDs to symbols first."
      : `None of the identifiers match the ${B.genes.length.toLocaleString("en-US")} genes in the ${projCohort} basis. Check that the first column (or the header row) holds HGNC gene symbols.`;
    checks.push({ s: "fail", t: "No genes matched", d: hint });
    renderProjChecks(checks); return;
  }

  // scale profile on the matched genes, raw values
  const rawVals = matched.flatMap(g => P.mat.get(g.toUpperCase()));
  const prof = scaleProfile(rawVals);
  let scale = $("#proj-scale").value;
  if (!projScaleChosen) { scale = prof.p99 > 30 ? "linear" : "log2"; $("#proj-scale").value = scale; }

  if (prof.neg > 0.01) {
    checks.push({ s: "fail", t: "Negative values",
      d: `${(prof.neg * 100).toFixed(1)}% of values are negative — this looks like z-scored or log-ratio data. Projection needs non-negative expression on an absolute scale; it can't undo centring.` });
    renderProjChecks(checks); return;
  }
  if (prof.p99 > 30 && !projScaleChosen) {
    checks.push({ s: "warn", t: "Treated as linear values",
      d: `The 99th percentile is ${prof.p99.toFixed(0)}, far above anything on a log scale, so log2(x + 1) was applied. Change the input scale if that's wrong.` });
  } else if (prof.p99 > 30 && scale !== "linear") {
    checks.push({ s: "warn", t: "Values look linear",
      d: `The 99th percentile is ${prof.p99.toFixed(0)}, far above anything on a log scale, but the input scale is set to ${{ log2: "log2", ln: "natural log", log10: "log10" }[scale]}. Loadings will be wrong unless that is deliberate.`, fix: "linear" });
  }

  const tf = TRANSFORM[scale];
  const cols = matched.map(g => ({ g, h: B.H.map(row => row[basisIdx.get(g)]), v: P.mat.get(g.toUpperCase()).map(x => {
    const y = Number.isFinite(x) ? tf(Math.max(0, x)) : NaN; return Number.isFinite(y) ? y : NaN; }) }));
  const panelVals = new Map();
  if (B.panel) B.panel.genes.forEach(g => {
    const raw = P.mat.get(g.toUpperCase());
    if (raw) panelVals.set(g, raw.map(x => { const y = Number.isFinite(x) ? tf(Math.max(0, x)) : NaN; return Number.isFinite(y) ? y : NaN; }));
  });
  const clipped = prof.neg > 0 ? ` ${(prof.neg * 100).toFixed(2)}% of values were slightly negative and set to 0.` : "";

  // coverage check
  const cover = matched.length / B.genes.length;
  const errPct = Math.round(expectedError(cover) * 100);
  if (matched.length < T.min_genes) {
    checks.push({ s: "fail", t: "Too few genes",
      d: `${matched.length} of ${B.genes.length.toLocaleString("en-US")} basis genes matched. Below ${T.min_genes}, the loading error in calibration runs exceeds 25%, so no projection is shown.` });
    renderProjChecks(checks); return;
  }
  checks.push({ s: matched.length < T.warn_genes ? "warn" : "pass", t: "Gene coverage",
    d: `${matched.length.toLocaleString("en-US")} of ${B.genes.length.toLocaleString("en-US")} basis genes matched (${Math.round(cover * 100)}%). `
      + `Expected loading error about ±${errPct}% (95th percentile, in calibration with 20% noise and randomly missing genes).`
      + (() => { const st = expectedStability(projCohort, matched.length);
                 return st == null || matched.length >= B.genes.length ? ""
                   : ` In cross-validation, held-out TCGA patients with this many genes kept the dominant program they had with all genes ${st >= 0.995 ? "more than 99%" : Math.round(st * 100) + "%"} of the time.`; })()
      + `${clipped}` });

  // project every sample
  const rows = [];
  for (let s = 0; s < nS; s++) {
    const Hc = [], x = [];
    for (const c of cols) { const v = c.v[s]; if (Number.isFinite(v)) { Hc.push(c.h); x.push(v); } }
    const id = P.sampleIds[s];
    if (x.length < T.min_genes) { rows.push({ id, skipped: true, used: x.length, why: "too_few_genes" }); continue; }
    const r = nnls(Hc, x);
    const tot = r.w.reduce((a, b) => a + b, 0);
    if (!(tot > 0)) { rows.push({ id, skipped: true, used: x.length, why: "no_signal" }); continue; }
    const order = r.w.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
    const ratio = order[1][0] > 0 ? order[0][0] / order[1][0] : Infinity;
    // share of total loading: the frame the paper's subtypes are defined in, so the
    // largest share always matches the dominant-program call
    const share = r.w.map(v => tot > 0 ? v / tot : 0);
    // panel classifier: standardise with the training scaler, then multinomial softmax
    let panel = null;
    if (B.panel) {
      const Pm = B.panel, z = new Array(Pm.genes.length).fill(0);
      let present = 0;
      Pm.genes.forEach((g, i) => {
        const v = panelVals.get(g)?.[s];
        if (Number.isFinite(v)) { z[i] = (v - Pm.mean[i]) / Pm.scale[i]; present++; }
      });
      if (present >= Math.ceil(Pm.genes.length * panelMin())) {
        const logit = Pm.coef.map((row, c) => row.reduce((acc, b, i) => acc + b * z[i], Pm.intercept[c]));
        const mx = Math.max(...logit), ex = logit.map(v => Math.exp(v - mx)), den = ex.reduce((a, b) => a + b, 0);
        const prob = ex.map(v => v / den);
        const call = prob.indexOf(Math.max(...prob));
        panel = { prob, call, present };
      } else panel = { present, tooFew: true };
    }
    const r2v = r.xx > 0 ? 1 - r.rss / r.xx : 0;
    rows.push({
      panel, fitPct: B.fit_q ? pctFromQ(B.fit_q, r2v) : null,
      poorFit: B.fit_q ? r2v < B.fit_q[2] : false,
      id, used: x.length, w: r.w, tot,
      dom: order[0][1], second: order[1][1], ratio,
      mixed: tot > 0 && ratio < T.mixed_ratio,
      pct: r.w.map((v, i) => pctFromQ(B.wq[i], v)),
      totPct: pctFromQ(B.sq, tot),
      outOfRange: tot < B.sq[1] || tot > B.sq[199],
      r2: r.xx > 0 ? 1 - r.rss / r.xx : 0,
      share,
    });
  }
  const done = rows.filter(r => !r.skipped);
  const fewN = rows.filter(r => r.why === "too_few_genes").length, zeroN = rows.filter(r => r.why === "no_signal").length;
  if (fewN || zeroN) checks.push({ s: done.length ? "warn" : "fail", t: done.length ? "Some samples skipped" : "No sample could be projected",
    d: [fewN ? `${fewN} sample${fewN === 1 ? "" : "s"} had fewer than ${T.min_genes} usable values after missing or unreadable entries were removed.` : "",
        zeroN ? `${zeroN} sample${zeroN === 1 ? " has" : "s have"} zero loading on every program (all-zero or near-empty expression), so there is nothing to assign.` : ""
       ].filter(Boolean).join(" ") });

  // batch scale check
  if (done.length) {
    const tots = done.map(r => r.tot).sort((a, b) => a - b);
    const med = tots[Math.floor(tots.length / 2)];
    const ratio = med / B.sum_median;
    if (ratio < T.batch_scale_lo || ratio > T.batch_scale_hi) {
      let cause = "", fix = null;
      if (scale === "log2" && ratio > 0.62 && ratio < 0.77) { cause = " That's the ratio expected if the data are natural-log rather than log2."; fix = "ln"; }
      else if (scale === "log2" && ratio > 0.24 && ratio < 0.36) { cause = " That's the ratio expected if the data are log10 rather than log2."; fix = "log10"; }
      else cause = ratio < 1 ? " Values run lower than TCGA's — a different normalisation (TPM rather than RSEM counts, say) or log base would do this."
                             : " Values run higher than TCGA's — check the normalisation and the log base.";
      checks.push({ s: "warn", t: "Batch scale differs from TCGA",
        d: `The median total loading is ${ratio.toFixed(2)}× the TCGA median.${cause} Percentiles below assume the TCGA scale, so treat them with caution.`, fix });
    } else {
      checks.push({ s: "pass", t: "Batch scale",
        d: `Median total loading is ${ratio.toFixed(2)}× the TCGA median — consistent with the scale the basis was learned on.` });
    }
  }

  if (B.fit_q && done.length) {
    const r2s = done.map(r => r.r2).sort((a, b) => a - b);
    const medR2 = r2s[Math.floor(r2s.length / 2)];
    const poor = done.filter(r => r.poorFit).length;
    if (medR2 < B.fit_q[2]) {
      checks.push({ s: "warn", t: `Samples fit the ${projCohort} programs poorly`,
        d: `The median sample fits worse than 99% of TCGA ${projCohort} tumors (R² ${medR2.toFixed(3)} against a TCGA 1st percentile of ${B.fit_q[2].toFixed(3)}). `
          + `The usual causes are samples from a different tissue, a different platform, or heavy noise — check the basis matches the samples before reading the loadings.` });
    } else {
      // ~1% of genuine samples fall below TCGA's 1st percentile by construction, so a few
      // flags are expected; only escalate when there are clearly more than chance gives
      const excess = poor >= 3 && poor > 0.05 * done.length;
      const expected = 0.01 * done.length;
      checks.push({ s: excess ? "warn" : "pass", t: "Fit to the basis",
        d: `Median fit R² ${medR2.toFixed(3)}, within the range of TCGA ${projCohort} tumors.`
          + (poor ? ` ${poor} sample${poor === 1 ? "" : "s"} fit worse than 99% of TCGA and ${poor === 1 ? "is" : "are"} flagged in the table`
            + (excess ? ` — more than the ${expected < 1 ? "fewer than one" : "about " + Math.round(expected)} chance alone would give, so check those samples.`
                      : ` — about what chance gives for a batch this size.`) : "") });
    }
  }
  if (B.panel && done.length) {
    const ok = done.filter(r => r.panel && !r.panel.tooFew);
    const pres = ok.length ? Math.min(...ok.map(r => r.panel.present)) : 0;
    if (!ok.length) checks.push({ s: "warn", t: "Panel classifier not applied",
      d: `Fewer than ${Math.round(panelMin() * 100)}% of the ${B.panel.genes.length} panel genes are present, so no panel call is made${PROJ.thresholds.panel_tolerance != null ? ` — below that, held-out accuracy drops by more than ${Math.round(PROJ.thresholds.panel_tolerance * 100)} points` : ""}.` });
    else {
      const agree = ok.filter(r => r.panel.call === r.dom).length;
      checks.push({ s: "pass", t: "Panel classifier applied",
        d: `${ok.length} sample${ok.length === 1 ? "" : "s"} classified with the ${B.panel.genes.length}-gene panel`
          + (pres < B.panel.genes.length ? ` (missing panel genes were set to the TCGA mean; at least ${pres} present per sample`
              + (() => { const a = expectedPanelAcc(projCohort, pres / B.panel.genes.length), f = PROJ.accuracy?.cohorts[projCohort]?.panel.heldout_accuracy;
                         return a == null ? "" : `; held-out accuracy at this coverage ≈ ${Math.round(a * 100)}%, vs ${Math.round(f * 100)}% with the full panel`; })() + ")" : "")
          + `. The panel call matches the projection's dominant program in ${agree} of ${ok.length}.` });
    }
  }

  projLast = { cohort: projCohort, rows, k, scale, matched: matched.length, hasPanel: !!B.panel, hasFit: !!B.fit_q };
  renderProjResults(checks, projLast);
}

/* ---- rendering ---- */
// below this share of panel genes, no panel call; calibrated in tools/evaluate_projector.py and baked
// into projector.json (falls back to 0.9 if the evaluation hasn't been run)
const panelMin = () => PROJ?.thresholds?.panel_min ?? 0.9;
const STATUS = { pass: ["✓", "Pass"], warn: ["!", "Check"], fail: ["✕", "Stopped"] };

function renderProjFail(msg) {
  renderProjChecks([{ s: "fail", t: "Couldn't read the matrix", d: msg }]);
}

function checksBlock(checks) {
  return el("div", { class: "panel-block" }, [
    el("p", { class: "sub", text: "Checks" }),
    el("ul", { class: "checks" }, checks.map(c => {
      const li = el("li", { class: "chk " + c.s }, [
        el("span", { class: "chk-ico", "aria-hidden": "true", text: STATUS[c.s][0] }),
        el("div", {}, [
          el("p", { class: "chk-t" }, [el("span", { class: "sr-only", text: STATUS[c.s][1] + ": " }), c.t]),
          el("p", { class: "chk-d", text: c.d }),
          c.fix ? el("button", { class: "toggle-table", type: "button",
            text: `Rerun as ${{ ln: "natural log", log10: "log10", linear: "linear values" }[c.fix]}`,
            onclick() { $("#proj-scale").value = c.fix; projScaleChosen = true; runProjection(projText()); } }) : null
        ])
      ]);
      return li;
    }))
  ]);
}
function renderProjChecks(checks) { $("#proj-out").replaceChildren(checksBlock(checks)); projLast = null; }

function progLabel(cohort, i) {
  const p = DATA.programs.find(x => x.cohort === cohort && x.index === i + 1);
  return { code: p.code, short: p.code.replace("CTIF-", ""), label: p.label };
}

function renderProjResults(checks, R) {
  const out = $("#proj-out");
  const B = PROJ.cohorts[R.cohort];
  const labs = Array.from({ length: R.k }, (_, i) => progLabel(R.cohort, i));
  const done = R.rows.filter(r => !r.skipped);

  /* summary of dominant calls */
  const counts = labs.map(() => 0); let mixed = 0;
  done.forEach(r => { if (r.mixed) mixed++; else counts[r.dom]++; });
  const maxC = Math.max(1, ...counts, mixed);
  const summary = el("div", { class: "bars" }, [
    ...labs.map((l, i) => el("div", { class: "bar-row", style: `--c:${PCOL[i]}` }, [
      el("span", { class: "bar-name" }, [el("span", { class: "rescode", text: l.short }), l.label]),
      el("span", { class: "bar-val", text: String(counts[i]) }),
      el("span", { class: "bar-track" }, [el("span", { class: "bar-fill", style: `width:${(counts[i] / maxC) * 100}%` })])
    ])),
    el("div", { class: "bar-row", style: "--c:var(--axis)" }, [
      el("span", { class: "bar-name", text: `Mixed — top two within ${PROJ.thresholds.mixed_ratio}×` }),
      el("span", { class: "bar-val", text: String(mixed) }),
      el("span", { class: "bar-track" }, [el("span", { class: "bar-fill", style: `width:${(mixed / maxC) * 100}%` })])
    ])
  ]);

  /* composition, one stacked bar per sample */
  const SHOW = 60;
  const comp = el("div", { class: "comp" }, done.slice(0, SHOW).map(r => {
    const bar = el("div", { class: "comp-bar" }, r.share.map((v, i) =>
      el("span", { style: `width:${v * 100}%;background:${PCOL[i]}` })));
    const row = el("div", { class: "comp-row", tabIndex: 0 }, [
      el("span", { class: "comp-id", text: r.id }),
      bar,
      el("span", { class: "comp-call" + (r.mixed ? " mixed" : ""),
        text: r.mixed ? `${labs[r.dom].short}/${labs[r.second].short}` : labs[r.dom].short })
    ]);
    bindTip(row, `<b>${esc(r.id)}</b>` + labs.map((l, i) =>
      `<br><span class="k">${l.short} ${esc(l.label)}</span> ${(r.share[i] * 100).toFixed(0)}% · loading ${r.w[i].toFixed(2)} · ${r.pct[i].toFixed(0)}th pct`).join("")
      + `<br><span class="k">fit</span> R² ${r.r2.toFixed(3)} · ${r.used} genes`
      + (r.mixed ? `<br><span class="k">mixed: top two within ${PROJ.thresholds.mixed_ratio}×</span>` : ""));
    return row;
  }));

  /* table */
  const LIM = 200;
  const tbl = el("table", { class: "dt projtbl" }, [
    el("thead", {}, [el("tr", {}, [
      el("th", { text: "Sample" }), el("th", { text: "Call" }),
      ...labs.map(l => el("th", { class: "num", text: l.short })),
      el("th", { class: "num", text: "Total" }), el("th", { class: "num", text: "Fit R²" }),
      el("th", { class: "num", text: "Genes" }),
      ...(R.hasPanel ? [el("th", { text: "Panel call" })] : []),
      ...(projDemoTruth ? [el("th", { text: "Demo truth" })] : [])
    ])]),
    el("tbody", {}, R.rows.slice(0, LIM).map((r, ri) => {
      if (r.skipped) return el("tr", { class: "skip" }, [
        el("td", { text: r.id }), el("td", { colSpan: R.k + 4,
          text: r.why === "no_signal" ? "not projected — zero loading on every program" : `not projected — only ${r.used} usable genes` })]);
      const call = r.mixed ? `mixed ${labs[r.dom].short}/${labs[r.second].short}` : labs[r.dom].short;
      const truth = projDemoTruth?.[ri];
      return el("tr", {}, [
        el("td", { text: r.id }),
        el("td", { class: r.mixed ? "callmix" : "", text: call }),
        ...r.w.map((v, i) => el("td", { class: "num" + (i === r.dom ? " domcell" : ""),
          text: `${v.toFixed(2)} · ${r.pct[i].toFixed(0)}%` })),
        el("td", { class: "num" + (r.outOfRange ? " oor" : ""), text: r.tot.toFixed(2) + (r.outOfRange ? " ⚠" : "") }),
        el("td", { class: "num" + (r.poorFit ? " oor" : ""), text: r.r2.toFixed(3) + (r.poorFit ? " ⚠" : "") }),
        el("td", { class: "num", text: String(r.used) }),
        ...(R.hasPanel ? [el("td", { class: r.poorFit ? "oor" : "", text: !r.panel || r.panel.tooFew ? "too few genes"
          : `${labs[r.panel.call].short} · ${(r.panel.prob[r.panel.call] * 100).toFixed(0)}%${r.poorFit ? " ⚠" : ""}` })] : []),
        ...(projDemoTruth ? [el("td", { text: truth == null ? "—"
          : `${labs[truth].short} ${truth === r.dom ? "✓" : r.mixed && truth === r.second ? "≈" : "✕"}` })] : [])
      ]);
    }))
  ]);

  const exportBar = el("div", { class: "setq-controls exportbar" }, [
    el("button", { class: "run-btn", type: "button", text: "Download CSV", onclick: () => exportProj("csv") }),
    el("button", { class: "toggle-table", type: "button", text: "Copy as table", onclick: () => exportProj("copy") }),
    el("span", { class: "hint", id: "proj-export-msg" })
  ]);

  out.replaceChildren(
    checksBlock(checks),
    el("div", { class: "panel-block" }, [
      el("p", { class: "sub", text: `Dominant program — ${done.length.toLocaleString("en-US")} sample${done.length === 1 ? "" : "s"} projected onto ${R.cohort}` }),
      summary,
      el("div", { class: "legend", style: "margin-top:18px" }, labs.map((l, i) =>
        el("span", {}, [el("b", { style: `background:${PCOL[i]}` }), `${l.short} ${l.label}`]))),
      el("p", { class: "sub", style: "margin-top:4px",
        text: `Composition — each program's share of the sample's total loading${done.length > SHOW ? `, first ${SHOW} of ${done.length}` : ""}` }),
      comp
    ]),
    MAPD && done.length ? el("div", { class: "panel-block" }, [
      el("p", { class: "sub", text: `Where your samples sit among TCGA ${R.cohort} patients` }),
      patientMap(R.cohort, done)
    ]) : null,
    el("div", { class: "panel-block" }, [
      el("p", { class: "sub", text: "Results" }),
      exportBar,
      el("div", { class: "tablewrap" }, [tbl]),
      R.rows.length > LIM ? el("p", { class: "empty", text: `Showing ${LIM} of ${R.rows.length.toLocaleString("en-US")} samples — the export has all of them.` }) : null,
      el("p", { class: "empty", style: "margin-top:12px", text:
        "Each loading cell reads loading · percentile within TCGA " + R.cohort + ". Total ⚠ marks a sample whose summed loading falls outside "
        + "TCGA's 0.5–99.5% range, which usually means a scale problem rather than biology. Fit R² is the share of the "
        + "sample's squared expression the programs reconstruct. A mixed call means the top two programs are within "
        + PROJ.thresholds.mixed_ratio + "× of each other — in calibration, calls outside that margin held up at least 98.5% of the time."
        + (R.hasFit ? " Fit ⚠ marks a sample that fits the basis worse than 99% of TCGA " + R.cohort + " tumors." : "")
        + (R.hasPanel ? " The panel call is the sparse logistic classifier's predicted consensus subtype, with its probability." : "") })
    ])
  );
  $("#live").textContent = `${done.length} samples projected`;
}

/* ---- export: platform downloads inside the artifact, a plain download elsewhere ---- */
function projTable(sep) {
  const R = projLast, labs = Array.from({ length: R.k }, (_, i) => progLabel(R.cohort, i));
  const q = v => {
    const s = String(v);
    return sep === "," && /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s.replace(/[\t\n]/g, " ");
  };
  const head = ["sample_id", "basis", "dominant_program", "dominant_label", "mixed", "top_second_ratio",
    ...labs.flatMap(l => [`loading_${l.short}`, `percentile_${l.short}`, `share_${l.short}`]),
    "total_loading", "total_loading_percentile", "total_out_of_range", "fit_r2",
    ...(R.hasFit ? ["fit_r2_percentile", "poor_fit"] : []),
    ...(R.hasPanel ? ["panel_call", ...labs.map(l => `panel_p_${l.short}`), "panel_genes_present"] : []),
    "genes_used", "status"];
  const lines = [head.join(sep)];
  R.rows.forEach(r => {
    if (r.skipped) { lines.push([q(r.id), R.cohort, ...new Array(head.length - 4).fill(""), r.used, r.why === "no_signal" ? "not_projected_no_signal" : "not_projected_too_few_genes"].join(sep)); return; }
    lines.push([q(r.id), R.cohort, labs[r.dom].code, q(labs[r.dom].label), r.mixed,
      Number.isFinite(r.ratio) ? r.ratio.toFixed(4) : "inf",
      ...r.w.flatMap((v, i) => [v.toFixed(6), r.pct[i].toFixed(2), r.share[i].toFixed(4)]),
      r.tot.toFixed(6), r.totPct.toFixed(2), r.outOfRange, r.r2.toFixed(5),
      ...(R.hasFit ? [r.fitPct.toFixed(2), r.poorFit] : []),
      ...(R.hasPanel ? (r.panel && !r.panel.tooFew
        ? [labs[r.panel.call].code, ...r.panel.prob.map(v => v.toFixed(6)), r.panel.present]
        : ["", ...labs.map(() => ""), r.panel ? r.panel.present : 0]) : []),
      r.used, "ok"].join(sep));
  });
  return lines.join("\n") + "\n";
}

async function exportProj(kind) {
  if (!projLast) return;
  const msg = $("#proj-export-msg");
  if (kind === "copy") return copyText(projTable("\t"), msg);
  const stamp = new Date().toISOString().slice(0, 10);
  return saveFile(`ctif_projection_${projLast.cohort}_${stamp}.csv`, projTable(","), msg);
}

/* ---- demo: real TCGA loading profiles x H, with 15% noise, seeded ---- */
function demoMatrix() {
  const B = PROJ.cohorts[projCohort], rnd = mulberry32(20261205);
  const n = B.demo_w.length;
  const head = ["gene", ...Array.from({ length: n }, (_, i) => `demo_${String(i + 1).padStart(2, "0")}`)];
  const lines = [head.join("\t")];
  B.genes.forEach((g, gi) => {
    const vals = B.demo_w.map(w => {
      let x = 0; for (let i = 0; i < w.length; i++) x += w[i] * B.H[i][gi];
      return Math.max(0, x * (1 + 0.15 * gauss(rnd))).toFixed(3);
    });
    lines.push([g, ...vals].join("\t"));
  });
  projDemoTruth = B.demo_w.map(w => w.indexOf(Math.max(...w)));
  return lines.join("\n");
}

/* ---- held-out accuracy (tools/evaluate_projector.py) ---- */
const pct1 = v => `${(v * 100).toFixed(1)}%`;
const pct0 = v => `${Math.round(v * 100)}%`;

// linear interpolation over [{x, y}] sorted by x, clamped at the ends
function interp(pts, x) {
  if (x <= pts[0].x) return pts[0].y;
  for (let i = 1; i < pts.length; i++)
    if (x <= pts[i].x) { const a = pts[i - 1], b = pts[i]; return a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x); }
  return pts[pts.length - 1].y;
}
function expectedStability(cohort, nGenes) {
  const r = PROJ.accuracy?.cohorts[cohort]; if (!r) return null;
  return interp([...r.coverage].sort((a, b) => a.genes - b.genes).map(c => ({ x: c.genes, y: c.stability })), nGenes);
}
function expectedPanelAcc(cohort, frac) {
  const r = PROJ.accuracy?.cohorts[cohort]; if (!r) return null;
  return interp([...r.panel.coverage].sort((a, b) => a.fraction - b.fraction).map(c => ({ x: c.fraction, y: c.accuracy })), frac);
}

function coverageChart(A, cs) {
  const W = 660, H = 290, m = { t: 18, r: 70, b: 44, l: 52 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const gmax = Math.max(...cs.flatMap(c => A.cohorts[c].coverage.map(x => x.genes)));
  const X = g => m.l + (g / gmax) * iw;
  const y0 = 0.8, Y = v => m.t + (1 - (v - y0) / (1 - y0)) * ih;
  const g = [];
  for (let t = y0; t <= 1.0001; t += 0.05) {
    g.push(sv("line", { x1: m.l, x2: m.l + iw, y1: Y(t), y2: Y(t), class: "gridline" }));
    g.push(sv("text", { x: m.l - 9, y: Y(t) + 4, class: "axlab", "text-anchor": "end" }, pct0(t)));
  }
  const xs = A.cohorts[cs[0]].coverage.map(x => x.genes).sort((a, b) => a - b);
  xs.forEach(v => g.push(sv("text", { x: X(v), y: m.t + ih + 20, class: "axlab", "text-anchor": "middle" }, nf(v))));
  g.push(sv("text", { x: m.l + iw / 2, y: H - 4, class: "axttl", "text-anchor": "middle" }, "basis genes present (of 1,500)"));
  // the Projector's own gene thresholds
  [[PROJ.thresholds.min_genes, "minimum"], [PROJ.thresholds.warn_genes, "warning below"]].forEach(([v, lab]) => {
    g.push(sv("line", { x1: X(v), x2: X(v), y1: m.t, y2: m.t + ih, class: "krule auto" }));
    g.push(sv("text", { x: X(v) + 4, y: m.t + 10, class: "kmark" }, lab));
  });
  const ends = [];
  cs.forEach(c => {
    const pts = [...A.cohorts[c].coverage].sort((a, b) => a.genes - b.genes).map(x => [X(x.genes), Y(x.stability)]);
    g.push(sv("polyline", { points: pts.map(p => p.join(",")).join(" "), fill: "none", stroke: CVAR[c],
      "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    pts.forEach(([px, py]) => g.push(sv("circle", { cx: px, cy: py, r: 4.5, fill: CVAR[c], stroke: "var(--surface-1)", "stroke-width": 2 })));
    ends.push({ c, y: pts[0][1], x: pts[0][0] });
  });
  // direct labels in the empty band left of the first point (where the lines are furthest apart),
  // nudged apart so they never overlap, centred on the cluster; text in ink, color on the dot
  ends.sort((a, b) => a.y - b.y);
  const gap = 17, mid = ends.reduce((s, e) => s + e.y, 0) / ends.length;
  ends.forEach((e, i) => { e.ly = mid + (i - (ends.length - 1) / 2) * gap; });
  ends.forEach(e => {
    g.push(sv("text", { x: e.x - 22, y: e.ly + 4, class: "sline dlab", "text-anchor": "end", fill: "var(--text-primary)" }, e.c));
    g.push(sv("circle", { cx: e.x - 14, cy: e.ly, r: 3.5, fill: CVAR[e.c] }));
  });
  // hover bands
  xs.forEach((v, i) => {
    const lo = i ? (X(xs[i - 1]) + X(v)) / 2 : m.l, hi = i < xs.length - 1 ? (X(v) + X(xs[i + 1])) / 2 : m.l + iw;
    const band = sv("rect", { x: lo, y: m.t, width: hi - lo, height: ih, fill: "transparent", class: "hband" });
    bindTip(band, `<b>${nf(v)} genes</b>` + cs.map(c => {
      const r = A.cohorts[c].coverage.find(x => x.genes === v);
      return r ? `<br><span class="k">${c}</span> ${pct1(r.stability)} unchanged · ${pct1(r.agreement)} = subtype` : "";
    }).join(""));
    g.push(band);
  });
  return el("figure", { class: "chartwrap" }, [
    el("div", { class: "legend" }, cs.map(c => el("span", {}, [el("b", { style: `background:${CVAR[c]}` }), c]))),
    sv("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img",
      "aria-label": "Share of held-out TCGA patients whose dominant program is unchanged when only some basis genes are present, by cohort" }, g)
  ]);
}

function accuracyBlock() {
  const A = PROJ?.accuracy; if (!A) return null;
  const cs = COHORTS.filter(c => A.cohorts[c]);
  const R = c => A.cohorts[c];
  const lo = (f) => Math.min(...cs.map(c => f(R(c)))), hi = (f) => Math.max(...cs.map(c => f(R(c))));
  const T = PROJ.thresholds;
  const stabAt = (r, n) => interp([...r.coverage].sort((a, b) => a.genes - b.genes).map(x => ({ x: x.genes, y: x.stability })), n);
  const covWarn = r => stabAt(r, T.warn_genes), covMin = r => stabAt(r, T.min_genes);
  const gapPts = hi(r => Math.abs(r.heldout_agreement - r.insample_agreement)) * 100;
  const floor2 = v => (Math.floor(v * 100) / 100).toFixed(2);
  const summary = [
    { h: "Cohort", get: c => c },
    { h: "Patients", num: true, get: c => nf(R(c).n) },
    { h: "Held-out: dominant program = consensus subtype", num: true, get: c => pct1(R(c).heldout_agreement) },
    { h: "Same, in-sample", num: true, get: c => pct1(R(c).insample_agreement) },
    { h: "Programs re-learned (lowest cosine)", num: true, get: c => R(c).program_cosine_min.toFixed(3) },
    { h: "Held-out panel accuracy", num: true, get: c => pct1(R(c).panel.heldout_accuracy) }
  ];
  const tbl = el("div", { class: "tablewrap" }, [el("table", { class: "dt" }, [
    el("thead", {}, [el("tr", {}, summary.map(c => el("th", { text: c.h })))]),
    el("tbody", {}, cs.map(c => el("tr", {}, summary.map(s => el("td", { class: s.num ? "num" : "", text: s.get(c) })))))
  ])]);
  const covRows = cs.flatMap(c => R(c).coverage.map(x => ({ c, ...x })));
  const panRows = cs.flatMap(c => R(c).panel.coverage.map(x => ({ c, ...x })));
  return el("div", { class: "panel-block", id: "proj-acc" }, [
    el("p", { class: "sub", text: "How accurate is the projection?" }),
    el("p", { class: "lead", text:
      `In ${A.meta.folds}-fold cross-validation, the programs were re-learned without a fifth of the patients — `
      + `${A.meta.runs_per_fold} NMF runs per fold, exactly as in the original analysis — and the held-out patients `
      + `were then projected the way this tool projects your samples. Their dominant program matched their consensus `
      + `subtype in ${pct0(lo(r => r.heldout_agreement))}–${pct0(hi(r => r.heldout_agreement))} of patients, `
      + `within ${gapPts < 1 ? "a point" : Math.ceil(gapPts) + " points"} of the rate for patients the programs were learned from, `
      + `and every program re-emerged in every fold (cosine similarity ≥ ${floor2(lo(r => r.program_cosine_min))}).` }),
    tbl,
    el("p", { class: "sub", style: "margin-top:18px", text: "Missing genes" }),
    el("p", { class: "lead", text:
      `With ${nf(T.warn_genes)} basis genes present (the level below which the tool warns), ${pct0(lo(covWarn))}–${pct0(hi(covWarn))} of held-out patients keep `
      + `the same dominant program as with all genes; at the ${nf(T.min_genes)}-gene minimum, ${pct0(lo(covMin))}–`
      + `${pct0(hi(covMin))}. Genes were removed at random; a platform that systematically lacks `
      + `particular genes can do worse.` }),
    coverageChart(A, cs),
    tableTwin([
      { h: "Cohort", get: r => r.c }, { h: "Genes present", num: true, get: r => r.genes },
      { h: "Call unchanged (mean)", num: true, get: r => pct1(r.stability) },
      { h: "Call unchanged (lowest single run)", num: true, get: r => pct1(r.stability_min) },
      { h: "Call = consensus subtype", num: true, get: r => pct1(r.agreement) }
    ], covRows, "table", "projector_gene_coverage_accuracy"),
    el("p", { class: "sub", style: "margin-top:18px", text: "Panel classifier" }),
    el("p", { class: "lead", text:
      `Refitted on the training folds as in the original analysis, the sparse panel classified held-out patients with `
      + `${pct0(lo(r => r.panel.heldout_accuracy))}–${pct0(hi(r => r.panel.heldout_accuracy))} accuracy. Missing panel genes are `
      + `set to the TCGA mean; with ${pct0(PROJ.thresholds.panel_min)} of the panel present, held-out accuracy stays within `
      + `${Math.round((PROJ.thresholds.panel_tolerance ?? 0.03) * 100)} points of the full panel in every cohort, so below that the tool makes no panel call.` }),
    tableTwin([
      { h: "Cohort", get: r => r.c }, { h: "Panel genes present", num: true, get: r => pct0(r.fraction) },
      { h: "Accuracy (mean)", num: true, get: r => pct1(r.accuracy) },
      { h: "Accuracy (lowest single run)", num: true, get: r => pct1(r.accuracy_min) }
    ], panRows, "table", "projector_panel_coverage_accuracy"),
    el("p", { class: "empty", style: "margin-top:10px", text:
      `Reproduce with tools/evaluate_projector.py (seed ${A.meta.seed}, ${A.meta.repeats} random gene subsets per fold and level; `
      + `run ${A.meta.date}). All patients are TCGA; this measures how well the projection generalizes to new patients `
      + `from the same kind of data, not to other platforms or cohorts.` })
  ]);
}

function renderProjector() {
  const chips = $("#proj-chips");
  COHORTS.forEach(c => {
    const b = el("button", { class: "chip", type: "button", style: `--c:${CVAR[c]}`,
      "aria-pressed": String(c === projCohort),
      onclick() {
        projCohort = c;
        $$("#proj-chips .chip").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
        if (projDemoTruth) { projDemoTruth = null; $("#proj-out").replaceChildren(); }
      } }, [el("span", { class: "dot" }), c]);
    chips.append(b);
  });

  const input = $("#proj-input");
  $("#proj-run").addEventListener("click", () => {
    const t = projText();
    if (!t.trim()) { $("#proj-out").replaceChildren(el("p", { class: "empty", text: "Choose a file, paste a matrix, or load the demo first." })); return; }
    runProjection(t);
  });
  input.addEventListener("input", () => { projDemoTruth = null; projSource = ""; });
  $("#proj-demo").addEventListener("click", async () => {
    await loadProj();
    input.value = demoMatrix();
    $("#proj-scale").value = "log2"; projScaleChosen = false;
    runProjection(input.value);
  });
  $("#proj-genes").addEventListener("click", async () => {
    await loadProj();
    try { await navigator.clipboard.writeText(PROJ.cohorts[projCohort].genes.join("\n"));
          $("#proj-scale-hint").textContent = `Copied the ${PROJ.cohorts[projCohort].genes.length.toLocaleString("en-US")} ${projCohort} basis genes.`; }
    catch { $("#proj-scale-hint").textContent = "Copy was blocked by the browser."; }
  });
  const placeholder0 = input.placeholder;
  $("#proj-scale").addEventListener("change", () => { projScaleChosen = true; });
  $("#proj-clear").addEventListener("click", () => {
    input.value = ""; projDemoTruth = null; projLast = null; projSource = ""; $("#proj-out").replaceChildren();
    $("#proj-file").value = ""; input.placeholder = placeholder0;
    projScaleChosen = false; $("#proj-scale").value = "log2";
  });

  const readFile = async f => {
    if (!f) return;
    if (f.size > 400 * 1024 * 1024) { renderProjFail("That file is over 400 MB — filter it to the genes you need first."); return; }
    projDemoTruth = null;
    const text = await f.text();
    projSource = text;
    input.value = text.length > 2e6 ? "" : text;
    input.placeholder = placeholder0;
    if (text.length > 2e6) input.placeholder = `${f.name} loaded (${(f.size / 1e6).toFixed(1)} MB) — too large to show here.`;
    runProjection(text);
  };
  $("#proj-file").addEventListener("change", e => readFile(e.target.files[0]));
  const drop = $("#proj-drop");
  ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => readFile(e.dataTransfer.files[0]));

  // the 227 KB basis is fetched by activateTab only when someone opens this tab
}

/* ================= patient map ================= */
let MAPD = null;
async function loadMap() {
  if (!MAPD) {
    const r = await fetch("./data/map.json");
    if (!r.ok) throw new Error(`map.json → HTTP ${r.status}`);
    MAPD = await r.json();
  }
  return MAPD;
}

/* Each patient is placed at the share-weighted average of its programs' corners.
   With three programs that is an exact ternary plot; with four it is a projection. */
function patientMap(cohort, overlay = null) {
  const M = MAPD[cohort], k = M.k;
  const W = 600, H = 470;
  const R = k === 3 ? 200 : 182;
  const cy = k === 3 ? 268 : 232, cx = W / 2;
  const start = k === 3 ? -Math.PI / 2 : -3 * Math.PI / 4;
  const ang = Array.from({ length: k }, (_, i) => start + (i * 2 * Math.PI) / k);
  const anc = ang.map(t => [cx + R * Math.cos(t), cy + R * Math.sin(t)]);
  const at = s => { let x = 0, y = 0; for (let i = 0; i < k; i++) { x += s[i] * anc[i][0]; y += s[i] * anc[i][1]; } return [x, y]; };
  const labs = Array.from({ length: k }, (_, i) => progLabel(cohort, i));

  const g = [];
  g.push(sv("polygon", { points: anc.map(p => p.map(v => v.toFixed(1)).join(",")).join(" "), class: "mapframe" }));
  anc.forEach(([x, y]) => g.push(sv("line", { x1: cx, y1: cy, x2: x, y2: y, class: "mapspoke" })));

  const dots = sv("g", { class: "tcga", "aria-hidden": "true" });
  M.pts.forEach(p => {
    const [x, y] = at(p);
    dots.append(sv("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: 2.5, fill: PCOL[p[k]] }));
  });
  g.push(dots);

  anc.forEach(([x, y], i) => {
    const up = y < cy;
    const y1 = up ? y - 26 : y + 22, y2 = up ? y - 11 : y + 37;
    const grp = sv("g", { class: "mapanchor" }, [
      sv("circle", { cx: x, cy: y, r: 5, fill: PCOL[i], class: "mapcorner" }),
      sv("text", { x, y: y1, class: "mapcode" + (up ? " up" : ""), "text-anchor": "middle", fill: PCOL[i] }, labs[i].short),
      sv("text", { x, y: y2, class: "maplab" + (up ? "" : " dn"), "text-anchor": "middle" }, labs[i].label)
    ]);
    g.push(grp);
  });

  if (overlay?.length) {
    const ov = sv("g", { class: "overlay" });
    overlay.slice(0, 500).forEach(r => {
      const [x, y] = at(r.share);
      const m = sv("g", { class: "ovpt", tabindex: "0" }, [
        sv("circle", { cx: x, cy: y, r: 7.5, class: "ovhalo" }),
        sv("circle", { cx: x, cy: y, r: 5.5, class: "ovring" })
      ]);
      bindTip(m, `<b>${esc(r.id)}</b>` + labs.map((l, i) =>
        `<br><span class="k">${l.short} ${esc(l.label)}</span> ${(r.share[i] * 100).toFixed(0)}%`).join("")
        + (r.mixed ? `<br><span class="k">mixed call</span>` : ""));
      ov.append(m);
    });
    g.push(ov);
  }

  const disagree = M.pts.filter(p => {
    let best = 0; for (let i = 1; i < k; i++) if (p[i] > p[best]) best = i;
    return best !== p[k];
  }).length;
  const pct = Math.round((disagree / M.pts.length) * 100);
  const counts = labs.map((_, i) => M.pts.filter(p => p[k] === i).length);

  const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, class: "pmap", role: "img",
    "aria-label": `${M.pts.length} TCGA ${cohort} patients placed by program composition`
      + (overlay?.length ? `, with ${Math.min(overlay.length, 500)} of your samples overlaid` : "") });
  g.forEach(n => svg.append(n));

  return el("figure", { class: "mapfig" }, [
    el("div", { class: "legend" }, [
      ...labs.map((l, i) => el("span", {}, [el("b", { style: `background:${PCOL[i]}` }), `${l.short} ${l.label}`])),
      overlay?.length ? el("span", {}, [el("i", { class: "ovkey", "aria-hidden": "true" }), "Your samples"]) : null
    ]),
    svg,
    el("figcaption", { class: "empty", text:
      `Each dot is one of ${M.pts.length.toLocaleString("en-US")} TCGA ${cohort} patients, placed by its programs' shares of its total loading — `
      + `the nearer a corner, the more of that program. Color is the consensus subtype; a dot sitting in another program's region is one of the `
      + `${pct}% of patients whose consensus subtype differs from their largest program.`
      + (k >= 4 ? ` With ${nword(k)} programs no flat layout is exact: opposite corners pull against each other, so the middle holds both evenly mixed patients and patients split between two opposite programs.` : " With three programs this is an exact ternary plot.")
      + (overlay?.length > 500 ? ` Showing the first 500 of your ${overlay.length} samples.` : "") }),
    overlay ? null : tableTwin([
      { h: "Consensus subtype", get: r => `${r.l.short} ${r.l.label}` },
      { h: "Patients", num: true, get: r => r.n },
      { h: "Largest program matches", num: true, get: r => r.match }
    ], labs.map((l, i) => ({
      l, n: counts[i],
      match: M.pts.filter(p => { if (p[k] !== i) return false; let b = 0; for (let j = 1; j < k; j++) if (p[j] > p[b]) b = j; return b === i; }).length
    })), "counts as a table", `${cohort}_patient_map_counts`)
  ]);
}

boot().catch(err => {
  document.querySelector("main").prepend(
    el("p", { class: "notice", style: "border-color:#d03b3b",
      text: "Could not load the data files: " + err.message }));
  console.error(err);
});
