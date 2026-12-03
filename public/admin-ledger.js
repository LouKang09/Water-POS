const ledgerMoney = value => "₱" + Number(value || 0).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const ledgerEscape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[ch]));
const ledgerNormalizeRoomUnitDisplay = value => String(value ?? "").trim().replace(/\s+/g, " ").replace(/\bUnit(?:\s+Unit)+\b/gi, "Unit").replace(/\bRoom(?:\s+Room)+\b/gi, "Room").replace(/^(?:unit\b[\s:#-]*)+/i, "").trim();
let ledgerSeriesMap = new Map();
let ledgerSeriesSortDirection = "desc";
let ledgerEditCountMap = new Map();
let ledgerSalesFilter = "all";
let ledgerSalesDateMode = "main";
let ledgerSelectedSaleIds = new Set();
let activeLedgerSaleId = null;

function manilaYmd(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function manilaDateTimeLocal(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(value));
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
}

function monthStartYmd() {
  const todayValue = manilaYmd();
  return todayValue.slice(0, 8) + "01";
}

function ensureLedgerAdminUi() {
  const nav = document.querySelector(".side-nav");
  if (nav && !nav.querySelector('[data-section="cashflow"]')) {
    const accountButton = nav.querySelector('[data-section="account"]');
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.section = "cashflow";
    button.textContent = "Cash Flow";
    if (accountButton) nav.insertBefore(button, accountButton);
    else nav.appendChild(button);
  }

  const main = document.querySelector(".admin-main");
  if (main && !document.querySelector("#cashflowSection")) {
    const section = document.createElement("section");
    section.id = "cashflowSection";
    section.className = "admin-section cashflow-page";
    section.innerHTML = `
      <div class="cashflow-page-head">
        <div>
          <p class="eyebrow">FINANCIAL RECONCILIATION</p>
          <h2>Cash Flow</h2>
        </div>
        <div class="cashflow-page-actions cashflow-no-print">
          <button id="cashFlowRefresh" type="button" class="small-button">↻ Refresh</button>
          <button id="cashFlowDownload" type="button" class="small-button"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:middle;margin-right:5px"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>Download Cash Flow</button>
          <button id="cashFlowPrint" type="button" class="primary-button">Print Cash Flow</button>
        </div>
      </div>
      <p class="cashflow-intro cashflow-no-print">
        Daily cash movement, based on actual payments received and recorded expenses.
        Unpaid and cancelled transactions are excluded. Balances are in Philippine pesos.
      </p>

      <div class="cashflow-summary cashflow-no-print">
        <div><span>Income in range</span><strong id="cashFlowSummaryIncome">₱0</strong></div>
        <div><span>Expenses in range</span><strong id="cashFlowSummaryExpenses">₱0</strong></div>
        <div><span>Reconciliation variance</span><strong id="cashFlowSummaryVariance">₱0</strong><small id="cashFlowSummaryCounted">0 day(s) counted</small></div>
        <div><span>Closing bank total</span><strong id="cashFlowSummaryBank">₱0</strong></div>
      </div>

      <div class="cashflow-forms cashflow-no-print">
        <section class="panel cashflow-opening-panel">
          <h2>Opening balances</h2>
          <p class="muted small">Petty cash opens from the previous day's Actual when available. Daily petty cash overrides still take priority; otherwise the default applies if no previous-day count exists. The bank balance carries forward, including movements before the selected range.</p>
          <form id="cashFlowSettingsForm" class="cashflow-settings-grid">
            <label class="field"><span>Default Petty Cash</span>
              <input id="defaultPettyCash" type="number" min="0" step="0.01" value="0" required>
            </label>
            <label class="field"><span>Bank Petty / Opening Balance</span>
              <input id="defaultBankPetty" type="number" min="0" step="0.01" value="0" required>
            </label>
            <button class="primary-button" type="submit">Save Balances</button>
          </form>
        </section>

        <section class="panel cashflow-entry-panel">
          <h2>Daily Cash Entry</h2>
          <p class="muted small">Choose a date or select a row below to edit that day's count and bank movements. Leave overrides blank to use the defaults.</p>
          <form id="cashFlowEntryForm">
            <div class="cashflow-entry-grid">
              <label class="field"><span>Date</span><input id="cashFlowEntryDate" type="date" required></label>
              <label class="field"><span>Petty Cash Override</span><input id="cashFlowPettyOverride" type="number" min="0" step="0.01" placeholder="Use carried value"><small>Blank uses the previous day's Actual, or the default when no actual was saved.</small></label>
              <label class="field"><span>Bank Petty Override</span><input id="cashFlowBankPettyOverride" type="number" min="0" step="0.01" placeholder="Carry forward"><small>Blank carries the previous bank balance.</small></label>
              <label class="field"><span>Actual Cash Count</span><input id="cashFlowActual" type="number" min="0" step="0.01" placeholder="Leave blank if not yet counted"></label>
              <label class="field"><span>Credit to Bank</span><input id="cashFlowCredit" type="number" min="0" step="0.01" value="0"></label>
              <label class="field"><span>Debit from Bank</span><input id="cashFlowDebit" type="number" min="0" step="0.01" value="0"></label>
            </div>
            <label class="field cashflow-note-field"><span>Note</span><input id="cashFlowNote" maxlength="500" placeholder="Optional reconciliation note"></label>
            <button class="primary-button" type="submit">Save Daily Entry</button>
          </form>
        </section>
      </div>

      <section class="panel cashflow-ledger-panel">
        <div class="cashflow-ledger-head">
          <div><h2>Cash Flow Ledger</h2><p class="muted small cashflow-no-print">Click any date to load its saved cash entry.</p></div>
          <div class="cashflow-date-range cashflow-no-print">
            <label>From <input id="cashFlowFrom" type="date"></label>
            <label>To <input id="cashFlowTo" type="date"></label>
          </div>
          <div class="cashflow-print-title"><strong>INYOU Water POS | Cash Flow</strong><span id="cashFlowPrintRange"></span></div>
        </div>
        <div class="cashflow-table-scroll">
          <table class="cashflow-table cashflow-income-table" aria-label="Cash Flow Ledger">
            <thead><tr>
              <th>Date</th><th>Petty Cash</th><th>Daily Income</th><th>Cash</th><th>Cash Txn Ct</th><th>GCash</th><th>GCash Txns</th>
              <th>Other Banks</th><th>Total Txns</th><th>Expenses</th><th>Expected Total</th>
              <th>Actual</th><th>Variance</th>
            </tr></thead>
            <tbody id="cashFlowBody"><tr><td colspan="13" class="cashflow-empty">Loading cash flow…</td></tr></tbody>
          </table>
        </div>
        <p class="muted small cashflow-no-print cashflow-ledger-note">
          Petty Cash = previous day's Actual (unless overridden; default used if missing). Expected Total = Petty Cash + Cash − Expenses. Variance = Actual − Expected Total.
        </p>
      </section>

      <section class="panel cashflow-ledger-panel cashflow-bank-panel">
        <div class="cashflow-ledger-head">
          <div><h2>Bank Ledger</h2><p class="muted small cashflow-no-print">Bank movements for the same selected date range. Click any date to edit its entry.</p></div>
        </div>
        <div class="cashflow-table-scroll">
          <table class="cashflow-table cashflow-bank-table" aria-label="Bank Ledger">
            <thead><tr>
              <th>Date</th><th>Bank Balance</th><th>Credit to Bank</th><th>Debit from Bank</th><th>Running Bank Total</th><th>Note</th>
            </tr></thead>
            <tbody id="cashFlowBankBody"><tr><td colspan="6" class="cashflow-empty">Loading bank ledger…</td></tr></tbody>
          </table>
        </div>
        <p class="muted small cashflow-no-print cashflow-ledger-note">
          Running Bank Total = Opening Bank Balance + Credits − Debits, including saved overrides.
        </p>
      </section>
    `;
    main.appendChild(section);
  }

  if (!document.querySelector("#saleEditDialog")) {
    const dialog = document.createElement("dialog");
    dialog.id = "saleEditDialog";
    dialog.className = "sale-edit-dialog";
    dialog.innerHTML = `
      <form id="saleEditForm" class="sale-edit-shell">
        <div class="sale-edit-head">
          <div><p class="eyebrow">ADMIN TRANSACTION EDIT</p><h2>Edit Sale Transaction</h2><div id="saleEditSeries" class="sale-edit-series"></div></div>
          <button id="closeSaleEdit" type="button" class="icon-button">×</button>
        </div>
        <div class="sale-edit-meta">
          <label class="field"><span>Date & Time</span><input id="saleEditDateTime" type="datetime-local" required></label>
          <label class="field"><span>Payment</span><select id="saleEditPayment"><option>Cash</option><option>GCash</option><option value="Other">Other Digital</option><option value="Pay Later">Pay Later</option></select></label>
          <label id="saleEditProviderWrap" class="field hidden"><span>Provider</span><select id="saleEditProvider"><option>Maya</option><option>MariBank</option><option>GoTyme</option><option>VYBE by BPI</option></select></label>
          <label id="saleEditReferenceWrap" class="field hidden"><span>Payment Reference</span><input id="saleEditReference" maxlength="60"></label>
          <label class="field"><span>Room / Unit</span><input id="saleEditRoom" maxlength="100" placeholder="Optional"></label>
        </div>
        <div class="sale-edit-items">
          <div class="sale-edit-items-head"><strong>Items</strong><button id="addSaleEditItem" type="button" class="small-button">+ Add Item</button></div>
          <div id="saleEditItems"></div>
        </div>
        <div id="saleEditError" class="error-text"></div>
        <div class="sale-edit-footer">
          <div class="sale-edit-total"><span>Total</span><strong id="saleEditTotal">₱0</strong></div>
          <div class="sale-edit-actions"><button id="cancelSaleEdit" type="button" class="small-button">Cancel</button><button id="saveSaleEdit" type="submit" class="primary-button">Save Changes</button></div>
        </div>
      </form>`;
    document.body.appendChild(dialog);
  }

  if (!document.querySelector("#saleHistoryDialog")) {
    const dialog = document.createElement("dialog");
    dialog.id = "saleHistoryDialog";
    dialog.className = "sale-edit-dialog sale-history-dialog";
    dialog.innerHTML = `
      <div class="sale-edit-shell">
        <div class="sale-edit-head">
          <div>
            <p class="eyebrow">TRANSACTION FOOTPRINT</p>
            <h2>Sale Edit History</h2>
            <div id="saleHistorySeries" class="sale-edit-series"></div>
          </div>
          <button id="closeSaleHistory" type="button" class="icon-button">×</button>
        </div>
        <div id="saleHistoryBody" class="sale-history-body">
          <div class="empty-state">Loading history…</div>
        </div>
      </div>`;
    document.body.appendChild(dialog);
  }

  const salesBody = document.querySelector("#salesBody");
  const salesTableWrap = salesBody?.closest(".table-wrap");
  if (salesTableWrap && !document.querySelector("#salesTransactionFilters")) {
    const filters = document.createElement("div");
    filters.id = "salesTransactionFilters";
    filters.className = "sales-transaction-filters";
    filters.innerHTML = `
      <div class="sales-mini-date-filter">
        <div class="sales-mini-date-copy">
          <strong>Transactions date</strong>
          <small>Independent from the main dashboard date filter.</small>
        </div>
        <div class="sales-mini-date-modes" role="group" aria-label="Sales transaction date mode">
          <button type="button" class="sales-date-mode active" data-sales-date-mode="main">Main Range</button>
          <button type="button" class="sales-date-mode" data-sales-date-mode="day">One Day</button>
          <button type="button" class="sales-date-mode" data-sales-date-mode="custom">Custom Range</button>
        </div>
        <div id="salesMiniDayWrap" class="sales-mini-date-input hidden">
          <label><span>Date</span><input id="salesMiniDay" type="date"></label>
        </div>
        <div id="salesMiniCustomWrap" class="sales-mini-date-custom hidden">
          <label><span>From</span><input id="salesMiniFrom" type="date"></label>
          <label><span>To</span><input id="salesMiniTo" type="date"></label>
        </div>
        <button id="applySalesMiniDate" type="button" class="small-button">Use Main Range</button>
      </div>
      <div class="sales-filter-row">
        <div class="sales-filter-buttons" role="group" aria-label="Filter sales transactions">
          <button type="button" class="sales-filter-button active" data-sales-filter="all">All</button>
          <button type="button" class="sales-filter-button" data-sales-filter="Cash">Cash</button>
          <button type="button" class="sales-filter-button" data-sales-filter="GCash">GCash</button>
          <button type="button" class="sales-filter-button" data-sales-filter="Other">Other Digital</button>
          <button type="button" class="sales-filter-button" data-sales-filter="Pay Later">Pay Later</button>
          <button type="button" class="sales-filter-button sales-filter-edited" data-sales-filter="edited">Edited</button>
        </div>
        <span id="salesFilterResult" class="sales-filter-result">Showing all transactions</span>
      </div>
      <div id="salesBulkActions" class="sales-bulk-actions hidden">
        <strong id="salesSelectedCount">0 selected</strong>
        <button id="clearSalesSelection" type="button" class="small-button">Clear</button>
        <button id="deleteSelectedSales" type="button" class="small-button sales-bulk-delete">Delete Selected</button>
      </div>`;
    salesTableWrap.parentElement.insertBefore(filters, salesTableWrap);
    const todayValue = manilaYmd();
    const mainFrom = document.querySelector("#fromDate")?.value || todayValue;
    const mainTo = document.querySelector("#toDate")?.value || todayValue;
    document.querySelector("#salesMiniDay").value = mainTo;
    document.querySelector("#salesMiniFrom").value = mainFrom;
    document.querySelector("#salesMiniTo").value = mainTo;
  }

  const salesHead = document.querySelector("#salesSection table thead tr");
  if (salesHead && !salesHead.querySelector('[data-ledger-series="true"]')) {
    const series = document.createElement("th");
    series.dataset.ledgerSeries = "true";
    series.setAttribute("aria-sort", "descending");
    series.innerHTML = '<button type="button" id="sortSalesSeries" class="ledger-series-sort" aria-label="Sort series ascending" title="Currently descending · click for ascending">Series <span class="ledger-series-sort-arrow" aria-hidden="true">↓</span></button>';
    salesHead.insertBefore(series, salesHead.firstElementChild);
    const select = document.createElement("th");
    select.dataset.ledgerSelect = "true";
    select.className = "ledger-select-cell";
    select.innerHTML = '<input id="selectAllSales" type="checkbox" aria-label="Select all visible transactions">';
    salesHead.insertBefore(select, salesHead.firstElementChild);
    const edit = document.createElement("th");
    edit.dataset.ledgerEdit = "true";
    edit.textContent = "Actions";
    salesHead.appendChild(edit);
  }

  const manualDefaultsBase = typeof manualDefaults === "function" ? manualDefaults : null;
  if (manualDefaultsBase && !window.__ledgerManualDefaultsPatched) {
    window.__ledgerManualDefaultsPatched = true;
    window.manualDefaults = function(category) {
      if (category === "Other") return { label: "", price: "" };
      return manualDefaultsBase(category);
    };
  }

  document.querySelector("#cashFlowFrom").value ||= monthStartYmd();
  document.querySelector("#cashFlowTo").value ||= manilaYmd();
  document.querySelector("#cashFlowEntryDate").value ||= manilaYmd();
}

function paymentQuantitySummary(sales) {
  const out = {
    Cash: { transactions: 0, qty: 0, amount: 0 },
    GCash: { transactions: 0, qty: 0, amount: 0 },
    Other: { transactions: 0, qty: 0, amount: 0 },
    "Pay Later": { transactions: 0, qty: 0, amount: 0 },
  };
  for (const sale of sales || []) {
    const key = sale.payment_method === "GCash" ? "GCash" : sale.payment_method === "Other" ? "Other" : sale.payment_method === "Pay Later" ? "Pay Later" : "Cash";
    out[key].transactions += 1;
    out[key].amount += Number(sale.total || 0);
    out[key].qty += (sale.items || []).reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  }
  return out;
}

function paymentAwareServiceBreakdown(sales) {
  const buckets = { Delivery: {}, "Pick-Up": {}, Overall: {} };
  for (const sale of sales || []) {
    const payment = sale.payment_method === "GCash" ? "GCash" : sale.payment_method === "Other" ? "Other" : sale.payment_method === "Pay Later" ? "PayLater" : "Cash";
    for (const item of sale.items || []) {
      if (item.category !== "Delivery" && item.category !== "Pick-Up") continue;
      const price = Number(item.unitPrice);
      const qty = Number(item.qty) || 0;
      const key = String(price);
      for (const bucketName of [item.category, "Overall"]) {
        if (!buckets[bucketName][key]) buckets[bucketName][key] = { total: 0, Cash: 0, GCash: 0, Other: 0, PayLater: 0 };
        buckets[bucketName][key].total += qty;
        buckets[bucketName][key][payment] += qty;
      }
    }
  }
  return buckets;
}

function paymentAwareBreakdownHtml(bucket) {
  const rows = Object.entries(bucket || {}).map(([price, data]) => ({ price: Number(price), ...data })).sort((a,b) => a.price-b.price);
  if (!rows.length) return '<div class="breakdown-empty">No items</div>';
  return rows.map(row => `
    <div class="breakdown-payment-row">
      <strong>₱${row.price.toLocaleString("en-PH")} × ${row.total}</strong>
      <small>Cash ${row.Cash} · GCash ${row.GCash} · Other ${row.Other} · Pay Later ${row.PayLater || 0}</small>
    </div>`).join("");
}

function renderServiceBreakdown(sales) {
  const breakdown = paymentAwareServiceBreakdown(sales);
  document.querySelector("#deliveryBreakdown").innerHTML = paymentAwareBreakdownHtml(breakdown.Delivery);
  document.querySelector("#pickupBreakdown").innerHTML = paymentAwareBreakdownHtml(breakdown["Pick-Up"]);
  document.querySelector("#overallBreakdown").innerHTML = paymentAwareBreakdownHtml(breakdown.Overall);
}

function ledgerSalesQueryDates() {
  if (ledgerSalesDateMode === "day") {
    const day = document.querySelector("#salesMiniDay")?.value || manilaYmd();
    return "from=" + encodeURIComponent(day) + "&to=" + encodeURIComponent(day);
  }
  if (ledgerSalesDateMode === "custom") {
    const from = document.querySelector("#salesMiniFrom")?.value || manilaYmd();
    const to = document.querySelector("#salesMiniTo")?.value || from;
    return "from=" + encodeURIComponent(from) + "&to=" + encodeURIComponent(to);
  }
  return queryDates();
}

function updateSalesDateModeUi() {
  document.querySelectorAll(".sales-date-mode").forEach(button => {
    const active = button.dataset.salesDateMode === ledgerSalesDateMode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  document.querySelector("#salesMiniDayWrap")?.classList.toggle("hidden", ledgerSalesDateMode !== "day");
  document.querySelector("#salesMiniCustomWrap")?.classList.toggle("hidden", ledgerSalesDateMode !== "custom");
  const apply = document.querySelector("#applySalesMiniDate");
  if (apply) apply.textContent = ledgerSalesDateMode === "main" ? "Use Main Range" : "Apply";
}

function clearSalesSelection() {
  ledgerSelectedSaleIds.clear();
  document.querySelectorAll(".ledger-sale-select").forEach(box => { box.checked = false; });
  updateSalesSelectionUi();
}

function visibleSalesRows() {
  return [...document.querySelectorAll("#salesBody tr[data-sale-id]")].filter(row => !row.hidden);
}

// Sort the full date-filtered sales set by numeric display series, not by the
// transaction date, so sorting also works for manually backdated records.
function sortSalesBySeries() {
  const body = document.querySelector("#salesBody");
  if (!body) return;
  const rows = [...body.querySelectorAll("tr[data-sale-id]")];
  if (rows.length) {
    const direction = ledgerSeriesSortDirection === "asc" ? 1 : -1;
    rows.sort((a,b) => {
      const av = Number(ledgerSeriesMap.get(a.dataset.saleId));
      const bv = Number(ledgerSeriesMap.get(b.dataset.saleId));
      const aValid = Number.isFinite(av) && av > 0;
      const bValid = Number.isFinite(bv) && bv > 0;
      if (aValid !== bValid) return aValid ? -1 : 1;
      if (!aValid) return Number(b.dataset.saleId) - Number(a.dataset.saleId);
      return direction * (av - bv) || direction * (Number(a.dataset.saleId) - Number(b.dataset.saleId));
    });
    // Appending existing rows retains their listeners, state and checkbox values.
    body.append(...rows);
  }
  const header = document.querySelector('th[data-ledger-series="true"]');
  if (header) header.setAttribute("aria-sort", ledgerSeriesSortDirection === "asc" ? "ascending" : "descending");
  const button = document.querySelector("#sortSalesSeries");
  if (button) {
    const ascending = ledgerSeriesSortDirection === "asc";
    button.querySelector(".ledger-series-sort-arrow").textContent = ascending ? "↑" : "↓";
    button.setAttribute("aria-label", "Sort series " + (ascending ? "descending" : "ascending"));
    button.title = "Currently " + (ascending ? "ascending" : "descending") + " · click for " + (ascending ? "descending" : "ascending");
  }
}

function updateSalesSelectionUi() {
  const count = ledgerSelectedSaleIds.size;
  document.querySelector("#salesBulkActions")?.classList.toggle("hidden", count === 0);
  const label = document.querySelector("#salesSelectedCount");
  if (label) label.textContent = count + " selected";
  const visible = visibleSalesRows();
  const visibleSelected = visible.filter(row => ledgerSelectedSaleIds.has(Number(row.dataset.saleId)));
  const selectAll = document.querySelector("#selectAllSales");
  if (selectAll) {
    selectAll.checked = visible.length > 0 && visibleSelected.length === visible.length;
    selectAll.indeterminate = visibleSelected.length > 0 && visibleSelected.length < visible.length;
  }
}

async function deleteSelectedSales() {
  const ids = [...ledgerSelectedSaleIds];
  if (!ids.length) return;
  if (!window.confirm("Delete " + ids.length + " selected transaction" + (ids.length === 1 ? "" : "s") + "?\n\nThey will be removed from Sales, reports, and Cash Flow. Audit footprints will be retained.")) return;
  const button = document.querySelector("#deleteSelectedSales");
  if (button) { button.disabled = true; button.textContent = "Deleting…"; }
  try {
    const result = await api("/api/admin/ledger/sales/bulk-delete", { method: "POST", body: { ids } });
    ledgerSelectedSaleIds.clear();
    toast(result.deletedCount + " transaction" + (result.deletedCount === 1 ? "" : "s") + " deleted.");
    await Promise.all([loadSummary(), loadTrend(), loadSales()]);
  } catch (error) {
    toast(error.message);
  } finally {
    if (button) { button.disabled = false; button.textContent = "Delete Selected"; }
  }
}

function applySalesTransactionFilter() {
  const rows = [...document.querySelectorAll("#salesBody tr[data-sale-id]")];
  let visible = 0;

  rows.forEach(row => {
    const method = row.dataset.paymentMethod || "";
    const editCount = Number(row.dataset.editCount || 0);
    const show =
      ledgerSalesFilter === "all" ||
      ledgerSalesFilter === method ||
      (ledgerSalesFilter === "edited" && editCount > 0);

    row.hidden = !show;
    if (show) visible += 1;
  });

  document.querySelectorAll(".sales-filter-button").forEach(button => {
    const active = button.dataset.salesFilter === ledgerSalesFilter;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  const result = document.querySelector("#salesFilterResult");
  if (result) {
    const total = rows.length;
    const label =
      ledgerSalesFilter === "all" ? "all transactions" :
      ledgerSalesFilter === "edited" ? "edited records" :
      ledgerSalesFilter === "Other" ? "Other Digital transactions" :
      ledgerSalesFilter + " transactions";
    result.textContent = "Showing " + visible + " of " + total + " · " + label;
  }
  updateSalesSelectionUi();
}

async function refreshSeriesAndEditButtons(qs = ledgerSalesQueryDates()) {
  if (!token) return;
  try {
    const seriesRows = await api("/api/admin/ledger/series?" + qs);
    ledgerSeriesMap = new Map(seriesRows.map(row => [String(row.id), row.series]));
    ledgerEditCountMap = new Map(seriesRows.map(row => [String(row.id), Number(row.editCount || 0)]));
    const trs = [...document.querySelectorAll("#salesBody tr")];
    if (!currentSales.length) {
      const td = trs[0]?.querySelector("td");
      if (td) td.colSpan = 12;
      return;
    }
    currentSales.forEach((sale, index) => {
      const tr = trs[index];
      if (!tr) return;
      const editCount = ledgerEditCountMap.get(String(sale.id)) || 0;
      tr.dataset.saleId = String(sale.id);
      tr.dataset.paymentMethod = sale.payment_method || "";
      tr.dataset.editCount = String(editCount);
      const historyBadge = editCount > 0
        ? `<span class="ledger-history-count" aria-label="${editCount} edits">${editCount > 99 ? "99+" : editCount}</span>`
        : "";

      if (tr.dataset.ledgerEnhanced === "true") {
        tr.dataset.editCount = String(editCount);
        tr.dataset.paymentMethod = sale.payment_method || "";
        const historyButton = tr.querySelector(".ledger-history-button");
        if (historyButton) {
          historyButton.querySelector(".ledger-history-count")?.remove();
          if (editCount > 0) historyButton.insertAdjacentHTML("beforeend", historyBadge);
          historyButton.title = editCount > 0 ? editCount + " edit" + (editCount === 1 ? "" : "s") : "No edits yet";
        }
        return;
      }

      tr.dataset.ledgerEnhanced = "true";
      const seriesCell = document.createElement("td");
      seriesCell.className = "ledger-series";
      seriesCell.textContent = ledgerSeriesMap.get(String(sale.id)) || "—";
      tr.insertBefore(seriesCell, tr.firstElementChild);
      const selectCell = document.createElement("td");
      selectCell.className = "ledger-select-cell";
      selectCell.innerHTML = '<input class="ledger-sale-select" type="checkbox" data-id="' + sale.id + '" aria-label="Select transaction">';
      tr.insertBefore(selectCell, tr.firstElementChild);
      const editCell = document.createElement("td");
      editCell.innerHTML = `
        <div class="ledger-action-group">
          <button type="button" class="small-button ledger-edit-button" data-id="${sale.id}">Edit</button>
          <button type="button" class="small-button ledger-history-button" data-id="${sale.id}" title="${editCount > 0 ? editCount + " edit" + (editCount === 1 ? "" : "s") : "No edits yet"}">History${historyBadge}</button>
          <button type="button" class="small-button ledger-delete-button" data-id="${sale.id}">Delete</button>
        </div>`;
      tr.appendChild(editCell);
    });
    document.querySelectorAll(".ledger-sale-select").forEach(box => {
      box.addEventListener("change", () => {
        const id = Number(box.dataset.id);
        if (box.checked) ledgerSelectedSaleIds.add(id);
        else ledgerSelectedSaleIds.delete(id);
        updateSalesSelectionUi();
      });
    });
    document.querySelectorAll(".ledger-edit-button").forEach(button => button.addEventListener("click", () => openSaleEdit(button.dataset.id)));
    document.querySelectorAll(".ledger-history-button").forEach(button => button.addEventListener("click", () => openSaleHistory(button.dataset.id)));
    document.querySelectorAll(".ledger-delete-button").forEach(button => button.addEventListener("click", () => deleteSaleTransaction(button.dataset.id)));
    sortSalesBySeries();
    applySalesTransactionFilter();
  } catch (error) {
    console.warn("Unable to load sales series", error);
  }
}

const ledgerBaseLoadSales = typeof loadSales === "function" ? loadSales : null;
if (ledgerBaseLoadSales) {
  window.loadSales = async function() {
    const qs = ledgerSalesQueryDates();
    ledgerSelectedSaleIds.clear();

    if (ledgerSalesDateMode === "main") {
      await ledgerBaseLoadSales(qs);
    } else {
      const mainRows = await api("/api/admin/sales?" + queryDates());
      renderServiceBreakdown(mainRows);
      await ledgerBaseLoadSales(qs, { skipBreakdown: true });
    }

    await refreshSeriesAndEditButtons(qs);
  };
}

function historyDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Manila"
  });
}

function snapshotItemText(snapshot) {
  const items = snapshot?.items || [];
  return items.length
    ? items.map(item => `${Number(item.qty)}× ${ledgerEscape(item.label)} @ ${ledgerMoney(item.unitPrice)}`).join("<br>")
    : "—";
}

function snapshotCard(snapshot, title, meta = "") {
  if (!snapshot) return "";
  const payment = snapshot.payment_provider || snapshot.payment_method || "—";
  const status = snapshot.payment_status || "paid";
  return `
    <article class="sale-history-card">
      <div class="sale-history-card-head">
        <div><strong>${ledgerEscape(title)}</strong>${meta ? `<small>${ledgerEscape(meta)}</small>` : ""}</div>
        <span class="badge">${ledgerEscape(status)}</span>
      </div>
      <div class="sale-history-grid">
        <div><span>Transaction Date</span><strong>${ledgerEscape(historyDate(snapshot.created_at))}</strong></div>
        <div><span>Cash Flow / Paid Date</span><strong>${ledgerEscape(snapshot.paid_at ? historyDate(snapshot.paid_at) : "Unpaid")}</strong></div>
        <div><span>Payment</span><strong>${ledgerEscape(payment)}</strong></div>
        <div><span>Total</span><strong>${ledgerMoney(snapshot.total)}</strong></div>
        <div><span>Room / Unit</span><strong>${ledgerEscape(ledgerNormalizeRoomUnitDisplay(snapshot.delivery_room_unit) || "—")}</strong></div>
        <div><span>Reference</span><strong>${ledgerEscape(snapshot.payment_reference || "—")}</strong></div>
      </div>
      <div class="sale-history-items"><span>Items</span><div>${snapshotItemText(snapshot)}</div></div>
    </article>`;
}

function snapshotChanges(before, after) {
  if (!before || !after) return [];
  const changes = [];
  const add = (label, a, b) => {
    const av = String(a ?? "");
    const bv = String(b ?? "");
    if (av !== bv) changes.push(label);
  };
  add("Transaction date", before.created_at, after.created_at);
  add("Paid date", before.paid_at, after.paid_at);
  add("Payment", before.payment_method, after.payment_method);
  add("Provider", before.payment_provider, after.payment_provider);
  add("Reference", before.payment_reference, after.payment_reference);
  add("Room / Unit", before.delivery_room_unit, after.delivery_room_unit);
  add("Total", before.total, after.total);
  add("Items", JSON.stringify(before.items || []), JSON.stringify(after.items || []));
  return changes;
}

async function openSaleHistory(id) {
  const dialog = document.querySelector("#saleHistoryDialog");
  const body = document.querySelector("#saleHistoryBody");
  body.innerHTML = '<div class="empty-state">Loading history…</div>';
  dialog.showModal();
  try {
    const data = await api("/api/admin/ledger/sales/" + id + "/history");
    document.querySelector("#saleHistorySeries").textContent =
      (data.series ? "Series " + data.series : "Transaction") +
      (data.transactionRef ? " · " + data.transactionRef : "");

    const history = data.history || [];
    if (!history.length) {
      if (Number(data.editCount || 0) > 0) {
        body.innerHTML = `
          <div class="sale-history-empty legacy-edit-notice">
            <strong>${Number(data.editCount)} earlier edit${Number(data.editCount) === 1 ? "" : "s"} detected</strong>
            <p>This record was changed before detailed audit snapshots were enabled. The current record is shown below; the older pre-edit values cannot be fully reconstructed.</p>
            ${snapshotCard(data.current, "Current Record")}
          </div>`;
      } else {
        body.innerHTML = `
          <div class="sale-history-empty">
            <strong>No edits yet</strong>
            <p>This transaction is still in its original recorded state.</p>
            ${snapshotCard(data.current, "Current / Original Record")}
          </div>`;
      }
      return;
    }

    const cards = [];
    if (Number(data.legacyEditCount || 0) > 0) {
      cards.push(`
        <div class="legacy-edit-banner">
          <strong>${Number(data.legacyEditCount)} earlier edit${Number(data.legacyEditCount) === 1 ? "" : "s"} detected before detailed history tracking</strong>
          <span>Later edits below include complete before/after snapshots.</span>
        </div>`);
    }
    const original = history[0]?.before_snapshot;
    if (original) cards.push(snapshotCard(original, "Original Record", "Before the first Admin edit"));

    let editNo = 0;
    for (const entry of history) {
      if (entry.action === "edit" && entry.after_snapshot) {
        editNo += 1;
        const changed = snapshotChanges(entry.before_snapshot, entry.after_snapshot);
        cards.push(snapshotCard(
          entry.after_snapshot,
          "Edit " + editNo,
          historyDate(entry.changed_at) + (changed.length ? " · Changed: " + changed.join(", ") : "")
        ));
      } else if (entry.action === "delete") {
        cards.push(snapshotCard(entry.before_snapshot, "Deleted Record", historyDate(entry.changed_at)));
      }
    }
    body.innerHTML = cards.join("");
  } catch (error) {
    body.innerHTML = '<div class="error-text">' + ledgerEscape(error.message) + '</div>';
  }
}

async function deleteSaleTransaction(id) {
  const sale = currentSales.find(row => String(row.id) === String(id));
  const series = ledgerSeriesMap.get(String(id)) || "";
  const description = [
    series ? "Series " + series : "",
    sale?.transaction_ref || ""
  ].filter(Boolean).join(" · ");

  const confirmed = window.confirm(
    "Delete this sale transaction" + (description ? "\n\n" + description : "") +
    "?\n\nThis removes it from Sales, reports, and Cash Flow. An audit footprint will be retained."
  );
  if (!confirmed) return;

  try {
    const result = await api("/api/admin/ledger/sales/" + id, { method: "DELETE" });
    toast("Deleted " + (result.series ? "Series " + result.series : "sale transaction") + ".");
    await Promise.all([loadSummary(), loadTrend(), loadSales()]);
  } catch (error) {
    toast(error.message);
  }
}

function saleEditPaymentFields() {
  const method = document.querySelector("#saleEditPayment").value;
  const noReference = method === "Cash" || method === "Pay Later";
  document.querySelector("#saleEditProviderWrap").classList.toggle("hidden", method !== "Other");
  document.querySelector("#saleEditReferenceWrap").classList.toggle("hidden", noReference);
  if (noReference) document.querySelector("#saleEditReference").value = "";
}

function saleEditItemRow(item = {}) {
  const row = document.createElement("div");
  row.className = "sale-edit-item";
  row.innerHTML = `
    <label><span>Category</span><select class="sale-edit-category"><option>Delivery</option><option>Pick-Up</option><option>New</option><option>Used</option><option>Retail</option><option>Other</option></select></label>
    <label><span>Label</span><input class="sale-edit-label" maxlength="120" required value="${ledgerEscape(item.label || "")}"></label>
    <label><span>Unit Price</span><input class="sale-edit-price" type="number" min="0.01" step="0.01" required value="${Number(item.unitPrice ?? item.unit_price ?? 0) || ""}"></label>
    <label><span>Qty</span><input class="sale-edit-qty" type="number" min="1" max="1000" step="1" required value="${Number(item.qty || 1)}"></label>
    <button type="button" class="sale-edit-remove">×</button>`;
  row.querySelector(".sale-edit-category").value = item.category || "Other";
  row.querySelector(".sale-edit-remove").addEventListener("click", () => {
    if (document.querySelectorAll(".sale-edit-item").length <= 1) return toast("A transaction needs at least one item.");
    row.remove();
    updateSaleEditTotal();
  });
  row.addEventListener("input", updateSaleEditTotal);
  return row;
}

function updateSaleEditTotal() {
  const total = [...document.querySelectorAll(".sale-edit-item")].reduce((sum, row) => {
    return sum + (Number(row.querySelector(".sale-edit-price").value) || 0) * (Number(row.querySelector(".sale-edit-qty").value) || 0);
  }, 0);
  document.querySelector("#saleEditTotal").textContent = ledgerMoney(total);
}

async function openSaleEdit(id) {
  try {
    const sale = await api("/api/admin/ledger/sales/" + id);
    activeLedgerSaleId = Number(id);
    document.querySelector("#saleEditSeries").textContent = `Series ${sale.series} · ${sale.transaction_ref}`;
    document.querySelector("#saleEditDateTime").value = manilaDateTimeLocal(sale.created_at);
    document.querySelector("#saleEditPayment").value = sale.payment_method;
    document.querySelector("#saleEditProvider").value = sale.payment_provider || "Maya";
    document.querySelector("#saleEditReference").value = sale.payment_reference || "";
    document.querySelector("#saleEditRoom").value = ledgerNormalizeRoomUnitDisplay(sale.delivery_room_unit || "");
    const list = document.querySelector("#saleEditItems");
    list.innerHTML = "";
    (sale.items || []).forEach(item => list.appendChild(saleEditItemRow(item)));
    if (!sale.items?.length) list.appendChild(saleEditItemRow());
    document.querySelector("#saleEditError").textContent = "";
    saleEditPaymentFields();
    updateSaleEditTotal();
    document.querySelector("#saleEditDialog").showModal();
  } catch (error) { toast(error.message); }
}

function collectSaleEditItems() {
  return [...document.querySelectorAll(".sale-edit-item")].map(row => ({
    category: row.querySelector(".sale-edit-category").value,
    label: row.querySelector(".sale-edit-label").value.trim(),
    unitPrice: row.querySelector(".sale-edit-price").value,
    qty: row.querySelector(".sale-edit-qty").value,
  }));
}

async function saveSaleEdit(event) {
  event.preventDefault();
  const roomInput = document.querySelector("#saleEditRoom");
  if (roomInput) roomInput.value = ledgerNormalizeRoomUnitDisplay(roomInput.value);
  if (!activeLedgerSaleId) return;
  const button = document.querySelector("#saveSaleEdit");
  const error = document.querySelector("#saleEditError");
  error.textContent = "";
  button.disabled = true;
  button.textContent = "Saving…";
  try {
    const method = document.querySelector("#saleEditPayment").value;
    const result = await api("/api/admin/ledger/sales/" + activeLedgerSaleId, {
      method: "PATCH",
      body: {
        dateTime: document.querySelector("#saleEditDateTime").value,
        paymentMethod: method,
        paymentProvider: method === "Other" ? document.querySelector("#saleEditProvider").value : null,
        paymentReference: document.querySelector("#saleEditReference").value.trim(),
        roomUnit: document.querySelector("#saleEditRoom").value.trim(),
        items: collectSaleEditItems(),
      }
    });
    document.querySelector("#saleEditDialog").close();
    activeLedgerSaleId = null;
    toast(
      "Series " + result.series + " updated." +
      (result.settlementDatePreserved ? " Pay Later settlement date was preserved." : "")
    );
    await Promise.all([loadSummary(), loadTrend(), loadSales()]);
  } catch (err) {
    error.textContent = err.message;
  } finally {
    button.disabled = false;
    button.textContent = "Save Changes";
  }
}

async function printSalesReport(period) {
  const range = reportRange(period);
  const qs = "from=" + encodeURIComponent(range.from) + "&to=" + encodeURIComponent(range.to);
  try {
    const [summary, sales, seriesRows] = await Promise.all([
      api("/api/admin/summary?" + qs),
      api("/api/admin/sales?" + qs),
      api("/api/admin/ledger/series?" + qs),
    ]);
    const seriesMap = new Map(seriesRows.map(row => [String(row.id), row.series]));
    const payments = paymentQuantitySummary(sales);
    const breakdown = paymentAwareServiceBreakdown(sales);

    const serviceBox = (title, bucket) => {
      const rows = Object.entries(bucket || {}).map(([price, data]) => ({ price: Number(price), ...data })).sort((a,b) => a.price-b.price);
      return `<div class="print-service-box"><h3>${title}</h3>${rows.length ? rows.map(row => `<div><span>₱${row.price.toLocaleString("en-PH")} × ${row.total}</span><strong>Cash ${row.Cash} · GCash ${row.GCash} · Other ${row.Other} · Pay Later ${row.PayLater || 0}</strong></div>`).join("") : '<div class="print-no-data">No items</div>'}</div>`;
    };

    const paymentRows = ["Cash", "GCash", "Other", "Pay Later"].map(name => {
      const row = payments[name];
      return `<tr><td>${name === "Other" ? "Other Digital" : name}</td><td class="num">${row.transactions}</td><td class="num">${row.qty}</td><td class="num">${ledgerMoney(row.amount)}</td></tr>`;
    }).join("");

    const saleRows = sales.map(sale => `<tr>
      <td>${ledgerEscape(seriesMap.get(String(sale.id)) || "—")}</td>
      <td>${ledgerEscape(fmtDate(sale.created_at))}</td>
      <td>${ledgerEscape(sale.transaction_ref)}</td>
      <td>${ledgerEscape(ledgerNormalizeRoomUnitDisplay(sale.delivery_room_unit) || "—")}</td>
      <td>${(sale.items || []).map(item => `${Number(item.qty)}× ${ledgerEscape(item.label)}`).join("<br>")}</td>
      <td>${ledgerEscape(sale.payment_provider || sale.payment_method)}</td>
      <td class="num">${ledgerMoney(sale.total)}</td>
    </tr>`).join("");

    document.querySelector("#printReport").innerHTML = `<div class="print-report-inner">
      <div class="print-report-head"><div><div class="print-kicker">WATER POS</div><h1>${ledgerEscape(range.label)} Sales Report</h1><p>${displayDate(range.from)}${range.from === range.to ? "" : " – " + displayDate(range.to)}</p></div><div class="print-generated">Printed ${new Date().toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" })}</div></div>
      <div class="print-summary-grid">
        <div><span>Total Sales</span><strong>${ledgerMoney(summary.sales)}</strong></div><div><span>Cash</span><strong>${ledgerMoney(summary.cash)}</strong></div><div><span>GCash</span><strong>${ledgerMoney(summary.gcash)}</strong></div><div><span>Other Digital</span><strong>${ledgerMoney(summary.other)}</strong></div><div><span>Expenses</span><strong>${ledgerMoney(summary.expenses)}</strong></div><div><span>Net</span><strong>${ledgerMoney(summary.net)}</strong></div>
      </div>
      <h2>Payment Mode Quantity</h2>
      <div class="print-payment-breakdown"><table><thead><tr><th>Payment</th><th>Transactions</th><th>Item Qty</th><th>Sales</th></tr></thead><tbody>${paymentRows}</tbody></table></div>
      <h2>Service Quantity Breakdown</h2>
      <div class="print-service-grid">${serviceBox("Delivery", breakdown.Delivery)}${serviceBox("Pick-Up", breakdown["Pick-Up"])}${serviceBox("Overall", breakdown.Overall)}</div>
      <h2>Transactions</h2>
      <table class="print-table"><thead><tr><th>Series</th><th>Date</th><th>Transaction</th><th>Room / Unit</th><th>Items</th><th>Payment</th><th class="num">Total</th></tr></thead><tbody>${saleRows || '<tr><td colspan="7">No sales for this period.</td></tr>'}</tbody></table>
    </div>`;
    document.body.classList.add("printing-report");
    const cleanup = () => document.body.classList.remove("printing-report");
    window.addEventListener("afterprint", cleanup, { once: true });
    setTimeout(() => window.print(), 80);
  } catch (error) { toast(error.message); }
}

function cashFlowVarianceClass(value) {
  if (value == null || Number(value) === 0) return "";
  return Number(value) > 0 ? "cashflow-positive" : "cashflow-negative";
}

function setCashFlowSelectedDate(date) {
  document.querySelectorAll(".cashflow-table tbody tr[data-cashflow-date]").forEach(row => {
    row.classList.toggle("cashflow-selected", row.dataset.cashflowDate === date);
  });
}

async function loadCashFlowEntry(date = document.querySelector("#cashFlowEntryDate")?.value) {
  if (!date || !token) return;
  try {
    const entry = await api("/api/admin/cash-flow/entry/" + encodeURIComponent(date));
    document.querySelector("#cashFlowEntryDate").value = date;
    document.querySelector("#cashFlowPettyOverride").value = entry.pettyCashOverride == null ? "" : entry.pettyCashOverride;
    document.querySelector("#cashFlowBankPettyOverride").value = entry.bankPettyOverride == null ? "" : entry.bankPettyOverride;
    document.querySelector("#cashFlowActual").value = entry.actual == null ? "" : entry.actual;
    document.querySelector("#cashFlowCredit").value = entry.creditToBank ?? 0;
    document.querySelector("#cashFlowDebit").value = entry.debitFromBank ?? 0;
    document.querySelector("#cashFlowNote").value = entry.note || "";
    setCashFlowSelectedDate(date);
  } catch (error) { toast(error.message); }
}

function bindCashFlowRows() {
  document.querySelectorAll(".cashflow-table tbody tr[data-cashflow-date]").forEach(row => {
    row.addEventListener("click", () => loadCashFlowEntry(row.dataset.cashflowDate));
  });
}

async function loadCashFlow() {
  if (!token) return;
  const from = document.querySelector("#cashFlowFrom").value || monthStartYmd();
  const to = document.querySelector("#cashFlowTo").value || manilaYmd();
  if (from > to) return toast("Cash Flow From date cannot be after To date.");

  try {
    const data = await api("/api/admin/cash-flow?from=" + encodeURIComponent(from) + "&to=" + encodeURIComponent(to));
    const petty = document.querySelector("#defaultPettyCash");
    const bank = document.querySelector("#defaultBankPetty");
    if (petty && document.activeElement !== petty) petty.value = data.defaultPettyCash;
    if (bank && document.activeElement !== bank) bank.value = data.defaultBankPetty;

    const rows = data.rows || [];
    const total = field => rows.reduce((sum, row) => sum + Number(row[field] || 0), 0);
    const variance = rows.reduce((sum, row) => sum + Number(row.variance || 0), 0);
    const counted = rows.filter(row => row.actual != null).length;
    const closingBank = rows.length ? Number(rows[rows.length - 1].runningBankTotal || 0) : 0;

    document.querySelector("#cashFlowSummaryIncome").textContent = ledgerMoney(total("dailyIncome"));
    document.querySelector("#cashFlowSummaryExpenses").textContent = ledgerMoney(total("expenses"));
    const varianceEl = document.querySelector("#cashFlowSummaryVariance");
    varianceEl.textContent = ledgerMoney(variance);
    varianceEl.classList.toggle("cashflow-negative", variance < 0);
    varianceEl.classList.toggle("cashflow-positive", variance > 0);
    document.querySelector("#cashFlowSummaryCounted").textContent = counted + " day(s) counted";
    document.querySelector("#cashFlowSummaryBank").textContent = ledgerMoney(closingBank);
    document.querySelector("#cashFlowPrintRange").textContent = data.from + " to " + data.to;

    const selected = document.querySelector("#cashFlowEntryDate")?.value || "";
    const cashBody = document.querySelector("#cashFlowBody");
    cashBody.innerHTML = rows.length ? rows.map(row => `<tr data-cashflow-date="${ledgerEscape(row.date)}" class="${row.date === selected ? "cashflow-selected" : ""}" title="Edit cash entry for ${ledgerEscape(row.date)}">
      <td><strong>${ledgerEscape(row.date)}</strong></td>
      <td title="${ledgerEscape(row.pettyCashSource === "override" ? "Daily petty cash override" : row.pettyCashSource === "previous_actual" ? "Previous day's Actual (" + row.pettyCashPreviousDate + ")" : "Default petty cash (no previous-day Actual)")}" >${ledgerMoney(row.pettyCash)}</td><td>${ledgerMoney(row.dailyIncome)}</td>
      <td>${ledgerMoney(row.cash)}</td><td>${Number(row.cashTxns || 0)}</td><td>${ledgerMoney(row.gcash)}</td><td>${row.gcashTxns}</td>
      <td>${ledgerMoney(row.other)}</td><td>${row.transactionCount}</td>
      <td>${ledgerMoney(row.expenses)}</td><td><strong>${ledgerMoney(row.expectedTotal)}</strong></td>
      <td>${row.actual == null ? '<span class="muted-value">—</span>' : ledgerMoney(row.actual)}</td>
      <td class="${cashFlowVarianceClass(row.variance)}">${row.variance == null ? "—" : ledgerMoney(row.variance)}</td>
    </tr>`).join("") : '<tr><td colspan="13" class="cashflow-empty">No cash flow records for this range.</td></tr>';

    // Range totals are flows, not carried daily balances.
    if (rows.length) {
      const footer = document.createElement("tr");
      footer.className = "cashflow-total";
      footer.innerHTML = `<td>TOTAL</td><td>—</td><td>${ledgerMoney(total("dailyIncome"))}</td><td>${ledgerMoney(total("cash"))}</td><td>—</td><td>${ledgerMoney(total("gcash"))}</td><td>—</td><td>—</td><td>—</td><td>${ledgerMoney(total("expenses"))}</td><td>—</td><td>—</td><td>—</td>`;
      for (const cell of footer.cells) {
        Object.assign(cell.style, {background:"#e0f2e9", color:"#174d3d", fontWeight:"800", borderTop:"2px solid #168561", borderBottom:"2px solid #168561"});
      }
      cashBody.appendChild(footer);
    }

    const bankBody = document.querySelector("#cashFlowBankBody");
    bankBody.innerHTML = rows.length ? rows.map(row => `<tr data-cashflow-date="${ledgerEscape(row.date)}" class="${row.date === selected ? "cashflow-selected" : ""}" title="Edit bank entry for ${ledgerEscape(row.date)}">
      <td><strong>${ledgerEscape(row.date)}</strong></td>
      <td><strong>${ledgerMoney(row.bankPetty)}</strong>${row.bankPettyOverride == null ? "" : '<small>Override</small>'}</td>
      <td>${ledgerMoney(row.creditToBank)}</td><td>${ledgerMoney(row.debitFromBank)}</td>
      <td><strong>${ledgerMoney(row.runningBankTotal)}</strong></td>
      <td class="cashflow-note" title="${ledgerEscape(row.note || "")}">${ledgerEscape(row.note || "—")}</td>
    </tr>`).join("") : '<tr><td colspan="6" class="cashflow-empty">No bank ledger records for this range.</td></tr>';

    bindCashFlowRows();
    if (typeof markAdminRefreshed === "function") markAdminRefreshed();
  } catch (error) { toast(error.message); }
}

async function saveCashFlowSettings(event) {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button[type=submit]");
  if (button) { button.disabled = true; button.textContent = "Saving…"; }
  try {
    const result = await api("/api/admin/cash-flow/settings", {
      method: "PATCH",
      body: {
        defaultPettyCash: document.querySelector("#defaultPettyCash").value,
        defaultBankPetty: document.querySelector("#defaultBankPetty").value,
      }
    });
    document.querySelector("#defaultPettyCash").value = result.defaultPettyCash;
    document.querySelector("#defaultBankPetty").value = result.defaultBankPetty;
    toast("Petty cash and opening bank balance saved.");
    await loadCashFlow();
  } catch (error) { toast(error.message); }
  finally {
    if (button) { button.disabled = false; button.textContent = "Save Balances"; }
  }
}

async function saveCashFlowEntry(event) {
  event.preventDefault();
  const date = document.querySelector("#cashFlowEntryDate").value;
  const button = event.currentTarget.querySelector("button[type=submit]");
  if (button) { button.disabled = true; button.textContent = "Saving…"; }
  try {
    await api("/api/admin/cash-flow/" + encodeURIComponent(date), {
      method: "PUT",
      body: {
        pettyCashOverride: document.querySelector("#cashFlowPettyOverride").value,
        bankPettyOverride: document.querySelector("#cashFlowBankPettyOverride").value,
        actual: document.querySelector("#cashFlowActual").value,
        creditToBank: document.querySelector("#cashFlowCredit").value,
        debitFromBank: document.querySelector("#cashFlowDebit").value,
        note: document.querySelector("#cashFlowNote").value,
      }
    });
    toast("Daily cash entry saved for " + date + ".");
    await loadCashFlow();
    await loadCashFlowEntry(date);
  } catch (error) { toast(error.message); }
  finally {
    if (button) { button.disabled = false; button.textContent = "Save Daily Entry"; }
  }
}

// Generate a landscape A4 PDF locally, without external scripts or print dialogs.
function cashFlowPdf(data, from, to) {
  const rows = data.rows || [];
  const W=842,H=595, margin=28, width=W-2*margin;
  const pages=[];
  let ops=[], y=0;
  const ascii = v => String(v ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/₱/g,"PHP ").replace(/[–—]/g,"-").replace(/[^\x20-\x7e]/g,"?");
  const escape = v => ascii(v).replace(/([\\()])/g,"\\$1");
  const text = (v,x,top,size=8,bold=false,color="0.12 0.22 0.26") => {
    ops.push(color+" rg BT /"+(bold?"F2":"F1")+" "+size+" Tf 1 0 0 1 "+x.toFixed(2)+" "+(H-top).toFixed(2)+" Tm ("+escape(v)+") Tj ET");
  };
  const rect=(x,top,w,h,color)=>ops.push(color+" rg "+x+" "+(H-top-h)+" "+w+" "+h+" re f");
  const line=(top,color="0.85 0.89 0.90")=>ops.push(color+" RG 0.5 w "+margin+" "+(H-top)+" m "+(W-margin)+" "+(H-top)+" l S");
  function finish(){ if(!ops.length)return; line(H-32);text("INYOU Water POS  |  Cash Flow Report",margin,H-17,8);text("Page "+(pages.length+1),W-75,H-17,8);pages.push(ops.join("\n"));ops=[]; }
  function page(title){finish();text("INYOU Water POS",margin,34,18,true);text("Cash Flow Report  |  "+from+" to "+to+"  |  PHP",margin,52,10);text(title,margin,80,12,true);y=94;}
  const money=n=>n==null?"-":Number(n).toFixed(2);
  const total=f=>money(rows.reduce((s,r)=>s+Number(r[f]||0),0));
  function table(title, headers, widths, records, note){
    page(title);
    const scale=width/widths.reduce((a,b)=>a+b,0);
    const cols=widths.map(w=>w*scale);
    function header(){rect(margin,y,width,28,"0.91 0.95 0.95");let x=margin;headers.forEach((h,i)=>{h.split("|").forEach((s,j)=>text(s,x+4,y+11+j*9,7,true));x+=cols[i];});y+=28;}
    header();
    for(const record of records){
      const isTotal=record[0]==="TOTAL";
      const cells=record.map((v,i)=>{const s=ascii(v);const max=Math.max(1,Math.floor((cols[i]-8)/4.5));return s.length>max?s.match(new RegExp(".{1,"+max+"}","g")):[s];});
      const rowHeight=Math.max(21,Math.max(...cells.map(a=>a.length))*10+9);
      if(y+rowHeight>H-61){page(title+" (continued)");header();}
      if(isTotal)rect(margin,y,width,rowHeight,"0.88 0.95 0.91");
      let x=margin;
      cells.forEach((a,i)=>{a.forEach((s,j)=>text(s,x+4,y+13+j*10,8,isTotal));x+=cols[i];});
      y+=rowHeight;line(y,isTotal?"0.09 0.52 0.38":undefined);
    }
    if(y+25>H-40)page(title+" (continued)");
    text(note,margin,y+18,8);
  }
  table("Cash Flow Ledger",["Date","Petty|Cash","Daily|Income","Cash","Cash|Txn Ct","GCash","GCash|Txns","Other|Banks","Total|Txns","Expenses","Expected|Total","Actual","Variance"],[72,59,65,60,40,59,40,59,40,61,65,60,60],[
    ...rows.map(r=>[r.date,money(r.pettyCash),money(r.dailyIncome),money(r.cash),Number(r.cashTxns||0),money(r.gcash),Number(r.gcashTxns||0),money(r.other),Number(r.transactionCount||0),money(r.expenses),money(r.expectedTotal),money(r.actual),money(r.variance)]),
    ["TOTAL","-",total("dailyIncome"),total("cash"),"-",total("gcash"),"-","-","-",total("expenses"),"-","-","-"]
  ],"Expected Total = Petty Cash + Cash - Expenses. Variance = Actual - Expected Total.");
  table("Bank Ledger",["Date","Bank Balance","Credit to Bank","Debit from Bank","Running Bank Total","Note"],[80,110,110,110,120,256],rows.map(r=>[r.date,money(r.bankPetty),money(r.creditToBank),money(r.debitFromBank),money(r.runningBankTotal),r.note||"-"]),"Running Bank Total = Opening Bank Balance + Credits - Debits, including saved overrides.");
  finish();
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"];
  const kids=[];
  for(const stream of pages){const id=objects.length+1;kids.push(id+" 0 R");objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents "+(id+1)+" 0 R >>");objects.push("<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream");}
  objects[1]="<< /Type /Pages /Count "+kids.length+" /Kids ["+kids.join(" ")+"] >>";
  let pdf="%PDF-1.4\n";const offsets=[0];
  objects.forEach((o,i)=>{offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+o+"\nendobj\n";});
  const xref=pdf.length;pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  return new Blob([pdf],{type:"application/pdf"});
}

async function downloadCashFlow() {
  const button=document.querySelector("#cashFlowDownload");
  const from=document.querySelector("#cashFlowFrom").value||monthStartYmd();
  const to=document.querySelector("#cashFlowTo").value||manilaYmd();
  if(from>to)return toast("Cash Flow From date cannot be after To date.");
  if(button)button.disabled=true;
  try{
    const data=await api("/api/admin/cash-flow?from="+encodeURIComponent(from)+"&to="+encodeURIComponent(to));
    if(!data.rows?.length)return toast("No cash flow records to download.");
    const url=URL.createObjectURL(cashFlowPdf(data,data.from||from,data.to||to));
    const link=document.createElement("a");
    link.href=url;link.download="Water-POS-Cash-Flow-"+from+"-to-"+to+".pdf";
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(error){toast(error.message);}
  finally{if(button)button.disabled=false;}
}

function printCashFlow() {
  const rows = document.querySelectorAll("#cashFlowBody tr[data-cashflow-date]");
  if (!rows.length) return toast("No cash flow records to print.");
  document.body.classList.add("cashflow-printing");
  const cleanup = () => document.body.classList.remove("cashflow-printing");
  window.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(() => window.print(), 60);
}
function bindLedgerUi() {
  ensureLedgerAdminUi();

  const baseTitle = typeof adminSectionTitle === "function" ? adminSectionTitle : null;
  if (baseTitle && !window.__ledgerTitlePatched) {
    window.__ledgerTitlePatched = true;
    window.adminSectionTitle = section => section === "cashflow" ? "Cash Flow" : baseTitle(section);
  }
  const baseRefreshSection = typeof refreshAdminSection === "function" ? refreshAdminSection : null;
  if (baseRefreshSection && !window.__ledgerRefreshPatched) {
    window.__ledgerRefreshPatched = true;
    window.refreshAdminSection = async function(section = adminActiveSection, silent = false) {
      if (section === "cashflow") {
        try { await loadCashFlow(); } catch (error) { if (!silent) toast(error.message); }
        return;
      }
      return baseRefreshSection(section, silent);
    };
  }

  document.querySelector("#cashFlowSettingsForm")?.addEventListener("submit", saveCashFlowSettings);
  document.querySelector("#cashFlowEntryForm")?.addEventListener("submit", saveCashFlowEntry);
  document.querySelector("#cashFlowRefresh")?.addEventListener("click", loadCashFlow);
  document.querySelector("#cashFlowDownload")?.addEventListener("click", downloadCashFlow);
  document.querySelector("#cashFlowPrint")?.addEventListener("click", printCashFlow);
  document.querySelector("#cashFlowFrom")?.addEventListener("change", loadCashFlow);
  document.querySelector("#cashFlowTo")?.addEventListener("change", loadCashFlow);
  document.querySelector("#cashFlowEntryDate")?.addEventListener("change", event => loadCashFlowEntry(event.currentTarget.value));
  document.querySelector('[data-section="cashflow"]')?.addEventListener("click", () => setTimeout(async () => {
    await loadCashFlow();
    await loadCashFlowEntry(document.querySelector("#cashFlowEntryDate")?.value || manilaYmd());
  }, 0));

  document.querySelectorAll(".sales-filter-button").forEach(button => {
    button.addEventListener("click", () => {
      ledgerSalesFilter = button.dataset.salesFilter || "all";
      clearSalesSelection();
      applySalesTransactionFilter();
    });
  });
  document.querySelectorAll(".sales-date-mode").forEach(button => {
    button.addEventListener("click", () => {
      ledgerSalesDateMode = button.dataset.salesDateMode || "main";
      updateSalesDateModeUi();
    });
  });
  updateSalesDateModeUi();

  document.querySelector("#applySalesMiniDate")?.addEventListener("click", async () => {
    if (ledgerSalesDateMode === "custom") {
      const from = document.querySelector("#salesMiniFrom")?.value;
      const to = document.querySelector("#salesMiniTo")?.value;
      if (!from || !to) return toast("Choose both Sales transaction dates.");
      if (from > to) return toast("Sales transaction From date cannot be after To date.");
    }
    if (ledgerSalesDateMode === "day" && !document.querySelector("#salesMiniDay")?.value) return toast("Choose a Sales transaction date.");
    clearSalesSelection();
    try {
      await loadSales();
      if (typeof markAdminRefreshed === "function") markAdminRefreshed();
    } catch (error) { toast(error.message); }
  });

  document.querySelector("#sortSalesSeries")?.addEventListener("click", () => {
    ledgerSeriesSortDirection = ledgerSeriesSortDirection === "desc" ? "asc" : "desc";
    sortSalesBySeries();
  });

  document.querySelector("#selectAllSales")?.addEventListener("change", event => {
    const checked = event.target.checked;
    visibleSalesRows().forEach(row => {
      const id = Number(row.dataset.saleId);
      const box = row.querySelector(".ledger-sale-select");
      if (box) box.checked = checked;
      if (checked) ledgerSelectedSaleIds.add(id);
      else ledgerSelectedSaleIds.delete(id);
    });
    updateSalesSelectionUi();
  });
  document.querySelector("#clearSalesSelection")?.addEventListener("click", clearSalesSelection);
  document.querySelector("#deleteSelectedSales")?.addEventListener("click", deleteSelectedSales);

  document.querySelector("#closeSaleHistory")?.addEventListener("click", () => document.querySelector("#saleHistoryDialog").close());
  document.querySelector("#saleEditRoom")?.addEventListener("blur", event => {
    event.currentTarget.value = ledgerNormalizeRoomUnitDisplay(event.currentTarget.value);
  });
  document.querySelector("#saleEditPayment")?.addEventListener("change", saleEditPaymentFields);
  document.querySelector("#closeSaleEdit")?.addEventListener("click", () => document.querySelector("#saleEditDialog").close());
  document.querySelector("#cancelSaleEdit")?.addEventListener("click", () => document.querySelector("#saleEditDialog").close());
  document.querySelector("#addSaleEditItem")?.addEventListener("click", () => {
    document.querySelector("#saleEditItems").appendChild(saleEditItemRow({ category: "Other", qty: 1 }));
    updateSaleEditTotal();
  });
  document.querySelector("#saleEditForm")?.addEventListener("submit", saveSaleEdit);

  setTimeout(() => {
    if (typeof token !== "undefined" && token && typeof loadSales === "function") loadSales().catch(() => {});
  }, 250);
}

bindLedgerUi();
