// ============================================================
//  PF & GRATUITY MODULE — pf_ledger_view.js
//  Purpose : Employee PF statement rendering, sortable data
//            tables, search/filter, and UI state management.
//            Consumes records from PFExcelManager/PFCalcEngine.
//  Namespace: PFLedgerView
//  Depends  : PFCalcEngine, PFPrintManager
// ============================================================

'use strict';

const PFLedgerView = (() => {

    // ── State ─────────────────────────────────────────────────
    let _records       = [];   // full enriched dataset
    let _filtered      = [];   // after search/filter
    let _sortKey       = '';
    let _sortAsc       = true;

    // ── Data setter (called by PFExcelManager after parse) ────
    function setData(records = []) {
        _records  = records;
        _filtered = [...records];
        _renderTable();
    }

    function getData() { return _records; }

    // ── Main view renderer ────────────────────────────────────

    /**
     * Render the Employee Ledger panel into #pf-view-container.
     * Called by pf_main.js when "Employee Ledger" is activated.
     */
    function renderLedgerView() {
        const container = document.getElementById('pf-view-container');
        if (!container) return;

        container.innerHTML = `
        <div class="erp-form-card">
            <div class="erp-form-header" style="background:linear-gradient(135deg,#1d4ed8,#4f46e5);">
                <i class="fa-solid fa-table-list" style="margin-right:8px;"></i>
                Employee PF & Gratuity Ledger
            </div>
            <div style="padding:20px 24px;">

                <!-- Summary strip -->
                <div id="pf-ledger-summary"
                     style="display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr));
                            gap:12px; margin-bottom:20px;">
                    <!-- Populated by _renderSummary() -->
                </div>

                <!-- Toolbar -->
                <div style="display:flex; gap:12px; flex-wrap:wrap; align-items:center; margin-bottom:14px;">
                    <input id="pf-search"
                           type="search" placeholder="🔍  Search by name or ID…"
                           class="pf-input" style="flex:1; min-width:200px;"
                           oninput="PFLedgerView._onSearch(this.value)">

                    <button onclick="PFLedgerView._exportCSV()"
                            style="padding:10px 18px; background:#059669; color:#fff;
                                   border:none; border-radius:10px; font-weight:700; cursor:pointer;">
                        <i class="fa-solid fa-file-csv" style="margin-right:5px;"></i>Export CSV
                    </button>

                    <button onclick="PFPrintManager.printStatement(PFLedgerView.getData())"
                            style="padding:10px 18px; background:#7c3aed; color:#fff;
                                   border:none; border-radius:10px; font-weight:700; cursor:pointer;">
                        <i class="fa-solid fa-print" style="margin-right:5px;"></i>Print All
                    </button>
                </div>

                <!-- Records count -->
                <p id="pf-record-count" style="font-size:.82rem; color:#94a3b8; margin-bottom:8px;"></p>

                <!-- Data table -->
                <div id="pf-ledger-table" style="overflow-x:auto;">
                    <p style="color:#94a3b8; text-align:center; padding:40px;">
                        No data loaded yet. Go to <strong>Upload & Sync</strong> to import an Excel file.
                    </p>
                </div>

            </div>
        </div>`;

        // Render table if records already in memory
        if (_records.length > 0) {
            _filtered = [..._records];
            _renderSummary();
            _renderTable();
        }
    }

    // ── Table renderer ────────────────────────────────────────

    function _renderTable() {
        const el = document.getElementById('pf-ledger-table');
        if (!el) return;

        const count = document.getElementById('pf-record-count');
        if (count) count.textContent = `Showing ${_filtered.length} of ${_records.length} records`;

        _renderSummary();

        if (!_filtered.length) {
            el.innerHTML = `<p style="color:#94a3b8;text-align:center;padding:40px;">No matching records found.</p>`;
            return;
        }

        const fmt = PFCalcEngine.formatBDT;

        const thStyle = `padding:10px 12px; cursor:pointer; white-space:nowrap; user-select:none;`;
        const tdStyle = `padding:9px 12px;`;

        const rows = _filtered.map((r, i) => `
            <tr style="background:${i % 2 === 0 ? '#fff' : '#f8fafc'};"
                onmouseover="this.style.background='#eef2ff'"
                onmouseout="this.style.background='${i % 2 === 0 ? '#fff' : '#f8fafc'}'">
                <td style="${tdStyle} text-align:center; color:#94a3b8;">${i + 1}</td>
                <td style="${tdStyle} font-weight:600;">${r.id}</td>
                <td style="${tdStyle}">${r.name}</td>
                <td style="${tdStyle} text-align:right;">${fmt(r.monthlyAmount)}</td>
                <td style="${tdStyle} text-align:center;">${r.joinDate}</td>
                <td style="${tdStyle} text-align:center; font-weight:700; color:#4f46e5;">${r.usingMonths}</td>
                <td style="${tdStyle} text-align:right;">${fmt(r.grossAmount)}</td>
                <td style="${tdStyle} text-align:right; color:#f59e0b;">${fmt(r.grossInterest)}</td>
                <td style="${tdStyle} text-align:right; color:#ef4444;">${fmt(r.taxDeducted)}</td>
                <td style="${tdStyle} text-align:right; color:#059669;">${fmt(r.netInterest)}</td>
                <td style="${tdStyle} text-align:right; font-weight:800; color:#1d4ed8;">${fmt(r.netDue)}</td>
                <td style="${tdStyle} text-align:center;">
                    <button onclick="PFPrintManager.printStatement([PFLedgerView.getData()[${r._rowIndex ?? i}]])"
                            title="Print this employee"
                            style="padding:5px 10px; background:#7c3aed; color:#fff;
                                   border:none; border-radius:7px; cursor:pointer; font-size:.78rem;">
                        <i class="fa-solid fa-print"></i>
                    </button>
                </td>
            </tr>`).join('');

        const totals = PFCalcEngine.aggregateTotals(_filtered);

        el.innerHTML = `
        <table style="width:100%; border-collapse:collapse; font-size:.84rem;">
            <thead style="background:#1d4ed8; color:#fff; position:sticky; top:0; z-index:1;">
                <tr>
                    <th style="${thStyle} text-align:center;">#</th>
                    <th style="${thStyle}" onclick="PFLedgerView._sort('id')">ID ⇅</th>
                    <th style="${thStyle}" onclick="PFLedgerView._sort('name')">Name ⇅</th>
                    <th style="${thStyle} text-align:right;" onclick="PFLedgerView._sort('monthlyAmount')">Monthly ⇅</th>
                    <th style="${thStyle} text-align:center;" onclick="PFLedgerView._sort('joinDate')">Join Date ⇅</th>
                    <th style="${thStyle} text-align:center;" onclick="PFLedgerView._sort('usingMonths')">Months ⇅</th>
                    <th style="${thStyle} text-align:right;" onclick="PFLedgerView._sort('grossAmount')">Gross Amt ⇅</th>
                    <th style="${thStyle} text-align:right;" onclick="PFLedgerView._sort('grossInterest')">Gross Int ⇅</th>
                    <th style="${thStyle} text-align:right;" onclick="PFLedgerView._sort('taxDeducted')">Tax ⇅</th>
                    <th style="${thStyle} text-align:right;" onclick="PFLedgerView._sort('netInterest')">Net Int ⇅</th>
                    <th style="${thStyle} text-align:right;" onclick="PFLedgerView._sort('netDue')">Net Due ⇅</th>
                    <th style="${thStyle} text-align:center;">Print</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
            <tfoot style="background:#1e293b; color:#fff; font-weight:800;">
                <tr>
                    <td colspan="6" style="${tdStyle}">TOTALS (${_filtered.length} employees)</td>
                    <td style="${tdStyle} text-align:right;">${fmt(totals.grossAmount)}</td>
                    <td style="${tdStyle} text-align:right; color:#fde68a;">${fmt(totals.grossInterest)}</td>
                    <td style="${tdStyle} text-align:right; color:#fca5a5;">${fmt(totals.taxDeducted)}</td>
                    <td style="${tdStyle} text-align:right; color:#6ee7b7;">${fmt(totals.netInterest)}</td>
                    <td style="${tdStyle} text-align:right; color:#93c5fd;">${fmt(totals.netDue)}</td>
                    <td></td>
                </tr>
            </tfoot>
        </table>`;
    }

    // ── Summary cards ─────────────────────────────────────────

    function _renderSummary() {
        const el = document.getElementById('pf-ledger-summary');
        if (!el || !_filtered.length) return;
        const totals = PFCalcEngine.aggregateTotals(_filtered);
        const fmt    = PFCalcEngine.formatBDT;
        const cards  = [
            { label: 'Total Employees',   value: _filtered.length,            icon: 'fa-users',              color: '#4f46e5' },
            { label: 'Total Gross Amount',value: fmt(totals.grossAmount),      icon: 'fa-bangladeshi-taka-sign', color: '#059669' },
            { label: 'Total Net Interest',value: fmt(totals.netInterest),      icon: 'fa-percent',            color: '#f59e0b' },
            { label: 'Total Net Due',     value: fmt(totals.netDue),           icon: 'fa-sack-dollar',        color: '#1d4ed8' },
        ];
        el.innerHTML = cards.map(c => `
            <div style="background:#fff; border-radius:12px; padding:14px 16px;
                        box-shadow:0 1px 6px rgba(0,0,0,.07); border-left:4px solid ${c.color};">
                <div style="color:${c.color}; font-size:.8rem; font-weight:600; margin-bottom:4px;">
                    <i class="fa-solid ${c.icon}" style="margin-right:5px;"></i>${c.label}
                </div>
                <div style="font-size:1.15rem; font-weight:800; color:#1e293b;">${c.value}</div>
            </div>`).join('');
    }

    // ── Search ────────────────────────────────────────────────

    function _onSearch(query) {
        const q = query.toLowerCase();
        _filtered = _records.filter(r =>
            r.name?.toLowerCase().includes(q) || r.id?.toLowerCase().includes(q)
        );
        _renderTable();
    }

    // ── Sort ──────────────────────────────────────────────────

    function _sort(key) {
        if (_sortKey === key) _sortAsc = !_sortAsc;
        else { _sortKey = key; _sortAsc = true; }

        _filtered.sort((a, b) => {
            const av = a[key], bv = b[key];
            if (typeof av === 'number') return _sortAsc ? av - bv : bv - av;
            return _sortAsc
                ? String(av).localeCompare(String(bv))
                : String(bv).localeCompare(String(av));
        });
        _renderTable();
    }

    // ── CSV Export ────────────────────────────────────────────

    function _exportCSV() {
        if (!_filtered.length) {
            alert('No data to export.'); return;
        }
        const cols = ['id','name','monthlyAmount','joinDate','usingMonths',
                      'grossAmount','grossInterest','taxDeducted','netInterest','netDue'];
        const header = 'ID,Name,Monthly Amount,Join Date,Using Months,Gross Amount,Gross Interest,Tax Deducted,Net Interest,Net Due';
        const csvRows = _filtered.map(r => cols.map(c => `"${r[c] ?? ''}"`).join(','));
        const csv = [header, ...csvRows].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url  = URL.createObjectURL(blob);
        const a    = Object.assign(document.createElement('a'), { href: url, download: 'PF_Gratuity_Ledger.csv' });
        a.click(); URL.revokeObjectURL(url);
    }

    // ── Public API ────────────────────────────────────────────
    return {
        setData,
        getData,
        renderLedgerView,
        _onSearch,
        _sort,
        _exportCSV,
    };

})();

window.PFLedgerView = PFLedgerView;
console.log('[PFLedgerView] Ledger view module loaded.');
