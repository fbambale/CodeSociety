'use strict';

function renderReportsView(container) {
  container.innerHTML = `
    <div class="toolbar">
      <div><h2>Reports</h2></div>
      <div>
        <button id="r-download-pdf" class="btn">⬇ Download PDF</button>
      </div>
    </div>

    <div class="reports-period-bar">
      <div class="period-tabs">
        <button class="period-tab active" data-period="daily">Daily</button>
        <button class="period-tab" data-period="weekly">Weekly</button>
        <button class="period-tab" data-period="monthly">Monthly</button>
        <button class="period-tab" data-period="yearly">Yearly</button>
        <button class="period-tab" data-period="custom">Custom Range</button>
      </div>
      <div id="r-custom-range" class="custom-range hidden">
        <label>From <input type="date" id="r-from" /></label>
        <label>To <input type="date" id="r-to" /></label>
        <button id="r-run-custom" class="btn primary">Apply</button>
      </div>
    </div>

    <div id="reports-output" class="reports-output"></div>
  `;
}

function getPeriodDates(period) {
  const now = new Date();
  let from, to;
  to = now.toISOString();

  if (period === 'daily') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    from = start.toISOString();
  } else if (period === 'weekly') {
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    from = start.toISOString();
  } else if (period === 'monthly') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    from = start.toISOString();
  } else if (period === 'yearly') {
    const start = new Date(now.getFullYear(), 0, 1);
    from = start.toISOString();
  } else {
    from = null; to = null;
  }
  return { from, to };
}

function formatPeriodLabel(period) {
  const labels = { daily: "Today", weekly: "Last 7 Days", monthly: "This Month", yearly: "This Year", custom: "Custom Range" };
  return labels[period] || period;
}

async function runReports(from, to, period) {
  const out = document.getElementById('reports-output');
  out.innerHTML = '<div class="loading-msg">Loading report data...</div>';

  const [{ data: clientsData, error }, { data: branches }] = await Promise.all([
    listClientsForAnalytics({ fromDate: from, toDate: to }),
    listBranches(),
  ]);

  if (error) { out.textContent = error.message; return; }

  const byId = Object.fromEntries((branches || []).map(b => [b.id, `${b.name} (${b.code})`]));
  const allBranchIds = (branches || []).map(b => b.id);

  const byBranch = {};
  allBranchIds.forEach(id => byBranch[id] = 0);
  (clientsData || []).forEach(c => {
    if (c.branch_id) byBranch[c.branch_id] = (byBranch[c.branch_id] || 0) + 1;
  });

  const timeline = {};
  (clientsData || []).forEach(c => {
    const d = new Date(c.created_at);
    let key;
    if (period === 'daily') {
      key = d.toLocaleTimeString([], { hour: '2-digit' }) + ':00';
    } else if (period === 'weekly' || period === 'monthly') {
      key = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } else {
      key = d.toLocaleDateString([], { month: 'short', year: 'numeric' });
    }
    timeline[key] = (timeline[key] || 0) + 1;
  });

  const total = (clientsData || []).length;
  const periodLabel = formatPeriodLabel(period);

  const branchCounts = Object.entries(byBranch).map(([id, n]) => ({ label: byId[id] || 'Unknown', n })).filter(x => x.n > 0);
  const maxCount = Math.max(1, ...branchCounts.map(x => x.n));

  const timelineEntries = Object.entries(timeline);
  const maxTimeline = Math.max(1, ...timelineEntries.map(([, n]) => n));

  const noData = total === 0;

  out.innerHTML = `
    <div class="report-summary-cards">
      <div class="stat-card">
        <div class="stat-value">${total}</div>
        <div class="stat-label">Total Registrations<br><span class="period-chip">${periodLabel}</span></div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${branchCounts.length}</div>
        <div class="stat-label">Active Branches</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${total > 0 ? Math.round(total / Math.max(1, branchCounts.length)) : 0}</div>
        <div class="stat-label">Avg per Branch</div>
      </div>
    </div>

    ${noData ? '<div class="no-data-msg">No registrations found for <strong>' + periodLabel + '</strong>.</div>' : ''}

    <div class="report-section">
      <h3>Clients by Branch</h3>
      ${branchCounts.length === 0 ? '<p class="muted">No data for this period.</p>' : `
      <div class="bar-chart-wrap">
        ${branchCounts.map(({ label, n }) => `
          <div class="bar-row">
            <div class="bar-label" title="${label}">${label}</div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${Math.round(n / maxCount * 100)}%"></div>
            </div>
            <div class="bar-value">${n}</div>
          </div>
        `).join('')}
      </div>
      `}
    </div>

    <div class="report-section">
      <h3>Registrations Over Time</h3>
      ${timelineEntries.length === 0 ? '<p class="muted">No data for this period.</p>' : `
      <div class="timeline-chart-wrap">
        <div class="timeline-bars">
          ${timelineEntries.map(([label, n]) => `
            <div class="tl-col">
              <div class="tl-bar-wrap">
                <div class="tl-bar" style="height:${Math.round(n / maxTimeline * 100)}%" title="${n} registrations">
                  <span class="tl-bar-num">${n}</span>
                </div>
              </div>
              <div class="tl-label">${label}</div>
            </div>
          `).join('')}
        </div>
      </div>
      `}
    </div>

    <div class="report-section">
      <h3>Branch Breakdown Table</h3>
      <table class="table">
        <thead><tr><th>Branch</th><th>Registrations</th><th>Share</th></tr></thead>
        <tbody>
          ${branchCounts.length === 0
            ? '<tr><td colspan="3">No data for this period.</td></tr>'
            : branchCounts.sort((a, b) => b.n - a.n).map(({ label, n }) => `
            <tr>
              <td>${label}</td>
              <td>${n}</td>
              <td>${total > 0 ? Math.round(n / total * 100) : 0}%</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;
}

let currentPeriod = 'daily';

async function runCurrentPeriod() {
  const { from, to } = getPeriodDates(currentPeriod);
  await runReports(from, to, currentPeriod);
}

function attachReportsHandlers() {
  document.querySelectorAll('.period-tab').forEach(tab => {
    tab.addEventListener('click', async () => {
      document.querySelectorAll('.period-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentPeriod = tab.dataset.period;
      const customRange = document.getElementById('r-custom-range');
      if (currentPeriod === 'custom') {
        customRange.classList.remove('hidden');
      } else {
        customRange.classList.add('hidden');
        await runCurrentPeriod();
      }
    });
  });

  document.getElementById('r-run-custom').addEventListener('click', async () => {
    const from = document.getElementById('r-from').value;
    const to = document.getElementById('r-to').value;
    if (!from || !to) { showToast('Please select both dates', 'warn'); return; }
    const fromISO = new Date(from + 'T00:00:00').toISOString();
    const toISO = new Date(to + 'T23:59:59').toISOString();
    await runReports(fromISO, toISO, 'custom');
  });

  document.getElementById('r-download-pdf').addEventListener('click', downloadReportPDF);

  runCurrentPeriod();
}

async function downloadReportPDF() {
  const out = document.getElementById('reports-output');
  if (!out || out.innerHTML.includes('Loading')) { showToast('Please wait for report to load', 'warn'); return; }

  const printWin = window.open('', '_blank');
  const periodLabel = formatPeriodLabel(currentPeriod);

  printWin.document.write(`
    <!DOCTYPE html><html><head>
    <meta charset="utf-8">
    <title>CODE Society Report - ${periodLabel}</title>
    <style>
      body { font-family: Arial, sans-serif; color: #111; background: #fff; padding: 2rem; }
      h1 { font-size: 1.5rem; margin-bottom: 0; }
      .subtitle { color: #666; margin-bottom: 1.5rem; font-size: 0.9rem; }
      h3 { margin-top: 1.5rem; border-bottom: 2px solid #16a34a; padding-bottom: 0.35rem; color: #16a34a; }
      .report-summary-cards { display: flex; gap: 1rem; margin-bottom: 1.5rem; }
      .stat-card { flex: 1; border: 1px solid #ddd; border-radius: 8px; padding: 1rem; text-align: center; }
      .stat-value { font-size: 2rem; font-weight: bold; color: #16a34a; }
      .stat-label { color: #555; font-size: 0.8rem; margin-top: 0.25rem; }
      .period-chip { background: #dcfce7; color: #166534; border-radius: 4px; padding: 1px 6px; font-size: 0.75rem; }
      .bar-chart-wrap { margin: 0.5rem 0 1rem; }
      .bar-row { display: flex; align-items: center; gap: 0.5rem; margin: 0.4rem 0; }
      .bar-label { width: 200px; font-size: 0.85rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bar-track { flex: 1; height: 18px; background: #e5e7eb; border-radius: 4px; overflow: hidden; }
      .bar-fill { height: 100%; background: #16a34a; border-radius: 4px; }
      .bar-value { width: 30px; text-align: right; font-size: 0.85rem; font-weight: bold; }
      table { width: 100%; border-collapse: collapse; margin-top: 0.5rem; }
      th, td { border: 1px solid #ddd; padding: 0.5rem 0.75rem; text-align: left; font-size: 0.9rem; }
      th { background: #f3f4f6; font-weight: 600; }
      .timeline-chart-wrap { overflow-x: auto; }
      .timeline-bars { display: flex; gap: 8px; align-items: flex-end; height: 120px; padding: 0 0 1.5rem; }
      .tl-col { display: flex; flex-direction: column; align-items: center; min-width: 40px; }
      .tl-bar-wrap { flex: 1; display: flex; align-items: flex-end; width: 100%; height: 100px; }
      .tl-bar { width: 100%; min-height: 4px; background: #16a34a; border-radius: 4px 4px 0 0; position: relative; }
      .tl-label { font-size: 0.65rem; color: #555; text-align: center; margin-top: 0.25rem; transform: rotate(-30deg); transform-origin: top center; }
      .no-data-msg { color: #666; padding: 1rem; background: #f9f9f9; border-radius: 8px; text-align: center; }
      .report-section { margin-bottom: 1.5rem; }
      @media print { body { padding: 0.5cm; } }
    </style>
    </head><body>
    <h1>CODE Society — Report</h1>
    <div class="subtitle">Period: <strong>${periodLabel}</strong> &nbsp;|&nbsp; Generated: ${new Date().toLocaleString()}</div>
    ${out.innerHTML}
    </body></html>
  `);
  printWin.document.close();
  setTimeout(() => { printWin.focus(); printWin.print(); }, 700);
}

async function initReportsView() {
  const container = document.getElementById('view-reports');
  renderReportsView(container);
  attachReportsHandlers();
}

window.initReportsView = initReportsView;
