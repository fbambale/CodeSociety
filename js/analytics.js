'use strict';

// ── Admin Analytics Dashboard ──────────────────────────────────────────────
// Renders a pie chart + bar chart with date filtering and PDF download

const CHART_COLORS = [
  '#22c55e','#3b82f6','#f59e0b','#ef4444','#8b5cf6',
  '#06b6d4','#ec4899','#14b8a6','#f97316','#6366f1'
];

function renderAnalyticsView(container) {
  container.innerHTML = `
    <div class="toolbar">
      <div><h2>Analytics</h2></div>
      <div>
        <button id="analytics-download-pdf" class="btn">⬇ Download PDF</button>
      </div>
    </div>

    <div class="analytics-filter-bar">
      <div class="period-tabs" id="analytics-period-tabs">
        <button class="period-tab active" data-period="monthly">This Month</button>
        <button class="period-tab" data-period="weekly">Last 7 Days</button>
        <button class="period-tab" data-period="yearly">This Year</button>
        <button class="period-tab" data-period="all">All Time</button>
        <button class="period-tab" data-period="custom">Custom</button>
      </div>
      <div id="analytics-custom-range" class="custom-range hidden">
        <label>From <input type="date" id="a-from" /></label>
        <label>To <input type="date" id="a-to" /></label>
        <button id="a-run-custom" class="btn primary">Apply</button>
      </div>
    </div>

    <div id="analytics-period-label" class="analytics-period-label">This Month</div>

    <div class="analytics-charts-grid">
      <div class="analytics-card" id="analytics-pie-card">
        <h3>Client Distribution by Branch</h3>
        <div id="pie-container">
          <canvas id="pie-canvas" width="280" height="280"></canvas>
          <div id="pie-legend" class="pie-legend"></div>
        </div>
      </div>
      <div class="analytics-card" id="analytics-bar-card">
        <h3>Registrations Over Time</h3>
        <canvas id="bar-canvas" width="400" height="280"></canvas>
      </div>
    </div>

    <div class="analytics-card" id="analytics-table-card">
      <h3>Branch Summary</h3>
      <table class="table" id="analytics-summary-table">
        <thead><tr><th>Branch</th><th>Clients</th><th>Share</th></tr></thead>
        <tbody><tr><td colspan="3">Loading...</td></tr></tbody>
      </table>
    </div>
  `;
}

function getAnalyticsDates(period) {
  const now = new Date();
  let from, to;
  to = now.toISOString();
  if (period === 'weekly') {
    const s = new Date(now); s.setDate(now.getDate() - 6); s.setHours(0,0,0,0);
    from = s.toISOString();
  } else if (period === 'monthly') {
    from = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  } else if (period === 'yearly') {
    from = new Date(now.getFullYear(), 0, 1).toISOString();
  } else if (period === 'all') {
    from = null; to = null;
  } else {
    from = null; to = null;
  }
  return { from, to };
}

function drawPieChart(canvas, data) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) {
    ctx.fillStyle = '#475569';
    ctx.font = '14px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No data', W / 2, H / 2);
    return;
  }

  const cx = W / 2, cy = H / 2, r = Math.min(W, H) / 2 - 10;
  let startAngle = -Math.PI / 2;

  data.forEach((d, i) => {
    const slice = (d.value / total) * 2 * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, startAngle, startAngle + slice);
    ctx.closePath();
    ctx.fillStyle = CHART_COLORS[i % CHART_COLORS.length];
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Label if slice is big enough
    if (slice > 0.2) {
      const midAngle = startAngle + slice / 2;
      const lx = cx + Math.cos(midAngle) * r * 0.65;
      const ly = cy + Math.sin(midAngle) * r * 0.65;
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(Math.round(d.value / total * 100) + '%', lx, ly);
    }

    startAngle += slice;
  });

  // Donut hole
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.42, 0, 2 * Math.PI);
  ctx.fillStyle = '#111827';
  ctx.fill();

  // Center total
  ctx.fillStyle = '#f3f4f6';
  ctx.font = 'bold 22px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(total, cx, cy - 8);
  ctx.font = '11px Inter, Arial, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('clients', cx, cy + 12);
}

function drawBarChart(canvas, labels, values, period) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const PAD = { top: 20, right: 20, bottom: 48, left: 36 };
  const chartW = W - PAD.left - PAD.right;
  const chartH = H - PAD.top - PAD.bottom;

  const maxVal = Math.max(1, ...values);
  const gridLines = 4;

  // Grid lines
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 1;
  for (let i = 0; i <= gridLines; i++) {
    const y = PAD.top + chartH - (i / gridLines) * chartH;
    ctx.beginPath();
    ctx.moveTo(PAD.left, y);
    ctx.lineTo(PAD.left + chartW, y);
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.font = '10px Inter, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.round(i / gridLines * maxVal), PAD.left - 5, y);
  }

  if (labels.length === 0) {
    ctx.fillStyle = '#475569';
    ctx.font = '13px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('No data for this period', W / 2, H / 2);
    return;
  }

  const barW = Math.min(40, (chartW / labels.length) - 4);
  const barSpacing = chartW / labels.length;

  labels.forEach((label, i) => {
    const val = values[i] || 0;
    const barH = (val / maxVal) * chartH;
    const x = PAD.left + i * barSpacing + barSpacing / 2 - barW / 2;
    const y = PAD.top + chartH - barH;

    // Bar gradient
    const grad = ctx.createLinearGradient(x, y, x, PAD.top + chartH);
    grad.addColorStop(0, '#22c55e');
    grad.addColorStop(1, '#15803d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, barW, barH, [4, 4, 0, 0]);
    ctx.fill();

    // Value above bar
    if (val > 0) {
      ctx.fillStyle = '#f3f4f6';
      ctx.font = 'bold 10px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(val, x + barW / 2, y - 2);
    }

    // X-axis label
    ctx.fillStyle = '#94a3b8';
    ctx.font = '9px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    // Truncate label
    const shortLabel = label.length > 8 ? label.slice(0, 7) + '…' : label;
    ctx.fillText(shortLabel, x + barW / 2, PAD.top + chartH + 6);
  });
}

async function loadAnalyticsData(from, to, period) {
  const periodLabel = { monthly: 'This Month', weekly: 'Last 7 Days', yearly: 'This Year', all: 'All Time', custom: 'Custom Range' }[period] || 'Custom';
  const labelEl = document.getElementById('analytics-period-label');
  if (labelEl) labelEl.textContent = periodLabel;

  const [{ data: clientsData, error }, { data: branches }] = await Promise.all([
    listClientsForAnalytics({ fromDate: from, toDate: to }),
    listBranches(),
  ]);

  if (error) { console.error('Analytics error:', error); return; }

  const byId = Object.fromEntries((branches || []).map(b => [b.id, `${b.name} (${b.code})`]));

  // By branch
  const byBranch = {};
  (branches || []).forEach(b => byBranch[b.id] = 0);
  (clientsData || []).forEach(c => {
    if (c.branch_id) byBranch[c.branch_id] = (byBranch[c.branch_id] || 0) + 1;
  });

  const pieData = Object.entries(byBranch)
    .map(([id, value]) => ({ label: byId[id] || 'Unknown', value, id }))
    .filter(d => d.value > 0);

  // Legend
  const legend = document.getElementById('pie-legend');
  legend.innerHTML = pieData.map((d, i) => `
    <div class="pie-legend-item">
      <span class="pie-legend-dot" style="background:${CHART_COLORS[i % CHART_COLORS.length]}"></span>
      <span class="pie-legend-label">${d.label}</span>
      <span class="pie-legend-val">${d.value}</span>
    </div>
  `).join('') || '<span class="muted" style="font-size:0.85rem">No data</span>';

  const pieCanvas = document.getElementById('pie-canvas');
  drawPieChart(pieCanvas, pieData);

  // Timeline
  const timeline = {};
  (clientsData || []).forEach(c => {
    const d = new Date(c.created_at);
    let key;
    if (period === 'weekly') key = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    else if (period === 'monthly') key = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    else key = d.toLocaleDateString([], { month: 'short', year: 'numeric' });
    timeline[key] = (timeline[key] || 0) + 1;
  });

  const tEntries = Object.entries(timeline);
  const barCanvas = document.getElementById('bar-canvas');
  drawBarChart(barCanvas, tEntries.map(([l]) => l), tEntries.map(([, n]) => n), period);

  // Summary table
  const total = (clientsData || []).length;
  const tbody = document.querySelector('#analytics-summary-table tbody');
  if (pieData.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3">No data for this period.</td></tr>';
  } else {
    tbody.innerHTML = pieData.sort((a, b) => b.value - a.value).map((d, i) => `
      <tr>
        <td><span class="pie-dot-inline" style="background:${CHART_COLORS[i % CHART_COLORS.length]}"></span>${d.label}</td>
        <td>${d.value}</td>
        <td>${total > 0 ? Math.round(d.value / total * 100) : 0}%</td>
      </tr>
    `).join('');
  }
}

let analyticsCurrentPeriod = 'monthly';

async function refreshAnalytics(period) {
  analyticsCurrentPeriod = period;
  const { from, to } = getAnalyticsDates(period);
  await loadAnalyticsData(from, to, period);
}

function attachAnalyticsHandlers() {
  document.querySelectorAll('#analytics-period-tabs .period-tab').forEach(tab => {
    tab.addEventListener('click', async () => {
      document.querySelectorAll('#analytics-period-tabs .period-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const p = tab.dataset.period;
      const customRange = document.getElementById('analytics-custom-range');
      if (p === 'custom') {
        customRange.classList.remove('hidden');
      } else {
        customRange.classList.add('hidden');
        await refreshAnalytics(p);
      }
    });
  });

  document.getElementById('a-run-custom').addEventListener('click', async () => {
    const from = document.getElementById('a-from').value;
    const to = document.getElementById('a-to').value;
    if (!from || !to) { showToast('Please select both dates', 'warn'); return; }
    analyticsCurrentPeriod = 'custom';
    const fromISO = new Date(from + 'T00:00:00').toISOString();
    const toISO = new Date(to + 'T23:59:59').toISOString();
    await loadAnalyticsData(fromISO, toISO, 'custom');
  });

  document.getElementById('analytics-download-pdf').addEventListener('click', downloadAnalyticsPDF);
}

async function downloadAnalyticsPDF() {
  const pieCanvas = document.getElementById('pie-canvas');
  const barCanvas = document.getElementById('bar-canvas');
  const tbody = document.querySelector('#analytics-summary-table tbody');
  const periodLabel = document.getElementById('analytics-period-label')?.textContent || '';

  const pieImg = pieCanvas ? pieCanvas.toDataURL('image/png') : '';
  const barImg = barCanvas ? barCanvas.toDataURL('image/png') : '';

  const printWin = window.open('', '_blank');
  printWin.document.write(`
    <!DOCTYPE html><html><head>
    <meta charset="utf-8">
    <title>CODE Society Analytics - ${periodLabel}</title>
    <style>
      body { font-family: Arial, sans-serif; color: #111; background: #fff; padding: 2rem; }
      h1 { font-size: 1.5rem; margin-bottom: 0; }
      .subtitle { color: #666; margin-bottom: 1.5rem; font-size: 0.9rem; }
      .charts-row { display: flex; gap: 2rem; margin: 1rem 0 1.5rem; align-items: flex-start; }
      .chart-box { flex: 1; text-align: center; }
      h3 { color: #16a34a; border-bottom: 2px solid #16a34a; padding-bottom: 0.35rem; margin-top: 1.5rem; }
      img { max-width: 100%; border: 1px solid #ddd; border-radius: 8px; }
      table { width: 100%; border-collapse: collapse; margin-top: 0.5rem; }
      th, td { border: 1px solid #ddd; padding: 0.5rem 0.75rem; font-size: 0.9rem; }
      th { background: #f3f4f6; font-weight: 600; }
      @media print { body { padding: 0.5cm; } }
    </style>
    </head><body>
    <h1>CODE Society — Analytics</h1>
    <div class="subtitle">Period: <strong>${periodLabel}</strong> &nbsp;|&nbsp; Generated: ${new Date().toLocaleString()}</div>
    <div class="charts-row">
      <div class="chart-box">
        <h3>Client Distribution by Branch</h3>
        <img src="${pieImg}" alt="Pie Chart" width="280" height="280">
      </div>
      <div class="chart-box">
        <h3>Registrations Over Time</h3>
        <img src="${barImg}" alt="Bar Chart" width="400" height="280">
      </div>
    </div>
    <h3>Branch Summary</h3>
    <table>
      <thead><tr><th>Branch</th><th>Clients</th><th>Share</th></tr></thead>
      <tbody>${tbody ? tbody.innerHTML : ''}</tbody>
    </table>
    </body></html>
  `);
  printWin.document.close();
  setTimeout(() => { printWin.focus(); printWin.print(); }, 700);
}

async function initAnalyticsView() {
  const container = document.getElementById('view-analytics');
  if (!container) return;
  renderAnalyticsView(container);
  attachAnalyticsHandlers();
  await refreshAnalytics('monthly');
}

window.initAnalyticsView = initAnalyticsView;
