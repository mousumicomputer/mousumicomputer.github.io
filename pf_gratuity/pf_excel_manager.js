// ============================================================
//  PF & GRATUITY MODULE — pf_excel_manager.js
//  Purpose : Two-in-one Excel manager:
//    [A] Generic PF upload (original slim parser for pf_main routing)
//    [B] Master Gratuity Sheet Importer (2014–2023 historical wide-
//        format Excel → structured records → Firebase RTDB bulk sync)
//
//  Firebase convention (matches admin.html module pattern):
//    • db instance  : window.getDatabase()
//    • ref function : window.ref
//    • update fn    : dynamically imported from Firebase SDK CDN
//    • Toast        : window.showToast(msg, type)
//    • Loader       : window.showLoader() / window.hideLoader()
//
//  Namespace : PFExcelManager
//  Depends   : XLSX (SheetJS), PFCalcEngine, PFSettings,
//              Firebase SDK 10.x (CDN, same app as admin.html)
// ============================================================

'use strict';

const PFExcelManager = (() => {

    // ══════════════════════════════════════════════════════════
    //  SECTION A — CONSTANTS & STATE
    // ══════════════════════════════════════════════════════════

    /** Column headers required for the generic PF upload path */
    const REQUIRED_COLUMNS = ['name', 'id', 'monthlyamount', 'joindate'];

    /**
     * Month abbreviation → zero-padded month number map.
     * Covers all standard 3-letter English month abbreviations.
     */
    const MONTH_MAP = {
        jan:'01', feb:'02', mar:'03', apr:'04',
        may:'05', jun:'06', jul:'07', aug:'08',
        sep:'09', oct:'10', nov:'11', dec:'12'
    };

    /**
     * Regex to identify a "Mon-YY" / "Mon-YYYY" string header.
     * Flexible delimiter: hyphen, slash, space, or no separator.
     * e.g. "Jul-15", "Aug-2016", "jan 23", "Sep/2019", "July-2015"
     */
    const MONTH_COL_REGEX = /^(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[-\/\s]?(\d{2}|\d{4})$/i;

    /**
     * Numeric range that plausibly represents an Excel date serial for
     * the period ~1982-01 to ~2078-12 (serial 30000 … 65000).
     * Avoids misclassifying plain integers like employee IDs.
     */
    const EXCEL_DATE_SERIAL_MIN = 30000;   // 1982-02-18
    const EXCEL_DATE_SERIAL_MAX = 65000;   // 2077-11-28

    // Module-level state
    let _lastParsedRecords      = [];   // generic PF records
    let _masterEmployeesList    = [];   // Master Gratuity parsed rows
    let _masterMonthColumns     = [];   // ordered YYYY-MM keys
    let _masterFileName         = '';   // name of the uploaded file
    let _masterFileRef          = null; // raw File object (for log)
    let _masterPfEmployeesList  = [];   // Master PF parsed rows
    let _masterPfMonthColumns   = [];   // ordered YYYY-MM keys for PF
    let _masterPfFileName       = '';   // name of the uploaded PF file
    let _masterPfFileRef        = null; // raw File object for PF

    // ══════════════════════════════════════════════════════════
    //  SECTION B — SHARED UTILITY HELPERS
    // ══════════════════════════════════════════════════════════

    /** Normalise a header string: trim, lowercase, strip spaces */
    const normaliseHeader = (h) => String(h ?? '').replace(/\s+/g, '').toLowerCase();

    /** Parse a cell value to number; strips commas, currency symbols */
    function parseNumeric(val) {
        if (val === null || val === undefined || val === '') return 0;
        const cleaned = String(val).replace(/[,৳\s]/g, '');
        const n = parseFloat(cleaned);
        return isNaN(n) ? 0 : n;
    }

    /** Convert Excel serial date OR date string → 'YYYY-MM-DD' */
    function excelDateToISO(val) {
        if (!val) return '';
        if (typeof val === 'number') {
            const d = new Date(Math.round((val - 25569) * 86400 * 1000));
            return d.toISOString().split('T')[0];
        }
        const d = new Date(val);
        return isNaN(d) ? String(val) : d.toISOString().split('T')[0];
    }

    /**
     * Convert ANY form of month-column header value → "YYYY-MM".
     * Handles three input types that SheetJS may produce for a cell
     * that the user sees as "Jul-15":
     *
     *   (a) JS Date   — SheetJS parsed it as a real Date object
     *   (b) Number    — raw Excel date serial (e.g. 42186 = 2015-07-01)
     *   (c) String    — formatted text "Jul-15", "Aug-2016", "2015-07", etc.
     *
     * Returns "YYYY-MM" string, or null if the value is not a month column.
     */
    function headerToYearMonth(val) {
        if (val === null || val === undefined || val === '') return null;

        // ── (a) JS Date instance ───────────────────────────────
        if (val instanceof Date || Object.prototype.toString.call(val) === '[object Date]') {
            if (isNaN(val.getTime())) return null;
            const year  = val.getFullYear();
            const month = String(val.getMonth() + 1).padStart(2, '0');
            return `${year}-${month}`;
        }

        // ── (b) Numeric Excel date serial (e.g. 40000 to 55000) ─
        if (typeof val === 'number') {
            if (isNaN(val)) return null;
            if (val >= EXCEL_DATE_SERIAL_MIN && val <= EXCEL_DATE_SERIAL_MAX) {
                // Try SheetJS built-in date formatter first (most accurate)
                try {
                    if (typeof XLSX !== 'undefined' && XLSX.SSF && typeof XLSX.SSF.parse_date_code === 'function') {
                        const parsed = XLSX.SSF.parse_date_code(val);
                        if (parsed && parsed.y && parsed.m) {
                            const year  = String(parsed.y);
                            const month = String(parsed.m).padStart(2, '0');
                            return `${year}-${month}`;
                        }
                    }
                } catch (_) { /* fall through to manual calculation */ }

                // Manual calculation fallback (UTC offset-safe)
                const msPerDay = 86400 * 1000;
                const excelEpoch = new Date(Date.UTC(1899, 11, 30)); // Excel epoch
                const jsDate = new Date(excelEpoch.getTime() + Math.round(val) * msPerDay);
                if (!isNaN(jsDate.getTime())) {
                    const year  = jsDate.getUTCFullYear();
                    const month = String(jsDate.getUTCMonth() + 1).padStart(2, '0');
                    return `${year}-${month}`;
                }
            }
            return null;   // number outside plausible date range → not a month column
        }

        // ── (c) String value ──────────────────────────────────
        if (typeof val !== 'string' && !(val instanceof String)) return null;

        const s = String(val).trim();
        if (!s) return null;

        // Check if string is an Excel serial number in string form (e.g. "42186")
        if (/^\d{5}$/.test(s)) {
            const num = parseFloat(s);
            if (num >= EXCEL_DATE_SERIAL_MIN && num <= EXCEL_DATE_SERIAL_MAX) {
                return headerToYearMonth(num);
            }
        }

        // Try ISO numeric format: "2015-07" or "2015/07" or "2015.07"
        const isoFull = s.match(/^(\d{4})[-\/\.](\d{1,2})$/);
        if (isoFull) {
            const year  = isoFull[1];
            const month = parseInt(isoFull[2], 10);
            if (month >= 1 && month <= 12) {
                return `${year}-${String(month).padStart(2, '0')}`;
            }
        }

        // Try reverse ISO numeric format: "07/2015", "07-2015", "7/2015", "07.2015"
        const isoRev = s.match(/^(\d{1,2})[-\/\.](\d{4})$/);
        if (isoRev) {
            const month = parseInt(isoRev[1], 10);
            const year  = isoRev[2];
            if (month >= 1 && month <= 12) {
                return `${year}-${String(month).padStart(2, '0')}`;
            }
        }

        // Standard "Mon-YY" / "Mon-YYYY" (flexible delimiter / no separator)
        // e.g. "Jul-15", "Aug-2016", "jan 23", "Sep/2019", "July-2015"
        const m = s.match(MONTH_COL_REGEX);
        if (m) {
            const monthAbbr = m[1].toLowerCase().slice(0, 3);
            const monthNum  = MONTH_MAP[monthAbbr];
            if (!monthNum) return null;
            let year = m[2];
            if (year.length === 2) {
                const yNum = parseInt(year, 10);
                year = yNum <= 50 ? '20' + year : '19' + year;
            } else if (year.length !== 4) {
                return null;
            }
            return `${year}-${monthNum}`;
        }

        // Reverse "YY-Mon" / "YYYY-Mon" (e.g. "15-Jul", "2015-Jul")
        const rm = s.match(/^(\d{2,4})[-\/\s]?(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)$/i);
        if (rm) {
            let year = rm[1];
            const monthAbbr = rm[2].toLowerCase().slice(0, 3);
            const monthNum  = MONTH_MAP[monthAbbr];
            if (!monthNum) return null;
            if (year.length === 2) {
                const yNum = parseInt(year, 10);
                year = yNum <= 50 ? '20' + year : '19' + year;
            } else if (year.length !== 4) {
                return null;
            }
            return `${year}-${monthNum}`;
        }

        return null;
    }

    /** Toast helper — falls back to console.info if not yet available */
    function _toast(msg, type = 'info') {
        if (typeof window.showToast === 'function') window.showToast(msg, type);
        else console.info(`[PFExcelManager][${type}]`, msg);
    }

    /** Format a number as BDT string */
    function _fmt(n) {
        return '৳\u00a0' + Number(n).toLocaleString('en-BD', {
            minimumFractionDigits: 2, maximumFractionDigits: 2
        });
    }

    // ══════════════════════════════════════════════════════════
    //  SECTION C — GENERIC PF UPLOAD (original API; unchanged)
    // ══════════════════════════════════════════════════════════

    /** Validate normalised headers against required columns */
    function validateHeaders(headers) {
        const missing = REQUIRED_COLUMNS.filter(c => !headers.includes(c));
        return { valid: missing.length === 0, missing };
    }

    /**
     * Parse a generic PF Excel file (Name, ID, Monthly Amount, Join Date).
     * Returns a Promise resolving to enriched employee records.
     */
    function parseFile(file, refDate) {
        return new Promise((resolve, reject) => {
            if (!file) return reject(new Error('No file provided.'));
            if (typeof XLSX === 'undefined') return reject(new Error('SheetJS (XLSX) library not loaded.'));
            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const data     = new Uint8Array(evt.target.result);
                    const workbook = XLSX.read(data, { type: 'array' });
                    const sheet    = workbook.Sheets[workbook.SheetNames[0]];
                    const rawRows  = XLSX.utils.sheet_to_json(sheet, { header: 1 });
                    if (!rawRows || rawRows.length < 2) return reject(new Error('Excel file is empty or has no data rows.'));

                    const rawHeaders = rawRows[0].map(normaliseHeader);
                    const { valid, missing } = validateHeaders(rawHeaders);
                    if (!valid) return reject(new Error(
                        `Missing required column(s): ${missing.join(', ')}.\n` +
                        'Ensure your Excel has: Name, ID, Monthly Amount, Join Date.'
                    ));

                    const records = rawRows.slice(1)
                        .filter(row => row.some(c => c !== '' && c != null))
                        .map(row => {
                            const rec = {};
                            rawHeaders.forEach((k, i) => { rec[k] = row[i] ?? ''; });
                            return {
                                name         : String(rec['name']         || '').trim(),
                                id           : String(rec['id']           || '').trim(),
                                monthlyAmount: parseFloat(rec['monthlyamount']) || 0,
                                joinDate     : excelDateToISO(rec['joindate']),
                            };
                        });

                    const enriched = (typeof PFCalcEngine !== 'undefined')
                        ? PFCalcEngine.calculateBatch(records, refDate)
                        : records;

                    _lastParsedRecords = enriched;
                    resolve(enriched);
                } catch (err) {
                    reject(new Error('Failed to parse Excel: ' + err.message));
                }
            };
            reader.onerror = () => reject(new Error('FileReader error.'));
            reader.readAsArrayBuffer(file);
        });
    }

    function getLastRecords() { return _lastParsedRecords; }

    // ══════════════════════════════════════════════════════════
    //  SECTION D — MASTER GRATUITY SHEET PARSER (2014–2023)
    // ══════════════════════════════════════════════════════════

    /**
     * Parse the wide-format Master Gratuity Sheet.
     * Columns: S.N / ID / Name / Desig / [Jul-15…Jun-23] / Total
     *
     * @param {File} file — uploaded .xlsx / .xls file
     * @returns {Promise<{ employees: Array, monthColumns: Array<string> }>}
     */
    function parseMasterGratuityFile(file) {
        return new Promise((resolve, reject) => {
            if (!file) return reject(new Error('No file selected.'));
            if (typeof XLSX === 'undefined') return reject(new Error('SheetJS (XLSX) not loaded. Ensure the CDN script is in <head>.'));

            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const data      = new Uint8Array(evt.target.result);
                    const workbook  = XLSX.read(data, { type: 'array', cellDates: false });
                    const sheetName = workbook.SheetNames[0];
                    const sheet     = workbook.Sheets[sheetName];

                    // ── 1. Force formatted text extraction ─────────────────
                    // Read formatted rows (raw: false extracts cell.w / formatted display text)
                    const formattedRows = XLSX.utils.sheet_to_json(sheet, {
                        header : 1,
                        defval : '',
                        raw    : false,
                    });

                    // Read raw rows (raw: true keeps numbers/serials for precision & fallback)
                    const rawRows = XLSX.utils.sheet_to_json(sheet, {
                        header : 1,
                        defval : '',
                        raw    : true,
                    });

                    if (!formattedRows || formattedRows.length < 2) {
                        return reject(new Error('Excel file is empty or has fewer than 2 rows.'));
                    }

                    // ── 2. Smart Header Row Identifier ─────────────────────
                    // Dynamically scan for the row that contains both an identifier column
                    // ("ID", "S. N", or "Name") AND at least 3 detected month columns.
                    let headerRow = -1;
                    const maxScanRows = Math.min(25, formattedRows.length);

                    for (let r = 0; r < maxScanRows; r++) {
                        const fRow = formattedRows[r] || [];
                        const rRow = rawRows[r] || [];
                        const colLen = Math.max(fRow.length, rRow.length);
                        let hasIdentifier = false;
                        let monthColCount = 0;

                        for (let c = 0; c < colLen; c++) {
                            const fVal = fRow[c];
                            const rVal = rRow[c];
                            const cellStr = String(fVal !== undefined && fVal !== '' ? fVal : (rVal ?? '')).trim().toLowerCase().replace(/\s+/g, '');

                            // Identifier column check: "ID", "S. N", "Name" (or variants)
                            if (cellStr === 'name' || cellStr === 'id' || /^(s\.?n\.?|sn|sl\.?n?o?\.?|emp(loyee)?_?id)$/i.test(cellStr)) {
                                hasIdentifier = true;
                            }

                            // Month column detection
                            if (headerToYearMonth(fVal) || headerToYearMonth(rVal)) {
                                monthColCount++;
                            }
                        }

                        if (hasIdentifier && monthColCount >= 3) {
                            headerRow = r;
                            break;
                        }
                    }

                    // Fallback pass 1: check if a row has an identifier and at least 1 month
                    if (headerRow === -1) {
                        for (let r = 0; r < maxScanRows; r++) {
                            const fRow = formattedRows[r] || [];
                            const rRow = rawRows[r] || [];
                            const colLen = Math.max(fRow.length, rRow.length);
                            let hasIdentifier = false;
                            let monthColCount = 0;

                            for (let c = 0; c < colLen; c++) {
                                const fVal = fRow[c];
                                const rVal = rRow[c];
                                const cellStr = String(fVal !== undefined && fVal !== '' ? fVal : (rVal ?? '')).trim().toLowerCase().replace(/\s+/g, '');
                                if (cellStr === 'name' || cellStr === 'id' || /^(s\.?n\.?|sn|sl\.?n?o?\.?|emp(loyee)?_?id)$/i.test(cellStr)) {
                                    hasIdentifier = true;
                                }
                                if (headerToYearMonth(fVal) || headerToYearMonth(rVal)) {
                                    monthColCount++;
                                }
                            }
                            if (hasIdentifier && monthColCount >= 1) {
                                headerRow = r;
                                break;
                            }
                        }
                    }

                    // Fallback pass 2: first row containing 'name' or 'id'
                    if (headerRow === -1) {
                        for (let r = 0; r < maxScanRows; r++) {
                            const lower = (formattedRows[r] || []).map(c => String(c ?? '').trim().toLowerCase());
                            if (lower.includes('name') || lower.includes('id')) {
                                headerRow = r;
                                break;
                            }
                        }
                    }

                    // Fallback pass 3: default to row 0
                    if (headerRow === -1) {
                        headerRow = 0;
                    }

                    // ── 3. Classify columns in detected header row ─────────
                    const fHeaderRow = formattedRows[headerRow] || [];
                    const rHeaderRow = rawRows[headerRow] || [];
                    const headerColCount = Math.max(fHeaderRow.length, rHeaderRow.length);

                    let idColIdx    = -1;
                    let snColIdx    = -1;
                    let nameColIdx  = -1;
                    let desigColIdx = -1;
                    const monthCols = [];  // [{ colIdx, yearMonth }]

                    for (let idx = 0; idx < headerColCount; idx++) {
                        const fVal = fHeaderRow[idx];
                        const rVal = rHeaderRow[idx];
                        const hStr = String(fVal !== undefined && fVal !== '' ? fVal : (rVal ?? '')).trim();
                        const hLow = hStr.toLowerCase().replace(/\s+/g, '');

                        // Check month column first
                        const ym = headerToYearMonth(fVal) || headerToYearMonth(rVal);
                        if (ym) {
                            monthCols.push({ colIdx: idx, yearMonth: ym });
                            continue;
                        }

                        // ID column: matches "id", "empid", "employeeid"
                        if (idColIdx === -1 && /^(id|emp(loyee)?_?id)$/i.test(hLow)) {
                            idColIdx = idx;
                        }
                        // S.N column: matches "s.n", "sn", "sl", "sl.no", "serialno"
                        else if (snColIdx === -1 && /^(s\.?n\.?|sn|sl\.?n?o?\.?|serial_?no)$/i.test(hLow)) {
                            snColIdx = idx;
                        }
                        // Name column
                        else if (nameColIdx === -1 && hLow === 'name') {
                            nameColIdx = idx;
                        }
                        // Designation column
                        else if (desigColIdx === -1 && (hLow === 'desig' || hLow === 'designation' || hLow === 'post')) {
                            desigColIdx = idx;
                        }
                    }

                    // Fallback to S.N if no ID column found
                    if (idColIdx === -1 && snColIdx !== -1) {
                        idColIdx = snColIdx;
                    }

                    // ── 4. Logging for debugging ───────────────────────────
                    console.log("[PF Parser] Detected Header Row:", headerRow);
                    console.log("[PF Parser] Detected Month Columns:", monthCols);

                    // ── 5. Validate detected columns ───────────────────────
                    if (nameColIdx === -1) {
                        const rawHeaders = [];
                        for (let i = 0; i < headerColCount; i++) {
                            rawHeaders.push(String(fHeaderRow[i] !== undefined && fHeaderRow[i] !== '' ? fHeaderRow[i] : (rHeaderRow[i] ?? '')).trim());
                        }
                        return reject(new Error(
                            'Could not detect "Name" column in the header row.\n' +
                            `Found headers: ${rawHeaders.slice(0, 10).join(', ')}…`
                        ));
                    }
                    if (monthCols.length === 0) {
                        return reject(new Error(
                            'No monthly columns detected (e.g. "Jul-15", "Aug-16").\n' +
                            'Ensure column headers are in "Mon-YY" or "Mon-YYYY" format.'
                        ));
                    }

                    // Sort month columns chronologically
                    monthCols.sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));
                    const orderedMonthKeys = monthCols.map(m => m.yearMonth);

                    // ── 6. Parse each data row ─────────────────────────────
                    const employees = [];
                    const totalRows = Math.max(formattedRows.length, rawRows.length);

                    for (let ri = headerRow + 1; ri < totalRows; ri++) {
                        const fRow = formattedRows[ri] || [];
                        const rRow = rawRows[ri] || [];

                        const name = String(fRow[nameColIdx] !== undefined && fRow[nameColIdx] !== '' ? fRow[nameColIdx] : (rRow[nameColIdx] ?? '')).trim();
                        if (!name) continue;    // skip blank rows
                        if (/^(total|grand\s*total)$/i.test(name)) continue; // skip summary/total rows

                        // Derive empId: use ID column if found, else use row index
                        let empId = '';
                        if (idColIdx !== -1) {
                            empId = String(rRow[idColIdx] !== undefined && rRow[idColIdx] !== '' ? rRow[idColIdx] : (fRow[idColIdx] ?? '')).trim();
                        }
                        // Fallback: generate ID from row index
                        if (!empId || empId === '0') {
                            empId = 'EMP_' + (ri - headerRow).toString().padStart(3, '0');
                        }
                        // Sanitise empId for Firebase path (no illegal chars)
                        empId = empId.replace(/[.#$\[\]\/]/g, '_');

                        const designation = desigColIdx !== -1
                            ? String(fRow[desigColIdx] !== undefined && fRow[desigColIdx] !== '' ? fRow[desigColIdx] : (rRow[desigColIdx] ?? '')).trim()
                            : '';

                        // Build gratuity_ledger object
                        const gratuity_ledger = {};
                        let   rowTotal        = 0;

                        for (const { colIdx, yearMonth } of monthCols) {
                            const rawVal = (rRow[colIdx] !== undefined && rRow[colIdx] !== '') ? rRow[colIdx] : fRow[colIdx];
                            const amount = parseNumeric(rawVal);
                            gratuity_ledger[yearMonth] = amount;
                            rowTotal += amount;
                        }

                        employees.push({
                            empId,
                            name,
                            designation,
                            gratuity_ledger,
                            totalHistoricalGratuity: Math.round(rowTotal * 100) / 100,
                            updatedAt: Date.now(),
                        });
                    }

                    if (employees.length === 0) {
                        return reject(new Error('No valid employee rows found after header. Check if the file has data below the header row.'));
                    }

                    resolve({ employees, monthColumns: orderedMonthKeys });

                } catch (err) {
                    reject(new Error('Parse error: ' + err.message));
                }
            };
            reader.onerror = () => reject(new Error('FileReader could not read the file.'));
            reader.readAsArrayBuffer(file);
        });
    }

    // ══════════════════════════════════════════════════════════
    //  SECTION D2 — MASTER PROVIDENT FUND (PF) PARSER (2014–2023)
    // ══════════════════════════════════════════════════════════

    /**
     * Parse the wide-format Master Provident Fund (PF) Sheet.
     * Columns: S.N / ID / Name / Desig / [Jan-16…to date] / Total
     *
     * @param {File} file — uploaded .xlsx / .xls file
     * @returns {Promise<{ employees: Array, monthColumns: Array<string> }>}
     */
    function parseMasterPFFile(file) {
        return new Promise((resolve, reject) => {
            if (!file) return reject(new Error('No file selected.'));
            if (typeof XLSX === 'undefined') return reject(new Error('SheetJS (XLSX) not loaded. Ensure the CDN script is in <head>.'));

            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const data      = new Uint8Array(evt.target.result);
                    const workbook  = XLSX.read(data, { type: 'array', cellDates: false });
                    const sheetName = workbook.SheetNames[0];
                    const sheet     = workbook.Sheets[sheetName];

                    // ── 1. Force formatted text extraction ─────────────────
                    const formattedRows = XLSX.utils.sheet_to_json(sheet, {
                        header : 1,
                        defval : '',
                        raw    : false,
                    });

                    const rawRows = XLSX.utils.sheet_to_json(sheet, {
                        header : 1,
                        defval : '',
                        raw    : true,
                    });

                    if (!formattedRows || formattedRows.length < 2) {
                        return reject(new Error('PF Excel file is empty or has fewer than 2 rows.'));
                    }

                    // ── 2. Smart Header Row Identifier ─────────────────────
                    let headerRow = -1;
                    const maxScanRows = Math.min(25, formattedRows.length);

                    for (let r = 0; r < maxScanRows; r++) {
                        const fRow = formattedRows[r] || [];
                        const rRow = rawRows[r] || [];
                        const colLen = Math.max(fRow.length, rRow.length);
                        let hasIdentifier = false;
                        let monthColCount = 0;

                        for (let c = 0; c < colLen; c++) {
                            const fVal = fRow[c];
                            const rVal = rRow[c];
                            const cellStr = String(fVal !== undefined && fVal !== '' ? fVal : (rVal ?? '')).trim().toLowerCase().replace(/\s+/g, '');

                            if (cellStr === 'name' || cellStr === 'id' || /^(s\.?n\.?|sn|sl\.?n?o?\.?|emp(loyee)?_?id)$/i.test(cellStr)) {
                                hasIdentifier = true;
                            }

                            if (headerToYearMonth(fVal) || headerToYearMonth(rVal)) {
                                monthColCount++;
                            }
                        }

                        if (hasIdentifier && monthColCount >= 3) {
                            headerRow = r;
                            break;
                        }
                    }

                    // Fallback pass 1: check if a row has an identifier and at least 1 month
                    if (headerRow === -1) {
                        for (let r = 0; r < maxScanRows; r++) {
                            const fRow = formattedRows[r] || [];
                            const rRow = rawRows[r] || [];
                            const colLen = Math.max(fRow.length, rRow.length);
                            let hasIdentifier = false;
                            let monthColCount = 0;

                            for (let c = 0; c < colLen; c++) {
                                const fVal = fRow[c];
                                const rVal = rRow[c];
                                const cellStr = String(fVal !== undefined && fVal !== '' ? fVal : (rVal ?? '')).trim().toLowerCase().replace(/\s+/g, '');
                                if (cellStr === 'name' || cellStr === 'id' || /^(s\.?n\.?|sn|sl\.?n?o?\.?|emp(loyee)?_?id)$/i.test(cellStr)) {
                                    hasIdentifier = true;
                                }
                                if (headerToYearMonth(fVal) || headerToYearMonth(rVal)) {
                                    monthColCount++;
                                }
                            }
                            if (hasIdentifier && monthColCount >= 1) {
                                headerRow = r;
                                break;
                            }
                        }
                    }

                    // Fallback pass 2: first row containing 'name' or 'id'
                    if (headerRow === -1) {
                        for (let r = 0; r < maxScanRows; r++) {
                            const lower = (formattedRows[r] || []).map(c => String(c ?? '').trim().toLowerCase());
                            if (lower.includes('name') || lower.includes('id')) {
                                headerRow = r;
                                break;
                            }
                        }
                    }

                    // Fallback pass 3: default to row 0
                    if (headerRow === -1) {
                        headerRow = 0;
                    }

                    // ── 3. Classify columns in detected header row ─────────
                    const fHeaderRow = formattedRows[headerRow] || [];
                    const rHeaderRow = rawRows[headerRow] || [];
                    const headerColCount = Math.max(fHeaderRow.length, rHeaderRow.length);

                    let idColIdx    = -1;
                    let snColIdx    = -1;
                    let nameColIdx  = -1;
                    let desigColIdx = -1;
                    const monthCols = [];  // [{ colIdx, yearMonth }]

                    for (let idx = 0; idx < headerColCount; idx++) {
                        const fVal = fHeaderRow[idx];
                        const rVal = rHeaderRow[idx];
                        const hStr = String(fVal !== undefined && fVal !== '' ? fVal : (rVal ?? '')).trim();
                        const hLow = hStr.toLowerCase().replace(/\s+/g, '');

                        const ym = headerToYearMonth(fVal) || headerToYearMonth(rVal);
                        if (ym) {
                            monthCols.push({ colIdx: idx, yearMonth: ym });
                            continue;
                        }

                        if (idColIdx === -1 && /^(id|emp(loyee)?_?id)$/i.test(hLow)) {
                            idColIdx = idx;
                        } else if (snColIdx === -1 && /^(s\.?n\.?|sn|sl\.?n?o?\.?|serial_?no)$/i.test(hLow)) {
                            snColIdx = idx;
                        } else if (nameColIdx === -1 && hLow === 'name') {
                            nameColIdx = idx;
                        } else if (desigColIdx === -1 && (hLow === 'desig' || hLow === 'designation' || hLow === 'post')) {
                            desigColIdx = idx;
                        }
                    }

                    if (idColIdx === -1 && snColIdx !== -1) {
                        idColIdx = snColIdx;
                    }

                    console.log("[PF Master Parser] Detected Header Row:", headerRow);
                    console.log("[PF Master Parser] Detected Month Columns:", monthCols);

                    // ── 4. Validate detected columns ───────────────────────
                    if (nameColIdx === -1) {
                        const rawHeaders = [];
                        for (let i = 0; i < headerColCount; i++) {
                            rawHeaders.push(String(fHeaderRow[i] !== undefined && fHeaderRow[i] !== '' ? fHeaderRow[i] : (rHeaderRow[i] ?? '')).trim());
                        }
                        return reject(new Error(
                            'Could not detect "Name" column in the PF header row.\n' +
                            `Found headers: ${rawHeaders.slice(0, 10).join(', ')}…`
                        ));
                    }
                    if (monthCols.length === 0) {
                        return reject(new Error(
                            'No monthly columns detected (e.g. "Jan-16", "Feb-16").\n' +
                            'Ensure column headers are in "Mon-YY" or "Mon-YYYY" format.'
                        ));
                    }

                    monthCols.sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));
                    const orderedMonthKeys = monthCols.map(m => m.yearMonth);

                    // ── 5. Parse each data row ─────────────────────────────
                    const employees = [];
                    const totalRows = Math.max(formattedRows.length, rawRows.length);

                    for (let ri = headerRow + 1; ri < totalRows; ri++) {
                        const fRow = formattedRows[ri] || [];
                        const rRow = rawRows[ri] || [];

                        const name = String(fRow[nameColIdx] !== undefined && fRow[nameColIdx] !== '' ? fRow[nameColIdx] : (rRow[nameColIdx] ?? '')).trim();
                        if (!name) continue;
                        if (/^(total|grand\s*total)$/i.test(name)) continue;

                        let empId = '';
                        if (idColIdx !== -1) {
                            empId = String(rRow[idColIdx] !== undefined && rRow[idColIdx] !== '' ? rRow[idColIdx] : (fRow[idColIdx] ?? '')).trim();
                        }
                        if (!empId || empId === '0') {
                            empId = 'EMP_' + (ri - headerRow).toString().padStart(3, '0');
                        }
                        empId = empId.replace(/[.#$\[\]\/]/g, '_');

                        const designation = desigColIdx !== -1
                            ? String(fRow[desigColIdx] !== undefined && fRow[desigColIdx] !== '' ? fRow[desigColIdx] : (rRow[desigColIdx] ?? '')).trim()
                            : '';

                        const pf_ledger = {};
                        let rowTotal = 0;

                        for (const { colIdx, yearMonth } of monthCols) {
                            const rawVal = (rRow[colIdx] !== undefined && rRow[colIdx] !== '') ? rRow[colIdx] : fRow[colIdx];
                            const amount = parseNumeric(rawVal);
                            pf_ledger[yearMonth] = amount;
                            rowTotal += amount;
                        }

                        employees.push({
                            empId,
                            name,
                            designation,
                            pf_ledger,
                            totalHistoricalPF: Math.round(rowTotal * 100) / 100,
                            updatedAt: Date.now(),
                        });
                    }

                    if (employees.length === 0) {
                        return reject(new Error('No valid employee rows found after header in PF Sheet. Check if the file has data below the header row.'));
                    }

                    resolve({ employees, monthColumns: orderedMonthKeys });

                } catch (err) {
                    reject(new Error('PF parse error: ' + err.message));
                }
            };
            reader.onerror = () => reject(new Error('FileReader could not read the PF file.'));
            reader.readAsArrayBuffer(file);
        });
    }

    // ══════════════════════════════════════════════════════════
    //  SECTION E — FIREBASE BULK SYNC (Multi-path atomic update)
    // ══════════════════════════════════════════════════════════

    /**
     * Dynamically import `update` from Firebase RTDB SDK (same version
     * as admin.html uses) and execute a single multi-path atomic write.
     *
     * Firebase path root: cpscl_pf_gratuity/
     */
    async function _syncToFirebase(employeesList, fileName) {
        // Build multi-path update object
        const updates = {};

        employeesList.forEach(emp => {
            const base = `cpscl_pf_gratuity/employees/${emp.empId}`;
            updates[`${base}/empId`]                   = emp.empId;
            updates[`${base}/name`]                    = emp.name;
            updates[`${base}/designation`]             = emp.designation;
            updates[`${base}/gratuity_ledger`]         = emp.gratuity_ledger;
            updates[`${base}/totalHistoricalGratuity`] = emp.totalHistoricalGratuity;
            updates[`${base}/lastUpdated`]             = Date.now();
        });

        // Upload audit log entry
        const logKey = `cpscl_pf_gratuity/upload_logs/master_gratuity_${Date.now()}`;
        updates[logKey] = {
            fileName    : fileName,
            uploadedAt  : new Date().toISOString(),
            recordCount : employeesList.length,
            type        : 'master_gratuity_2014_2023',
        };

        // Retrieve the shared Firebase db instance exposed by admin.html
        const db  = (typeof window.getDatabase === 'function') ? window.getDatabase() : null;
        const refFn = window.ref;

        if (!db || typeof refFn !== 'function') {
            throw new Error(
                'Firebase db instance not available. Ensure you are logged in and admin.html has initialised Firebase.'
            );
        }

        // Dynamically import `update` from Firebase (not globally exposed)
        const { update } = await import(
            'https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js'
        );

        const rootRef = refFn(db, '/');
        await update(rootRef, updates);
    }

    /**
     * Bulk atomic multi-path update for PF data.
     * Merges into cpscl_pf_gratuity/employees/${empId} WITHOUT touching gratuity_ledger!
     */
    async function _syncPFToFirebase(employeesList, fileName) {
        const updates = {};

        employeesList.forEach(emp => {
            const base = `cpscl_pf_gratuity/employees/${emp.empId}`;
            updates[`${base}/empId`]             = emp.empId;
            updates[`${base}/name`]              = emp.name;
            updates[`${base}/designation`]       = emp.designation;
            updates[`${base}/pf_ledger`]         = emp.pf_ledger;
            updates[`${base}/totalHistoricalPF`] = emp.totalHistoricalPF;
            updates[`${base}/lastUpdated`]       = Date.now();
        });

        const logKey = `cpscl_pf_gratuity/upload_logs/master_pf_${Date.now()}`;
        updates[logKey] = {
            fileName    : fileName,
            uploadedAt  : new Date().toISOString(),
            recordCount : employeesList.length,
            type        : 'master_pf_2014_2023',
        };

        const db  = (typeof window.getDatabase === 'function') ? window.getDatabase() : null;
        const refFn = window.ref;

        if (!db || typeof refFn !== 'function') {
            throw new Error(
                'Firebase db instance not available. Ensure you are logged in and admin.html has initialised Firebase.'
            );
        }

        const { update } = await import(
            'https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js'
        );

        const rootRef = refFn(db, '/');
        await update(rootRef, updates);
    }

    // ══════════════════════════════════════════════════════════
    //  SECTION F — UPLOAD & SYNC UI RENDERER
    // ══════════════════════════════════════════════════════════

    /**
     * Main view renderer — called by pf_main.js when "Upload & Sync" tab is active.
     * Renders both the generic PF upload card AND the Master Gratuity importer card.
     */
    function renderUploadView() {
        const container = document.getElementById('pf-view-container');
        if (!container) return;

        container.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:28px;">

            <!-- ══ CARD 1: MASTER GRATUITY SHEET IMPORTER ══ -->
            <div class="erp-form-card">
                <div class="erp-form-header"
                     style="background:linear-gradient(135deg,#1d4ed8,#4f46e5); display:flex;
                            align-items:center; gap:12px; padding:18px 22px;">
                    <i class="fa-solid fa-file-excel" style="font-size:1.4rem;"></i>
                    <div>
                        <div style="font-size:1rem; font-weight:800;">
                            📂 Master Gratuity Sheet Importer
                        </div>
                        <div style="font-size:.78rem; opacity:.85; margin-top:2px;">
                            Historical 2014–2023 — Wide-format Excel to Firebase RTDB
                        </div>
                    </div>
                </div>

                <div style="padding:24px;">

                    <!-- Instruction badge -->
                    <div style="background:#eff6ff; border:1.5px solid #bfdbfe; border-radius:10px;
                                padding:10px 16px; margin-bottom:20px; font-size:.82rem; color:#1d4ed8;
                                display:flex; align-items:center; gap:10px;">
                        <i class="fa-solid fa-circle-info" style="font-size:1rem; flex-shrink:0;"></i>
                        <span>
                            <strong>Accepts wide-format Master Gratuity Sheet</strong>
                            with columns: <code>S.N / ID, Name, Desig</code>,
                            followed by monthly columns <code>Jul-15 → Jun-23</code>
                            and an optional <code>Total</code> column.
                            Column order and blank cells are handled automatically.
                        </span>
                    </div>

                    <!-- Drop zone -->
                    <div id="pf-master-drop-zone"
                         style="border:2.5px dashed #4f46e5; border-radius:14px; padding:44px 24px;
                                text-align:center; cursor:pointer; background:#f8f9ff;
                                transition:background .2s, border-color .2s;"
                         onclick="document.getElementById('pf-master-file-input').click()"
                         ondragover="PFExcelManager._mgDragOver(event)"
                         ondragleave="PFExcelManager._mgDragLeave(event)"
                         ondrop="PFExcelManager._mgDrop(event)">
                        <i id="pf-master-drop-icon" class="fa-solid fa-cloud-arrow-up"
                           style="font-size:2.8rem; color:#4f46e5; display:block; margin-bottom:14px;"></i>
                        <strong style="color:#1e293b; font-size:1rem;">
                            Click to browse or drag &amp; drop here
                        </strong>
                        <p style="color:#94a3b8; font-size:.82rem; margin-top:6px;">
                            Supported formats: <code>.xlsx</code>, <code>.xls</code>
                        </p>
                    </div>
                    <input type="file" id="pf-master-file-input" accept=".xlsx,.xls"
                           style="display:none;"
                           onchange="PFExcelManager._mgFileSelect(event)">

                    <!-- Status bar -->
                    <div id="pf-master-status"
                         style="font-size:.88rem; min-height:22px; margin-top:14px;
                                color:#64748b; display:flex; align-items:center; gap:8px;">
                    </div>

                    <!-- ── PREVIEW SECTION (hidden until parse) ── -->
                    <div id="pf-master-preview" style="display:none; margin-top:20px;">

                        <!-- Summary chips -->
                        <div id="pf-master-chips"
                             style="display:flex; flex-wrap:wrap; gap:12px; margin-bottom:18px;">
                        </div>

                        <!-- Preview table -->
                        <div style="font-size:.8rem; color:#64748b; margin-bottom:6px;" id="pf-master-preview-label">
                            Preview — first 5 records:
                        </div>
                        <div id="pf-master-table-wrap" style="overflow-x:auto; border-radius:10px;
                             border:1px solid #e2e8f0; margin-bottom:20px;">
                        </div>

                        <!-- Action buttons -->
                        <div style="display:flex; gap:12px; flex-wrap:wrap;">
                            <button id="pf-master-cancel-btn"
                                    onclick="PFExcelManager._mgReset()"
                                    style="flex:1; padding:12px 20px; background:#f1f5f9; color:#475569;
                                           border:1.5px solid #cbd5e1; border-radius:10px;
                                           font-weight:700; cursor:pointer; font-size:.9rem;">
                                <i class="fa-solid fa-rotate-left" style="margin-right:7px;"></i>Cancel / Reset
                            </button>
                            <button id="pf-master-save-btn"
                                    onclick="PFExcelManager._mgConfirmSave()"
                                    style="flex:2; padding:12px 20px;
                                           background:linear-gradient(135deg,#059669,#0d9488);
                                           color:#fff; border:none; border-radius:10px;
                                           font-weight:700; cursor:pointer; font-size:.9rem;
                                           box-shadow:0 4px 14px rgba(5,150,105,.3);">
                                <i class="fa-solid fa-cloud-arrow-up" style="margin-right:7px;"></i>
                                Confirm &amp; Save to Firebase
                            </button>
                        </div>
                    </div>

                </div>
            </div>

            <!-- ══ CARD 2: MASTER PROVIDENT FUND (PF) IMPORTER (2014–2023) ══ -->
            <div class="erp-form-card">
                <div class="erp-form-header"
                     style="background:linear-gradient(135deg,#059669,#0d9488); display:flex;
                            align-items:center; gap:12px; padding:18px 22px;">
                    <i class="fa-solid fa-file-excel" style="font-size:1.4rem;"></i>
                    <div>
                        <div style="font-size:1rem; font-weight:800;">
                            📂 Master Provident Fund (PF) Importer (2014–2023)
                        </div>
                        <div style="font-size:.78rem; opacity:.85; margin-top:2px;">
                            Historical 2014–2023 — Wide-format PF Sheet to Firebase RTDB
                        </div>
                    </div>
                </div>

                <div style="padding:24px;">

                    <!-- Instruction badge -->
                    <div style="background:#f0fdf4; border:1.5px solid #bbf7d0; border-radius:10px;
                                padding:10px 16px; margin-bottom:20px; font-size:.82rem; color:#065f46;
                                display:flex; align-items:center; gap:10px;">
                        <i class="fa-solid fa-circle-info" style="font-size:1rem; flex-shrink:0;"></i>
                        <span>
                            <strong>Accepts wide-format PF Sheet</strong>
                            (ID, Name, Desig, Jan-16 to date, Total).
                            Column order, formatted dates, and blank cells are handled automatically.
                        </span>
                    </div>

                    <!-- Drop zone -->
                    <div id="pf-master-pf-drop-zone"
                         style="border:2.5px dashed #059669; border-radius:14px; padding:44px 24px;
                                text-align:center; cursor:pointer; background:#f0fdf4;
                                transition:background .2s, border-color .2s;"
                         onclick="document.getElementById('pf-master-pf-file-input').click()"
                         ondragover="PFExcelManager._mpfDragOver(event)"
                         ondragleave="PFExcelManager._mpfDragLeave(event)"
                         ondrop="PFExcelManager._mpfDrop(event)">
                        <i id="pf-master-pf-drop-icon" class="fa-solid fa-cloud-arrow-up"
                           style="font-size:2.8rem; color:#059669; display:block; margin-bottom:14px;"></i>
                        <strong style="color:#1e293b; font-size:1rem;">
                            Click to browse or drag &amp; drop PF Master Sheet here
                        </strong>
                        <p style="color:#94a3b8; font-size:.82rem; margin-top:6px;">
                            Supported formats: <code>.xlsx</code>, <code>.xls</code>
                        </p>
                    </div>
                    <input type="file" id="pf-master-pf-file-input" accept=".xlsx,.xls"
                           style="display:none;"
                           onchange="PFExcelManager._mpfFileSelect(event)">

                    <!-- Status bar -->
                    <div id="pf-master-pf-status"
                         style="font-size:.88rem; min-height:22px; margin-top:14px;
                                color:#64748b; display:flex; align-items:center; gap:8px;">
                    </div>

                    <!-- ── PREVIEW SECTION (hidden until parse) ── -->
                    <div id="pf-master-pf-preview" style="display:none; margin-top:20px;">

                        <!-- Summary chips -->
                        <div id="pf-master-pf-chips"
                             style="display:flex; flex-wrap:wrap; gap:12px; margin-bottom:18px;">
                        </div>

                        <!-- Preview table -->
                        <div style="font-size:.8rem; color:#64748b; margin-bottom:6px;" id="pf-master-pf-preview-label">
                            Preview — first 5 records:
                        </div>
                        <div id="pf-master-pf-table-wrap" style="overflow-x:auto; border-radius:10px;
                             border:1px solid #e2e8f0; margin-bottom:20px;">
                        </div>

                        <!-- Action buttons -->
                        <div style="display:flex; gap:12px; flex-wrap:wrap;">
                            <button id="pf-master-pf-cancel-btn"
                                    onclick="PFExcelManager._mpfReset()"
                                    style="flex:1; padding:12px 20px; background:#f1f5f9; color:#475569;
                                           border:1.5px solid #cbd5e1; border-radius:10px;
                                           font-weight:700; cursor:pointer; font-size:.9rem;">
                                <i class="fa-solid fa-rotate-left" style="margin-right:7px;"></i>Cancel &amp; Reset
                            </button>
                            <button id="pf-master-pf-save-btn"
                                    onclick="PFExcelManager._mpfConfirmSave()"
                                    style="flex:2; padding:12px 20px;
                                           background:linear-gradient(135deg,#059669,#0d9488);
                                           color:#fff; border:none; border-radius:10px;
                                           font-weight:700; cursor:pointer; font-size:.9rem;
                                           box-shadow:0 4px 14px rgba(5,150,105,.3);">
                                <i class="fa-solid fa-cloud-arrow-up" style="margin-right:7px;"></i>
                                Confirm &amp; Save PF to Firebase
                            </button>
                        </div>
                    </div>

                </div>
            </div>

        </div>`;
    }

    // ══════════════════════════════════════════════════════════
    //  SECTION G — MASTER GRATUITY UI EVENT HANDLERS
    // ══════════════════════════════════════════════════════════

    /** Drag-over handler for Master zone */
    function _mgDragOver(e) {
        e.preventDefault();
        const z = document.getElementById('pf-master-drop-zone');
        if (z) { z.style.background = '#eef2ff'; z.style.borderColor = '#6366f1'; }
    }
    /** Drag-leave handler */
    function _mgDragLeave(e) {
        const z = document.getElementById('pf-master-drop-zone');
        if (z) { z.style.background = '#f8f9ff'; z.style.borderColor = '#4f46e5'; }
    }
    /** Drop handler */
    function _mgDrop(e) {
        e.preventDefault();
        _mgDragLeave(e);
        const file = e.dataTransfer?.files?.[0];
        if (file) _mgProcessFile(file);
    }
    /** File input change handler */
    function _mgFileSelect(e) {
        const file = e.target.files?.[0];
        if (file) _mgProcessFile(file);
    }

    /** Core: parse the file and render preview */
    function _mgProcessFile(file) {
        _masterFileRef  = file;
        _masterFileName = file.name;

        _mgSetStatus(
            `<i class="fa-solid fa-spinner fa-spin"></i>&nbsp; Parsing <strong>${file.name}</strong>…`,
            '#4f46e5'
        );
        document.getElementById('pf-master-preview').style.display = 'none';

        parseMasterGratuityFile(file)
            .then(({ employees, monthColumns }) => {
                _masterEmployeesList = employees;
                _masterMonthColumns  = monthColumns;

                _mgSetStatus(
                    `<i class="fa-solid fa-circle-check" style="color:#059669;"></i>
                     &nbsp;Parsed <strong>${employees.length}</strong> employees across
                     <strong>${monthColumns.length}</strong> months successfully.`,
                    '#059669'
                );
                _mgRenderPreview(employees, monthColumns);
            })
            .catch(err => {
                _mgSetStatus(
                    `<i class="fa-solid fa-circle-xmark" style="color:#ef4444;"></i>
                     &nbsp;<strong>Parse error:</strong> ${err.message}`,
                    '#ef4444'
                );
                console.error('[PFExcelManager][MasterGratuity]', err);
            });
    }

    /** Render summary chips + first-5-row preview table */
    function _mgRenderPreview(employees, monthColumns) {
        const grandTotal = employees.reduce((s, e) => s + e.totalHistoricalGratuity, 0);

        // ── Summary chips ──────────────────────────────────────
        const chips = [
            { icon:'fa-users',         label:'Total Employees',       value: employees.length,                 color:'#4f46e5' },
            { icon:'fa-calendar-days', label:'Month Columns Detected', value: monthColumns.length,             color:'#1d4ed8' },
            { icon:'fa-sack-dollar',   label:'Cumulative Gratuity',    value: _fmt(grandTotal),                color:'#059669' },
            { icon:'fa-calendar',      label:'Period',
              value: monthColumns.length > 0
                     ? `${monthColumns[0]} → ${monthColumns[monthColumns.length - 1]}`
                     : '—',
              color:'#7c3aed' },
        ];

        const chipsEl = document.getElementById('pf-master-chips');
        if (chipsEl) {
            chipsEl.innerHTML = chips.map(c => `
                <div style="background:#fff; border-radius:12px; padding:12px 16px;
                            box-shadow:0 1px 6px rgba(0,0,0,.07); border-left:4px solid ${c.color};
                            min-width:160px; flex:1;">
                    <div style="color:${c.color}; font-size:.75rem; font-weight:700; margin-bottom:3px;">
                        <i class="fa-solid ${c.icon}" style="margin-right:5px;"></i>${c.label}
                    </div>
                    <div style="font-size:1.05rem; font-weight:800; color:#1e293b;">${c.value}</div>
                </div>`).join('');
        }

        // ── Preview table (first 5 rows) ───────────────────────
        // Show up to 4 sample month columns in the preview
        const sampleMonths = monthColumns.filter((_, i) =>
            i === 0 || i === Math.floor(monthColumns.length * 0.33) ||
            i === Math.floor(monthColumns.length * 0.66) || i === monthColumns.length - 1
        ).slice(0, 4);

        const headerCells = [
            '<th style="padding:9px 12px;">ID</th>',
            '<th style="padding:9px 12px;">Name</th>',
            '<th style="padding:9px 12px;">Designation</th>',
            ...sampleMonths.map(m => `<th style="padding:9px 12px; text-align:right;">${m}</th>`),
            '<th style="padding:9px 12px; text-align:right;">Row Total</th>',
        ].join('');

        const bodyRows = employees.slice(0, 5).map((emp, i) => {
            const sampleCells = sampleMonths.map(m =>
                `<td style="padding:8px 12px; text-align:right; color:#64748b;">
                    ${_fmt(emp.gratuity_ledger[m] ?? 0)}
                 </td>`
            ).join('');
            return `
            <tr style="background:${i % 2 === 0 ? '#fff' : '#f8fafc'};">
                <td style="padding:8px 12px; color:#94a3b8;">${emp.empId}</td>
                <td style="padding:8px 12px; font-weight:600;">${emp.name}</td>
                <td style="padding:8px 12px;">${emp.designation || '—'}</td>
                ${sampleCells}
                <td style="padding:8px 12px; text-align:right; font-weight:800; color:#1d4ed8;">
                    ${_fmt(emp.totalHistoricalGratuity)}
                </td>
            </tr>`;
        }).join('');

        const tableEl = document.getElementById('pf-master-table-wrap');
        if (tableEl) {
            tableEl.innerHTML = `
            <table style="width:100%; border-collapse:collapse; font-size:.82rem;">
                <thead style="background:#1d4ed8; color:#fff;">
                    <tr>${headerCells}</tr>
                </thead>
                <tbody>${bodyRows}</tbody>
            </table>`;
        }

        // Update preview label
        const labelEl = document.getElementById('pf-master-preview-label');
        if (labelEl) {
            labelEl.textContent =
                `Preview — first ${Math.min(5, employees.length)} of ${employees.length} record(s). ` +
                `Sample months shown (4 of ${monthColumns.length} total).`;
        }

        document.getElementById('pf-master-preview').style.display = 'block';
    }

    /** "Confirm & Save to Firebase" handler */
    async function _mgConfirmSave() {
        if (!_masterEmployeesList.length) {
            _toast('No parsed data to save. Please upload a file first.', 'warning');
            return;
        }

        const saveBtn = document.getElementById('pf-master-save-btn');
        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.innerHTML =
                '<i class="fa-solid fa-spinner fa-spin" style="margin-right:7px;"></i>Saving to Firebase…';
        }

        if (typeof window.showLoader === 'function') {
            window.showLoader(`Syncing ${_masterEmployeesList.length} records to Firebase…`);
        }

        try {
            await _syncToFirebase(_masterEmployeesList, _masterFileName);

            if (typeof window.hideLoader === 'function') window.hideLoader();
            _toast(
                `✅ ${_masterEmployeesList.length} employee records synced to Firebase successfully!`,
                'success'
            );

            // Clear preview state
            _mgReset();

            // If Ledger view is currently active, signal it to reload
            if (typeof PFLedgerView !== 'undefined' && typeof PFLedgerView.reloadFromFirebase === 'function') {
                PFLedgerView.reloadFromFirebase();
            }

        } catch (err) {
            if (typeof window.hideLoader === 'function') window.hideLoader();
            _toast(`Firebase sync failed: ${err.message}`, 'error');
            console.error('[PFExcelManager][Firebase]', err);

            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.innerHTML =
                    '<i class="fa-solid fa-cloud-arrow-up" style="margin-right:7px;"></i>' +
                    'Confirm &amp; Save to Firebase';
            }
        }
    }

    /** Reset Master Gratuity state and hide preview */
    function _mgReset() {
        _masterEmployeesList = [];
        _masterMonthColumns  = [];
        _masterFileName      = '';
        _masterFileRef       = null;

        const previewEl = document.getElementById('pf-master-preview');
        if (previewEl) previewEl.style.display = 'none';

        _mgSetStatus('', '#64748b');

        const fileInput = document.getElementById('pf-master-file-input');
        if (fileInput) fileInput.value = '';

        const saveBtn = document.getElementById('pf-master-save-btn');
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML =
                '<i class="fa-solid fa-cloud-arrow-up" style="margin-right:7px;"></i>' +
                'Confirm &amp; Save to Firebase';
        }
    }

    /** Set status bar content */
    function _mgSetStatus(html, color = '#64748b') {
        const el = document.getElementById('pf-master-status');
        if (el) { el.innerHTML = html; el.style.color = color; }
    }

    // ══════════════════════════════════════════════════════════
    //  SECTION G2 — MASTER PROVIDENT FUND (PF) UI EVENT HANDLERS
    // ══════════════════════════════════════════════════════════

    function _mpfDragOver(e) {
        e.preventDefault();
        const z = document.getElementById('pf-master-pf-drop-zone');
        if (z) { z.style.background = '#dcfce7'; z.style.borderColor = '#059669'; }
    }

    function _mpfDragLeave(e) {
        const z = document.getElementById('pf-master-pf-drop-zone');
        if (z) { z.style.background = '#f0fdf4'; z.style.borderColor = '#059669'; }
    }

    function _mpfDrop(e) {
        e.preventDefault();
        _mpfDragLeave(e);
        const file = e.dataTransfer?.files?.[0];
        if (file) _mpfProcessFile(file);
    }

    function _mpfFileSelect(e) {
        const file = e.target.files?.[0];
        if (file) _mpfProcessFile(file);
    }

    function _mpfProcessFile(file) {
        _masterPfFileRef  = file;
        _masterPfFileName = file.name;

        _mpfSetStatus(
            `<i class="fa-solid fa-spinner fa-spin"></i>&nbsp; Parsing <strong>${file.name}</strong>…`,
            '#059669'
        );
        const prevEl = document.getElementById('pf-master-pf-preview');
        if (prevEl) prevEl.style.display = 'none';

        parseMasterPFFile(file)
            .then(({ employees, monthColumns }) => {
                _masterPfEmployeesList = employees;
                _masterPfMonthColumns  = monthColumns;

                _mpfSetStatus(
                    `<i class="fa-solid fa-circle-check" style="color:#059669;"></i>
                     &nbsp;Parsed <strong>${employees.length}</strong> employees across
                     <strong>${monthColumns.length}</strong> months successfully.`,
                    '#059669'
                );
                _mpfRenderPreview(employees, monthColumns);
            })
            .catch(err => {
                _mpfSetStatus(
                    `<i class="fa-solid fa-circle-xmark" style="color:#ef4444;"></i>
                     &nbsp;<strong>PF Parse error:</strong> ${err.message}`,
                    '#ef4444'
                );
                console.error('[PFExcelManager][MasterPF]', err);
            });
    }

    function _mpfRenderPreview(employees, monthColumns) {
        const grandTotal = employees.reduce((s, e) => s + (e.totalHistoricalPF || 0), 0);

        // ── Summary chips ──────────────────────────────────────
        const chips = [
            { icon:'fa-users',         label:'Employees Found',        value: employees.length,                 color:'#059669' },
            { icon:'fa-calendar-days', label:'Month Range',
              value: monthColumns.length > 0
                     ? `${monthColumns[0]} → ${monthColumns[monthColumns.length - 1]}`
                     : '—',
              color:'#0284c7' },
            { icon:'fa-piggy-bank',    label:'Cumulative Total PF',    value: _fmt(grandTotal),                 color:'#10b981' },
            { icon:'fa-layer-group',   label:'Total Months Detected',  value: monthColumns.length,              color:'#6366f1' },
        ];

        const chipsEl = document.getElementById('pf-master-pf-chips');
        if (chipsEl) {
            chipsEl.innerHTML = chips.map(c => `
                <div style="background:#fff; border-radius:12px; padding:12px 16px;
                            box-shadow:0 1px 6px rgba(0,0,0,.07); border-left:4px solid ${c.color};
                            min-width:160px; flex:1;">
                    <div style="color:${c.color}; font-size:.75rem; font-weight:700; margin-bottom:3px;">
                        <i class="fa-solid ${c.icon}" style="margin-right:5px;"></i>${c.label}
                    </div>
                    <div style="font-size:1.05rem; font-weight:800; color:#1e293b;">${c.value}</div>
                </div>`).join('');
        }

        // ── Preview table (first 5 rows) ───────────────────────
        const sampleMonths = monthColumns.filter((_, i) =>
            i === 0 || i === Math.floor(monthColumns.length * 0.33) ||
            i === Math.floor(monthColumns.length * 0.66) || i === monthColumns.length - 1
        ).slice(0, 4);

        const headerCells = [
            '<th style="padding:9px 12px;">ID</th>',
            '<th style="padding:9px 12px;">Name</th>',
            '<th style="padding:9px 12px;">Designation</th>',
            ...sampleMonths.map(m => `<th style="padding:9px 12px; text-align:right;">${m}</th>`),
            '<th style="padding:9px 12px; text-align:right;">Total PF</th>',
        ].join('');

        const bodyRows = employees.slice(0, 5).map((emp, i) => {
            const sampleCells = sampleMonths.map(m =>
                `<td style="padding:8px 12px; text-align:right; color:#64748b;">
                    ${_fmt(emp.pf_ledger[m] ?? 0)}
                 </td>`
            ).join('');
            return `
            <tr style="background:${i % 2 === 0 ? '#fff' : '#f8fafc'};">
                <td style="padding:8px 12px; color:#94a3b8;">${emp.empId}</td>
                <td style="padding:8px 12px; font-weight:600;">${emp.name}</td>
                <td style="padding:8px 12px;">${emp.designation || '—'}</td>
                ${sampleCells}
                <td style="padding:8px 12px; text-align:right; font-weight:800; color:#059669;">
                    ${_fmt(emp.totalHistoricalPF)}
                </td>
            </tr>`;
        }).join('');

        const tableEl = document.getElementById('pf-master-pf-table-wrap');
        if (tableEl) {
            tableEl.innerHTML = `
            <table style="width:100%; border-collapse:collapse; font-size:.82rem;">
                <thead style="background:#059669; color:#fff;">
                    <tr>${headerCells}</tr>
                </thead>
                <tbody>${bodyRows}</tbody>
            </table>`;
        }

        const labelEl = document.getElementById('pf-master-pf-preview-label');
        if (labelEl) {
            labelEl.textContent =
                `Preview — first ${Math.min(5, employees.length)} of ${employees.length} record(s). ` +
                `Sample months shown (4 of ${monthColumns.length} total).`;
        }

        const prevContainer = document.getElementById('pf-master-pf-preview');
        if (prevContainer) prevContainer.style.display = 'block';
    }

    async function _mpfConfirmSave() {
        if (!_masterPfEmployeesList.length) {
            _toast('No parsed PF data to save. Please upload a PF file first.', 'warning');
            return;
        }

        const saveBtn = document.getElementById('pf-master-pf-save-btn');
        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.innerHTML =
                '<i class="fa-solid fa-spinner fa-spin" style="margin-right:7px;"></i>Saving PF to Firebase…';
        }

        if (typeof window.showLoader === 'function') {
            window.showLoader(`Syncing ${_masterPfEmployeesList.length} PF records to Firebase…`);
        }

        try {
            await _syncPFToFirebase(_masterPfEmployeesList, _masterPfFileName);

            if (typeof window.hideLoader === 'function') window.hideLoader();
            _toast(
                `✅ ${_masterPfEmployeesList.length} PF employee records synced to Firebase successfully!`,
                'success'
            );

            // Clear preview state
            _mpfReset();

            // Signal Ledger view to reload if loaded
            if (typeof PFLedgerView !== 'undefined' && typeof PFLedgerView.reloadFromFirebase === 'function') {
                PFLedgerView.reloadFromFirebase();
            }

        } catch (err) {
            if (typeof window.hideLoader === 'function') window.hideLoader();
            _toast(`Firebase PF sync failed: ${err.message}`, 'error');
            console.error('[PFExcelManager][Firebase PF]', err);

            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.innerHTML =
                    '<i class="fa-solid fa-cloud-arrow-up" style="margin-right:7px;"></i>' +
                    'Confirm &amp; Save PF to Firebase';
            }
        }
    }

    function _mpfReset() {
        _masterPfEmployeesList = [];
        _masterPfMonthColumns  = [];
        _masterPfFileName      = '';
        _masterPfFileRef       = null;

        const previewEl = document.getElementById('pf-master-pf-preview');
        if (previewEl) previewEl.style.display = 'none';

        _mpfSetStatus('', '#64748b');

        const fileInput = document.getElementById('pf-master-pf-file-input');
        if (fileInput) fileInput.value = '';

        const saveBtn = document.getElementById('pf-master-pf-save-btn');
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML =
                '<i class="fa-solid fa-cloud-arrow-up" style="margin-right:7px;"></i>' +
                'Confirm &amp; Save PF to Firebase';
        }
    }

    function _mpfSetStatus(html, color = '#64748b') {
        const el = document.getElementById('pf-master-pf-status');
        if (el) { el.innerHTML = html; el.style.color = color; }
    }

    // ══════════════════════════════════════════════════════════
    //  SECTION H — GENERIC PF UPLOAD EVENT HANDLERS
    // ══════════════════════════════════════════════════════════

    function _onDragOver(e) {
        e.preventDefault();
        const z = document.getElementById('pf-drop-zone');
        if (z) z.style.background = '#dcfce7';
    }
    function _onDragLeave(e) {
        const z = document.getElementById('pf-drop-zone');
        if (z) z.style.background = '#f0fdf4';
    }
    function _onDrop(e) {
        e.preventDefault();
        _onDragLeave(e);
        const file = e.dataTransfer?.files?.[0];
        if (file) _processGenericFile(file);
    }

    function handleFileSelect(event) {
        const file = event.target.files?.[0];
        if (file) _processGenericFile(file);
    }

    function triggerParse() {
        if (!_lastParsedRecords.length) {
            _setGenericStatus('⚠️ No file loaded. Please upload an Excel file first.', '#f59e0b');
            return;
        }
        const refDate = document.getElementById('pf-ref-date')?.value;
        const records = _lastParsedRecords.map(r => ({
            name: r.name, id: r.id, monthlyAmount: r.monthlyAmount, joinDate: r.joinDate
        }));
        const enriched = (typeof PFCalcEngine !== 'undefined')
            ? PFCalcEngine.calculateBatch(records, refDate)
            : records;
        _lastParsedRecords = enriched;
        _renderGenericPreview(enriched);
        if (typeof PFLedgerView !== 'undefined') PFLedgerView.setData(enriched);
    }

    function _processGenericFile(file) {
        const refDate = document.getElementById('pf-ref-date')?.value;
        _setGenericStatus(
            `⏳ Parsing <strong>${file.name}</strong>…`, '#4f46e5'
        );
        parseFile(file, refDate)
            .then(records => {
                _setGenericStatus(
                    `✅ Successfully loaded <strong>${records.length}</strong> employee records.`,
                    '#059669'
                );
                _renderGenericPreview(records);
                if (typeof PFLedgerView !== 'undefined') PFLedgerView.setData(records);
            })
            .catch(err => {
                _setGenericStatus(`❌ ${err.message}`, '#ef4444');
                console.error('[PFExcelManager][generic]', err);
            });
    }

    function _setGenericStatus(html, color = '#64748b') {
        const el = document.getElementById('pf-upload-status');
        if (el) { el.innerHTML = html; el.style.color = color; }
    }

    function _renderGenericPreview(records) {
        const el = document.getElementById('pf-preview-table');
        if (!el || !records.length) return;
        const fmt = (typeof PFCalcEngine !== 'undefined') ? PFCalcEngine.formatBDT : v => v;
        const rows = records.slice(0, 10).map(r => `
            <tr>
                <td>${r.id}</td><td>${r.name}</td>
                <td style="text-align:right;">${fmt(r.monthlyAmount)}</td>
                <td style="text-align:center;">${r.joinDate}</td>
                <td style="text-align:center;">${r.usingMonths ?? '—'}</td>
                <td style="text-align:right;">${fmt(r.grossAmount)}</td>
                <td style="text-align:right; color:#059669; font-weight:700;">${fmt(r.netDue)}</td>
            </tr>`).join('');
        el.innerHTML = `
            <div style="overflow-x:auto; margin-top:6px;">
            <p style="color:#64748b; font-size:.8rem; margin-bottom:5px;">
                Preview — first ${Math.min(10, records.length)} of ${records.length} row(s):
            </p>
            <table style="width:100%; border-collapse:collapse; font-size:.83rem;">
                <thead style="background:#059669; color:#fff;">
                    <tr>
                        <th style="padding:8px 10px;">ID</th>
                        <th style="padding:8px 10px;">Name</th>
                        <th style="padding:8px 10px;">Monthly Amt</th>
                        <th style="padding:8px 10px;">Join Date</th>
                        <th style="padding:8px 10px;">Months</th>
                        <th style="padding:8px 10px;">Gross Amt</th>
                        <th style="padding:8px 10px;">Net Due</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
            </div>`;
    }

    // ══════════════════════════════════════════════════════════
    //  SECTION I — PUBLIC API
    // ══════════════════════════════════════════════════════════
    return {
        // Generic PF upload
        parseFile,
        getLastRecords,
        handleFileSelect,
        triggerParse,
        renderUploadView,

        // Generic drag/drop handlers (used in inline HTML)
        _onDragOver,
        _onDragLeave,
        _onDrop,

        // Master Gratuity handlers (used in inline HTML)
        _mgDragOver,
        _mgDragLeave,
        _mgDrop,
        _mgFileSelect,
        _mgConfirmSave,
        _mgReset,

        // Master PF handlers (used in inline HTML)
        _mpfDragOver,
        _mpfDragLeave,
        _mpfDrop,
        _mpfFileSelect,
        _mpfConfirmSave,
        _mpfReset,

        // Master parser & utilities (exposed for testing / external use)
        parseMasterGratuityFile,
        parseMasterPFFile,
        headerToYearMonth,

        // Constants
        REQUIRED_COLUMNS,
        MONTH_MAP,
    };

})();

window.PFExcelManager = PFExcelManager;
console.log('[PFExcelManager] Master Gratuity + Generic PF Excel Manager loaded.');
