/* ==========================================================================
   MODULE  : CPSCL Academic ERP — Teacher Evaluation & Duty Matrix Register
   VERSION : 1.0
   PATH    : cpscl/teacher_duty_matrix_manager.js
   ARCH    : 100% Direct Firebase REST | Strictly Read-Only on cpscl_exam_marks
   FEATURES:
     - Cross-Tabular Date x Teacher Evaluation Matrix
     - Multi-Subject & Multi-Group Daily Aggregation
     - Date Range & Teacher Search Filters
     - A4 Landscape Vector Print Engine with Formal Signature Blocks
   LANG    : 100% Corporate English (Zero Bengali Everywhere)
   ========================================================================== */

(function () {
    "use strict";

    console.log("[CPSCL] Teacher Duty Matrix Register v1.0 — Loading...");

    /* -----------------------------------------------------------------------
       CONSTANTS & FIREBASE CONFIG
    ----------------------------------------------------------------------- */
    const DB = "https://mousumi-computer-default-rtdb.firebaseio.com";
    const TEACHER_PATHS = ["cpscl_teachers", "cpscl_teacher_directory", "teachers"];
    const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    /* -----------------------------------------------------------------------
       TOAST HELPER (Reuses global cpsclShowToast if present)
    ----------------------------------------------------------------------- */
    function showToast(message, type = "info") {
        if (typeof window.cpsclShowToast === "function") {
            window.cpsclShowToast(message, type);
            return;
        }
        console.log(`[CPSCL][TDM][${type.toUpperCase()}] ${message}`);
    }

    /* -----------------------------------------------------------------------
       UTILITY HELPERS
    ----------------------------------------------------------------------- */
    const cleanKey = s => String(s || "").replace(/[/#$\[\].]/g, "-").replace(/\s+/g, "_").trim();
    const cleanSubjectRaw = s => String(s || "").replace(/[/#$\[\].]/g, "-").trim();
    const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    const asList = d => {
        if (!d) return [];
        if (Array.isArray(d)) return d.filter(Boolean);
        if (typeof d === "object") {
            return Object.entries(d).map(([k, v]) => {
                if (!v || typeof v !== "object") return null;
                return { _fbKey: k, ...v };
            }).filter(Boolean);
        }
        return [];
    };

    const teacherIdOf = t => String(
        t.emp_id || t.empId || t.EMP_ID || t["EMP ID"] || t.teacher_id || t.teacherId || t.id || t._fbKey || ""
    ).trim();

    const teacherNameOf = t => String(
        t.name || t.Name || t.teacher_name || t.teacherName || t.name_english || "Teacher"
    ).trim();

    const teacherMobileOf = t => String(
        t.mobile || t.Mobile || t.phone || t.contact || ""
    ).trim();

    function parseLocalDate(dateStr) {
        if (!dateStr) return null;
        const s = String(dateStr).trim();
        const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (isoMatch) {
            const y = parseInt(isoMatch[1], 10);
            const m = parseInt(isoMatch[2], 10) - 1;
            const d = parseInt(isoMatch[3], 10);
            const dt = new Date(y, m, d);
            if (!isNaN(dt.getTime())) return dt;
        }
        const dt = new Date(s);
        return isNaN(dt.getTime()) ? null : dt;
    }

    function formatDisplayDate(dateStr) {
        const dt = parseLocalDate(dateStr);
        if (!dt) return String(dateStr || "N/A");
        const dayNum = String(dt.getDate()).padStart(2, "0");
        return `${dayNum} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
    }

    function formatDayShort(dateStr) {
        const dt = parseLocalDate(dateStr);
        return dt ? DAYS[dt.getDay()] : "—";
    }

    function formatIsoDate(dateStr) {
        const dt = parseLocalDate(dateStr);
        if (!dt) return "";
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, "0");
        const d = String(dt.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    function isMarkSubmitted(rec) {
        if (rec === null || rec === undefined) return false;
        if (typeof rec === "number") return !isNaN(rec);
        if (typeof rec === "string") return rec.trim() !== "" && !isNaN(Number(rec));
        if (typeof rec === "object") {
            const fields = ["rawMark", "cq", "mcq", "practical", "mark", "marks", "total"];
            return fields.some(f => rec[f] !== undefined && rec[f] !== null && String(rec[f]).trim() !== "");
        }
        return false;
    }

    /* -----------------------------------------------------------------------
       FIREBASE REST READ WRAPPERS (Strictly Read-Only)
    ----------------------------------------------------------------------- */
    async function getJSON(path) {
        try {
            const cleanPath = String(path || "").replace(/^\/+/, "");
            const urlPath = cleanPath.includes(".json") ? cleanPath : `${cleanPath}.json`;
            const sep = urlPath.includes("?") ? "&" : "?";
            const r = await fetch(`${DB}/${urlPath}${sep}t=${Date.now()}`, { cache: "no-cache" });
            return r.ok ? await r.json() : null;
        } catch (e) {
            console.warn(`[CPSCL][TDM] Fetch failed (${path}):`, e);
            return null;
        }
    }

    /* -----------------------------------------------------------------------
       MODULE STATE
    ----------------------------------------------------------------------- */
    let isLoaded = false;
    let isAggregating = false;
    let matrixTeachers = [];    // [{ key, id, name }] sorted alphabetically
    let matrixRows = [];        // [{ dateKey, displayDate, day, countsByTeacher: Map, examNames: [] }]
    let currentFilteredRows = [];
    let currentFilteredTeachers = [];

    /* -----------------------------------------------------------------------
       SCOPED STYLES
    ----------------------------------------------------------------------- */
    function injectStyles() {
        if (document.getElementById("cpscl-tdm-style")) return;
        const st = document.createElement("style");
        st.id = "cpscl-tdm-style";
        st.innerHTML = `
        .tdm-wrap { padding: 15px 5px; font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; }
        .tdm-head { background: #ffffff; border: 1.5px solid #e2e8f0; padding: 18px 24px; border-radius: 20px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; box-shadow: 0 2px 6px rgba(0,0,0,.03); }
        .tdm-head h1 { font-size: 1.25rem; font-weight: 800; margin: 0; color: #0f172a; display: flex; align-items: center; gap: 10px; }
        .tdm-head h1 i { color: #2563eb; }
        .tdm-badge { font-size: .8rem; font-weight: 700; color: #1d4ed8; background: #eff6ff; border: 1px solid #bfdbfe; padding: 6px 16px; border-radius: 50px; }

        .tdm-card { background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 20px; padding: 20px 22px; margin-bottom: 18px; box-shadow: 0 2px 8px rgba(0,0,0,.03); }
        .tdm-toolbar { display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 12px; margin-bottom: 18px; padding: 14px 16px; background: #f8fafc; border: 1.5px solid #e2e8f0; border-radius: 16px; }
        .tdm-filter-group { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; flex: 1; }
        .tdm-field { display: flex; flex-direction: column; gap: 4px; min-width: 155px; }
        .tdm-field label { font-size: .72rem; font-weight: 800; text-transform: uppercase; letter-spacing: .4px; color: #475569; padding-left: 8px; }
        .tdm-ctl { height: 38px; border: 1.5px solid #cbd5e1; border-radius: 50px; padding: 0 14px; font-size: .84rem; font-weight: 600; outline: none; background: #ffffff; color: #1e293b; transition: border-color .2s; }
        .tdm-ctl:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,.12); }

        .tdm-btn-group { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
        .tdm-btn { height: 38px; padding: 0 18px; border-radius: 50px; border: none; font-weight: 700; font-size: .82rem; cursor: pointer; background: #2563eb; color: #ffffff; transition: all .2s ease; display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
        .tdm-btn:hover { background: #1d4ed8; transform: translateY(-1px); }
        .tdm-btn.orange { background: #ea580c; }
        .tdm-btn.orange:hover { background: #c2410c; }
        .tdm-btn.ghost { background: #ffffff; border: 1.5px solid #cbd5e1; color: #334155; }
        .tdm-btn.ghost:hover { background: #f1f5f9; border-color: #94a3b8; color: #0f172a; }

        .tdm-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 18px; }
        .tdm-metric { background: #f8fafc; border: 1.5px solid #e2e8f0; border-radius: 14px; padding: 12px 16px; }
        .tdm-metric-lbl { font-size: .72rem; font-weight: 800; text-transform: uppercase; letter-spacing: .4px; color: #64748b; }
        .tdm-metric-val { font-size: 1.35rem; font-weight: 800; color: #0f172a; margin-top: 2px; }

        .tdm-table-wrap { overflow-x: auto; border: 1.5px solid #cbd5e1; border-radius: 14px; background: #ffffff; max-width: 100%; }
        .tdm-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: .82rem; }
        .tdm-table th, .tdm-table td { border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; padding: 9px 10px; text-align: center; vertical-align: middle; }
        .tdm-table th { background: #f1f5f9; color: #1e293b; font-size: .74rem; font-weight: 800; text-transform: uppercase; letter-spacing: .3px; }
        .tdm-table th.tdm-teacher-th { min-width: 110px; max-width: 150px; white-space: normal; line-height: 1.25; font-size: .72rem; }
        .tdm-table tbody tr:hover td { background: #f8fafc; }
        .tdm-table tfoot td { background: #eff6ff !important; color: #1e3a8a; font-weight: 900; border-top: 2px solid #93c5fd; border-bottom: none; font-size: .85rem; }

        .tdm-sticky-col-1 { position: sticky; left: 0; z-index: 2; background: #ffffff; min-width: 46px; width: 46px; }
        .tdm-sticky-col-2 { position: sticky; left: 46px; z-index: 2; background: #ffffff; min-width: 112px; width: 112px; white-space: nowrap; }
        .tdm-sticky-col-3 { position: sticky; left: 158px; z-index: 2; background: #ffffff; min-width: 64px; width: 64px; border-right: 2px solid #cbd5e1 !important; }
        .tdm-table thead th.tdm-sticky-col-1,
        .tdm-table thead th.tdm-sticky-col-2,
        .tdm-table thead th.tdm-sticky-col-3 { background: #f1f5f9; z-index: 3; }
        .tdm-table tfoot td.tdm-sticky-footer { position: sticky; left: 0; z-index: 3; background: #dbeafe !important; border-right: 2px solid #93c5fd !important; text-align: right; padding-right: 14px; }

        .tdm-sticky-right { position: sticky; right: 0; z-index: 2; background: #f8fafc; border-left: 2px solid #cbd5e1 !important; min-width: 92px; font-weight: 900; color: #0f172a; }
        .tdm-table thead th.tdm-sticky-right { background: #e2e8f0; z-index: 3; }
        .tdm-table tfoot td.tdm-sticky-right { background: #bfdbfe !important; color: #1e3a8a; border-left: 2px solid #60a5fa !important; font-size: .92rem; }

        .tdm-count-pill { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 24px; padding: 0 7px; border-radius: 50px; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; font-weight: 800; font-size: .8rem; }
        .tdm-dash { color: #94a3b8; font-weight: 600; }
        .tdm-empty { padding: 40px 20px; text-align: center; color: #64748b; background: #f8fafc; border-radius: 14px; border: 1.5px dashed #cbd5e1; }

        @media (max-width: 768px) {
            .tdm-head { border-radius: 16px; }
            .tdm-field { min-width: 100%; }
            .tdm-sticky-col-1, .tdm-sticky-col-2, .tdm-sticky-col-3, .tdm-sticky-right, .tdm-table tfoot td.tdm-sticky-footer { position: static; }
        }
        `;
        document.head.appendChild(st);
    }

    /* -----------------------------------------------------------------------
       SIDEBAR INJECTION (Under #te-submenu, fallback to #trust-exam-submenu-items)
    ----------------------------------------------------------------------- */
    function injectSidebar(attempts = 0) {
        if (document.getElementById("te-link-duty-matrix")) return;

        const teSubmenu = document.getElementById("te-submenu");
        if (teSubmenu) {
            const li = document.createElement("li");
            li.innerHTML = `
                <a class="trust-sub-link" id="te-link-duty-matrix" onclick="window.openTeacherDutyMatrix(this)">
                    <span class="trust-sub-indicator"></span>
                    <span>Teacher Duty Matrix Register</span>
                </a>`;
            teSubmenu.appendChild(li);
            return;
        }

        if (attempts < 25) {
            setTimeout(() => injectSidebar(attempts + 1), 250);
            return;
        }

        const fallbackMenu = document.getElementById("trust-exam-submenu-items");
        if (fallbackMenu) {
            const li = document.createElement("li");
            li.innerHTML = `
                <a class="trust-sub-link" id="te-link-duty-matrix" onclick="window.openTeacherDutyMatrix(this)">
                    <span class="trust-sub-indicator" style="background:#2563eb;"></span>
                    <span>Teacher Duty Matrix Register</span>
                </a>`;
            fallbackMenu.appendChild(li);
        }
    }

    /* -----------------------------------------------------------------------
       DATA AGGREGATION PIPELINE (Read-Only)
    ----------------------------------------------------------------------- */
    function buildGroupCandidates(dutyGroup, overrides, allStudents) {
        const gTrim = String(dutyGroup || "").trim();
        let groupStudentIds = [];

        if (gTrim && norm(gTrim) !== "allgroups" && norm(gTrim) !== "all") {
            groupStudentIds = Object.keys(overrides || {}).filter(sId => norm(overrides[sId]) === norm(gTrim));
        }

        if (!groupStudentIds.length) {
            const gLower = gTrim.toLowerCase();
            if (gLower.includes("science")) {
                groupStudentIds = allStudents.filter(s => {
                    const sec = String(s.section_batch || s.section || s.group || s.department || "").toLowerCase();
                    return sec.includes("sci") || (!sec.includes("hum") && !sec.includes("arts") && !sec.includes("bus") && !sec.includes("com"));
                }).map(s => String(s.student_id || s.std_id || s.id || "").trim()).filter(Boolean);
            } else if (gLower.includes("humanities") || gLower.includes("arts")) {
                groupStudentIds = allStudents.filter(s => {
                    const sec = String(s.section_batch || s.section || s.group || s.department || "").toLowerCase();
                    return sec.includes("hum") || sec.includes("arts");
                }).map(s => String(s.student_id || s.std_id || s.id || "").trim()).filter(Boolean);
            } else if (gLower.includes("business") || gLower.includes("commerce")) {
                groupStudentIds = allStudents.filter(s => {
                    const sec = String(s.section_batch || s.section || s.group || s.department || "").toLowerCase();
                    return sec.includes("bus") || sec.includes("com");
                }).map(s => String(s.student_id || s.std_id || s.id || "").trim()).filter(Boolean);
            } else {
                groupStudentIds = allStudents
                    .map(s => String(s.student_id || s.std_id || s.id || "").trim())
                    .filter(Boolean);
            }
        }

        return groupStudentIds;
    }

    async function loadMatrixData() {
        if (isAggregating) return;
        isAggregating = true;

        try {
            // 1. Fetch teachers from all 3 sources and deduplicate by ID
            const teacherResults = await Promise.all(TEACHER_PATHS.map(p => getJSON(p)));
            const teacherById = new Map();
            const teacherIdByMobile = new Map();

            teacherResults.forEach(raw => {
                asList(raw).forEach(t => {
                    if (!t || typeof t !== "object" || t.status === "Inactive") return;
                    const tid = teacherIdOf(t);
                    if (!tid) return;
                    const tname = teacherNameOf(t);
                    const mob = teacherMobileOf(t);

                    const existing = teacherById.get(tid) || {};
                    teacherById.set(tid, {
                        ...existing,
                        ...t,
                        id: tid,
                        name: tname !== "Teacher" ? tname : (existing.name || tname)
                    });
                    if (mob) teacherIdByMobile.set(mob, tid);
                });
            });

            // 2. Fetch exams from cpscl_ssc27_exams and fallback cpscl_exams
            const [ssc27Raw, allExRaw, stdRaw, shallowObj] = await Promise.all([
                getJSON("cpscl_ssc27_exams"),
                getJSON("cpscl_exams"),
                getJSON("cpscl_students"),
                getJSON("cpscl_exam_marks.json?shallow=true")
            ]);

            const shallowMarksKeys = (shallowObj && typeof shallowObj === "object") ? Object.keys(shallowObj) : [];

            const exMap = new Map();
            asList(allExRaw).forEach(ex => {
                if (ex && ex.id) {
                    const cInfo = String(ex.class || "").toLowerCase();
                    const idStr = String(ex.id).toLowerCase();
                    const isEight = cInfo.includes("8") || cInfo.includes("eight") || cInfo.includes("scholarship");
                    if (!isEight && (idStr.includes("ssc27") || cInfo.includes("10") || cInfo.includes("ssc"))) {
                        exMap.set(String(ex.id), ex);
                    }
                }
            });
            asList(ssc27Raw).forEach(ex => {
                if (ex && ex.id) exMap.set(String(ex.id), ex);
            });

            const exams = Array.from(exMap.values()).sort((a, b) => {
                const da = formatIsoDate(a.date || a.exam_date || "");
                const db = formatIsoDate(b.date || b.exam_date || "");
                return db.localeCompare(da);
            });

            // 3. Filter SSC-27 / Class 10 students
            const allStudents = asList(stdRaw).filter(s => {
                const cName = String(s.class_name || s.class || s["Class Name *"] || "").trim().toLowerCase();
                const bName = String(s.section_batch || s.section || s.batch || s["Section/Batch *"] || "").trim().toLowerCase();
                const isEight = cName.includes("8") || cName.includes("eight") || bName.includes("scholarship");
                return !isEight && (cName.includes("10") || cName.includes("ssc") || bName.includes("ssc") || bName.includes("27"));
            });

            // 4. Pre-fetch exam_teacher_assignments & group overrides in parallel across all exams
            const [etaList, ovList] = await Promise.all([
                Promise.all(exams.map(ex => getJSON(`exam_teacher_assignments/${encodeURIComponent(ex.id)}.json`))),
                Promise.all(exams.map(ex => getJSON(`cpscl_exam_group_overrides/${encodeURIComponent(ex.id)}.json`)))
            ]);

            const marksCache = new Map(); // `${examId}__${cleanSub}` -> marksObj

            async function getSubjectMarks(examId, subjectName) {
                const cleanSub = cleanSubjectRaw(subjectName);
                const underKey = cleanSub.replace(/\s+/g, "_");
                const cacheKey = `${examId}__${cleanSub}`;
                if (marksCache.has(cacheKey)) return marksCache.get(cacheKey);

                const candidateKeys = [];
                const exactClean = `${examId}_${cleanSub}`;
                const exactUnder = `${examId}_${underKey}`;

                if (shallowMarksKeys.length > 0) {
                    if (shallowMarksKeys.includes(exactClean)) candidateKeys.push(exactClean);
                    if (underKey !== cleanSub && shallowMarksKeys.includes(exactUnder)) candidateKeys.push(exactUnder);
                    if (candidateKeys.length === 0) {
                        const prefix = `${examId}_`;
                        const normSub = norm(cleanSub);
                        const fuzzy = shallowMarksKeys.find(k => k.startsWith(prefix) && norm(k.slice(prefix.length)) === normSub);
                        if (fuzzy) candidateKeys.push(fuzzy);
                    }
                } else {
                    candidateKeys.push(exactClean);
                    if (underKey !== cleanSub) candidateKeys.push(exactUnder);
                }

                const merged = {};
                if (candidateKeys.length > 0) {
                    const fetched = await Promise.all(
                        candidateKeys.map(k => getJSON(`cpscl_exam_marks/${encodeURIComponent(k)}.json`))
                    );
                    // Merge reverse-priority so exactClean overrides exactUnder if both exist
                    for (let i = fetched.length - 1; i >= 0; i--) {
                        const obj = fetched[i];
                        if (obj && typeof obj === "object") {
                            Object.keys(obj).forEach(sid => {
                                const cleanSid = String(sid).trim();
                                if (cleanSid) merged[cleanSid] = obj[sid];
                            });
                        }
                    }
                }

                marksCache.set(cacheKey, merged);
                return merged;
            }

            // 5. Build date rows & aggregate evaluated duties per teacher
            const dateRowMap = new Map();       // dateKey -> row
            const activeTeacherMap = new Map(); // teacherKey -> { key, id, name }

            function resolveCanonicalTeacher(duty) {
                const rawId = String(duty.teacherId || "").trim();
                const rawName = String(duty.teacherName || "").trim();

                let resolvedId = rawId;
                if (resolvedId && !teacherById.has(resolvedId) && teacherIdByMobile.has(resolvedId)) {
                    resolvedId = teacherIdByMobile.get(resolvedId);
                }

                if (resolvedId && teacherById.has(resolvedId)) {
                    const t = teacherById.get(resolvedId);
                    return { key: resolvedId, id: resolvedId, name: t.name };
                }

                if (rawName) {
                    const nameMatch = Array.from(teacherById.values()).find(t => norm(t.name) === norm(rawName));
                    if (nameMatch) {
                        return { key: nameMatch.id, id: nameMatch.id, name: nameMatch.name };
                    }
                }

                const fallbackKey = resolvedId || `NAME_${norm(rawName) || "UNKNOWN"}`;
                return {
                    key: fallbackKey,
                    id: resolvedId || "N/A",
                    name: rawName || resolvedId || "Unassigned"
                };
            }

            for (let i = 0; i < exams.length; i++) {
                const exam = exams[i];
                const examId = String(exam.id);
                const rawDate = exam.date || exam.exam_date || "";
                const isoDate = formatIsoDate(rawDate);
                const dateKey = isoDate || rawDate || `UNSCHEDULED_${examId}`;

                const etaData = etaList[i];
                const overrides = (ovList[i] && typeof ovList[i] === "object") ? ovList[i] : {};

                // Extract duties from exam_teacher_assignments/{examId} or fallback to exam.routine
                const duties = [];
                const seenDutySig = new Set();

                if (etaData && typeof etaData === "object") {
                    const rawList = (etaData.subjects && typeof etaData.subjects === "object")
                        ? Object.values(etaData.subjects)
                        : Object.values(etaData);
                    rawList.forEach(item => {
                        if (!item || typeof item !== "object") return;
                        const subject = String(item.subject || item.subjectName || item.name || "").trim();
                        const group = String(item.group || item.groupName || item.track || "All Groups").trim();
                        const tId = String(item.teacherId || item.teacher_id || item.emp_id || item.empId || "").trim();
                        const tName = String(item.teacherName || item.teacher_name || "").trim();
                        if (!subject || (!tId && !tName)) return;
                        const sig = `${norm(subject)}__${norm(group)}__${norm(tId || tName)}`;
                        if (seenDutySig.has(sig)) return;
                        seenDutySig.add(sig);
                        duties.push({ subject, group, teacherId: tId, teacherName: tName });
                    });
                }

                if (duties.length === 0 && Array.isArray(exam.routine)) {
                    exam.routine.forEach(item => {
                        if (!item || typeof item !== "object") return;
                        const subject = String(item.subject || item.subjectName || "").trim();
                        const group = String(item.group || item.groupName || "All Groups").trim();
                        const tId = String(item.teacherId || item.teacher_id || item.emp_id || item.empId || "").trim();
                        const tName = String(item.teacherName || item.teacher_name || "").trim();
                        if (!subject || (!tId && !tName)) return;
                        const sig = `${norm(subject)}__${norm(group)}__${norm(tId || tName)}`;
                        if (seenDutySig.has(sig)) return;
                        seenDutySig.add(sig);
                        duties.push({ subject, group, teacherId: tId, teacherName: tName });
                    });
                }

                if (duties.length === 0) continue;

                if (!dateRowMap.has(dateKey)) {
                    dateRowMap.set(dateKey, {
                        dateKey,
                        isoDate,
                        displayDate: isoDate ? formatDisplayDate(isoDate) : (rawDate || "N/A"),
                        day: isoDate ? formatDayShort(isoDate) : "—",
                        countsByTeacher: new Map(),
                        examNames: []
                    });
                }
                const rowObj = dateRowMap.get(dateKey);
                if (exam.name && !rowObj.examNames.includes(exam.name)) {
                    rowObj.examNames.push(exam.name);
                }

                // Evaluate each duty on this date
                await Promise.all(duties.map(async duty => {
                    const tInfo = resolveCanonicalTeacher(duty);
                    if (!activeTeacherMap.has(tInfo.key)) {
                        activeTeacherMap.set(tInfo.key, tInfo);
                    }

                    const groupStudentIds = buildGroupCandidates(duty.group, overrides, allStudents);
                    const totalGroupStudents = groupStudentIds.length;
                    if (totalGroupStudents === 0) return;

                    const marksObj = await getSubjectMarks(examId, duty.subject);
                    let marksSubmitted = 0;
                    groupStudentIds.forEach(sId => {
                        if (isMarkSubmitted(marksObj[sId])) marksSubmitted++;
                    });

                    // Silent evaluation threshold check (> 50%)
                    if ((marksSubmitted / totalGroupStudents) > 0.50) {
                        const prev = rowObj.countsByTeacher.get(tInfo.key) || 0;
                        rowObj.countsByTeacher.set(tInfo.key, prev + 1);
                    }
                }));
            }

            matrixTeachers = Array.from(activeTeacherMap.values()).sort((a, b) => {
                const cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
                return cmp !== 0 ? cmp : String(a.id).localeCompare(String(b.id));
            });

            matrixRows = Array.from(dateRowMap.values()).sort((a, b) => {
                if (a.isoDate && b.isoDate) return b.isoDate.localeCompare(a.isoDate);
                if (a.isoDate) return -1;
                if (b.isoDate) return 1;
                return b.dateKey.localeCompare(a.dateKey);
            });

            isLoaded = true;
        } finally {
            isAggregating = false;
        }
    }

    /* -----------------------------------------------------------------------
       VIEW RENDERER & FILTERING
    ----------------------------------------------------------------------- */
    function renderShell() {
        const view = document.getElementById("cpscl-tdm-main-view");
        if (!view) return;

        view.innerHTML = `
        <div class="tdm-wrap">
            <div class="tdm-head">
                <h1><i class="fa-solid fa-table-cells"></i> Teacher Evaluation &amp; Duty Matrix Register</h1>
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                    <span class="tdm-badge" id="tdm-summary-badge">Cloud Synced</span>
                </div>
            </div>

            <div class="tdm-card">
                <div class="tdm-toolbar">
                    <div class="tdm-filter-group">
                        <div class="tdm-field">
                            <label for="tdm-filter-from">From Date</label>
                            <input type="date" id="tdm-filter-from" class="tdm-ctl" onchange="window.tdmApplyFilters()">
                        </div>
                        <div class="tdm-field">
                            <label for="tdm-filter-to">To Date</label>
                            <input type="date" id="tdm-filter-to" class="tdm-ctl" onchange="window.tdmApplyFilters()">
                        </div>
                        <div class="tdm-field" style="flex:1;min-width:210px;">
                            <label for="tdm-filter-teacher">Search Teacher</label>
                            <input type="text" id="tdm-filter-teacher" class="tdm-ctl" placeholder="Filter by teacher name or ID..." oninput="window.tdmApplyFilters()">
                        </div>
                    </div>
                    <div class="tdm-btn-group">
                        <button type="button" class="tdm-btn ghost" onclick="window.tdmClearFilters()">
                            <i class="fa-solid fa-filter-circle-xmark"></i> Reset
                        </button>
                        <button type="button" class="tdm-btn ghost" onclick="window.openTeacherDutyMatrix(null, true)">
                            <i class="fa-solid fa-arrows-rotate"></i> Cloud Refresh
                        </button>
                        <button type="button" class="tdm-btn orange" onclick="window.tePrintDutyMatrix()">
                            <i class="fa-solid fa-print"></i> Print Matrix Report
                        </button>
                    </div>
                </div>

                <div class="tdm-metrics" id="tdm-metrics-bar"></div>
                <div id="tdm-matrix-container"></div>
            </div>
        </div>`;
    }

    window.tdmClearFilters = function () {
        const fromEl = document.getElementById("tdm-filter-from");
        const toEl = document.getElementById("tdm-filter-to");
        const teacherEl = document.getElementById("tdm-filter-teacher");
        if (fromEl) fromEl.value = "";
        if (toEl) toEl.value = "";
        if (teacherEl) teacherEl.value = "";
        window.tdmApplyFilters();
    };

    window.tdmApplyFilters = function () {
        const fromVal = (document.getElementById("tdm-filter-from") || {}).value || "";
        const toVal = (document.getElementById("tdm-filter-to") || {}).value || "";
        const searchVal = ((document.getElementById("tdm-filter-teacher") || {}).value || "").trim().toLowerCase();

        currentFilteredRows = matrixRows.filter(row => {
            if (!row.isoDate) return !(fromVal || toVal);
            if (fromVal && row.isoDate < fromVal) return false;
            if (toVal && row.isoDate > toVal) return false;
            return true;
        });

        currentFilteredTeachers = matrixTeachers.filter(t => {
            if (!searchVal) return true;
            return t.name.toLowerCase().includes(searchVal) || String(t.id).toLowerCase().includes(searchVal);
        });

        renderMatrixTable();
    };

    function renderMatrixTable() {
        const container = document.getElementById("tdm-matrix-container");
        const metricsEl = document.getElementById("tdm-metrics-bar");
        const badgeEl = document.getElementById("tdm-summary-badge");
        if (!container) return;

        const rows = currentFilteredRows;
        const teachers = currentFilteredTeachers;

        // Calculate totals
        const teacherTotals = new Map();
        teachers.forEach(t => teacherTotals.set(t.key, 0));

        let grandTotal = 0;
        const rowTotals = rows.map(row => {
            let sum = 0;
            teachers.forEach(t => {
                const cnt = row.countsByTeacher.get(t.key) || 0;
                sum += cnt;
                teacherTotals.set(t.key, teacherTotals.get(t.key) + cnt);
            });
            grandTotal += sum;
            return sum;
        });

        if (badgeEl) {
            badgeEl.textContent = `${rows.length} Exam Date(s) • ${teachers.length} Active Teacher(s)`;
        }

        if (metricsEl) {
            metricsEl.innerHTML = `
                <div class="tdm-metric" style="border-left:4px solid #2563eb;">
                    <div class="tdm-metric-lbl">Total Exam Dates</div>
                    <div class="tdm-metric-val">${rows.length}</div>
                </div>
                <div class="tdm-metric" style="border-left:4px solid #7c3aed;">
                    <div class="tdm-metric-lbl">Active Teachers</div>
                    <div class="tdm-metric-val">${teachers.length}</div>
                </div>
                <div class="tdm-metric" style="border-left:4px solid #059669;">
                    <div class="tdm-metric-lbl">Grand Total Evaluated Duties</div>
                    <div class="tdm-metric-val" style="color:#059669;">${grandTotal}</div>
                </div>`;
        }

        if (rows.length === 0 || teachers.length === 0) {
            container.innerHTML = `
                <div class="tdm-empty">
                    <i class="fa-solid fa-table-cells-large" style="font-size:1.6rem;opacity:.45;"></i>
                    <div style="margin-top:8px;font-weight:700;">No duty matrix records match the selected filters.</div>
                    <div style="font-size:.8rem;opacity:.75;margin-top:4px;">Adjust the date range or teacher search filter, or refresh from Cloud.</div>
                </div>`;
            return;
        }

        const headerColsHtml = teachers.map(t =>
            `<th class="tdm-teacher-th" title="${esc(t.name)} (${esc(t.id)})">${esc(t.name)}</th>`
        ).join("");

        const bodyRowsHtml = rows.map((row, idx) => {
            const cellsHtml = teachers.map(t => {
                const cnt = row.countsByTeacher.get(t.key) || 0;
                return cnt > 0
                    ? `<td><span class="tdm-count-pill">${cnt}</span></td>`
                    : `<td><span class="tdm-dash">-</span></td>`;
            }).join("");

            const rowTitle = row.examNames.length ? esc(row.examNames.join(", ")) : "";
            return `
                <tr>
                    <td class="tdm-sticky-col-1" style="font-weight:700;color:#64748b;">${idx + 1}</td>
                    <td class="tdm-sticky-col-2" style="font-weight:700;" title="${rowTitle}">${esc(row.displayDate)}</td>
                    <td class="tdm-sticky-col-3" style="font-weight:600;color:#475569;">${esc(row.day)}</td>
                    ${cellsHtml}
                    <td class="tdm-sticky-right">${rowTotals[idx] > 0 ? rowTotals[idx] : '<span class="tdm-dash">-</span>'}</td>
                </tr>`;
        }).join("");

        const footerCellsHtml = teachers.map(t => {
            const total = teacherTotals.get(t.key) || 0;
            return `<td>${total > 0 ? total : '<span class="tdm-dash">-</span>'}</td>`;
        }).join("");

        container.innerHTML = `
            <div class="tdm-table-wrap">
                <table class="tdm-table">
                    <thead>
                        <tr>
                            <th class="tdm-sticky-col-1">SL</th>
                            <th class="tdm-sticky-col-2">Exam Date</th>
                            <th class="tdm-sticky-col-3">Day</th>
                            ${headerColsHtml}
                            <th class="tdm-sticky-right">Daily Total</th>
                        </tr>
                    </thead>
                    <tbody>${bodyRowsHtml}</tbody>
                    <tfoot>
                        <tr>
                            <td colspan="3" class="tdm-sticky-footer">Teacher Total</td>
                            ${footerCellsHtml}
                            <td class="tdm-sticky-right">${grandTotal}</td>
                        </tr>
                    </tfoot>
                </table>
            </div>`;
    }

    /* -----------------------------------------------------------------------
       ENTRY POINT — window.openTeacherDutyMatrix
    ----------------------------------------------------------------------- */
    window.openTeacherDutyMatrix = async function (el, forceRefresh = false) {
        document.querySelectorAll(".trust-sub-link").forEach(l => l.classList.remove("active"));
        const linkEl = el || document.getElementById("te-link-duty-matrix");
        if (linkEl) linkEl.classList.add("active");

        document.querySelectorAll(".view-panel").forEach(p => p.classList.remove("active"));

        const top = document.getElementById("top-title");
        if (top) top.innerText = "CPSCL — Teacher Duty Matrix Register";

        const mw = document.querySelector(".main-wrapper");
        if (!mw) return;

        let view = document.getElementById("cpscl-tdm-main-view");
        if (!view) {
            view = document.createElement("div");
            view.id = "cpscl-tdm-main-view";
            view.className = "view-panel";
            mw.appendChild(view);
        }
        view.classList.add("active");

        if (!isLoaded || forceRefresh) {
            view.innerHTML = `
            <div class="tdm-wrap">
                <div class="tdm-card" style="padding:56px 24px;text-align:center;color:#64748b;">
                    <i class="fa-solid fa-circle-notch fa-spin" style="font-size:1.7rem;color:#2563eb;"></i>
                    <div style="margin-top:12px;font-weight:800;color:#0f172a;">Building Teacher Duty Matrix Register…</div>
                    <div style="font-size:.82rem;margin-top:4px;opacity:.8;">Loading exams, faculty directory, group assignments, and evaluation records from Cloud.</div>
                </div>
            </div>`;
            await loadMatrixData();
        }

        const prevFrom = (document.getElementById("tdm-filter-from") || {}).value || "";
        const prevTo = (document.getElementById("tdm-filter-to") || {}).value || "";
        const prevTeacher = (document.getElementById("tdm-filter-teacher") || {}).value || "";

        renderShell();

        if (prevFrom) document.getElementById("tdm-filter-from").value = prevFrom;
        if (prevTo) document.getElementById("tdm-filter-to").value = prevTo;
        if (prevTeacher) document.getElementById("tdm-filter-teacher").value = prevTeacher;

        window.tdmApplyFilters();
    };

    /* -----------------------------------------------------------------------
       A4 LANDSCAPE VECTOR PRINT ENGINE — window.tePrintDutyMatrix
    ----------------------------------------------------------------------- */
    window.tePrintDutyMatrix = function () {
        if (!currentFilteredRows.length || !currentFilteredTeachers.length) {
            showToast("No matrix records available to print.", "error");
            return;
        }

        const rows = currentFilteredRows;
        const teachers = currentFilteredTeachers;
        const fromVal = (document.getElementById("tdm-filter-from") || {}).value || "";
        const toVal = (document.getElementById("tdm-filter-to") || {}).value || "";

        let dateRangeLabel = "All Recorded Exam Dates";
        if (fromVal && toVal) {
            dateRangeLabel = `${formatDisplayDate(fromVal)} to ${formatDisplayDate(toVal)}`;
        } else if (fromVal) {
            dateRangeLabel = `From ${formatDisplayDate(fromVal)}`;
        } else if (toVal) {
            dateRangeLabel = `Up to ${formatDisplayDate(toVal)}`;
        } else {
            const validIsoDates = rows.map(r => r.isoDate).filter(Boolean);
            if (validIsoDates.length > 0) {
                const earliest = validIsoDates[validIsoDates.length - 1];
                const latest = validIsoDates[0];
                dateRangeLabel = earliest === latest
                    ? formatDisplayDate(latest)
                    : `${formatDisplayDate(earliest)} to ${formatDisplayDate(latest)}`;
            }
        }

        const teacherTotals = new Map();
        teachers.forEach(t => teacherTotals.set(t.key, 0));
        let grandTotal = 0;

        const rowTotals = rows.map(row => {
            let sum = 0;
            teachers.forEach(t => {
                const cnt = row.countsByTeacher.get(t.key) || 0;
                sum += cnt;
                teacherTotals.set(t.key, teacherTotals.get(t.key) + cnt);
            });
            grandTotal += sum;
            return sum;
        });

        const denseTable = teachers.length > 14;
        const fontSize = teachers.length > 20 ? "7.5px" : (denseTable ? "8px" : "9px");
        const headerFontSize = teachers.length > 20 ? "7px" : (denseTable ? "7.5px" : "8.2px");

        const headerColsHtml = teachers.map(t => `<th class="t-col">${esc(t.name)}</th>`).join("");
        const bodyRowsHtml = rows.map((row, idx) => {
            const cellsHtml = teachers.map(t => {
                const cnt = row.countsByTeacher.get(t.key) || 0;
                return `<td class="ctr ${cnt > 0 ? "val-cell" : "dash-cell"}">${cnt > 0 ? cnt : "-"}</td>`;
            }).join("");

            return `
                <tr>
                    <td class="ctr">${idx + 1}</td>
                    <td class="ctr nowrap">${esc(row.displayDate)}</td>
                    <td class="ctr">${esc(row.day)}</td>
                    ${cellsHtml}
                    <td class="ctr total-col">${rowTotals[idx] > 0 ? rowTotals[idx] : "-"}</td>
                </tr>`;
        }).join("");

        const footerCellsHtml = teachers.map(t => {
            const total = teacherTotals.get(t.key) || 0;
            return `<td class="ctr">${total > 0 ? total : "-"}</td>`;
        }).join("");

        const oldFrame = document.getElementById("tdm-print-frame");
        if (oldFrame) oldFrame.remove();

        const iframe = document.createElement("iframe");
        iframe.id = "tdm-print-frame";
        Object.assign(iframe.style, {
            position: "fixed",
            right: "0",
            bottom: "0",
            width: "0",
            height: "0",
            border: "none"
        });
        document.body.appendChild(iframe);

        const now = new Date();
        const printedDate = `${String(now.getDate()).padStart(2, "0")} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`;

        const doc = iframe.contentWindow.document;
        doc.open();
        doc.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Teacher Evaluation & Duty Register — CPSCL SSC-27</title>
<style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #ffffff; margin: 0; padding: 0; }
    .print-header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 7px; margin-bottom: 9px; }
    .print-header h1 { font-size: 15px; font-weight: 900; text-transform: uppercase; margin: 0 0 3px; letter-spacing: .5px; color: #000; }
    .print-header h2 { font-size: 12px; font-weight: 700; margin: 0; color: #1e293b; }
    .meta-bar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; border: 1.5px solid #0f172a; background: #f8fafc; padding: 5px 12px; margin-bottom: 10px; font-size: 9.5px; font-weight: 700; border-radius: 3px; }
    table { width: 100%; border-collapse: collapse; table-layout: auto; font-size: ${fontSize}; }
    th, td { border: 1px solid #1e293b !important; padding: 4px 3px; text-align: center; vertical-align: middle; }
    th { background: #f1f5f9 !important; font-weight: 800; text-transform: uppercase; font-size: ${headerFontSize}; color: #0f172a; }
    th.t-col { line-height: 1.15; word-break: break-word; }
    td.nowrap { white-space: nowrap; }
    td.val-cell { font-weight: 800; color: #0f172a; }
    td.dash-cell { color: #64748b; }
    td.total-col, th.total-col { background: #f8fafc !important; font-weight: 900; border-left: 1.5px solid #0f172a !important; }
    tfoot td { background: #e2e8f0 !important; font-weight: 900; border-top: 1.5px solid #0f172a !important; color: #000; }
    .print-signatures { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 46px; padding: 0 55px 8px; page-break-inside: avoid !important; }
    .sig-box { text-align: center; min-width: 210px; }
    .sig-line { border-top: 1.5px solid #0f172a; margin-bottom: 5px; }
    .sig-title { font-size: 10.5px; font-weight: 800; text-transform: uppercase; color: #0f172a; }
</style>
</head>
<body>
    <div class="print-header">
        <h1>CANTONMENT PUBLIC SCHOOL AND COLLEGE LALMONIRHAT</h1>
        <h2>SSC-27 Preparatory Examination &mdash; Teacher Evaluation &amp; Duty Register</h2>
    </div>

    <div class="meta-bar">
        <span>Date Range: <strong>${esc(dateRangeLabel)}</strong></span>
        <span>Total Exam Dates: <strong>${rows.length}</strong></span>
        <span>Active Teachers: <strong>${teachers.length}</strong></span>
        <span>Grand Total Evaluated Duties: <strong>${grandTotal}</strong></span>
        <span>Printed: <strong>${esc(printedDate)}</strong></span>
    </div>

    <table>
        <thead>
            <tr>
                <th style="width:28px;">SL</th>
                <th style="width:74px;">Exam Date</th>
                <th style="width:38px;">Day</th>
                ${headerColsHtml}
                <th class="total-col" style="width:52px;">Daily Total</th>
            </tr>
        </thead>
        <tbody>${bodyRowsHtml}</tbody>
        <tfoot>
            <tr>
                <td colspan="3" style="text-align:right;padding-right:8px;">Teacher Total</td>
                ${footerCellsHtml}
                <td class="total-col">${grandTotal}</td>
            </tr>
        </tfoot>
    </table>

    <div class="print-signatures">
        <div class="sig-box">
            <div class="sig-line"></div>
            <div class="sig-title">Prepared By (Exam Cell)</div>
        </div>
        <div class="sig-box">
            <div class="sig-line"></div>
            <div class="sig-title">Principal / In-Charge</div>
        </div>
    </div>
</body>
</html>`);
        doc.close();

        setTimeout(() => {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch (e) {
                console.error("[CPSCL][TDM] Print error:", e);
            }
        }, 350);
    };

    /* -----------------------------------------------------------------------
       INIT
    ----------------------------------------------------------------------- */
    function init() {
        injectStyles();
        injectSidebar();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        setTimeout(init, 200);
    }
})();
