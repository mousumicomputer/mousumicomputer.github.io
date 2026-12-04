/* ==========================================================================
   MODULE: CPSCL
   SUB-SECTION: Individual Student Progress & Evaluation Card Suite
   Path: cpscl/student_progress_card_manager.js
   Architecture: Standalone Modular Engine | Single A5 Slip & Dual A4 Batch Print
   Features: Distinct Watermark | Subject-Header Matrix | 100% Pure English Corporate
   ========================================================================== */

(function () {
    console.log("Loading CPSCL Student Progress Card Suite (Distinct Watermark & Dual-Print Active)...");

    const CPSCL_LOGO_URL = 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEg-795xmOcuKYH8wjija8JrA-qVjfOp_4KieeZ1pOQJaqX2uXsqGLMo09AXsGGsfGjH9LpK5fPlUNGbebFguiAzPC_YvbRXcHePj7cORQd6GMxDUg-LCeXtmNkccGI2K4Hv73PJqJkGX0Ju9N4knQuqKOAImqB6qy_WWFXpKeIaQhRgk7YbLqBLpCmL0cio/s1600/%E0%A6%95%E0%A7%8D%E0%A6%AF%E0%A6%AA%E0%A6%BE%E0%A6%A8%E0%A7%8D%E0%A6%9F%E0%A6%A8%E0%A6%AE%E0%A7%87%E0%A6%A8%E0%A7%8D%E0%A6%9F_%E0%A6%AA%E0%A6%BE%E0%A6%AC%E0%A6%B2%E0%A6%BF%E0%A6%95_%E0%A6%B8%E0%A7%8D%E0%A6%9F%E0%A7%81%E0%A6%B2_%E0%A6%93_%E0%A6%95%E0%A6%B2%E0%A7%87%E0%A6%9C_%E0%A6%B2%E0%A6%BE%E0%A6%B2%E0%A6%AE%E0%A6%A8%E0%A6%BF%E0%A6%B0%E0%A6%B9%E0%A6%BE%E0%A6%9F%E0%A7%87%E0%A6%B0_%E0%A6%B2%E0%A7%8B%E0%A6%97%E0%A7%8B.png';

    // 1. Inject Sidebar Sub-menu under Exam Manager
    function injectProgressCardSidebar() {
        const examSubmenu = document.getElementById('trust-exam-submenu-items');
        if (!examSubmenu) {
            setTimeout(injectProgressCardSidebar, 200);
            return;
        }

        if (document.getElementById('sub-link-student-progress-card')) return;

        const li = document.createElement('li');
        li.innerHTML = `
            <a class="trust-sub-link" id="sub-link-student-progress-card" onclick="window.switchCPSCLExamSubTab(this, 'student-progress-card')">
                <span class="trust-sub-indicator"></span>
                <span>Student Progress Card</span>
            </a>
        `;
        examSubmenu.appendChild(li);
    }

    // 2. Hook switchCPSCLExamSubTab
    const prevSwitch = window.switchCPSCLExamSubTab;
    window.switchCPSCLExamSubTab = function (element, tabKey) {
        if (typeof prevSwitch === 'function') {
            prevSwitch(element, tabKey);
        }

        if (tabKey === 'student-progress-card') {
            document.querySelectorAll('.trust-sub-link').forEach(link => link.classList.remove('active'));
            if (element) element.classList.add('active');

            document.querySelectorAll('.view-panel').forEach(p => p.classList.remove('active'));
            const topTitle = document.getElementById('top-title');
            if (topTitle) topTitle.innerText = "CPSCL Academic ERP – Student Progress Card";

            let view = document.getElementById('cpscl-student-progress-card-main-view');
            if (!view) {
                const mainWrapper = document.querySelector('.main-wrapper');
                if (mainWrapper) {
                    view = document.createElement('div');
                    view.className = 'view-panel active';
                    view.id = 'cpscl-student-progress-card-main-view';
                    mainWrapper.appendChild(view);
                }
            } else {
                view.classList.add('active');
            }

            renderCardWorkspace();
            loadCardAvailableExams();
        }
    };

    // 3. Inject Scoped Styles (Distinct Watermark & Clean Layout)
    function injectCardStyles() {
        if (document.getElementById('cpscl-card-scoped-styles')) return;
        const style = document.createElement('style');
        style.id = 'cpscl-card-scoped-styles';
        style.innerHTML = `
            .spc-wrapper { padding: 15px 5px; font-family: 'Plus Jakarta Sans', Arial, sans-serif; color: #0f172a; }
            .spc-header { background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 50px !important; padding: 14px 24px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); flex-wrap: wrap; gap: 12px; }
            .spc-header h1 { font-size: 1.25rem; font-weight: 800; color: #0f172a; margin: 0; display: flex; align-items: center; gap: 10px; }
            .spc-header h1 i { color: #2563eb; }
            .spc-badge { font-size: 11px; font-weight: 700; background: #eff6ff; color: #2563eb; border: 1px solid #bfdbfe; padding: 5px 16px; border-radius: 50px !important; }

            .spc-filter-card { background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 20px; padding: 18px 22px; margin-bottom: 20px; box-shadow: 0 1px 4px rgba(0,0,0,0.03); }
            .spc-filter-title { font-size: 0.95rem; font-weight: 800; color: #1e3a8a; margin-bottom: 12px; display: flex; align-items: center; gap: 8px; }
            .spc-exam-checkboxes { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; margin-bottom: 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; }
            .spc-chk-item { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; font-weight: 700; color: #334155; cursor: pointer; user-select: none; }
            .spc-chk-item input { width: 16px; height: 16px; accent-color: #2563eb; cursor: pointer; }

            .spc-search-bar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-top: 12px; border-top: 1px solid #e2e8f0; padding-top: 14px; }
            .spc-search-input { height: 42px; border: 1.5px solid #cbd5e1; border-radius: 50px; padding: 0 18px; font-size: 0.9rem; font-weight: 600; outline: none; width: 260px; }
            .spc-search-input:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,0.12); }

            .spc-btn-pill { height: 40px; padding: 0 20px; border-radius: 50px !important; font-size: 13px; font-weight: 700; cursor: pointer; border: none; display: inline-flex; align-items: center; justify-content: center; gap: 8px; transition: all 0.2s; text-decoration: none; }
            .spc-btn-primary { background: #2563eb; color: #fff; box-shadow: 0 2px 8px rgba(37,99,235,0.25); }
            .spc-btn-primary:hover { background: #1d4ed8; }
            .spc-btn-success { background: #059669; color: #fff; box-shadow: 0 2px 8px rgba(5,150,105,0.25); }
            .spc-btn-success:hover { background: #047857; }
            .spc-btn-outline { background: #fff; border: 1.5px solid #cbd5e1; color: #334155; }
            .spc-btn-outline:hover { background: #f8fafc; border-color: #94a3b8; }

            .spc-preview-container { background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 20px; padding: 22px; box-shadow: 0 4px 15px rgba(0,0,0,0.02); }

            /* Modern Corporate Progress Pill Bar */
            .spc-progress-wrapper { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 50px 20px; }
            .spc-progress-card { background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 24px; padding: 26px 32px; width: 100%; max-width: 440px; box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.05); text-align: center; }
            .spc-progress-track { width: 100%; height: 10px; background: #f1f5f9; border-radius: 50px; overflow: hidden; position: relative; margin: 16px 0 10px; }
            .spc-progress-fill { height: 100%; width: 0%; background: linear-gradient(90deg, #2563eb, #3b82f6); border-radius: 50px; transition: width 0.25s ease; box-shadow: 0 0 10px rgba(37,99,235,0.3); }
            .spc-progress-title { font-size: 13.5px; font-weight: 800; color: #0f172a; margin-bottom: 4px; display: flex; align-items: center; justify-content: center; gap: 8px; }
            .spc-progress-text { font-size: 11.5px; font-weight: 700; color: #64748b; min-height: 16px; }

            /* Student Slip Card Design */
            .student-slip-card {
                position: relative;
                background: #ffffff;
                border: 1.5px solid #000;
                border-radius: 8px;
                padding: 14px 18px 12px 18px;
                overflow: hidden;
                margin-bottom: 15px;
            }

            /* 🌟 Distinct Watermark: Opacity 0.12 for Clear Visibility */
            .watermark-bg {
                position: absolute;
                top: 55%;
                left: 50%;
                transform: translate(-50%, -50%);
                width: 250px;
                height: 250px;
                background-image: url('${CPSCL_LOGO_URL}');
                background-repeat: no-repeat;
                background-position: center;
                background-size: contain;
                opacity: 0.12 !important; /* Distinct watermark without obscuring text */
                pointer-events: none;
                z-index: 0;
            }

            .card-inner { position: relative; z-index: 1; }

            .slip-header { display: flex; align-items: center; border-bottom: 1.5px solid #000; padding-bottom: 6px; margin-bottom: 8px; }
            .slip-logo { width: 48px; height: 48px; object-fit: contain; flex-shrink: 0; }
            .slip-titles { flex: 1; text-align: center; margin-right: 48px; }
            .slip-titles h2 { font-size: 14px; font-weight: 800; margin: 0 0 2px 0; text-transform: uppercase; letter-spacing: 0.2px; color: #000; }
            .slip-titles h3 { font-size: 11.5px; font-weight: 700; margin: 0 0 2px 0; color: #1e3a8a; }
            .slip-titles h4 { font-size: 10.5px; font-weight: 800; margin: 0; color: #2563eb; text-transform: uppercase; letter-spacing: 0.5px; }

            .bio-strip { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 5px; padding: 5px 10px; margin-bottom: 8px; display: grid; grid-template-columns: 1.6fr 1fr 1fr; gap: 4px 10px; font-size: 10px; }
            .bio-item { display: flex; align-items: center; gap: 4px; }
            .bio-label { color: #64748b; font-weight: 700; }
            .bio-val { font-weight: 800; color: #0f172a; }
            .badge-grp { background: #eff6ff; color: #2563eb; border: 1px solid #bfdbfe; padding: 1px 7px; border-radius: 50px; font-size: 9.5px; font-weight: 800; }

            .matrix-table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
            .matrix-table th, .matrix-table td { border: 1px solid #000; padding: 3.5px 4px; font-size: 9.5px; text-align: center; line-height: 1.15; }
            .matrix-table th { background-color: #f1f5f9; font-weight: 800; color: #000; }
            .matrix-table td.exam-name { text-align: left; font-weight: 700; padding-left: 6px; }
            .matrix-table td.score-total { font-weight: 800; background-color: #f8fafc; }
            .matrix-table tr.total-row td { font-weight: 900; background-color: #e2e8f0; border-top: 1.5px solid #000; }

            .summary-bar { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; margin-bottom: 8px; }
            .sum-box { border: 1px solid #000; border-radius: 4px; padding: 4px 2px; text-align: center; background: #ffffff; }
            .sum-box .sb-title { font-size: 8px; font-weight: 800; text-transform: uppercase; color: #64748b; margin-bottom: 1px; }
            .sum-box .sb-val { font-size: 11.5px; font-weight: 900; color: #000; }
            .sum-box.highlight { background: #fef2f2; border-color: #b91c1c; }
            .sum-box.highlight .sb-val { color: #b91c1c; }

            .remarks-line { border: 1px solid #cbd5e1; border-radius: 4px; padding: 5px 8px; font-size: 9.5px; background: #f8fafc; margin-bottom: 8px; color: #334155; }
            .remarks-line strong { color: #0f172a; }

            /* Signature block: sufficient space (35px) for signatures and official seal */
            .sig-container { display: flex; justify-content: space-between; align-items: flex-end; padding: 0 8px 2px 8px; margin-top: 6px; }
            .sig-box { text-align: center; min-width: 140px; }
            .sig-space { height: 35px; } /* Sufficient space for signature and seal */
            .sig-line { width: 100%; border-top: 1.2px solid #000; margin-bottom: 3px; }
            .sig-text { font-size: 9.5px; font-weight: 800; color: #000; }

            .scissor-cut-divider { display: flex; align-items: center; justify-content: center; gap: 10px; margin: 12px 0; color: #64748b; font-size: 10.5px; font-weight: 700; }
            .scissor-cut-divider::before, .scissor-cut-divider::after { content: ''; flex: 1; border-bottom: 1.5px dashed #94a3b8; }
        `;
        document.head.appendChild(style);
    }

    // 4. Render Main UI Structure
    function renderCardWorkspace() {
        const view = document.getElementById('cpscl-student-progress-card-main-view');
        if (!view) return;

        view.innerHTML = `
            <div class="spc-wrapper">
                <div class="spc-header">
                    <div>
                        <h1><i class="fa-solid fa-address-card"></i> Student Progress Report Card</h1>
                        <span style="font-size: 11px; color: #64748b; font-weight: 600;">Individual Evaluation Card • Single A5 Slip & Dual A4 Batch Printing</span>
                    </div>
                    <span class="spc-badge"><i class="fa-solid fa-certificate"></i> 100% Pure English Corporate</span>
                </div>

                <!-- Control & Search Card -->
                <div class="spc-filter-card">
                    <div class="spc-filter-title">
                        <i class="fa-solid fa-list-check"></i> 1. Select Assessments to Include in the Card
                    </div>
                    <div class="spc-exam-checkboxes" id="spcExamCheckboxes">
                        <div style="font-size: 12px; color: #64748b;">Loading registered examinations...</div>
                    </div>

                    <div class="spc-search-bar">
                        <input type="text" id="spcStudentSearchInput" class="spc-search-input" placeholder="Search by Student ID or Name..." oninput="window.onProgressCardSearch(this.value)">
                        
                        <select id="spcStudentSelectDropdown" class="spc-search-input" style="width: 280px;" onchange="window.onProgressCardSelectStudent(this.value)">
                            <option value="">-- Choose Student --</option>
                        </select>

                        <button type="button" class="spc-btn-pill spc-btn-primary" onclick="window.generateProgressCardsData()">
                            <i class="fa-solid fa-play"></i> Generate Progress Cards
                        </button>

                        <button type="button" class="spc-btn-pill spc-btn-outline" onclick="window.printSingleSelectedStudentCard()">
                            <i class="fa-solid fa-print"></i> Print This Card (Single A5)
                        </button>

                        <button type="button" class="spc-btn-pill spc-btn-success" onclick="window.printAllStudentCardsBatch()">
                            <i class="fa-solid fa-copy"></i> Print All Cards (2 per A4)
                        </button>
                    </div>
                </div>

                <!-- On-Screen Preview Area -->
                <div class="spc-preview-container">
                    <div id="spcSinglePreviewArea">
                        <div style="text-align: center; padding: 40px 20px; color: #64748b;">
                            <i class="fa-solid fa-address-card" style="font-size: 38px; color: #cbd5e1; margin-bottom: 10px;"></i>
                            <p style="font-weight: 700; margin: 0;">Select a student above to preview their individual progress card.</p>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    // 5. Data Stores & State
    let allExamsList = [];
    let allStudentsList = [];
    let groupOverrides = {};
    let computedCardStudents = [];
    let activeSelectedStudentId = null;

    async function loadCardAvailableExams() {
        const container = document.getElementById('spcExamCheckboxes');
        if (!container) return;

        let examList = [];
        try {
            const local = localStorage.getItem('cpscl_exams_registry');
            if (local) examList = JSON.parse(local);
        } catch(e){}

        const examMap = new Map();
        (Array.isArray(examList) ? examList : []).forEach(x => {
            if (x && x.id) examMap.set(String(x.id), x);
        });

        if (window.getDatabase && window.ref && window.get) {
            for (const node of ['cpscl_exams', 'cpscl_ssc27_exams']) {
                try {
                    const snap = await window.get(window.ref(window.getDatabase(), node));
                    if (snap.exists()) {
                        const data = snap.val();
                        const list = Array.isArray(data) ? data : Object.values(data || {});
                        list.forEach(x => {
                            if (x && x.id) examMap.set(String(x.id), x);
                        });
                    }
                } catch(e){}
            }
        }

        allExamsList = Array.from(examMap.values());
        allExamsList.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

        if (allExamsList.length === 0) {
            container.innerHTML = '<div style="color:#ef4444; font-weight:700;">No examinations found.</div>';
            return;
        }

        let html = '';
        allExamsList.forEach((ex) => {
            html += `
                <label class="spc-chk-item">
                    <input type="checkbox" class="spc-exam-chk" value="${ex.id}">
                    <span>${ex.name} <small style="color:#64748b;">(${ex.date ? ex.date.substring(5) : ''})</small></span>
                </label>
            `;
        });
        container.innerHTML = html;
        // Auto-run removed. User selects exams and triggers generation via button click.
    }

    function cleanFirebaseKey(name) {
        return String(name || '').replace(/[/#$\[\].]/g, '-').trim();
    }

    function parseFullMark(rawVal) {
        const parsed = Number(rawVal);
        return (Number.isFinite(parsed) && parsed > 0) ? parsed : 0;
    }

    function roundScore(val) {
        return Math.round((Number(val) || 0) * 100) / 100;
    }

    /**
     * Canonical Subject Normalizer.
     * Eliminates duplication, aliasing, prefix-clashes, and destructive string slicing.
     */
    function normalizeCanonicalSubject(rawName, track = null) {
        if (!rawName) return '';
        const trimmed = String(rawName).trim();
        if (!trimmed) return '';
        const s = trimmed.toLowerCase();
        const compact = s.replace(/[^a-z0-9]/g, '');

        // 0. Legacy combined routine slots resolved cleanly by track when provided
        if (compact === 'accgeo' || (/\bacc\b/.test(s) && /\bgeo/.test(s))) {
            if (track === 'business') return 'Acc';
            if (track === 'humanities') return 'Geography';
            return 'Acc/Geo';
        }
        if (compact === 'finhis' || (/\bfin\b/.test(s) && /\bhis/.test(s))) {
            if (track === 'business') return 'Fin';
            if (track === 'humanities') return 'History';
            return 'Fin/His';
        }
        if (compact === 'bentciv' || ((/\bb[\.\-\s]*ent\b|entrep/.test(s)) && /\bciv/.test(s))) {
            if (track === 'business') return 'B. Ent';
            if (track === 'humanities') return 'Civics';
            return 'B. Ent/Civ';
        }

        // 1. History & Islamic History (checked BEFORE Bangladesh & Islam to avoid BGS/Religion collisions)
        if (/islamic\s*hist/i.test(s)) return 'Isl. History';
        if (/\bhist(ory)?\b|\bhis\b/i.test(s)) return 'History';

        // 2. Bangladesh & Global Studies
        if (/\bbgs\b|bangladesh\s*(&|and)?\s*global|global\s*studies/i.test(s) || s === 'bangladesh') return 'BGS';

        // 3. ICT / Information & Communication Technology
        if (/\bict\b|information\s*(&|and)?\s*comm/i.test(s) || s.startsWith('inform')) return 'ICT';

        // 4. Bangla Papers
        if (/^(bangla|bengali|ban)[\s\-_]*(2nd|2|ii|second)$/i.test(s) || (/\b(bangla|bengali|ban)\b/i.test(s) && /\b(2nd|2|ii|second)\b/i.test(s))) return 'Ban 2';
        if (/^(bangla|bengali|ban)[\s\-_]*(1st|1|i|first)$/i.test(s) || (/\b(bangla|bengali|ban)\b/i.test(s) && /\b(1st|1|i|first)\b/i.test(s))) return 'Ban 1';
        if (/^(bangla|bengali|ban)$/i.test(s)) return 'Bangla';

        // 5. English Papers
        if (/^(english|eng)[\s\-_]*(2nd|2|ii|second)$/i.test(s) || (/\b(english|eng)\b/i.test(s) && /\b(2nd|2|ii|second)\b/i.test(s))) return 'Eng 2';
        if (/^(english|eng)[\s\-_]*(1st|1|i|first)$/i.test(s) || (/\b(english|eng)\b/i.test(s) && /\b(1st|1|i|first)\b/i.test(s))) return 'Eng 1';
        if (/^(english|eng)$/i.test(s)) return 'English';

        // 6. Optional / 4th Subjects
        if (/\b(higher\s*math(ematics|s)?|h[\.\-\s]*math(ematics|s)?|hm|agri(cultur(e|al))?(\s*studies)?)\b/i.test(s) || s === 'hm / agri' || s === 'hm/agri') return 'HM/Agri';
        if (/\bhome\s*sci(ence)?\b/i.test(s) || s === 'hs') return 'Home Science';

        // 7. General Mathematics
        if (/\b(general\s*)?math(s|ematics)?\b|\bmat\b/i.test(s)) return 'Math';

        // 8. Natural & General Sciences (avoid colliding with Computer/Social/Home/Political Science)
        if (/\bphys(ics)?\b|\bphy\b/i.test(s)) return 'Phy';
        if (/\bchem(istry)?\b|\bchm\b|\bche\b/i.test(s)) return 'Chem';
        if (/\bbio(logy)?\b/i.test(s)) return 'Bio';
        if (/^(general\s*)?sci(ence)?$|\bgen(eral)?\s*sci(ence)?\b|\bgensci\b/i.test(s)) return 'Sci';

        // 9. Religion & Moral Education (Unified Islam, Hindu, Buddhist, Christian, Religion Slot)
        if (/\b(islam|hindu|hinduism|buddhist|christian|religion|moral\s*edu|ime|hme|bme|cme|rel|reli)\b/i.test(s)) return 'Religion';

        // 10. Business Studies Core
        if (/\bacc(ounting)?\b/i.test(s)) return 'Acc';
        if (/\bfin(ance)?(\s*(&|and)?\s*banking)?\b/i.test(s)) return 'Fin';
        if (/\bb[\.\-\s]*ent\b|business\s*ent|entrep/i.test(s)) return 'B. Ent';

        // 11. Humanities Core (Full, untruncated canonical names)
        if (/\bgeo(g|graphy)?(\s*(&|and)?\s*environment)?\b/i.test(s)) return 'Geography';
        if (/\bciv(ics)?(\s*(&|and)?\s*citizenship)?\b/i.test(s)) return 'Civics';
        if (/\becon(omics)?\b|\beco\b/i.test(s)) return 'Economics';
        if (/\bsociol(ogy)?\b|\bsoc\b/i.test(s)) return 'Sociology';
        if (/\blogic\b/i.test(s)) return 'Logic';
        if (/\bsocial\s*sci(ence)?\b/i.test(s)) return 'Social Science';

        // 12. Clean Fallback without string slicing
        return /^[a-z]/.test(trimmed)
            ? trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
            : trimmed;
    }

    function getCanonicalSlotKey(normSub) {
        if (normSub === 'Religion') return 'slot_religion';
        if (normSub === 'HM/Agri' || normSub === 'Home Science') return 'slot_elective';
        return 'sub_' + normSub;
    }

    function getStudentTrack(st, groupOverride) {
        const overrideStr = String(groupOverride || '').trim().toLowerCase();
        if (overrideStr) {
            if (/business|commerce|b\.?\s*studies/.test(overrideStr)) return 'business';
            if (/humanities|arts|\bhum\b/.test(overrideStr)) return 'humanities';
            if (/science|\bsci\b/.test(overrideStr)) return 'science';
        }
        const info = [
            groupOverride,
            st && st.department,
            st && st.student_category,
            st && st.studentCategory,
            st && st.academic_group,
            st && st.group,
            st && st.group_name,
            st && st.stream,
            st && st.sec,
            st && st.section,
            st && st.section_batch
        ].filter(Boolean).join(' ').toLowerCase();
        if (/business|commerce|b\.?\s*studies/.test(info)) return 'business';
        if (/humanities|arts|\bhum\b/.test(info)) return 'humanities';
        return 'science';
    }

    function resolveStudentDefaultGroup(st) {
        if (!st || typeof st !== 'object') return 'Assigned Group';
        const candidates = [
            st.group,
            st.group_name,
            st.academic_group,
            st.section_batch,
            st.section,
            st.sec
        ];
        for (const c of candidates) {
            const trimmed = String(c || '').trim();
            if (trimmed) return trimmed;
        }
        return 'Assigned Group';
    }

    function parseGroupIdentity(groupName) {
        const raw = String(groupName || '').trim();
        const lower = raw.toLowerCase();

        if (!raw || /^(all(\s*groups?)?|common|everyone)$/i.test(lower)) {
            return {
                raw,
                isWildcard: true,
                broadTrack: null,
                explicitTrack: null,
                groupBase: null,
                groupKey: '__all__'
            };
        }

        if (/^(all\s*)?(science|humanities|arts|business(\s*studies)?|commerce)$/i.test(lower)) {
            const broadTrack = /business|commerce/.test(lower)
                ? 'business'
                : /humanities|arts/.test(lower)
                    ? 'humanities'
                    : 'science';
            return {
                raw,
                isWildcard: false,
                broadTrack,
                explicitTrack: broadTrack,
                groupBase: null,
                groupKey: `track_${broadTrack}`
            };
        }

        const explicitTrack = /business|commerce|b\.?\s*studies/.test(lower)
            ? 'business'
            : /humanities|arts|\bhum\b/.test(lower)
                ? 'humanities'
                : /science|\bsci\b/.test(lower)
                    ? 'science'
                    : null;

        let groupBase = null;
        const grpMatch = lower.match(/(?:^|[^a-z0-9])group[\s_-]*([a-z0-9]+?)(?:[\s_-]|$)/i)
            || lower.match(/^([a-d])\s*\((?:science|humanities|arts|business|commerce)/i);
        if (grpMatch) {
            groupBase = 'group_' + grpMatch[1].toLowerCase();
        } else {
            const stripped = lower.replace(/\([^)]*\)/g, '').trim();
            groupBase = (stripped || lower).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
        }

        const groupKey = explicitTrack ? `${groupBase}_${explicitTrack}` : groupBase;

        return {
            raw,
            isWildcard: false,
            broadTrack: null,
            explicitTrack,
            groupBase,
            groupKey
        };
    }

    function getCanonicalGroupKey(groupName) {
        return parseGroupIdentity(groupName).groupKey;
    }

    function routineGroupMatchesStudentGroup(routineGroup, studentGroupOrTrack, studentTrack) {
        const r = parseGroupIdentity(routineGroup);
        if (r.isWildcard) return true;

        const s = parseGroupIdentity(studentGroupOrTrack);
        const effTrack = studentTrack || s.explicitTrack || s.broadTrack || 'science';

        if (r.broadTrack) {
            return r.broadTrack === effTrack;
        }

        if (s.broadTrack) {
            if (r.explicitTrack) return r.explicitTrack === s.broadTrack;
            return true;
        }

        if (r.groupKey === s.groupKey) return true;

        if (r.groupBase && s.groupBase && r.groupBase === s.groupBase) {
            if (!r.explicitTrack || !s.explicitTrack) return true;
        }

        return false;
    }

    function findSubjectMarksMap(examMarks, rawSub) {
        if (!examMarks || typeof examMarks !== 'object') return {};
        if (examMarks[rawSub]) return examMarks[rawSub];
        const clean = cleanFirebaseKey(rawSub);
        if (examMarks[clean]) return examMarks[clean];
        const rawLower = String(rawSub || '').trim().toLowerCase();
        for (const k of Object.keys(examMarks)) {
            if (k.trim().toLowerCase() === rawLower || cleanFirebaseKey(k).toLowerCase() === clean.toLowerCase()) {
                return examMarks[k];
            }
        }
        return {};
    }

    function isCanonicalSubjectForTrack(normSub, track, context) {
        const s = String(normSub || '').trim().toLowerCase();
        const isSciCore = (s === 'phy' || s === 'chem' || s === 'bio');
        const isBusCore = (s === 'acc' || s === 'fin' || s === 'b. ent');
        const isHumCore = (
            s === 'history' || s === 'isl. history' || s === 'geography' ||
            s === 'civics' || s === 'economics' || s === 'sociology' || s === 'logic'
        );
        const isUnresolvedCombined = (s === 'acc/geo' || s === 'fin/his' || s === 'b. ent/civ');
        const isElective = (s === 'hm/agri' || s === 'home science');

        if (isUnresolvedCombined) return false;

        if (track === 'science') {
            if (isBusCore || isHumCore) return false;
            if (s === 'sci' && context.examHasScienceCore) return false;
            return true;
        }
        if (track === 'business') {
            if (isSciCore || isHumCore) return false;
            if (isElective) {
                const rawLower = String(context.rawSub || '').toLowerCase();
                if (/\b(higher\s*math|h[\.\-\s]*math|hm)\b/.test(rawLower)) return false;
                if (context.examHasScienceCore) return false;
            }
            return true;
        }
        if (track === 'humanities') {
            if (isSciCore || isBusCore) return false;
            if (isElective) {
                const rawLower = String(context.rawSub || '').toLowerCase();
                if (/\b(higher\s*math|h[\.\-\s]*math|hm)\b/.test(rawLower)) return false;
                if (context.examHasScienceCore) return false;
            }
            return true;
        }
        return true;
    }

    function isDailyTestExam(ex) {
        if (!ex || typeof ex !== 'object') return false;
        const label = String(ex.name || ex.examName || ex.exam_name || ex.title || '').trim();
        const type = String(ex.type || ex.examType || ex.exam_type || '').trim().toLowerCase();
        return /\bdaily\s*test\b|^dt[\s\-_]*\d+/i.test(label) || type === 'daily';
    }

    function resolveExamSubjectFullMark(ex, rawMark) {
        if (isDailyTestExam(ex)) {
            return 20;
        }
        return parseFullMark(rawMark);
    }

    /**
     * Dynamically resolves the expected canonical subject slots and full marks
     * for a given exam and specific student group (e.g., 'Group A (Science)',
     * 'Group B (Science)', 'Group C (Science)', 'Group D (Humanities)', 'Group D (Business Studies)').
     * Strictly resolves only what THAT group took in that exam, never the union of other groups.
     * Enforces the institutional Daily Test invariant (strictly 20 marks per subject slot).
     */
    function resolveGroupExamCurriculum(ex, groupName, options) {
        const opts = options || {};
        const groupIdentity = parseGroupIdentity(groupName);
        const track = opts.track || getStudentTrack(null, groupName);
        const isDaily = isDailyTestExam(ex);

        const subjectsObj = (ex && ex.subjects && typeof ex.subjects === 'object') ? ex.subjects : {};
        const subjectKeys = Object.keys(subjectsObj);
        const slotMap = new Map();
        const orderedSlots = [];

        const upsertSlot = (rawSub, fullMark, normSub) => {
            const boundedFull = isDaily ? 20 : fullMark;
            if (!normSub || boundedFull <= 0) return;
            const slotKey = getCanonicalSlotKey(normSub);
            if (!slotMap.has(slotKey)) {
                const slot = {
                    slotKey,
                    defaultLabel: normSub,
                    fullMark: boundedFull,
                    rawSubjects: [{ rawSub, fullMark: boundedFull, normSub }]
                };
                slotMap.set(slotKey, slot);
                orderedSlots.push(slot);
            } else {
                const slot = slotMap.get(slotKey);
                if (!slot.rawSubjects.some(r => r.rawSub === rawSub)) {
                    slot.rawSubjects.push({ rawSub, fullMark: boundedFull, normSub });
                }
                if (boundedFull > slot.fullMark) {
                    slot.fullMark = boundedFull;
                }
                if (normSub === 'HM/Agri') {
                    slot.defaultLabel = 'HM/Agri';
                }
            }
        };

        const examMarks = opts.examMarks && typeof opts.examMarks === 'object' ? opts.examMarks : null;
        const groupStudentIds = Array.isArray(opts.groupStudentIds) ? opts.groupStudentIds : null;

        const slotHasMarksForIds = (slot, idList) => {
            if (!examMarks || !Array.isArray(idList) || idList.length === 0) return false;
            return slot.rawSubjects.some(rawEntry => {
                const sMap = findSubjectMarksMap(examMarks, rawEntry.rawSub);
                return idList.some(sid => parseBoundedSubjectMark(sMap[sid], rawEntry.fullMark) !== null);
            });
        };

        const slotHasAnyMarksAnywhere = (slot) => {
            if (!examMarks) return false;
            return slot.rawSubjects.some(rawEntry => {
                const sMap = findSubjectMarksMap(examMarks, rawEntry.rawSub);
                return Object.values(sMap).some(rec => parseBoundedSubjectMark(rec, rawEntry.fullMark) !== null);
            });
        };

        // 1. Primary source: explicit exam routine slots matching THIS specific group
        const routine = Array.isArray(ex && ex.routine) ? ex.routine : [];
        if (routine.length > 0) {
            const matchedRoutine = routine.filter(sl =>
                sl && sl.subject && routineGroupMatchesStudentGroup(sl.group, groupName, track)
            );
            matchedRoutine.forEach(sl => {
                const rawName = String(sl.subject).trim();
                const cleanName = cleanFirebaseKey(rawName);
                const matchingKey = subjectKeys.find(
                    k => k === rawName || k === cleanName || cleanFirebaseKey(k) === cleanName
                ) || rawName;
                const fullMark = resolveExamSubjectFullMark(
                    ex,
                    parseFullMark(sl.marks) || parseFullMark(subjectsObj[matchingKey]) || parseFullMark(subjectsObj[cleanName])
                );
                const normSub = normalizeCanonicalSubject(matchingKey, track);
                upsertSlot(matchingKey, fullMark, normSub);
            });

            let finalSlots = orderedSlots;
            if (examMarks && groupStudentIds && groupStudentIds.length > 0 && !groupIdentity.broadTrack && !groupIdentity.isWildcard) {
                const groupHasAnyMarksInExam = orderedSlots.some(slot => slotHasMarksForIds(slot, groupStudentIds));
                if (groupHasAnyMarksInExam) {
                    // Prune ghost routine slots where this group has zero marks while another group was actually tested & graded in that slot
                    finalSlots = orderedSlots.filter(slot =>
                        slotHasMarksForIds(slot, groupStudentIds) || !slotHasAnyMarksAnywhere(slot)
                    );
                }
            }

            let routineMax = 0;
            finalSlots.forEach(sl => { routineMax += sl.fullMark; });
            return { slots: finalSlots, expectedMax: roundScore(routineMax) };
        }

        // 2. Fallback when ex.routine is absent/empty:
        // Resolve from ex.subjects + track rules, and when marks data is available,
        // restrict to subjects that students in THIS specific group actually took.
        const examHasScienceCore = subjectKeys.some(rawSub => {
            const n = normalizeCanonicalSubject(rawSub, track);
            return n === 'Phy' || n === 'Chem' || n === 'Bio';
        });

        const trackCandidates = [];
        subjectKeys.forEach(rawSub => {
            const normSub = normalizeCanonicalSubject(rawSub, track);
            if (!isCanonicalSubjectForTrack(normSub, track, { examHasScienceCore, rawSub })) return;
            const fullMark = resolveExamSubjectFullMark(ex, subjectsObj[rawSub]);
            if (!normSub || fullMark <= 0) return;
            trackCandidates.push({ rawSub, fullMark, normSub });
        });

        let selectedCandidates = trackCandidates;
        if (examMarks && groupStudentIds && groupStudentIds.length > 0 && !groupIdentity.broadTrack && !groupIdentity.isWildcard) {
            const groupMatchedCandidates = trackCandidates.filter(cand => {
                const sMap = findSubjectMarksMap(examMarks, cand.rawSub);
                return groupStudentIds.some(sid => parseBoundedSubjectMark(sMap[sid], cand.fullMark) !== null);
            });

            if (groupMatchedCandidates.length > 0) {
                selectedCandidates = groupMatchedCandidates;
            } else {
                const anyMarksInExam = subjectKeys.some(rawSub => {
                    const fm = resolveExamSubjectFullMark(ex, subjectsObj[rawSub]);
                    const sMap = findSubjectMarksMap(examMarks, rawSub);
                    return Object.values(sMap).some(rec => parseBoundedSubjectMark(rec, fm) !== null);
                });
                if (anyMarksInExam) {
                    selectedCandidates = [];
                }
            }
        }

        selectedCandidates.forEach(cand => {
            upsertSlot(cand.rawSub, cand.fullMark, cand.normSub);
        });

        let expectedMax = 0;
        orderedSlots.forEach(sl => { expectedMax += sl.fullMark; });

        return {
            slots: orderedSlots,
            expectedMax: roundScore(expectedMax)
        };
    }

    /**
     * Parses a student's subject mark record without treating absent/blank placeholders as 0,
     * clamped strictly to [0, configuredFull].
     */
    function parseBoundedSubjectMark(rec, configuredFull) {
        if (rec === null || rec === undefined || configuredFull <= 0) return null;
        if (typeof rec === 'number') {
            return isNaN(rec) ? null : roundScore(Math.min(Math.max(rec, 0), configuredFull));
        }
        if (typeof rec === 'string') {
            const t = rec.trim();
            if (t === '' || isNaN(Number(t))) return null;
            return roundScore(Math.min(Math.max(parseFloat(t), 0), configuredFull));
        }
        if (typeof rec === 'object') {
            if (rec.absent === true || String(rec.status || '').trim().toLowerCase() === 'absent') {
                return null;
            }
            for (const key of ['rawMark', 'total', 'mark', 'marks']) {
                if (rec[key] !== null && rec[key] !== undefined && String(rec[key]).trim() !== '') {
                    const parsed = parseFloat(rec[key]);
                    return isNaN(parsed) ? null : roundScore(Math.min(Math.max(parsed, 0), configuredFull));
                }
            }
            let partSum = 0;
            let hasPart = false;
            ['cq', 'mcq', 'practical'].forEach(field => {
                if (rec[field] !== null && rec[field] !== undefined && String(rec[field]).trim() !== '') {
                    const p = parseFloat(rec[field]);
                    if (!isNaN(p)) {
                        partSum += p;
                        hasPart = true;
                    }
                }
            });
            if (hasPart) {
                return roundScore(Math.min(Math.max(partSum, 0), configuredFull));
            }
        }
        return null;
    }

    /**
     * Pure calculation engine for progress cards.
     * Ensures consistent group-level denominators (`ExamExpectedMax(ex, st.group)`),
     * bounded subject marks, 0 marks for absent subjects without shrinking denominator,
     * and fair batch-wide cumulative ranking.
     */
    function computeStudentProgressCards(selectedExams, classStudents, examMarksStore, overridesMap) {
        const sortedExams = [...(selectedExams || [])].sort((a, b) =>
            String(a.date || '').localeCompare(String(b.date || ''))
        );
        if (sortedExams.length === 0 || !Array.isArray(classStudents) || classStudents.length === 0) {
            return [];
        }

        const latestExam = sortedExams[sortedExams.length - 1];
        const overrides = overridesMap || {};

        // 1. Pre-resolve each student's identity, baseline/current group, and per-exam group
        const preparedStudents = classStudents.map(st => {
            const sId = String(st.std_id || st.student_id || st.id || st['Student ID *'] || '').trim();
            const sName = String(st.student_name || st.name_english || st.name || st['Name (English) *'] || 'Unnamed').trim();
            const defaultGroup = resolveStudentDefaultGroup(st);

            let currentGroup = defaultGroup;
            for (let i = sortedExams.length - 1; i >= 0; i--) {
                const exOv = overrides[sortedExams[i].id];
                if (exOv && exOv[sId]) {
                    currentGroup = String(exOv[sId]).trim();
                    break;
                }
            }

            const track = getStudentTrack(st, currentGroup);
            const perExamGroups = {};
            const perExamGroupKeys = {};

            sortedExams.forEach(ex => {
                const exOv = overrides[ex.id];
                const examGroup = (exOv && exOv[sId]) ? String(exOv[sId]).trim() : currentGroup;
                perExamGroups[ex.id] = examGroup;
                perExamGroupKeys[ex.id] = getCanonicalGroupKey(examGroup);
            });

            return {
                st,
                sId,
                sName,
                currentGroup,
                currentGroupKey: getCanonicalGroupKey(currentGroup),
                track,
                perExamGroups,
                perExamGroupKeys
            };
        });

        // 2. Resolve per-exam, per-group expected curriculum & full marks
        const examGroupCurricula = {};
        sortedExams.forEach(ex => {
            const groupBuckets = new Map();

            preparedStudents.forEach(ps => {
                const gKey = ps.perExamGroupKeys[ex.id];
                const gName = ps.perExamGroups[ex.id];
                if (!groupBuckets.has(gKey)) {
                    groupBuckets.set(gKey, {
                        groupName: gName,
                        track: getStudentTrack(ps.st, gName),
                        studentIds: new Set()
                    });
                }
                if (ps.sId) groupBuckets.get(gKey).studentIds.add(ps.sId);
            });

            const exOv = overrides[ex.id];
            if (exOv && typeof exOv === 'object') {
                Object.entries(exOv).forEach(([sid, gName]) => {
                    if (!sid || !gName) return;
                    const gKey = getCanonicalGroupKey(gName);
                    if (groupBuckets.has(gKey)) {
                        groupBuckets.get(gKey).studentIds.add(String(sid).trim());
                    }
                });
            }

            examGroupCurricula[ex.id] = {};
            groupBuckets.forEach((bucket, gKey) => {
                examGroupCurricula[ex.id][gKey] = resolveGroupExamCurriculum(ex, bucket.groupName, {
                    track: bucket.track,
                    examMarks: examMarksStore ? examMarksStore[ex.id] : null,
                    groupStudentIds: Array.from(bucket.studentIds)
                });
            });
        });

        // 3. Resolve each student's per-exam slot scores against their specific group's curriculum
        const studentRecords = preparedStudents.map(ps => {
            const { st, sId, sName, currentGroup, currentGroupKey, track, perExamGroupKeys } = ps;
            const perExamResults = {};
            const slotLabelChoice = new Map();
            const groupSlotOrder = [];

            sortedExams.forEach(ex => {
                const gKey = perExamGroupKeys[ex.id];
                const curriculum = examGroupCurricula[ex.id][gKey] || { slots: [], expectedMax: 0 };
                const slotScores = {};
                let testScore = 0;

                curriculum.slots.forEach(slot => {
                    if (!slotLabelChoice.has(slot.slotKey)) {
                        slotLabelChoice.set(slot.slotKey, slot.defaultLabel);
                        groupSlotOrder.push(slot.slotKey);
                    }

                    let bestScore = null;
                    let matchedLabel = null;

                    slot.rawSubjects.forEach(rawEntry => {
                        const sMap = findSubjectMarksMap(examMarksStore ? examMarksStore[ex.id] : null, rawEntry.rawSub);
                        const rec = sMap[sId];
                        const bounded = parseBoundedSubjectMark(rec, rawEntry.fullMark);
                        if (bounded !== null) {
                            if (bestScore === null || bounded > bestScore) {
                                bestScore = bounded;
                                matchedLabel = rawEntry.normSub;
                            }
                        }
                    });

                    if (bestScore !== null) {
                        slotScores[slot.slotKey] = bestScore;
                        testScore += bestScore;
                        if (slot.slotKey === 'slot_elective' && matchedLabel === 'Home Science' && slotLabelChoice.get('slot_elective') !== 'HM/Agri') {
                            slotLabelChoice.set('slot_elective', 'Home Science');
                        }
                    } else {
                        slotScores[slot.slotKey] = '-';
                    }
                });

                testScore = roundScore(testScore);
                const expectedMax = curriculum.expectedMax;
                const testPct = expectedMax > 0 ? (testScore / expectedMax) * 100 : 0;

                perExamResults[ex.id] = {
                    curriculum,
                    slotScores,
                    testScore,
                    expectedMax,
                    testPct
                };
            });

            return {
                st,
                sId,
                sName,
                currentGroup,
                currentGroupKey,
                track,
                perExamResults,
                slotLabelChoice,
                groupSlotOrder
            };
        });

        // 4. Precompute fair per-exam ranks across the batch
        const examStudentRanks = {};
        sortedExams.forEach(ex => {
            const rankedRows = studentRecords.map(sr => ({
                sId: sr.sId,
                testPct: sr.perExamResults[ex.id].testPct,
                testScore: sr.perExamResults[ex.id].testScore
            }));

            rankedRows.sort((a, b) => {
                if (Math.abs(b.testPct - a.testPct) > 1e-6) return b.testPct - a.testPct;
                if (b.testScore !== a.testScore) return b.testScore - a.testScore;
                return a.sId.localeCompare(b.sId);
            });

            examStudentRanks[ex.id] = {};
            rankedRows.forEach((row, idx) => {
                examStudentRanks[ex.id][row.sId] = idx + 1;
            });
        });

        // 5. Compile final student card data with consistent group-level denominators
        const results = studentRecords.map(sr => {
            let grandTotal = 0;
            let studentMaxPossible = 0;
            const subjectTotals = {};
            const subjectMaxPossibles = {};
            const activeSubjectsList = sr.groupSlotOrder.map(k => sr.slotLabelChoice.get(k));

            sr.groupSlotOrder.forEach(slotKey => {
                const label = sr.slotLabelChoice.get(slotKey);
                subjectTotals[label] = 0;
                subjectMaxPossibles[label] = 0;
            });

            const examRows = sortedExams.map(ex => {
                const res = sr.perExamResults[ex.id];
                const scores = {};

                sr.groupSlotOrder.forEach(slotKey => {
                    const label = sr.slotLabelChoice.get(slotKey);
                    scores[label] = '-';
                });

                res.curriculum.slots.forEach(slot => {
                    const label = sr.slotLabelChoice.get(slot.slotKey);
                    const val = res.slotScores[slot.slotKey];
                    scores[label] = val;
                    subjectMaxPossibles[label] = roundScore((subjectMaxPossibles[label] || 0) + slot.fullMark);
                    if (typeof val === 'number') {
                        subjectTotals[label] = roundScore((subjectTotals[label] || 0) + val);
                    }
                });

                grandTotal += res.testScore;
                studentMaxPossible += res.expectedMax;

                return {
                    examId: ex.id,
                    examName: ex.name,
                    date: ex.date || '',
                    scores,
                    testScore: res.testScore,
                    testMaxMarks: res.expectedMax,
                    examRank: examStudentRanks[ex.id][sr.sId]
                };
            });

            grandTotal = roundScore(grandTotal);
            studentMaxPossible = roundScore(studentMaxPossible);
            const rawConverted = studentMaxPossible > 0 ? (grandTotal / studentMaxPossible) * 100 : 0;

            return {
                id: sr.sId,
                name: sr.sName,
                class: sortedExams[0].class || latestExam.class || sr.st.class_name || sr.st.class || 'Academic Program',
                group: sr.currentGroup,
                groupKey: sr.currentGroupKey,
                track: sr.track,
                range: sortedExams.length === 1
                    ? sortedExams[0].name
                    : `${sortedExams[0].name} to ${latestExam.name}`,
                date: new Date().toISOString().split('T')[0],
                examRows,
                activeSubjectsList,
                subjectTotals,
                subjectMaxPossibles,
                grandTotal,
                maxPossible: studentMaxPossible,
                rawConverted,
                convertedScore: parseFloat(rawConverted.toFixed(2))
            };
        });

        // 6. Fair Cumulative Ranking: Higher Converted % first, then Grand Total, then recency
        results.sort((a, b) => {
            if (Math.abs(b.rawConverted - a.rawConverted) > 1e-6) {
                return b.rawConverted - a.rawConverted;
            }
            if (b.grandTotal !== a.grandTotal) {
                return b.grandTotal - a.grandTotal;
            }
            for (let i = sortedExams.length - 1; i >= 0; i--) {
                const scA = a.examRows[i] ? a.examRows[i].testScore : 0;
                const scB = b.examRows[i] ? b.examRows[i].testScore : 0;
                if (scB !== scA) return scB - scA;
            }
            return a.id.localeCompare(b.id);
        });

        results.forEach((st, idx) => {
            delete st.rawConverted;
            st.cumulativeRank = idx + 1;
        });

        return results;
    }

    // Helper: Update Animated Loading Progress Pill
    function setProgressCardLoading(percent, text) {
        const preview = document.getElementById('spcSinglePreviewArea');
        if (!preview) return;

        let wrap = document.getElementById('spcProgressWrapper');
        if (!wrap) {
            preview.innerHTML = `
                <div class="spc-progress-wrapper" id="spcProgressWrapper">
                    <div class="spc-progress-card">
                        <div class="spc-progress-title">
                            <i class="fa-solid fa-spinner fa-spin" style="color: #2563eb;"></i>
                            <span>Compiling Progress Cards</span>
                        </div>
                        <div class="spc-progress-track">
                            <div class="spc-progress-fill" id="spcProgressFill" style="width: 0%;"></div>
                        </div>
                        <div class="spc-progress-text" id="spcProgressStatus">Initializing data engine...</div>
                    </div>
                </div>
            `;
            wrap = document.getElementById('spcProgressWrapper');
        }

        const fill = document.getElementById('spcProgressFill');
        const status = document.getElementById('spcProgressStatus');
        if (fill) fill.style.width = `${percent}%`;
        if (status) status.innerText = text;
    }

    function matchesTargetClass(studentClass, targetClass) {
        const targetClean = String(targetClass || '').trim().toLowerCase();
        if (!targetClean) return true;
        const cName = String(studentClass || '').trim().toLowerCase();
        if (!cName) return false;
        if (cName === targetClean) return true;
        const esc = str => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const targetWordRe = new RegExp(`(^|\\b)${esc(targetClean)}(\\b|$)`);
        const classWordRe = new RegExp(`(^|\\b)${esc(cName)}(\\b|$)`);
        return targetWordRe.test(cName) || classWordRe.test(targetClean);
    }

    // 6. Comprehensive Calculation Engine
    window.generateProgressCardsData = async function () {
        const checkboxes = document.querySelectorAll('.spc-exam-chk:checked');
        if (!checkboxes || checkboxes.length === 0) {
            alert("Please select at least one assessment!");
            return;
        }

        setProgressCardLoading(10, "Fetching registered assessments & students...");

        const selectedExamIds = Array.from(checkboxes).map(c => c.value);
        const selectedExams = allExamsList.filter(x => selectedExamIds.includes(x.id));
        selectedExams.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

        // 1. Fetch Students (Strictly exclude inactive, left, or tc students)
        let students = [];
        try {
            const local = localStorage.getItem('cpscl_students_cache');
            if (local) students = JSON.parse(local);
        } catch(e){}

        if (window.getDatabase && window.ref && window.get) {
            try {
                const snapS = await window.get(window.ref(window.getDatabase(), 'cpscl_students'));
                if (snapS.exists()) {
                    const data = snapS.val();
                    students = Array.isArray(data) ? data : Object.values(data || {});
                }
            } catch(e){}
        }

        const targetClass = selectedExams[0].class || '';
        const classStudents = (Array.isArray(students) ? students : []).filter(s => {
            if (!s) return false;
            const statusLower = String(s.status || '').trim().toLowerCase();
            if (statusLower === 'inactive' || statusLower === 'left' || statusLower === 'tc') return false;
            return matchesTargetClass(s.class_name || s.class || s['Class Name *'], targetClass);
        });

        allStudentsList = classStudents;

        if (classStudents.length === 0) {
            computedCardStudents = [];
            activeSelectedStudentId = null;
            populateStudentDropdown();
            const preview = document.getElementById('spcSinglePreviewArea');
            if (preview) {
                preview.innerHTML = '<div style="text-align:center; padding:35px; color:#64748b; font-weight:700;">No active students found for this class.</div>';
            }
            return;
        }

        // 2. Fetch Group Overrides
        try {
            const localOv = localStorage.getItem('cpscl_exam_group_overrides');
            if (localOv) groupOverrides = JSON.parse(localOv) || {};
        } catch(e){}

        if (window.getDatabase && window.ref && window.get) {
            try {
                const snapO = await window.get(window.ref(window.getDatabase(), 'cpscl_exam_group_overrides'));
                if (snapO.exists()) groupOverrides = snapO.val() || {};
            } catch(e){}
        }

        setProgressCardLoading(30, "Fetching assessment marks from cloud storage...");

        // 3. Fetch Marks for All Selected Exams and All Subjects
        const examMarksStore = {};
        for (const ex of selectedExams) {
            examMarksStore[ex.id] = {};
            const subsMap = new Map();
            Object.keys(ex.subjects || {}).forEach(k => subsMap.set(cleanFirebaseKey(k), k));
            if (Array.isArray(ex.routine)) {
                ex.routine.forEach(sl => {
                    if (sl && sl.subject) {
                        const raw = String(sl.subject).trim();
                        const clean = cleanFirebaseKey(raw);
                        if (raw && !subsMap.has(clean)) subsMap.set(clean, raw);
                    }
                });
            }
            const subs = Array.from(subsMap.values());
            for (const sub of subs) {
                const cleanSub = cleanFirebaseKey(sub);
                const underKey = cleanSub.replace(/\s+/g, '_');
                let sMap = {};
                try {
                    const localRaw = localStorage.getItem(`cpscl_marks_${ex.id}_${sub}`)
                        || (cleanSub !== sub ? localStorage.getItem(`cpscl_marks_${ex.id}_${cleanSub}`) : null);
                    if (localRaw) sMap = JSON.parse(localRaw) || {};
                } catch(e){}

                if (window.getDatabase && window.ref && window.get) {
                    try {
                        const snapM = await window.get(window.ref(window.getDatabase(), `cpscl_exam_marks/${ex.id}_${cleanSub}`));
                        if (snapM.exists()) sMap = { ...sMap, ...(snapM.val() || {}) };
                        if (underKey !== cleanSub) {
                            const snapU = await window.get(window.ref(window.getDatabase(), `cpscl_exam_marks/${ex.id}_${underKey}`));
                            if (snapU.exists()) sMap = { ...(snapU.val() || {}), ...sMap };
                        }
                    } catch(e){}
                }
                examMarksStore[ex.id][sub] = sMap;
            }
        }

        setProgressCardLoading(60, "Resolving group curricula & cumulative metrics...");

        // 4. Compute Grand Totals & Fair Cumulative Ranking
        computedCardStudents = computeStudentProgressCards(
            selectedExams,
            classStudents,
            examMarksStore,
            groupOverrides
        );

        setProgressCardLoading(100, "Progress Cards Ready!");

        populateStudentDropdown();

        // Smooth transition from progress pill to rendered student card
        setTimeout(() => {
            const hasActive = activeSelectedStudentId && computedCardStudents.some(s => s.id === activeSelectedStudentId);
            if (hasActive) {
                renderSingleStudentCardOnScreen(activeSelectedStudentId);
            } else if (computedCardStudents.length > 0) {
                activeSelectedStudentId = computedCardStudents[0].id;
                const select = document.getElementById('spcStudentSelectDropdown');
                if (select) select.value = activeSelectedStudentId;
                renderSingleStudentCardOnScreen(activeSelectedStudentId);
            }
        }, 220);
    };

    window.CPSCLProgressCardEngine = {
        normalizeCanonicalSubject,
        getCanonicalGroupKey,
        resolveGroupExamCurriculum,
        resolveTrackExamCurriculum: resolveGroupExamCurriculum,
        parseBoundedSubjectMark,
        getStudentTrack,
        computeStudentProgressCards
    };

    function populateStudentDropdown() {
        const select = document.getElementById('spcStudentSelectDropdown');
        if (!select) return;

        const current = select.value;
        select.innerHTML = '<option value="">-- Choose Student --</option>';

        computedCardStudents.forEach(st => {
            select.innerHTML += `<option value="${st.id}">#${st.cumulativeRank} - ${st.name} (ID: ${st.id})</option>`;
        });

        if (current && computedCardStudents.some(s => s.id === current)) {
            select.value = current;
        } else if (activeSelectedStudentId) {
            select.value = activeSelectedStudentId;
        }
    }

    window.onProgressCardSearch = function (query) {
        const q = String(query || '').trim().toLowerCase();
        const select = document.getElementById('spcStudentSelectDropdown');
        if (!q) return;

        const match = computedCardStudents.find(s => s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q));
        if (match) {
            if (select) select.value = match.id;
            activeSelectedStudentId = match.id;
            renderSingleStudentCardOnScreen(match.id);
        }
    };

    window.onProgressCardSelectStudent = function (studentId) {
        if (!studentId) return;
        activeSelectedStudentId = studentId;
        renderSingleStudentCardOnScreen(studentId);
    };

    // Helper: Build a Student Slip HTML (Exact Compact Fit with Dynamic Canonical Subjects)
    function buildStudentCardHTML(st) {
        const ordinal = (n) => {
            const s = ["th", "st", "nd", "rd"], v = n % 100;
            return n + (s[(v - 20) % 10] || s[v] || s[0]);
        };

        const activeSubs = Array.isArray(st.activeSubjectsList) ? st.activeSubjectsList : [];

        let thSubsHtml = '';
        activeSubs.forEach(sub => {
            thSubsHtml += `<th>${sub}</th>`;
        });

        let rowsHtml = '';
        st.examRows.forEach(row => {
            let scoreCells = '';
            activeSubs.forEach(sub => {
                const val = row.scores[sub];
                scoreCells += `<td>${val !== undefined ? val : '-'}</td>`;
            });

            rowsHtml += `
                <tr>
                    <td class="exam-name">${row.examName}</td>
                    <td>${row.date}</td>
                    ${scoreCells}
                    <td class="score-total">${row.testScore}</td>
                    <td style="font-weight:700;">${row.examRank !== '-' ? ordinal(row.examRank) : '-'}</td>
                </tr>
            `;
        });

        let tdTotalsHtml = '';
        activeSubs.forEach(sub => {
            const got = st.subjectTotals[sub];
            const max = st.subjectMaxPossibles[sub];
            tdTotalsHtml += `<td>${(got !== undefined && max) ? `${got}/${max}` : (got !== undefined ? got : '-')}</td>`;
        });

        const grp = st.group || 'Assigned Group';
        const totalBatch = computedCardStudents.length || 1;
        const rankRatio = st.cumulativeRank / totalBatch;
        const remarksText = (st.maxPossible > 0 && st.convertedScore <= 0)
            ? `No assessment marks recorded for this period. Immediate academic consultation and regular attendance are advised.`
            : ((rankRatio <= 0.15 || st.cumulativeRank === 1) && st.convertedScore >= 60)
            ? `Outstanding academic excellence and consistency. Maintained top-tier performance in ${grp}.`
            : ((rankRatio <= 0.50 && st.convertedScore >= 40) || st.convertedScore >= 60)
            ? `Good performance and steady improvement. Maintained position in ${grp}.`
            : `Needs focused preparation and extra effort in key subjects to advance further in ${grp}.`;

        const testCountLabel = `${st.examRows.length} ${st.examRows.length === 1 ? 'Test' : 'Tests'}`;

        return `
            <div class="student-slip-card">
                <div class="watermark-bg"></div>
                <div class="card-inner">
                    
                    <div class="slip-header">
                        <img src="${CPSCL_LOGO_URL}" class="slip-logo" alt="Logo">
                        <div class="slip-titles">
                            <h2>CANTONMENT PUBLIC SCHOOL AND COLLEGE LALMONIRHAT</h2>
                            <h3>${st.class}</h3>
                            <h4>Student Academic Progress Report Card</h4>
                        </div>
                    </div>

                    <div class="bio-strip">
                        <div class="bio-item"><span class="bio-label">Name:</span> <span class="bio-val">${st.name}</span></div>
                        <div class="bio-item"><span class="bio-label">ID:</span> <span class="bio-val">${st.id}</span></div>
                        <div class="bio-item"><span class="bio-label">Group:</span> <span class="badge-grp">${grp}</span></div>
                        <div class="bio-item"><span class="bio-label">Program:</span> <span class="bio-val">Academic Batch</span></div>
                        <div class="bio-item"><span class="bio-label">Evaluation:</span> <span class="bio-val">${st.range}</span></div>
                        <div class="bio-item"><span class="bio-label">Date:</span> <span class="bio-val">${st.date}</span></div>
                    </div>

                    <table class="matrix-table">
                        <thead>
                            <tr>
                                <th style="width: 24%;">Assessment</th>
                                <th style="width: 13%;">Date</th>
                                ${thSubsHtml}
                                <th style="width: 9%;">Score<br><small>(Total)</small></th>
                                <th style="width: 8%;">Rank</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${rowsHtml}
                            <tr class="total-row">
                                <td class="exam-name">Total Marks</td>
                                <td>${testCountLabel}</td>
                                ${tdTotalsHtml}
                                <td class="score-total">${st.grandTotal}/${st.maxPossible}</td>
                                <td>${ordinal(st.cumulativeRank)}</td>
                            </tr>
                        </tbody>
                    </table>

                    <div class="summary-bar">
                        <div class="sum-box"><div class="sb-title">Grand Total</div><div class="sb-val">${st.grandTotal} / ${st.maxPossible}</div></div>
                        <div class="sum-box highlight"><div class="sb-title">Converted Score</div><div class="sb-val">${st.convertedScore.toFixed(2)}%</div></div>
                        <div class="sum-box"><div class="sb-title">Cumulative Rank</div><div class="sb-val">${ordinal(st.cumulativeRank)} / ${computedCardStudents.length}</div></div>
                        <div class="sum-box"><div class="sb-title">Current Group</div><div class="sb-val" style="color: #2563eb;">${grp.toUpperCase()}</div></div>
                    </div>

                    <div class="remarks-line">
                        <strong>Remarks:</strong> ${remarksText}
                    </div>

                    <div class="sig-container">
                        <div class="sig-box"><div class="sig-space"></div><div class="sig-line"></div><div class="sig-text">Guardian's Signature</div></div>
                        <div class="sig-box"><div class="sig-space"></div><div class="sig-line"></div><div class="sig-text">Course Coordinator</div></div>
                        <div class="sig-box"><div class="sig-space"></div><div class="sig-line"></div><div class="sig-text">Principal</div></div>
                    </div>

                </div>
            </div>
        `;
    }

    function renderSingleStudentCardOnScreen(studentId) {
        const container = document.getElementById('spcSinglePreviewArea');
        if (!container) return;

        const st = computedCardStudents.find(s => s.id === studentId);
        if (!st) {
            container.innerHTML = '<div style="text-align:center; padding:30px; color:#ef4444; font-weight:700;">Student record not found.</div>';
            return;
        }

        container.innerHTML = buildStudentCardHTML(st);
    }

    // 7. Print Engine: Single Student (Clean A5 / Half Slip Fit)
    window.printSingleSelectedStudentCard = function () {
        if (!activeSelectedStudentId) {
            alert("Please select a student first!");
            return;
        }

        const st = computedCardStudents.find(s => s.id === activeSelectedStudentId);
        if (!st) return;

        const oldFrame = document.getElementById('spc-print-iframe');
        if (oldFrame) oldFrame.remove();

        const iframe = document.createElement('iframe');
        iframe.id = 'spc-print-iframe';
        iframe.style.position = 'fixed';
        iframe.style.left = '-9999px';
        iframe.style.top = '-9999px';
        iframe.style.width = '100vw';
        iframe.style.height = '100vh';
        iframe.style.border = 'none';
        document.body.appendChild(iframe);

        const cardHtml = buildStudentCardHTML(st);

        const doc = iframe.contentWindow.document;
        doc.open();
        doc.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <title>Student Progress Card - ${st.name} (${st.id})</title>
                <style>
                    @page {
                        size: A5 landscape; /* Clean fit on A5 landscape or half page */
                        margin: 5mm 7mm;
                    }
                    * {
                        box-sizing: border-box;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    body {
                        font-family: Arial, 'Helvetica Neue', Helvetica, sans-serif;
                        color: #000;
                        background: #fff;
                        margin: 0;
                        padding: 0;
                    }
                    .student-slip-card {
                        position: relative;
                        background: #ffffff;
                        border: 1.2px solid #000;
                        border-radius: 6px;
                        padding: 10px 14px;
                        overflow: hidden;
                    }
                    .watermark-bg {
                        position: absolute;
                        top: 55%;
                        left: 50%;
                        transform: translate(-50%, -50%);
                        width: 240px;
                        height: 240px;
                        background-image: url('${CPSCL_LOGO_URL}');
                        background-repeat: no-repeat;
                        background-position: center;
                        background-size: contain;
                        opacity: 0.12 !important;
                        pointer-events: none;
                        z-index: 0;
                    }
                    .card-inner { position: relative; z-index: 1; }
                    .slip-header { display: flex; align-items: center; border-bottom: 1.5px solid #000; padding-bottom: 5px; margin-bottom: 6px; }
                    .slip-logo { width: 44px; height: 44px; object-fit: contain; }
                    .slip-titles { flex: 1; text-align: center; margin-right: 44px; }
                    .slip-titles h2 { font-size: 13.5px; font-weight: bold; margin: 0 0 2px 0; text-transform: uppercase; color: #000; }
                    .slip-titles h3 { font-size: 11px; font-weight: bold; margin: 0 0 2px 0; color: #1e3a8a; }
                    .slip-titles h4 { font-size: 10px; font-weight: bold; margin: 0; color: #000; text-transform: uppercase; }
                    .bio-strip { background: #f8fafc; border: 1px solid #000; border-radius: 4px; padding: 4px 8px; margin-bottom: 6px; display: grid; grid-template-columns: 1.6fr 1fr 1fr; gap: 4px 8px; font-size: 9.5px; }
                    .bio-item { display: flex; gap: 4px; }
                    .bio-label { font-weight: bold; }
                    .bio-val { font-weight: bold; }
                    .badge-grp { font-weight: bold; }
                    .matrix-table { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
                    th, td { border: 1px solid #000; padding: 3px 3px; font-size: 9px; text-align: center; }
                    th { background-color: #f1f5f9; font-weight: bold; }
                    .matrix-table td.exam-name { text-align: left; font-weight: bold; padding-left: 5px; }
                    .matrix-table tr.total-row td { font-weight: bold; background-color: #e2e8f0; }
                    .summary-bar { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-bottom: 6px; }
                    .sum-box { border: 1px solid #000; border-radius: 4px; padding: 3px 2px; text-align: center; }
                    .sum-box .sb-title { font-size: 7.5px; font-weight: bold; text-transform: uppercase; }
                    .sum-box .sb-val { font-size: 11px; font-weight: bold; }
                    .remarks-line { border: 1px solid #000; border-radius: 4px; padding: 4px 6px; font-size: 9px; margin-bottom: 6px; }
                    .sig-container { display: flex; justify-content: space-between; align-items: flex-end; padding: 0 6px; margin-top: 4px; }
                    .sig-box { text-align: center; min-width: 130px; }
                    .sig-space { height: 35px; }
                    .sig-line { width: 100%; border-top: 1.2px solid #000; margin-bottom: 3px; }
                    .sig-text { font-size: 9px; font-weight: bold; }
                </style>
            </head>
            <body>
                ${cardHtml}
            </body>
            </html>
        `);
        doc.close();

        setTimeout(() => {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
        }, 400);
    };

    // 8. Batch Print Engine: All Students (2 Cards per A4 Page)
    window.printAllStudentCardsBatch = function () {
        if (!computedCardStudents || computedCardStudents.length === 0) {
            alert("No students data generated to print!");
            return;
        }

        const oldFrame = document.getElementById('spc-print-iframe');
        if (oldFrame) oldFrame.remove();

        const iframe = document.createElement('iframe');
        iframe.id = 'spc-print-iframe';
        iframe.style.position = 'fixed';
        iframe.style.left = '-9999px';
        iframe.style.top = '-9999px';
        iframe.style.width = '100vw';
        iframe.style.height = '100vh';
        iframe.style.border = 'none';
        document.body.appendChild(iframe);

        let pagesHtml = '';
        const total = computedCardStudents.length;

        for (let i = 0; i < total; i += 2) {
            const st1 = computedCardStudents[i];
            const st2 = (i + 1 < total) ? computedCardStudents[i + 1] : null;

            pagesHtml += `
                <div class="a4-batch-page">
                    ${buildStudentCardHTML(st1)}
                    ${st2 ? `
                        <div class="scissor-cut-divider">
                            ✂ CUT ALONG THIS LINE TO SEPARATE ✂
                        </div>
                        ${buildStudentCardHTML(st2)}
                    ` : ''}
                </div>
            `;
        }

        const doc = iframe.contentWindow.document;
        doc.open();
        doc.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <title>All Students Progress Cards (Batch Print) - CPSCL</title>
                <style>
                    @page {
                        size: A4 portrait;
                        margin: 6mm 8mm 6mm 8mm;
                    }
                    * {
                        box-sizing: border-box;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    body {
                        font-family: Arial, 'Helvetica Neue', Helvetica, sans-serif;
                        color: #000;
                        background: #fff;
                        margin: 0;
                        padding: 0;
                    }
                    .a4-batch-page {
                        page-break-after: always;
                        height: 100%;
                        display: flex;
                        flex-direction: column;
                        justify-content: space-between;
                    }
                    .a4-batch-page:last-child {
                        page-break-after: avoid;
                    }
                    .student-slip-card {
                        position: relative;
                        background: #ffffff;
                        border: 1.2px solid #000;
                        border-radius: 6px;
                        padding: 10px 14px;
                        overflow: hidden;
                    }
                    .watermark-bg {
                        position: absolute;
                        top: 55%;
                        left: 50%;
                        transform: translate(-50%, -50%);
                        width: 240px;
                        height: 240px;
                        background-image: url('${CPSCL_LOGO_URL}');
                        background-repeat: no-repeat;
                        background-position: center;
                        background-size: contain;
                        opacity: 0.12 !important;
                        pointer-events: none;
                        z-index: 0;
                    }
                    .card-inner { position: relative; z-index: 1; }
                    .slip-header { display: flex; align-items: center; border-bottom: 1.5px solid #000; padding-bottom: 4px; margin-bottom: 5px; }
                    .slip-logo { width: 44px; height: 44px; object-fit: contain; }
                    .slip-titles { flex: 1; text-align: center; margin-right: 44px; }
                    .slip-titles h2 { font-size: 13.5px; font-weight: bold; margin: 0 0 2px 0; text-transform: uppercase; color: #000; }
                    .slip-titles h3 { font-size: 11px; font-weight: bold; margin: 0 0 2px 0; color: #1e3a8a; }
                    .slip-titles h4 { font-size: 10px; font-weight: bold; margin: 0; color: #000; text-transform: uppercase; }
                    .bio-strip { background: #f8fafc; border: 1px solid #000; border-radius: 4px; padding: 4px 8px; margin-bottom: 5px; display: grid; grid-template-columns: 1.6fr 1fr 1fr; gap: 4px 8px; font-size: 9.5px; }
                    .bio-item { display: flex; gap: 4px; }
                    .bio-label { font-weight: bold; }
                    .bio-val { font-weight: bold; }
                    .badge-grp { font-weight: bold; }
                    .matrix-table { width: 100%; border-collapse: collapse; margin-bottom: 5px; }
                    th, td { border: 1px solid #000; padding: 3px 3px; font-size: 9px; text-align: center; }
                    th { background-color: #f1f5f9; font-weight: bold; }
                    .matrix-table td.exam-name { text-align: left; font-weight: bold; padding-left: 5px; }
                    .matrix-table tr.total-row td { font-weight: bold; background-color: #e2e8f0; }
                    .summary-bar { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-bottom: 5px; }
                    .sum-box { border: 1px solid #000; border-radius: 4px; padding: 3px 2px; text-align: center; }
                    .sum-box .sb-title { font-size: 7.5px; font-weight: bold; text-transform: uppercase; }
                    .sum-box .sb-val { font-size: 11px; font-weight: bold; }
                    .remarks-line { border: 1px solid #000; border-radius: 4px; padding: 4px 6px; font-size: 9px; margin-bottom: 5px; }
                    .sig-container { display: flex; justify-content: space-between; align-items: flex-end; padding: 0 6px; margin-top: 4px; }
                    .sig-box { text-align: center; min-width: 130px; }
                    .sig-space { height: 35px; }
                    .sig-line { width: 100%; border-top: 1.2px solid #000; margin-bottom: 3px; }
                    .sig-text { font-size: 9px; font-weight: bold; }
                    .scissor-cut-divider { display: flex; align-items: center; justify-content: center; gap: 10px; margin: 10px 0; color: #64748b; font-size: 10.5px; font-weight: bold; }
                    .scissor-cut-divider::before, .scissor-cut-divider::after { content: ''; flex: 1; border-bottom: 1.5px dashed #000; }
                </style>
            </head>
            <body>
                ${pagesHtml}
            </body>
            </html>
        `);
        doc.close();

        setTimeout(() => {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
        }, 500);
    };

    // 9. Initialize Suite
    function init() {
        injectCardStyles();
        injectProgressCardSidebar();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        setTimeout(init, 300);
    }
})();
