// app.js — EICN Consultant frontend logic
// Loaded as a static asset by the Worker. No build step.

const $ = (sel) => document.querySelector(sel);
const caseSelect   = $("#case-select");
const dynamicForm  = $("#dynamic-form");
const submitBtn    = $("#submit-btn");
const resultsDiv   = $("#results");
const telemetryDiv = $("#telemetry");
const chatPanel    = $("#chat-panel");
const chatHistory  = $("#chat-history");
const chatInput    = $("#chat-input");
const chatSend     = $("#chat-send");

let currentCaseId   = null;
let currentSchema   = null;
let currentSessionId = null;

// ---------- bootstrap ------------------------------------------------------

async function loadCases() {
  const r = await fetch("/api/cases");
  if (!r.ok) { resultsDiv.innerHTML = `<div class="errmsg">Failed to load cases (HTTP ${r.status}).</div>`; return; }
  const cases = await r.json();
  for (const [id, c] of Object.entries(cases)) {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = c.name;
    caseSelect.appendChild(opt);
  }
}

caseSelect.addEventListener("change", async (e) => {
  const id = e.target.value;
  if (!id) {
    currentCaseId = null; currentSchema = null;
    dynamicForm.innerHTML = ""; submitBtn.disabled = true;
    return;
  }
  currentCaseId = id;
  const r = await fetch(`/api/schema/${id}`);
  if (!r.ok) { dynamicForm.innerHTML = `<div class="errmsg">Failed to load schema for ${id}.</div>`; return; }
  currentSchema = await r.json();
  renderForm(currentSchema);
  submitBtn.disabled = false;
});

// ---------- dynamic form renderer -----------------------------------------

function renderForm(schema) {
  dynamicForm.innerHTML = "";
  const fragment = document.createDocumentFragment();
  const required = new Set(schema.required ?? []);

  // Sort fields: universal A1..A5 first (in order), then case-specific
  const fieldIds = Object.keys(schema.properties);
  const universal = fieldIds.filter(id => /^A\d+$/.test(id)).sort();
  const caseSpecific = fieldIds.filter(id => !/^A\d+$/.test(id));
  const order = [...universal, ...caseSpecific];

  if (universal.length > 0) {
    const h = document.createElement("h3"); h.textContent = "Universal inputs"; fragment.appendChild(h);
  }

  let lastSection = "universal";
  for (const id of order) {
    if (!/^A\d+$/.test(id) && lastSection === "universal") {
      lastSection = "case";
      const h = document.createElement("h3"); h.textContent = "Case-specific inputs"; fragment.appendChild(h);
    }
    fragment.appendChild(renderField(id, schema.properties[id], required.has(id)));
  }

  dynamicForm.appendChild(fragment);
}

function renderField(id, prop, isRequired) {
  const wrap = document.createElement("div");

  if (prop.type === "boolean") {
    wrap.className = "row-bool";
    const label = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.name = id; cb.id = `f-${id}`;
    label.appendChild(cb);
    label.appendChild(document.createTextNode((prop.title || id) + (isRequired ? " *" : "")));
    wrap.appendChild(label);
    if (prop.description) {
      const d = document.createElement("div"); d.className = "desc"; d.textContent = prop.description;
      wrap.appendChild(d);
    }
    return wrap;
  }

  const label = document.createElement("label");
  label.htmlFor = `f-${id}`;
  const idSpan = document.createElement("span"); idSpan.className = "id"; idSpan.textContent = id;
  label.appendChild(idSpan);
  label.appendChild(document.createTextNode((prop.title || id) + (isRequired ? " *" : "")));
  wrap.appendChild(label);

  if (prop.description) {
    const d = document.createElement("div"); d.className = "desc"; d.textContent = prop.description;
    wrap.appendChild(d);
  }

  let input;
  if (prop.enum) {
    input = document.createElement("select");
    const blank = document.createElement("option"); blank.value = ""; blank.textContent = "— choose —";
    input.appendChild(blank);
    for (const v of prop.enum) {
      const o = document.createElement("option"); o.value = v; o.textContent = v.replace(/_/g, " ");
      input.appendChild(o);
    }
  } else if (prop.format === "date") {
    input = document.createElement("input"); input.type = "date";
  } else if (id === "A3") {
    // Protologue gets a textarea
    input = document.createElement("textarea");
  } else {
    input = document.createElement("input"); input.type = "text";
  }
  input.id = `f-${id}`;
  input.name = id;
  wrap.appendChild(input);
  return wrap;
}

function collectInputs() {
  if (!currentSchema) return {};
  const out = {};
  for (const id of Object.keys(currentSchema.properties)) {
    const el = document.getElementById(`f-${id}`);
    if (!el) continue;
    if (el.type === "checkbox") out[id] = el.checked;
    else {
      const v = el.value.trim();
      if (v !== "") out[id] = v;
    }
  }
  return out;
}

// ---------- submit + SSE ---------------------------------------------------

submitBtn.addEventListener("click", async () => {
  if (!currentCaseId) return;
  const inputs = collectInputs();
  resultsDiv.innerHTML = "";
  telemetryDiv.style.display = "block";
  telemetryDiv.textContent = "";
  chatPanel.style.display = "none";
  chatHistory.innerHTML = "";
  submitBtn.disabled = true; submitBtn.textContent = "Analyzing…";

  try {
    const r = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ case_id: currentCaseId, inputs }),
    });
    if (!r.ok || !r.body) {
      resultsDiv.innerHTML = `<div class="errmsg">Request failed (HTTP ${r.status}).</div>`;
      return;
    }
    await consumeSSE(r.body.getReader());
  } catch (e) {
    resultsDiv.innerHTML = `<div class="errmsg">Network error: ${e.message}</div>`;
  } finally {
    submitBtn.disabled = false; submitBtn.textContent = "Analyze";
  }
});

async function consumeSSE(reader) {
  const dec = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const evMatch = block.match(/^event: (.+)$/m);
      const dataMatch = block.match(/^data: (.+)$/m);
      if (!evMatch || !dataMatch) continue;
      handleEvent(evMatch[1], JSON.parse(dataMatch[1]));
    }
  }
}

function handleEvent(event, data) {
  if (event === "telemetry") {
    telemetryDiv.textContent += `[${data.stage}] ${data.status || data.message || ""}\n`;
    telemetryDiv.scrollTop = telemetryDiv.scrollHeight;
    return;
  }
  if (event === "retrieval") {
    renderRetrieval(data);
    return;
  }
  if (event === "corroboration") {
    renderCorroboration(data);
    return;
  }
  if (event === "verdict") {
    renderVerdict(data);
    currentSessionId = data.session_id;
    chatPanel.style.display = "block";
    return;
  }
  if (event === "error") {
    resultsDiv.innerHTML += `<div class="errmsg">${data.message}</div>`;
    return;
  }
}

// ---------- render verdict -------------------------------------------------

let retrievalHTML = "", corroborationHTML = "";

function renderRetrieval(items) {
  retrievalHTML = `<details><summary>Retrieved Articles (${items.length})</summary>` +
    items.map(it => `
      <div class="retrieval-item">
        <span class="id">${escapeHtml(it.id)}</span>
        <span class="score">score ${it.score.toFixed(2)} · ${escapeHtml(it.source)}</span>
        <div>${escapeHtml(it.snippet)}…</div>
      </div>`).join("") +
    `</details>`;
}

function renderCorroboration(panel) {
  let html = `<h3>Independent corroboration (IPNI)</h3>`;
  if (panel.ipni_error) {
    html += `<div class="corrob-item flag">${escapeHtml(panel.ipni_error)}</div>`;
  } else if (!panel.ipni || panel.ipni.length === 0) {
    html += `<div class="corrob-item">No IPNI matches.</div>`;
  } else {
    for (const m of panel.ipni) {
      html += `<div class="corrob-item">
        <strong>${escapeHtml(m.name)}</strong> ${escapeHtml(m.authors || "")}
        ${m.publication ? `<br/><em>${escapeHtml(m.publication)}</em>` : ""}
        ${m.publicationYear ? ` (${m.publicationYear})` : ""}
        ${m.fqId ? `<br/><small>${escapeHtml(m.fqId)}</small>` : ""}
      </div>`;
    }
  }
  for (const f of (panel.flags || [])) {
    html += `<div class="corrob-item flag">${escapeHtml(f)}</div>`;
  }
  corroborationHTML = html;
}

function renderVerdict(resp) {
  const v = resp.verdict;
  const cls = v.status.replace(/[^a-z_]/g, "");
  const conf = (v.confidence * 100).toFixed(0);

  const traceHTML = (v.trace || []).map(n => `
    <div class="trace-node">
      <div class="head">
        <span class="node-id">${escapeHtml(n.node_id)}</span>
        <span class="status-pill status-${n.status}">${n.status}</span>
      </div>
      <div class="reason">${escapeHtml(n.reason)}</div>
      ${n.citations && n.citations.length > 0
        ? `<div class="cites">Citations: ${n.citations.map(c => `<code>${escapeHtml(c)}</code>`).join(" ")}</div>` : ""}
      ${n.quotes && n.quotes.length > 0
        ? `<div class="cites">Quotes: ${n.quotes.map(q => `<em>"${escapeHtml(q.text.slice(0, 120))}…"</em> <small>(${escapeHtml(q.chunk_id || "?")})</small>`).join("<br/>")}</div>` : ""}
    </div>
  `).join("");

  const correctionsHTML = (v.required_corrections || []).length > 0
    ? `<h3>Required corrections / next steps</h3><ul>${v.required_corrections.map(c => `<li>${escapeHtml(c)}</li>`).join("")}</ul>`
    : "";

  const hashesHTML = `
    <div class="hashes">
      <div class="row"><strong>session_id:</strong> ${escapeHtml(resp.session_id)}</div>
      <div class="row"><strong>model:</strong> ${escapeHtml(resp.audit.model)}</div>
      <div class="row"><strong>retrieval_set_hash:</strong> ${escapeHtml(resp.audit.retrieval_set_hash)}</div>
      <div class="row"><strong>prompt_hash:</strong> ${escapeHtml(resp.audit.prompt_hash)}</div>
      <div class="row"><strong>verdict_hash:</strong> ${escapeHtml(resp.audit.verdict_hash)}</div>
      <div class="row"><strong>started_at:</strong> ${escapeHtml(resp.audit.started_at)} → <strong>finished_at:</strong> ${escapeHtml(resp.audit.finished_at)}</div>
    </div>
  `;

  resultsDiv.innerHTML = `
    <span class="verdict-badge ${cls}">${v.status.replace(/_/g, " ")}</span>
    <span style="margin-left: .5rem; color: var(--muted); font-size: .85rem;">confidence ${conf}%</span>
    <div class="verdict-summary">${escapeHtml(v.summary)}</div>
    <h3>Audit trace</h3>
    ${traceHTML || `<div class="empty">No trace nodes.</div>`}
    ${correctionsHTML}
    ${retrievalHTML}
    ${corroborationHTML}
    <details>
      <summary>Reproducibility metadata</summary>
      ${hashesHTML}
      <details style="margin-top:.5rem"><summary>Full JSON payload</summary>
        <pre style="font-size:.7rem; background: var(--code-bg); padding: .6rem; border-radius: 4px; overflow-x: auto;">${escapeHtml(JSON.stringify(resp, null, 2))}</pre>
      </details>
    </details>
  `;
}

// ---------- follow-up chat -------------------------------------------------

chatSend.addEventListener("click", async () => {
  const q = chatInput.value.trim();
  if (!q || !currentSessionId) return;
  chatInput.value = "";
  const qDiv = document.createElement("div");
  qDiv.className = "chat-msg chat-q"; qDiv.textContent = "Q: " + q;
  chatHistory.appendChild(qDiv);
  const aDiv = document.createElement("div");
  aDiv.className = "chat-msg chat-a"; aDiv.textContent = "…";
  chatHistory.appendChild(aDiv);

  try {
    const r = await fetch(`/api/chat/${currentSessionId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: q }),
    });
    const data = await r.json();
    aDiv.textContent = "A: " + (data.answer || data.error || "(no answer)");
  } catch (e) {
    aDiv.textContent = "A: error — " + e.message;
  }
});

// ---------- util -----------------------------------------------------------

function escapeHtml(s) {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

loadCases();
