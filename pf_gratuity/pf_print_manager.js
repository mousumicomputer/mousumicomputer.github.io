// ============================================================
//  PF & GRATUITY MODULE — pf_print_manager.js
//  Purpose : Generate print-ready HTML for individual employee
//            PF statements and institutional batch reports.
//            Opens in a new window and triggers window.print().
//            Optionally exports via html2pdf.js if available.
//  Namespace: PFPrintManager
//  Depends  : PFCalcEngine, PFSettings
// ============================================================

'use strict';

const PFPrintManager = (() => {

    // ── Helpers ───────────────────────────────────────────────

    const fmt = (n) => (typeof PFCalcEngine !== 'undefined')
        ? PFCalcEngine.formatBDT(n)
        : '৳ ' + Number(n).toFixed(2);

    function _cfg() {
        return (typeof PFSettings !== 'undefined')
            ? PFSettings.get()
            : { institution: 'Mousumi Computer', policyNote: 'PF & Gratuity Statement', interestRate: 4, taxRate: 10 };
    }

    // ── Individual employee statement ─────────────────────────

    /**
     * Print PF statement for one or more employees.
     * @param {Array<Object>} records — enriched employee records
     */
    function printStatement(records = []) {
        if (!records || records.length === 0) {
            alert('No records to print.'); return;
        }
        const cfg = _cfg();
        const today = new Date().toLocaleDateString('en-BD', {
            year: 'numeric', month: 'long', day: 'numeric',
        });

        const pages = records.map(r => _buildEmployeePage(r, cfg, today)).join('<div style="page-break-after:always;"></div>');

        _openPrintWindow(`
            <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif; color:#1e293b;">
                ${pages}
            </div>`
        );
    }

    function _buildEmployeePage(r, cfg, today) {
        return `
        <div style="max-width:720px; margin:0 auto; padding:40px 36px; border:1px solid #e2e8f0; border-radius:12px;">

            <!-- Header -->
            <div style="text-align:center; border-bottom:3px solid #4f46e5; padding-bottom:18px; margin-bottom:22px;">
                <h1 style="font-size:1.5rem; font-weight:800; color:#1e1b4b; margin:0;">${cfg.institution}</h1>
                <h2 style="font-size:1rem; font-weight:600; color:#4f46e5; margin:4px 0;">Provident Fund & Gratuity Statement</h2>
                <p style="color:#94a3b8; font-size:.82rem; margin:0;">Printed on: ${today}</p>
            </div>

            <!-- Employee Info -->
            <table style="width:100%; margin-bottom:22px; font-size:.9rem;">
                <tr>
                    <td style="padding:4px 0; color:#64748b; width:40%;">Employee Name</td>
                    <td style="font-weight:700; color:#1e293b;">${r.name}</td>
                </tr>
                <tr>
                    <td style="padding:4px 0; color:#64748b;">Employee ID</td>
                    <td style="font-weight:700;">${r.id}</td>
                </tr>
                <tr>
                    <td style="padding:4px 0; color:#64748b;">Join Date</td>
                    <td>${r.joinDate}</td>
                </tr>
                <tr>
                    <td style="padding:4px 0; color:#64748b;">Using Months</td>
                    <td>${r.usingMonths} months</td>
                </tr>
            </table>

            <!-- Calculation Breakdown -->
            <table style="width:100%; border-collapse:collapse; font-size:.88rem; margin-bottom:22px;">
                <thead style="background:#4f46e5; color:#fff;">
                    <tr>
                        <th style="padding:10px 14px; text-align:left;">Description</th>
                        <th style="padding:10px 14px; text-align:right;">Formula</th>
                        <th style="padding:10px 14px; text-align:right;">Amount (BDT)</th>
                    </tr>
                </thead>
                <tbody>
                    ${_row('Monthly PF Contribution',   '—',                                       fmt(r.monthlyAmount))}
                    ${_row('Using Months',              '—',                                       r.usingMonths + ' months')}
                    ${_row('Gross PF Amount',           `${fmt(r.monthlyAmount)} × ${r.usingMonths}`, fmt(r.grossAmount),  '#f1f5f9')}
                    ${_row('Gross Interest',            `${r.interestRate}% × ${fmt(r.grossAmount)}`,  fmt(r.grossInterest))}
                    ${_row('Tax Deducted',              `${r.taxRate}% × ${fmt(r.grossInterest)}`,     fmt(r.taxDeducted), '#fff1f2')}
                    ${_row('Net Interest',              `${fmt(r.grossInterest)} − ${fmt(r.taxDeducted)}`, fmt(r.netInterest))}
                </tbody>
                <tfoot>
                    <tr style="background:#1e293b; color:#fff; font-weight:800; font-size:1rem;">
                        <td style="padding:12px 14px;" colspan="2">NET DUE (Gross + Net Interest)</td>
                        <td style="padding:12px 14px; text-align:right;">${fmt(r.netDue)}</td>
                    </tr>
                </tfoot>
            </table>

            <!-- Policy footer -->
            <p style="font-size:.78rem; color:#94a3b8; border-top:1px solid #e2e8f0;
                      padding-top:12px; margin-top:4px;">
                ${cfg.policyNote}
            </p>

            <!-- Signature strip -->
            <div style="display:flex; justify-content:space-between; margin-top:50px; font-size:.82rem; color:#64748b;">
                <div style="text-align:center; border-top:1px solid #cbd5e1; padding-top:6px; min-width:160px;">
                    Employee Signature
                </div>
                <div style="text-align:center; border-top:1px solid #cbd5e1; padding-top:6px; min-width:160px;">
                    Authorised Signatory
                </div>
            </div>
        </div>`;
    }

    function _row(label, formula, value, bg = '#fff') {
        return `<tr style="background:${bg};">
            <td style="padding:9px 14px;">${label}</td>
            <td style="padding:9px 14px; text-align:right; color:#64748b; font-size:.82rem;">${formula}</td>
            <td style="padding:9px 14px; text-align:right; font-weight:600;">${value}</td>
        </tr>`;
    }

    // ── Batch / full report ───────────────────────────────────

    /**
     * Print an institutional summary report (all employees).
     * @param {Array<Object>} records
     */
    function printBatchReport(records = []) {
        if (!records.length) { alert('No records to print.'); return; }
        const cfg    = _cfg();
        const totals = PFCalcEngine.aggregateTotals(records);
        const today  = new Date().toLocaleDateString('en-BD', { year:'numeric', month:'long', day:'numeric' });

        const tableRows = records.map((r, i) => `
            <tr style="background:${i%2===0?'#fff':'#f8fafc'};">
                <td style="padding:7px 10px;">${i+1}</td>
                <td style="padding:7px 10px;">${r.id}</td>
                <td style="padding:7px 10px;">${r.name}</td>
                <td style="padding:7px 10px; text-align:right;">${fmt(r.monthlyAmount)}</td>
                <td style="padding:7px 10px; text-align:center;">${r.usingMonths}</td>
                <td style="padding:7px 10px; text-align:right;">${fmt(r.grossAmount)}</td>
                <td style="padding:7px 10px; text-align:right;">${fmt(r.grossInterest)}</td>
                <td style="padding:7px 10px; text-align:right;">${fmt(r.taxDeducted)}</td>
                <td style="padding:7px 10px; text-align:right; font-weight:700; color:#1d4ed8;">${fmt(r.netDue)}</td>
            </tr>`).join('');

        const html = `
        <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif; color:#1e293b; padding:30px;">
            <div style="text-align:center; border-bottom:3px solid #4f46e5; padding-bottom:16px; margin-bottom:20px;">
                <h1 style="font-size:1.6rem; font-weight:800; color:#1e1b4b;">${cfg.institution}</h1>
                <h2 style="font-size:1rem; font-weight:600; color:#4f46e5;">Provident Fund & Gratuity — Full Report</h2>
                <p style="color:#94a3b8; font-size:.82rem;">Printed on: ${today} &nbsp;|&nbsp; Total Employees: ${records.length}</p>
            </div>
            <table style="width:100%; border-collapse:collapse; font-size:.82rem;">
                <thead style="background:#1e293b; color:#fff;">
                    <tr>
                        <th style="padding:9px 10px;">#</th>
                        <th style="padding:9px 10px;">ID</th>
                        <th style="padding:9px 10px;">Name</th>
                        <th style="padding:9px 10px; text-align:right;">Monthly</th>
                        <th style="padding:9px 10px; text-align:center;">Months</th>
                        <th style="padding:9px 10px; text-align:right;">Gross Amt</th>
                        <th style="padding:9px 10px; text-align:right;">Gross Int</th>
                        <th style="padding:9px 10px; text-align:right;">Tax</th>
                        <th style="padding:9px 10px; text-align:right;">Net Due</th>
                    </tr>
                </thead>
                <tbody>${tableRows}</tbody>
                <tfoot style="background:#1e293b; color:#fff; font-weight:800;">
                    <tr>
                        <td colspan="5" style="padding:9px 10px;">GRAND TOTALS</td>
                        <td style="padding:9px 10px; text-align:right;">${fmt(totals.grossAmount)}</td>
                        <td style="padding:9px 10px; text-align:right;">${fmt(totals.grossInterest)}</td>
                        <td style="padding:9px 10px; text-align:right;">${fmt(totals.taxDeducted)}</td>
                        <td style="padding:9px 10px; text-align:right;">${fmt(totals.netDue)}</td>
                    </tr>
                </tfoot>
            </table>
            <p style="font-size:.78rem; color:#94a3b8; margin-top:14px;">${cfg.policyNote}</p>
        </div>`;

        _openPrintWindow(html);
    }

    // ── Print window helper ───────────────────────────────────

    function _openPrintWindow(bodyHtml) {
        const win = window.open('', '_blank', 'width=800,height=700');
        if (!win) { alert('Pop-up blocked. Please allow pop-ups for this site.'); return; }
        win.document.write(`<!DOCTYPE html>
        <html><head>
            <title>PF & Gratuity Statement</title>
            <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
            <style>
                * { box-sizing:border-box; margin:0; padding:0; }
                body { font-family:'Plus Jakarta Sans',Arial,sans-serif; background:#fff; color:#1e293b; }
                @media print {
                    body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
                }
            </style>
        </head><body>${bodyHtml}</body></html>`);
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 600);
    }

    // ── Public API ────────────────────────────────────────────
    return {
        printStatement,
        printBatchReport,
    };

})();

window.PFPrintManager = PFPrintManager;
console.log('[PFPrintManager] Print manager loaded.');
