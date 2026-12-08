/**
 * [AI-GENERATED FILE]
 * This file was generated and architected with the assistance of AI
 * (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
 *
 * Embedded Web UI Dashboard for MCP Load Testing, Distribution Analysis & Diagnostics
 */

export function renderLoadTesterHtml(defaultTargetUrl: string): string {
  const safeDefaultUrl = defaultTargetUrl.replace(/"/g, "&quot;");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>LM Studio MCP Connector — Load Tester & Diagnostics</title>
  <style>
    :root {
      --bg: #0d1117;
      --card: #161b22;
      --border: #30363d;
      --text: #e6edf3;
      --muted: #8b949e;
      --primary: #58a6ff;
      --success: #3fb950;
      --warning: #d29922;
      --danger: #f85149;
      --purple: #bc8cff;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      padding: 20px;
      line-height: 1.5;
    }
    .container { max-width: 1240px; margin: 0 auto; }
    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 20px;
    }
    h1 { font-size: 1.5rem; font-weight: 600; display: flex; align-items: center; gap: 10px; }
    .subtitle { color: var(--muted); font-size: 0.88rem; margin-top: 3px; }
    .badge {
      font-size: 0.72rem;
      padding: 3px 9px;
      border-radius: 12px;
      font-weight: 600;
      text-transform: uppercase;
      display: inline-block;
    }
    .badge-idle { background: rgba(139, 148, 158, 0.15); color: var(--muted); border: 1px solid var(--border); }
    .badge-running { background: rgba(88, 166, 255, 0.15); color: var(--primary); border: 1px solid var(--primary); }
    .badge-completed { background: rgba(63, 185, 80, 0.15); color: var(--success); border: 1px solid var(--success); }
    .badge-stopped { background: rgba(210, 153, 34, 0.15); color: var(--warning); border: 1px solid var(--warning); }
    .badge-failed { background: rgba(248, 81, 73, 0.15); color: var(--danger); border: 1px solid var(--danger); }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 18px;
      margin-bottom: 20px;
    }
    .card-title {
      font-size: 1.05rem;
      font-weight: 600;
      margin-bottom: 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
      gap: 12px;
      margin-bottom: 12px;
    }
    .form-full { grid-column: 1 / -1; }
    label { display: block; font-size: 0.8rem; color: var(--muted); margin-bottom: 4px; }
    input, select, textarea {
      width: 100%;
      padding: 7px 10px;
      background: #0d1117;
      border: 1px solid var(--border);
      border-radius: 6px;
      color: var(--text);
      font-size: 0.88rem;
      font-family: inherit;
    }
    input:focus, select:focus, textarea:focus { outline: none; border-color: var(--primary); }
    .target-row {
      display: flex;
      gap: 8px;
      align-items: flex-end;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }
    .target-row > .grow { flex: 1; min-width: 260px; }
    .presets { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
    .btn {
      background: #238636;
      color: #fff;
      border: none;
      padding: 8px 14px;
      border-radius: 6px;
      cursor: pointer;
      font-weight: 500;
      font-size: 0.88rem;
    }
    .btn:hover { background: #2ea043; }
    .btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-secondary { background: #21262d; border: 1px solid var(--border); color: var(--text); }
    .btn-secondary:hover { background: #30363d; }
    .btn-danger { background: #da3633; }
    .btn-danger:hover { background: #b62324; }
    .btn-sm { font-size: 0.76rem; padding: 4px 9px; }
    .probe-result {
      font-size: 0.82rem;
      padding: 8px 12px;
      border-radius: 6px;
      margin-bottom: 12px;
      display: none;
      font-family: monospace;
    }
    .probe-ok { background: rgba(63, 185, 80, 0.12); border: 1px solid var(--success); color: var(--success); }
    .probe-err { background: rgba(248, 81, 73, 0.12); border: 1px solid var(--danger); color: var(--danger); }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    .kpi {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 14px;
      text-align: center;
    }
    .kpi-val { font-size: 1.55rem; font-weight: 700; color: var(--primary); margin: 4px 0; }
    .kpi-sub { font-size: 0.76rem; color: var(--muted); }
    .kpi-label { font-size: 0.8rem; color: var(--muted); }
    .two-col {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(460px, 1fr));
      gap: 16px;
    }
    table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
    th, td {
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1px solid rgba(48, 54, 61, 0.6);
    }
    th { color: var(--muted); font-weight: 600; font-size: 0.78rem; text-transform: uppercase; }
    .bar-bg {
      width: 100%;
      height: 8px;
      background: #21262d;
      border-radius: 4px;
      overflow: hidden;
      min-width: 80px;
    }
    .bar-fill { height: 100%; background: var(--primary); transition: width 0.25s; }
    .finding {
      border-radius: 6px;
      padding: 12px 14px;
      margin-bottom: 10px;
      border: 1px solid var(--border);
    }
    .finding-critical { background: rgba(248, 81, 73, 0.1); border-color: rgba(248, 81, 73, 0.5); }
    .finding-warning { background: rgba(210, 153, 34, 0.1); border-color: rgba(210, 153, 34, 0.5); }
    .finding-info { background: rgba(63, 185, 80, 0.08); border-color: rgba(63, 185, 80, 0.4); }
    .finding-head { display: flex; align-items: center; gap: 8px; font-weight: 600; margin-bottom: 4px; }
    .finding-detail { font-size: 0.84rem; color: var(--text); margin-bottom: 4px; }
    .finding-rec { font-size: 0.8rem; color: var(--muted); }
    .mono { font-family: monospace; }
    .chart-wrap { width: 100%; height: 150px; background: #0d1117; border: 1px solid var(--border); border-radius: 6px; padding: 8px; }
    .log-list { max-height: 240px; overflow-y: auto; font-family: monospace; font-size: 0.8rem; }
    .log-item { padding: 6px 4px; border-bottom: 1px solid rgba(48, 54, 61, 0.5); word-break: break-word; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>MCP Load Tester &amp; Diagnostics <span class="badge badge-idle" id="runStatusBadge">IDLE</span></h1>
        <div class="subtitle">Local &amp; Production Load Balancing Verification, Latency Percentiles &amp; Root-Cause Analysis</div>
      </div>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-secondary" onclick="exportReport()">Export JSON Report</button>
      </div>
    </header>

    <div class="card">
      <div class="card-title">
        <span>Load Test Configuration</span>
        <div style="display:flex; gap:8px;">
          <button class="btn" id="btnStart" onclick="startTest()">Start Load Test</button>
          <button class="btn btn-danger" id="btnStop" onclick="stopTest()" disabled>Stop</button>
        </div>
      </div>

      <div class="target-row">
        <div class="grow">
          <label>Target MCP Connector URL (Local or Production)</label>
          <input type="url" id="targetUrl" value="${safeDefaultUrl}" placeholder="http://192.168.0.108:9123">
        </div>
        <button class="btn btn-secondary" onclick="probeTarget()">Probe Target</button>
      </div>

      <div class="presets">
        <span style="font-size:0.78rem; color:var(--muted); align-self:center;">Presets:</span>
        <button class="btn btn-secondary btn-sm" onclick="setTarget('http://lmstudio-connector:9123')">Docker Compose (lmstudio-connector:9123)</button>
        <button class="btn btn-secondary btn-sm" onclick="setTarget('http://127.0.0.1:9123')">Localhost (127.0.0.1:9123)</button>
        <button class="btn btn-secondary btn-sm" onclick="setTarget('http://192.168.0.108:9123')">Production (192.168.0.108:9123)</button>
      </div>

      <div class="probe-result" id="probeResult"></div>

      <div class="form-grid">
        <div>
          <label>MCP Tool / Workload</label>
          <select id="tool">
            <option value="lmstudio_chat">lmstudio_chat (Inference)</option>
            <option value="mixed">mixed (Chat + Models + Health)</option>
            <option value="lmstudio_health">lmstudio_health (Lightweight)</option>
            <option value="lmstudio_list_models">lmstudio_list_models</option>
            <option value="lmstudio_embeddings">lmstudio_embeddings</option>
          </select>
        </div>
        <div>
          <label>Execution Mode</label>
          <select id="mode" onchange="toggleMode()">
            <option value="requests">Fixed Request Count</option>
            <option value="duration">Fixed Duration (Seconds)</option>
          </select>
        </div>
        <div>
          <label>Concurrency (Virtual Users)</label>
          <input type="number" id="concurrency" value="4" min="1" max="50">
        </div>
        <div id="requestsWrap">
          <label>Total Requests</label>
          <input type="number" id="totalRequests" value="12" min="1" max="10000">
        </div>
        <div id="durationWrap" style="display:none;">
          <label>Duration (seconds)</label>
          <input type="number" id="durationSeconds" value="30" min="1" max="3600">
        </div>
        <div>
          <label>Ramp-Up (seconds)</label>
          <input type="number" id="rampUpSeconds" value="0" min="0" max="300">
        </div>
        <div>
          <label>Think Time (ms)</label>
          <input type="number" id="thinkTimeMs" value="0" min="0" max="30000">
        </div>
        <div>
          <label>Request Timeout (ms)</label>
          <input type="number" id="timeoutMs" value="60000" min="1000" max="300000">
        </div>
        <div>
          <label>Max Tokens (chat)</label>
          <input type="number" id="maxTokens" value="64" min="1" max="4096">
        </div>
        <div>
          <label>Temperature</label>
          <input type="number" id="temperature" value="0.2" min="0" max="2" step="0.1">
        </div>
        <div>
          <label>Model Override (optional)</label>
          <input type="text" id="model" placeholder="Auto-detected">
        </div>
        <div class="form-full">
          <label>Prompt Template (supports {{reqId}} and {{vuId}})</label>
          <input type="text" id="promptTemplate" value="Load test request #{{reqId}} from worker {{vuId}}. Reply with a single short sentence confirming receipt.">
        </div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi">
        <div class="kpi-label">Progress</div>
        <div class="kpi-val" id="kpiCompleted">0</div>
        <div class="kpi-sub" id="kpiVus">Active VUs: 0</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Throughput</div>
        <div class="kpi-val" id="kpiRps">0 req/s</div>
        <div class="kpi-sub" id="kpiTokens">0 tok/s</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Success Rate</div>
        <div class="kpi-val" id="kpiSuccessRate">—</div>
        <div class="kpi-sub" id="kpiErrors">0 errors / 0 timeouts</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Latency (P50 / P95 / P99)</div>
        <div class="kpi-val" style="font-size:1.2rem;" id="kpiLatency">0 / 0 / 0 ms</div>
        <div class="kpi-sub" id="kpiLatencyMinMax">Min 0ms • Avg 0ms • Max 0ms</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Balance Fairness</div>
        <div class="kpi-val" id="kpiBalance">—</div>
        <div class="kpi-sub">Jain's Index (100% = even)</div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Real-Time Throughput (RPS) &amp; Latency</span>
        <span class="mono" style="font-size:0.8rem; color:var(--muted);" id="elapsedLabel">Elapsed: 0.0s</span>
      </div>
      <div class="chart-wrap">
        <svg id="liveChart" viewBox="0 0 1000 130" width="100%" height="100%" preserveAspectRatio="none"></svg>
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Load-Balancing Distribution Across Pool Instances (Delta During Test)</span>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Instance</th>
              <th>Status</th>
              <th>Requests (OK / Err)</th>
              <th>Load Share</th>
              <th>Latency</th>
              <th>Context (Used / Max)</th>
              <th>Last Error</th>
            </tr>
          </thead>
          <tbody id="distBody">
            <tr><td colspan="7" style="color:var(--muted);">No pool telemetry captured yet.</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="two-col">
      <div class="card">
        <div class="card-title"><span>Automated Problem Identification &amp; Diagnostics</span></div>
        <div id="diagnosticsList"></div>
      </div>

      <div class="card">
        <div class="card-title"><span>Error Breakdown &amp; Target Failover Logs</span></div>
        <div style="margin-bottom:14px;">
          <div style="font-size:0.8rem; color:var(--muted); margin-bottom:6px; font-weight:600;">CLIENT ERROR SIGNATURES</div>
          <div id="errorBreakdownList" style="font-size:0.82rem; color:var(--muted);">No client errors recorded.</div>
        </div>
        <div>
          <div style="font-size:0.8rem; color:var(--muted); margin-bottom:6px; font-weight:600;">TARGET CONNECTOR LOGS DURING RUN</div>
          <div class="log-list" id="targetLogsList">
            <div style="color:var(--muted);">No target failover/error logs observed during this run.</div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <script>
    let latestState = null;

    function escapeHtml(v) {
      return String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function setTarget(url) {
      document.getElementById("targetUrl").value = url;
      probeTarget();
    }

    function toggleMode() {
      const mode = document.getElementById("mode").value;
      document.getElementById("requestsWrap").style.display = mode === "requests" ? "block" : "none";
      document.getElementById("durationWrap").style.display = mode === "duration" ? "block" : "none";
    }

    async function probeTarget() {
      const targetUrl = document.getElementById("targetUrl").value.trim();
      const box = document.getElementById("probeResult");
      box.style.display = "block";
      box.className = "probe-result";
      box.textContent = "Probing " + targetUrl + "/api/status ...";
      try {
        const res = await fetch("/api/probe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetUrl })
        });
        const data = await res.json();
        if (data.reachable && data.status) {
          const names = (data.status.instances || []).map(i => i.config.id + "(" + i.health + ")").join(", ");
          box.className = "probe-result probe-ok";
          box.textContent = "REACHABLE — Active instances: " + data.status.activeCount + "/" + data.status.totalCount + " [" + names + "]";
        } else {
          box.className = "probe-result probe-err";
          box.textContent = "UNREACHABLE — " + (data.error || "Connection failed");
        }
      } catch (err) {
        box.className = "probe-result probe-err";
        box.textContent = "PROBE ERROR — " + String(err);
      }
    }

    async function startTest() {
      const payload = {
        targetUrl: document.getElementById("targetUrl").value.trim(),
        tool: document.getElementById("tool").value,
        mode: document.getElementById("mode").value,
        concurrency: parseInt(document.getElementById("concurrency").value, 10),
        totalRequests: parseInt(document.getElementById("totalRequests").value, 10),
        durationSeconds: parseInt(document.getElementById("durationSeconds").value, 10),
        rampUpSeconds: parseInt(document.getElementById("rampUpSeconds").value, 10),
        thinkTimeMs: parseInt(document.getElementById("thinkTimeMs").value, 10),
        timeoutMs: parseInt(document.getElementById("timeoutMs").value, 10),
        maxTokens: parseInt(document.getElementById("maxTokens").value, 10),
        temperature: parseFloat(document.getElementById("temperature").value),
        model: document.getElementById("model").value.trim() || undefined,
        promptTemplate: document.getElementById("promptTemplate").value
      };

      const res = await fetch("/api/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert("Failed to start load test: " + (err.error || res.statusText));
        return;
      }
      const state = await res.json();
      renderState(state);
    }

    async function stopTest() {
      await fetch("/api/stop", { method: "POST" });
    }

    function exportReport() {
      if (!latestState) return;
      const blob = new Blob([JSON.stringify(latestState, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = (latestState.runId || "mcp-load-report") + ".json";
      a.click();
      URL.revokeObjectURL(url);
    }

    function renderChart(series) {
      const svg = document.getElementById("liveChart");
      if (!series || series.length === 0) {
        svg.innerHTML = '<text x="500" y="70" text-anchor="middle" fill="#8b949e" font-size="14">Waiting for telemetry samples...</text>';
        return;
      }
      const maxRps = Math.max(1, ...series.map(p => p.rps));
      const maxLat = Math.max(100, ...series.map(p => p.avgLatencyMs));
      const stepX = series.length > 1 ? 980 / (series.length - 1) : 980;

      const rpsPoints = series.map((p, i) => {
        const x = 10 + i * stepX;
        const y = 120 - (p.rps / maxRps) * 100;
        return x.toFixed(1) + "," + y.toFixed(1);
      }).join(" ");

      const latPoints = series.map((p, i) => {
        const x = 10 + i * stepX;
        const y = 120 - (p.avgLatencyMs / maxLat) * 100;
        return x.toFixed(1) + "," + y.toFixed(1);
      }).join(" ");

      svg.innerHTML = \`
        <line x1="10" y1="20" x2="990" y2="20" stroke="#21262d" stroke-width="1"/>
        <line x1="10" y1="70" x2="990" y2="70" stroke="#21262d" stroke-width="1"/>
        <line x1="10" y1="120" x2="990" y2="120" stroke="#30363d" stroke-width="1"/>
        <polyline fill="none" stroke="#58a6ff" stroke-width="2.5" points="\${rpsPoints}"/>
        <polyline fill="none" stroke="#d29922" stroke-width="2" stroke-dasharray="4 3" points="\${latPoints}"/>
        <text x="14" y="16" fill="#58a6ff" font-size="11">RPS (max \${maxRps}/s)</text>
        <text x="160" y="16" fill="#d29922" font-size="11">Avg Latency (max \${maxLat}ms)</text>
      \`;
    }

    function renderState(s) {
      latestState = s;
      const badge = document.getElementById("runStatusBadge");
      badge.className = "badge badge-" + (s.status || "idle");
      badge.textContent = (s.status || "idle").toUpperCase();

      const isRunning = s.status === "running";
      document.getElementById("btnStart").disabled = isRunning;
      document.getElementById("btnStop").disabled = !isRunning;

      const targetLabel = s.config && s.config.mode === "requests" ? " / " + s.config.totalRequests : "";
      document.getElementById("kpiCompleted").textContent = s.completedRequests + targetLabel;
      document.getElementById("kpiVus").textContent = "Active VUs: " + s.activeVus;
      document.getElementById("kpiRps").textContent = s.rps + " req/s";
      document.getElementById("kpiTokens").textContent = s.tokensPerSec + " tok/s (" + s.totalTokensGenerated + " tok)";

      const successRate = s.completedRequests > 0
        ? ((s.successfulRequests / s.completedRequests) * 100).toFixed(1) + "%"
        : "—";
      const rateEl = document.getElementById("kpiSuccessRate");
      rateEl.textContent = successRate;
      rateEl.style.color = s.failedRequests > 0 ? "var(--warning)" : "var(--success)";
      document.getElementById("kpiErrors").textContent =
        s.failedRequests + " errors • " + s.timeoutCount + " timeouts • " + s.remoteFallbackCount + " fallback";

      const l = s.latency || { min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
      document.getElementById("kpiLatency").textContent = l.p50 + " / " + l.p95 + " / " + l.p99 + " ms";
      document.getElementById("kpiLatencyMinMax").textContent = "Min " + l.min + "ms • Avg " + l.avg + "ms • Max " + l.max + "ms";

      const balEl = document.getElementById("kpiBalance");
      balEl.textContent = s.balanceScore !== null && s.balanceScore !== undefined ? s.balanceScore + "%" : "—";
      balEl.style.color = s.balanceScore !== null && s.balanceScore < 75 ? "var(--warning)" : "var(--success)";

      document.getElementById("elapsedLabel").textContent = "Elapsed: " + (s.elapsedMs / 1000).toFixed(1) + "s";

      renderChart(s.timeSeries || []);

      // Distribution table
      const distBody = document.getElementById("distBody");
      if (!s.instanceDeltas || s.instanceDeltas.length === 0) {
        distBody.innerHTML = '<tr><td colspan="7" style="color:var(--muted);">No pool telemetry captured yet.</td></tr>';
      } else {
        distBody.innerHTML = s.instanceDeltas.map(d => {
          const ctxStr = d.contextMaxTokens
            ? (d.contextUsedTokens || 0) + " / " + d.contextMaxTokens
            : (d.contextUsedTokens || 0) + " / —";
          return \`
            <tr>
              <td><strong>\${escapeHtml(d.instanceName)}</strong><div class="mono" style="font-size:0.75rem;color:var(--muted);">\${escapeHtml(d.url)}</div></td>
              <td><span class="badge \${d.health === 'ONLINE' ? 'badge-completed' : d.health === 'DEGRADED' ? 'badge-stopped' : 'badge-failed'}">\${escapeHtml(d.health)}</span></td>
              <td class="mono">\${d.deltaSuccess} OK / <span style="color:var(--danger)">\${d.deltaErrors} err</span></td>
              <td>
                <div style="display:flex;align-items:center;gap:8px;">
                  <div class="bar-bg"><div class="bar-fill" style="width:\${d.sharePercent}%"></div></div>
                  <span class="mono">\${d.sharePercent}%</span>
                </div>
              </td>
              <td class="mono">\${d.latencyMs} ms</td>
              <td class="mono">\${ctxStr}</td>
              <td class="mono" style="color:#ff9492;font-size:0.76rem;">\${escapeHtml(d.lastError || "—")}</td>
            </tr>
          \`;
        }).join("");
      }

      // Diagnostics
      const diagEl = document.getElementById("diagnosticsList");
      diagEl.innerHTML = (s.diagnostics || []).map(f => \`
        <div class="finding finding-\${escapeHtml(f.severity)}">
          <div class="finding-head">
            <span class="badge \${f.severity === 'critical' ? 'badge-failed' : f.severity === 'warning' ? 'badge-stopped' : 'badge-completed'}">\${escapeHtml(f.severity)}</span>
            <span>[\${escapeHtml(f.category)}] \${escapeHtml(f.title)}</span>
          </div>
          <div class="finding-detail">\${escapeHtml(f.detail)}</div>
          <div class="finding-rec">Recommendation: \${escapeHtml(f.recommendation)}</div>
        </div>
      \`).join("");

      // Error breakdown
      const errEl = document.getElementById("errorBreakdownList");
      if (!s.errorBreakdown || s.errorBreakdown.length === 0) {
        errEl.innerHTML = '<div style="color:var(--muted);">No client errors recorded.</div>';
      } else {
        errEl.innerHTML = s.errorBreakdown.map(e => \`
          <div style="padding:6px 0; border-bottom:1px solid rgba(48,54,61,0.5);">
            <span class="badge badge-failed">\${e.count}x</span>
            <span class="mono" style="margin-left:6px;color:#ff9492;">\${escapeHtml(e.signature)}</span>
          </div>
        \`).join("");
      }

      // Target logs
      const logsEl = document.getElementById("targetLogsList");
      if (!s.targetLogsDuringRun || s.targetLogsDuringRun.length === 0) {
        logsEl.innerHTML = '<div style="color:var(--muted);">No target failover/error logs observed during this run.</div>';
      } else {
        logsEl.innerHTML = s.targetLogsDuringRun.map(l => \`
          <div class="log-item">
            <span style="color:var(--muted)">[\${escapeHtml(l.timestamp ? new Date(l.timestamp).toLocaleTimeString('en-GB') : '')}]</span>
            <strong>[\${escapeHtml(l.event)}]</strong>
            <span>\${escapeHtml(l.instanceId)}\${l.failoverToInstanceId ? ' → ' + escapeHtml(l.failoverToInstanceId) : ''}:</span>
            \${escapeHtml(l.message)}
          </div>
        \`).join("");
      }
    }

    const evtSource = new EventSource("/api/events");
    evtSource.addEventListener("loadState", (e) => {
      try {
        renderState(JSON.parse(e.data));
      } catch {}
    });

    fetch("/api/state").then(r => r.json()).then(renderState).catch(() => {});
  </script>
</body>
</html>`;
}
