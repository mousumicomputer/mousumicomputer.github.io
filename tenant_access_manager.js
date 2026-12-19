// ============================================================================
// CPSCL / ERP - MULTI-TENANT WHITE-LABEL & GRANULAR PERMISSION MANAGER
// Zero Hardcoding: Auto-discovers all modules from sidebar DOM
// ============================================================================
(function () {
    "use strict";

    let db = null;
    let tenantsMap = {};
    let usersMap = {};
    let modulesMap = {};
    let currentEditingUser = null;
    const tamFirebaseConfig = {
        apiKey: "AIzaSyA1PhRiTkICNCd8sA4he3ZxKjHtIzM0d5E",
        authDomain: "mousumi-computer.firebaseapp.com",
        databaseURL: "https://mousumi-computer-default-rtdb.firebaseio.com",
        projectId: "mousumi-computer",
        storageBucket: "mousumi-computer.firebasestorage.app",
        messagingSenderId: "104820462623",
        appId: "1:104820462623:web:e3abae9533cc841463712a"
    };

    async function provisionClientFirebaseAuth(orgId, userId, username, newPass, oldPass, status) {
        try {
            const { initializeApp, getApps } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js");
            const { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, updatePassword, signOut } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
            const { ref, set, remove, update } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");

            const mainApp = getApps().find(a => a.name === '[DEFAULT]') || getApps()[0];
            const mainAuth = getAuth(mainApp);
            if (!mainAuth.currentUser || mainAuth.currentUser.email !== 'mousumicomputer.org@gmail.com') return;

            const secApp = getApps().find(a => a.name === 'CLIENT_AUTH_PROVISIONER') || initializeApp(tamFirebaseConfig, 'CLIENT_AUTH_PROVISIONER');
            const secAuth = getAuth(secApp);

            const vEmail = `${username.toLowerCase()}.${orgId.toLowerCase()}@portal.erp`;
            const padPass = (p) => (String(p).length < 6 ? String(p) + '_erp00' : String(p));
            const authNewPass = padPass(newPass);
            const authOldPass = oldPass ? padPass(oldPass) : authNewPass;

            let uid = null;
            try {
                const cred = await createUserWithEmailAndPassword(secAuth, vEmail, authNewPass);
                uid = cred.user.uid;
            } catch (err) {
                if (err.code === 'auth/email-already-in-use') {
                    try {
                        const cred = await signInWithEmailAndPassword(secAuth, vEmail, authOldPass);
                        uid = cred.user.uid;
                        if (authNewPass !== authOldPass) {
                            await updatePassword(cred.user, authNewPass);
                        }
                    } catch (e2) {
                        try {
                            const cred2 = await signInWithEmailAndPassword(secAuth, vEmail, authNewPass);
                            uid = cred2.user.uid;
                        } catch (e3) {}
                    }
                }
            }

            try { await signOut(secAuth); } catch (e) {}

            if (uid && db) {
                await update(ref(db, 'erp_tenant_system/users/' + orgId + '/' + userId), { firebaseUid: uid });
                if (status === 'blocked') {
                    await remove(ref(db, 'erp_tenant_system/authorized_uids/' + uid));
                } else {
                    await set(ref(db, 'erp_tenant_system/authorized_uids/' + uid), orgId);
                }
            }
        } catch (e) { console.warn("Provisioning notice:", e); }
    }

    let __tamProvisionedOnce = false;
    async function autoProvisionExistingUsers(authorizedUidsMap) {
        if (__tamProvisionedOnce) return;
        __tamProvisionedOnce = true;
        const authMap = authorizedUidsMap || {};
        const { ref, set } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");
        for (const oId of Object.keys(usersMap)) {
            const orgUsers = usersMap[oId] || {};
            for (const uId of Object.keys(orgUsers)) {
                const u = orgUsers[uId];
                if (!u || !u.username || !u.password || u.status === 'blocked') continue;
                if (u.firebaseUid && !authMap[u.firebaseUid] && db) {
                    try { await set(ref(db, 'erp_tenant_system/authorized_uids/' + u.firebaseUid), oId); } catch(e) {}
                } else if (!u.firebaseUid) {
                    await provisionClientFirebaseAuth(oId, uId, u.username, u.password, u.password, u.status);
                }
            }
        }
    }

    const CSS_STYLES = `
        <style id="tam-styles">
            .tam-wrap { padding: 20px; max-width: 1200px; margin: 0 auto; font-family: inherit; }
            .tam-header-card { background: #fff; border-radius: 14px; padding: 20px 24px; border: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 15px; margin-bottom: 20px; box-shadow: 0 2px 6px rgba(0,0,0,0.02); }
            .tam-tabs { display: flex; gap: 10px; margin-bottom: 20px; border-bottom: 2px solid #e2e8f0; padding-bottom: 0; }
            .tam-tab-btn { padding: 11px 22px; border: none; background: transparent; font-size: 14px; font-weight: 700; color: #64748b; cursor: pointer; border-bottom: 3px solid transparent; margin-bottom: -2px; transition: 0.2s; display: flex; align-items: center; gap: 8px; }
            .tam-tab-btn.active { color: #2563eb; border-bottom-color: #2563eb; }
            .tam-card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 18px; }
            .tam-org-card { background: #fff; border-radius: 14px; border: 1px solid #e2e8f0; padding: 20px; box-shadow: 0 2px 5px rgba(0,0,0,0.02); transition: 0.2s; position: relative; }
            .tam-org-card:hover { box-shadow: 0 6px 16px rgba(0,0,0,0.06); }
            .tam-badge { padding: 3px 10px; border-radius: 20px; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; }
            .tam-badge-active { background: #dcfce7; color: #15803d; }
            .tam-badge-suspended { background: #fee2e2; color: #b91c1c; }
            .tam-btn { border: none; padding: 8px 14px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: 0.2s; }
            .tam-btn-primary { background: #2563eb; color: #fff; }
            .tam-btn-primary:hover { background: #1d4ed8; }
            .tam-btn-success { background: #10b981; color: #fff; }
            .tam-btn-danger { background: #ef4444; color: #fff; }
            .tam-btn-light { background: #f1f5f9; color: #334155; border: 1px solid #e2e8f0; }
            .tam-table-wrap { background: #fff; border-radius: 14px; border: 1px solid #e2e8f0; overflow-x: auto; box-shadow: 0 2px 5px rgba(0,0,0,0.02); }
            .tam-table { width: 100%; border-collapse: collapse; text-align: left; }
            .tam-table th { background: #f8fafc; padding: 13px 16px; font-size: 12px; font-weight: 700; color: #475569; border-bottom: 1px solid #e2e8f0; text-transform: uppercase; }
            .tam-table td { padding: 14px 16px; font-size: 13px; color: #1e293b; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
            .tam-modal-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.65); backdrop-filter: blur(3px); z-index: 9999; display: none; align-items: center; justify-content: center; padding: 16px; }
            .tam-modal-backdrop.open { display: flex; }
            .tam-modal { background: #fff; border-radius: 16px; width: 100%; max-width: 560px; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.2); }
            .tam-modal-lg { max-width: 920px; }
            .tam-modal-header { padding: 18px 22px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; background: #f8fafc; }
            .tam-modal-body { padding: 20px 22px; overflow-y: auto; flex: 1; }
            .tam-modal-footer { padding: 14px 22px; border-top: 1px solid #e2e8f0; display: flex; justify-content: flex-end; gap: 10px; background: #f8fafc; }
            .tam-form-group { margin-bottom: 14px; }
            .tam-form-group label { display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 5px; }
            .tam-input { width: 100%; box-sizing: border-box; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; outline: none; }
            .tam-input:focus { border-color: #3b82f6; box-shadow: 0 0 0 3px rgba(59,130,246,0.1); }
            .tam-perm-cat { background: #f8fafc; padding: 8px 14px; font-size: 12px; font-weight: 800; color: #334155; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; text-transform: uppercase; letter-spacing: 0.5px; }
            .tam-perm-row { display: grid; grid-template-columns: 2fr repeat(5, 1fr); align-items: center; padding: 10px 14px; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
            .tam-perm-row:hover { background: #f8fafc; }
            .tam-perm-check { display: flex; align-items: center; justify-content: center; gap: 4px; cursor: pointer; font-size: 12px; font-weight: 600; color: #475569; }
            .tam-perm-check input { width: 16px; height: 16px; cursor: pointer; accent-color: #2563eb; }
        </style>
    `;

    // ========================================================================
    // 1. AUTO-SCANNER: ZERO HARDCODING MODULE DISCOVERY
    // ========================================================================
    function sanitizeKey(str) {
        return String(str || '').toLowerCase().replace(/[^a-z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').substring(0, 60);
    }

    function isDropdownLink(el, parentLi) {
        if (!parentLi) return false;
        if (parentLi.querySelector('ul.submenu-list, ul.trust-submenu-box')) {
            // Only true if this link is the direct toggle before the nested ul
            const directUl = parentLi.querySelector(':scope > ul.submenu-list, :scope > ul.trust-submenu-box');
            if (directUl && !directUl.contains(el)) return true;
        }
        const oc = (el.getAttribute('onclick') || '').toLowerCase();
        if (oc.includes('toggleparentmenu') || oc.includes('togglecpscl') || oc.includes('toggleexammenu') || oc.includes('toggletrustmodule')) return true;
        if (el.classList.contains('trust-parent-btn')) return true;
        return false;
    }

    function scanSidebarModules() {
        const sidebar = document.getElementById('sidebar');
        if (!sidebar) return {};

        const discovered = {};
        const excludedIds = ['menu-security-parent', 'sub-device-mgr', 'sub-change-pass', 'menu-tenant-access'];
        const allItems = sidebar.querySelectorAll('a, button');

        allItems.forEach((el) => {
            const parentLi = el.closest('li');
            if (parentLi && excludedIds.includes(parentLi.id)) return;
            if (el.closest('#menu-security-parent') || el.closest('#menu-tenant-access')) return;
            if (isDropdownLink(el, parentLi)) return;

            const label = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
            if (!label || label.length < 2) return;

            const onclickAttr = (el.getAttribute('onclick') || '').trim();
            const elId = (el.id || (parentLi && parentLi.id) || '').trim();
            if (!onclickAttr && !elId) return;

            // Find parent category
            let category = 'Main Modules';
            const submenuUl = el.closest('ul.submenu-list, ul.trust-submenu-box');
            if (submenuUl) {
                const wrapperLi = submenuUl.closest('li');
                if (wrapperLi) {
                    const toggleEl = wrapperLi.querySelector(':scope > a, :scope > div, :scope > button');
                    if (toggleEl) {
                        const catText = (toggleEl.innerText || '').replace(/\s+/g, ' ').trim();
                        if (catText) category = catText;
                    }
                }
            }

            // Generate deterministic key
            const rawKeySource = elId || onclickAttr || `${category}_${label}`;
            const modKey = sanitizeKey(rawKeySource);
            if (!modKey) return;

            discovered[modKey] = {
                key: modKey,
                name: label,
                category: category,
                elementId: elId || '',
                trigger: onclickAttr || '',
                lastSeen: Date.now()
            };
        });

        return discovered;
    }

    async function syncModulesToCloud(forceAlert = false) {
        if (!db) return;
        const scanned = scanSidebarModules();
        const count = Object.keys(scanned).length;
        if (count === 0) return;

        try {
            const { ref, update } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");
            await update(ref(db, 'erp_tenant_system/modules'), scanned);
            if (forceAlert) {
                alert(`✅ Auto-Scan Complete! ${count} modules synced to cloud registry.`);
            }
        } catch (err) {
            console.warn("Module sync warning:", err.message);
        }
    }

    // ========================================================================
    // 2. FIREBASE INITIALIZATION & REALTIME SYNC
    // ========================================================================
    async function initTenantSystem() {
        injectShellUI();

        try {
            const { initializeApp, getApps } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js");
            const { getAuth, onAuthStateChanged } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
            const { getDatabase, ref, onValue, set, update, remove } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");

            const firebaseConfig = {
                apiKey: "AIzaSyA1PhRiTkICNCd8sA4he3ZxKjHtIzM0d5E",
                authDomain: "mousumi-computer.firebaseapp.com",
                databaseURL: "https://mousumi-computer-default-rtdb.firebaseio.com",
                projectId: "mousumi-computer",
                storageBucket: "mousumi-computer.firebasestorage.app",
                messagingSenderId: "104820462623",
                appId: "1:104820462623:web:e3abae9533cc841463712a"
            };

            const app = getApps().find(a => a.name === '[DEFAULT]') || (getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig));
            const auth = getAuth(app);
            db = getDatabase(app);

            let listenerStarted = false;
            onAuthStateChanged(auth, (fbUser) => {
                if (!fbUser || fbUser.email !== 'mousumicomputer.org@gmail.com' || listenerStarted) return;
                listenerStarted = true;

                onValue(ref(db, 'erp_tenant_system'), (snapshot) => {
                    const msg = document.getElementById('tam-error-banner');
                    if (msg) msg.style.display = 'none';

                    const data = snapshot.val() || {};
                    tenantsMap = data.tenants || {};
                    usersMap = data.users || {};
                    modulesMap = data.modules || {};

                    renderOrganizations();
                    renderUsers();
                    updateOrgDropdowns();
                    if (Object.keys(usersMap).length > 0) autoProvisionExistingUsers(data.authorized_uids || {});
                }, (error) => {
                const msg = document.getElementById('tam-error-banner');
                if (msg) {
                    msg.style.display = 'block';
                    msg.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <b>Firebase Permission Notice:</b> Please ensure <code>erp_tenant_system</code> rule is added in Firebase Realtime Database.`;
                }
            });

            });

            // Auto-scan sidebar after all dynamic modules finish loading
            setTimeout(() => syncModulesToCloud(false), 2000);
            setTimeout(() => syncModulesToCloud(false), 5000);

            // Watch sidebar for any newly injected modules
            const sidebar = document.getElementById('sidebar');
            if (sidebar) {
                let debounceTimer = null;
                const obs = new MutationObserver(() => {
                    clearTimeout(debounceTimer);
                    debounceTimer = setTimeout(() => syncModulesToCloud(false), 1500);
                });
                obs.observe(sidebar, { childList: true, subtree: true });
            }

        } catch (err) {
            console.error("Tenant Access Manager Init Error:", err);
        }
    }

    // ========================================================================
    // 3. UI INJECTION & RENDERING
    // ========================================================================
    function injectShellUI() {
        if (!document.getElementById('tam-styles')) {
            document.head.insertAdjacentHTML('beforeend', CSS_STYLES);
        }

        const container = document.getElementById('tenant-access-view');
        if (!container) return;

        container.innerHTML = `
            <div class="tam-wrap">
                <div id="tam-error-banner" style="display:none; background:#fef2f2; border:1px solid #fecaca; color:#b91c1c; padding:12px 16px; border-radius:10px; margin-bottom:16px; font-size:13px;"></div>

                <div class="tam-header-card">
                    <div>
                        <h2 style="margin:0; font-size:20px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:10px;">
                            <i class="fa-solid fa-building-shield" style="color:#2563eb;"></i> Client & Access Manager
                        </h2>
                        <p style="margin:4px 0 0 0; font-size:13px; color:#64748b;">
                            Manage white-label organizations, users, auto-discovered modules & action permissions.
                        </p>
                    </div>
                    <div style="display:flex; gap:10px; flex-wrap:wrap;">
                        <button class="tam-btn tam-btn-light" onclick="window.tamSyncModulesNow()">
                            <i class="fa-solid fa-rotate"></i> Scan Modules (<span id="tam-mod-count">0</span>)
                        </button>
                        <button class="tam-btn tam-btn-primary" onclick="window.tamOpenOrgModal()">
                            <i class="fa-solid fa-plus"></i> New Organization
                        </button>
                        <button class="tam-btn tam-btn-success" onclick="window.tamOpenUserModal()">
                            <i class="fa-solid fa-user-plus"></i> New User
                        </button>
                    </div>
                </div>

                <div class="tam-tabs">
                    <button class="tam-tab-btn active" id="tam-tab-btn-orgs" onclick="window.tamSwitchInnerTab('orgs')">
                        <i class="fa-solid fa-building"></i> Organizations (<span id="tam-org-count">0</span>)
                    </button>
                    <button class="tam-tab-btn" id="tam-tab-btn-users" onclick="window.tamSwitchInnerTab('users')">
                        <i class="fa-solid fa-users-gear"></i> Users & Permissions (<span id="tam-user-count">0</span>)
                    </button>
                </div>

                <!-- TAB 1: ORGANIZATIONS -->
                <div id="tam-pane-orgs">
                    <div id="tam-orgs-grid" class="tam-card-grid"></div>
                </div>

                <!-- TAB 2: USERS -->
                <div id="tam-pane-users" style="display:none;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; flex-wrap:wrap; gap:10px;">
                        <div style="display:flex; align-items:center; gap:10px;">
                            <label style="font-size:13px; font-weight:700; color:#334155;">Filter Organization:</label>
                            <select id="tam-filter-org" class="tam-input" style="width:220px;" onchange="window.tamRenderUsersList()">
                                <option value="ALL">All Organizations</option>
                            </select>
                        </div>
                    </div>
                    <div class="tam-table-wrap">
                        <table class="tam-table">
                            <thead>
                                <tr>
                                    <th>User</th>
                                    <th>Organization</th>
                                    <th>Login ID & Password</th>
                                    <th>Modules</th>
                                    <th>Status</th>
                                    <th style="text-align:right;">Actions</th>
                                </tr>
                            </thead>
                            <tbody id="tam-users-tbody"></tbody>
                        </table>
                    </div>
                </div>
            </div>

            <!-- MODAL 1: ORGANIZATION CREATE / BRANDING -->
            <div class="tam-modal-backdrop" id="tam-org-modal">
                <div class="tam-modal">
                    <div class="tam-modal-header">
                        <h3 style="margin:0; font-size:16px; font-weight:800; color:#0f172a;" id="tam-org-modal-title">Organization Setup</h3>
                        <button onclick="window.tamCloseModal('tam-org-modal')" style="border:none; background:none; font-size:18px; cursor:pointer; color:#64748b;">&times;</button>
                    </div>
                    <form onsubmit="window.tamSaveOrganization(event)">
                        <div class="tam-modal-body">
                            <input type="hidden" id="tam-org-edit-mode" value="0" />
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                                <div class="tam-form-group">
                                    <label>Portal ID / Subdomain *</label>
                                    <input type="text" id="tam-org-id" class="tam-input" placeholder="e.g. cpscl" required pattern="[a-z0-9_-]+" />
                                    <small style="color:#64748b; font-size:11px;">Lowercase, no spaces (e.g. cpscl for cpscl.github.io)</small>
                                </div>
                                <div class="tam-form-group">
                                    <label>Short Name *</label>
                                    <input type="text" id="tam-org-short" class="tam-input" placeholder="e.g. CPSCL" required />
                                </div>
                            </div>
                            <div class="tam-form-group">
                                <label>Full Institution Name *</label>
                                <input type="text" id="tam-org-name" class="tam-input" placeholder="e.g. Cantonment Public School & College" required />
                            </div>
                            <div class="tam-form-group">
                                <label>Subtitle / Tagline</label>
                                <input type="text" id="tam-org-tagline" class="tam-input" placeholder="e.g. Campus Management System" />
                            </div>
                            <div class="tam-form-group">
                                <label>Custom Logo (Paste URL or Upload from PC)</label>
                                <div style="display:flex; gap:8px; align-items:center;">
                                    <input type="text" id="tam-org-logo" class="tam-input" placeholder="https://... or upload image" />
                                    <label class="tam-btn tam-btn-light" style="white-space:nowrap; margin:0; cursor:pointer;">
                                        <i class="fa-solid fa-upload"></i> Upload
                                        <input type="file" accept="image/*" style="display:none;" onchange="window.tamHandleLogoUpload(this)" />
                                    </label>
                                </div>
                                <div id="tam-logo-preview-wrap" style="margin-top:8px; display:none;">
                                    <img id="tam-logo-preview" src="" style="height:46px; border-radius:8px; border:1px solid #e2e8f0; padding:2px;" />
                                </div>
                            </div>
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                                <div class="tam-form-group">
                                    <label>Theme Color</label>
                                    <input type="color" id="tam-org-color" class="tam-input" value="#059669" style="height:38px; padding:3px;" />
                                </div>
                                <div class="tam-form-group">
                                    <label>Portal Status</label>
                                    <select id="tam-org-status" class="tam-input">
                                        <option value="active">Active</option>
                                        <option value="suspended">Suspended (Locked)</option>
                                    </select>
                                </div>
                            </div>
                            <div class="tam-form-group" style="background:#f8fafc; padding:10px 12px; border-radius:8px; border:1px solid #e2e8f0;">
                                <label style="display:flex; align-items:center; gap:8px; margin:0; cursor:pointer;">
                                    <input type="checkbox" id="tam-org-allow-brand" checked style="width:16px; height:16px;" />
                                    <span>Allow client admin to decorate/update their own Logo & Name</span>
                                </label>
                            </div>
                        </div>
                        <div class="tam-modal-footer">
                            <button type="button" class="tam-btn tam-btn-light" onclick="window.tamCloseModal('tam-org-modal')">Cancel</button>
                            <button type="submit" class="tam-btn tam-btn-primary"><i class="fa-solid fa-save"></i> Save Organization</button>
                        </div>
                    </form>
                </div>
            </div>

            <!-- MODAL 2: USER CREATE / EDIT -->
            <div class="tam-modal-backdrop" id="tam-user-modal">
                <div class="tam-modal">
                    <div class="tam-modal-header">
                        <h3 style="margin:0; font-size:16px; font-weight:800; color:#0f172a;" id="tam-user-modal-title">Create User</h3>
                        <button onclick="window.tamCloseModal('tam-user-modal')" style="border:none; background:none; font-size:18px; cursor:pointer; color:#64748b;">&times;</button>
                    </div>
                    <form onsubmit="window.tamSaveUser(event)">
                        <div class="tam-modal-body">
                            <input type="hidden" id="tam-u-id" value="" />
                            <div class="tam-form-group">
                                <label>Select Organization *</label>
                                <select id="tam-u-org" class="tam-input" required></select>
                            </div>
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                                <div class="tam-form-group">
                                    <label>Full Name *</label>
                                    <input type="text" id="tam-u-fullname" class="tam-input" placeholder="e.g. Md. Rahim" required />
                                </div>
                                <div class="tam-form-group">
                                    <label>Designation / Role</label>
                                    <input type="text" id="tam-u-role" class="tam-input" placeholder="e.g. Office Admin" />
                                </div>
                            </div>
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                                <div class="tam-form-group">
                                    <label>Login Username *</label>
                                    <input type="text" id="tam-u-username" class="tam-input" placeholder="e.g. rahim" required />
                                </div>
                                <div class="tam-form-group">
                                    <label>Password *</label>
                                    <input type="text" id="tam-u-password" class="tam-input" placeholder="Enter password" required minlength="4" />
                                </div>
                            </div>
                            <div class="tam-form-group">
                                <label>Account Status</label>
                                <select id="tam-u-status" class="tam-input">
                                    <option value="active">Active</option>
                                    <option value="blocked">Blocked</option>
                                </select>
                            </div>
                        </div>
                        <div class="tam-modal-footer">
                            <button type="button" class="tam-btn tam-btn-light" onclick="window.tamCloseModal('tam-user-modal')">Cancel</button>
                            <button type="submit" class="tam-btn tam-btn-success"><i class="fa-solid fa-check"></i> Save User</button>
                        </div>
                    </form>
                </div>
            </div>

            <!-- MODAL 3: GRANULAR MODULE & ACTION PERMISSION MATRIX -->
            <div class="tam-modal-backdrop" id="tam-perm-modal">
                <div class="tam-modal tam-modal-lg">
                    <div class="tam-modal-header">
                        <div>
                            <h3 style="margin:0; font-size:16px; font-weight:800; color:#0f172a;">
                                <i class="fa-solid fa-key" style="color:#f59e0b;"></i> Module & Action Permissions
                            </h3>
                            <div style="font-size:12px; color:#64748b; margin-top:2px;" id="tam-perm-user-subtitle"></div>
                        </div>
                        <button onclick="window.tamCloseModal('tam-perm-modal')" style="border:none; background:none; font-size:18px; cursor:pointer; color:#64748b;">&times;</button>
                    </div>
                    <div style="padding:12px 22px; border-bottom:1px solid #e2e8f0; background:#fff; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                        <input type="text" id="tam-perm-search" class="tam-input" placeholder="Search modules..." style="width:240px;" oninput="window.tamFilterPermModules()" />
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            <button type="button" class="tam-btn tam-btn-light" onclick="window.tamApplyPreset('full')">Full Access</button>
                            <button type="button" class="tam-btn tam-btn-light" onclick="window.tamApplyPreset('readonly')">View Only</button>
                            <button type="button" class="tam-btn tam-btn-light" onclick="window.tamApplyPreset('entry')">Data Entry (View+Add)</button>
                            <button type="button" class="tam-btn tam-btn-light" onclick="window.tamApplyPreset('none')">Clear All</button>
                        </div>
                    </div>
                    <div style="display:grid; grid-template-columns: 2fr repeat(5, 1fr); padding:10px 36px 10px 36px; background:#f1f5f9; font-size:11px; font-weight:800; color:#475569; text-transform:uppercase; border-bottom:1px solid #e2e8f0;">
                        <div>Module Name</div>
                        <div style="text-align:center;">View</div>
                        <div style="text-align:center;">Add</div>
                        <div style="text-align:center;">Edit</div>
                        <div style="text-align:center;">Delete</div>
                        <div style="text-align:center;">Print</div>
                    </div>
                    <div class="tam-modal-body" id="tam-perm-matrix-body" style="padding:0;"></div>
                    <div class="tam-modal-footer">
                        <button type="button" class="tam-btn tam-btn-light" onclick="window.tamCloseModal('tam-perm-modal')">Cancel</button>
                        <button type="button" class="tam-btn tam-btn-primary" onclick="window.tamSavePermissions()"><i class="fa-solid fa-floppy-disk"></i> Save Permissions</button>
                    </div>
                </div>
            </div>
        `;
    }

    function renderOrganizations() {
        const grid = document.getElementById('tam-orgs-grid');
        const orgKeys = Object.keys(tenantsMap);
        const orgBadge = document.getElementById('tam-org-count');
        const modBadge = document.getElementById('tam-mod-count');
        if (orgBadge) orgBadge.innerText = orgKeys.length;
        if (modBadge) modBadge.innerText = Object.keys(modulesMap).length;
        if (!grid) return;

        if (orgKeys.length === 0) {
            grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:45px; background:#fff; border-radius:14px; border:1px dashed #cbd5e1; color:#64748b;">
                <i class="fa-solid fa-building" style="font-size:32px; color:#94a3b8; margin-bottom:10px;"></i>
                <div style="font-size:15px; font-weight:700; color:#334155;">No Organizations Yet</div>
                <div style="font-size:13px; margin-top:4px;">Click "New Organization" to create a white-label portal (e.g. CPSCL).</div>
            </div>`;
            return;
        }

        let html = '';
        orgKeys.forEach(orgId => {
            const org = tenantsMap[orgId];
            const orgUsersCount = Object.keys(usersMap[orgId] || {}).length;
            const isActive = (org.status !== 'suspended');
            const logoHtml = org.logoUrl
                ? `<img src="${org.logoUrl}" style="width:48px; height:48px; border-radius:10px; object-fit:cover; border:1px solid #e2e8f0;" />`
                : `<div style="width:48px; height:48px; border-radius:10px; background:${org.themeColor || '#2563eb'}; color:#fff; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:16px;">${(org.shortName || orgId).substring(0,2).toUpperCase()}</div>`;

            html += `
            <div class="tam-org-card" style="border-top: 4px solid ${org.themeColor || '#2563eb'};">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px;">
                    <div style="display:flex; gap:12px; align-items:center;">
                        ${logoHtml}
                        <div>
                            <h4 style="margin:0; font-size:15px; font-weight:800; color:#0f172a;">${org.shortName || orgId}</h4>
                            <div style="font-size:12px; color:#64748b; margin-top:2px;">${org.name || ''}</div>
                        </div>
                    </div>
                    <span class="tam-badge ${isActive ? 'tam-badge-active' : 'tam-badge-suspended'}">
                        ${isActive ? 'Active' : 'Suspended'}
                    </span>
                </div>

                <div style="margin-top:14px; padding:10px 12px; background:#f8fafc; border-radius:8px; font-size:12px; color:#475569; display:flex; flex-direction:column; gap:4px;">
                    <div><b>Portal ID:</b> <code>${orgId}</code></div>
                    <div><b>Suggested URL:</b> <span style="color:#2563eb;">https://${orgId}.github.io</span></div>
                    <div><b>Users:</b> ${orgUsersCount} | <b>Self-Branding:</b> ${org.allowBranding ? 'Allowed' : 'Locked'}</div>
                </div>

                <div style="margin-top:14px; display:flex; gap:8px; flex-wrap:wrap;">
                    <button class="tam-btn tam-btn-primary" onclick="window.tamManageOrgUsers('${orgId}')">
                        <i class="fa-solid fa-users"></i> Users (${orgUsersCount})
                    </button>
                    <button class="tam-btn tam-btn-light" onclick="window.tamEditOrg('${orgId}')">
                        <i class="fa-solid fa-pen"></i> Edit / Logo
                    </button>
                    <button class="tam-btn tam-btn-danger" style="margin-left:auto;" onclick="window.tamDeleteOrg('${orgId}')">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            </div>`;
        });
        grid.innerHTML = html;
    }

    function renderUsers() {
        const tbody = document.getElementById('tam-users-tbody');
        const filterEl = document.getElementById('tam-filter-org');
        const filterOrg = filterEl ? filterEl.value : 'ALL';

        let allUsers = [];
        Object.keys(usersMap).forEach(orgId => {
            if (filterOrg !== 'ALL' && filterOrg !== orgId) return;
            const orgUsers = usersMap[orgId] || {};
            Object.keys(orgUsers).forEach(uId => {
                allUsers.push({ ...orgUsers[uId], orgId, userId: uId });
            });
        });

        // Update total users count across all orgs
        let totalAll = 0;
        Object.keys(usersMap).forEach(o => { totalAll += Object.keys(usersMap[o] || {}).length; });
        const userBadge = document.getElementById('tam-user-count');
        if (userBadge) userBadge.innerText = totalAll;

        if (!tbody) return;
        if (allUsers.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:35px; color:#64748b;">No users found. Click "New User" to create one.</td></tr>`;
            return;
        }

        let html = '';
        allUsers.forEach(u => {
            const org = tenantsMap[u.orgId] || { shortName: u.orgId };
            const perms = u.permissions || {};
            const allowedCount = Object.keys(perms).filter(k => perms[k] && perms[k].view).length;
            const isActive = (u.status !== 'blocked');

            html += `
            <tr>
                <td>
                    <div style="font-weight:700; color:#0f172a;">${u.fullName}</div>
                    <div style="font-size:11px; color:#64748b;">${u.designation || 'User'}</div>
                </td>
                <td><span style="font-weight:700; color:#2563eb;">${org.shortName || u.orgId}</span></td>
                <td>
                    <div style="font-size:12px;">ID: <b>${u.username}</b></div>
                    <div style="font-size:11px; color:#64748b;">Pass: <span class="tam-pass-mask" data-pass="${u.password}" style="cursor:pointer; background:#f1f5f9; padding:1px 6px; border-radius:4px;" onclick="this.innerText = (this.innerText === '••••••' ? this.dataset.pass : '••••••')">••••••</span></div>
                </td>
                <td>
                    <span style="background:#eff6ff; color:#1d4ed8; padding:4px 10px; border-radius:12px; font-size:12px; font-weight:700;">
                        ${allowedCount} Modules
                    </span>
                </td>
                <td>
                    <span class="tam-badge ${isActive ? 'tam-badge-active' : 'tam-badge-suspended'}">
                        ${isActive ? 'Active' : 'Blocked'}
                    </span>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                    <button class="tam-btn tam-btn-primary" onclick="window.tamOpenPermModal('${u.orgId}', '${u.userId}')">
                        <i class="fa-solid fa-key"></i> Permissions
                    </button>
                    <button class="tam-btn tam-btn-light" onclick="window.tamEditUser('${u.orgId}', '${u.userId}')">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button class="tam-btn tam-btn-danger" onclick="window.tamDeleteUser('${u.orgId}', '${u.userId}')">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            </tr>`;
        });
        tbody.innerHTML = html;
    }

    function updateOrgDropdowns() {
        const filterSel = document.getElementById('tam-filter-org');
        const userOrgSel = document.getElementById('tam-u-org');
        const orgKeys = Object.keys(tenantsMap);

        if (filterSel) {
            const prev = filterSel.value;
            filterSel.innerHTML = `<option value="ALL">All Organizations</option>` +
                orgKeys.map(k => `<option value="${k}">${tenantsMap[k].shortName || k} (${k})</option>`).join('');
            if (prev) filterSel.value = prev;
        }
        if (userOrgSel) {
            const prev = userOrgSel.value;
            userOrgSel.innerHTML = orgKeys.length
                ? orgKeys.map(k => `<option value="${k}">${tenantsMap[k].shortName || k} (${k})</option>`).join('')
                : `<option value="">-- Create an Organization First --</option>`;
            if (prev && tenantsMap[prev]) userOrgSel.value = prev;
        }
    }

    // ========================================================================
    // 4. INTERACTIVE WINDOW HANDLERS
    // ========================================================================
    window.tamSwitchInnerTab = function (tab) {
        document.getElementById('tam-tab-btn-orgs').classList.toggle('active', tab === 'orgs');
        document.getElementById('tam-tab-btn-users').classList.toggle('active', tab === 'users');
        document.getElementById('tam-pane-orgs').style.display = (tab === 'orgs') ? 'block' : 'none';
        document.getElementById('tam-pane-users').style.display = (tab === 'users') ? 'block' : 'none';
    };

    window.tamSyncModulesNow = () => syncModulesToCloud(true);
    window.tamRenderUsersList = () => renderUsers();
    window.tamCloseModal = (id) => document.getElementById(id).classList.remove('open');

    window.tamManageOrgUsers = function (orgId) {
        const sel = document.getElementById('tam-filter-org');
        if (sel) sel.value = orgId;
        window.tamSwitchInnerTab('users');
        renderUsers();
    };

    window.tamOpenOrgModal = function () {
        document.getElementById('tam-org-modal-title').innerText = 'New Organization Setup';
        document.getElementById('tam-org-edit-mode').value = '0';
        const idInput = document.getElementById('tam-org-id');
        idInput.value = '';
        idInput.readOnly = false;
        document.getElementById('tam-org-short').value = '';
        document.getElementById('tam-org-name').value = '';
        document.getElementById('tam-org-tagline').value = '';
        document.getElementById('tam-org-logo').value = '';
        document.getElementById('tam-logo-preview-wrap').style.display = 'none';
        document.getElementById('tam-org-color').value = '#059669';
        document.getElementById('tam-org-status').value = 'active';
        document.getElementById('tam-org-allow-brand').checked = true;
        document.getElementById('tam-org-modal').classList.add('open');
    };

    window.tamEditOrg = function (orgId) {
        const org = tenantsMap[orgId];
        if (!org) return;
        document.getElementById('tam-org-modal-title').innerText = 'Edit Organization: ' + (org.shortName || orgId);
        document.getElementById('tam-org-edit-mode').value = '1';
        const idInput = document.getElementById('tam-org-id');
        idInput.value = orgId;
        idInput.readOnly = true;
        document.getElementById('tam-org-short').value = org.shortName || '';
        document.getElementById('tam-org-name').value = org.name || '';
        document.getElementById('tam-org-tagline').value = org.tagline || '';
        document.getElementById('tam-org-logo').value = org.logoUrl || '';
        if (org.logoUrl) {
            document.getElementById('tam-logo-preview').src = org.logoUrl;
            document.getElementById('tam-logo-preview-wrap').style.display = 'block';
        } else {
            document.getElementById('tam-logo-preview-wrap').style.display = 'none';
        }
        document.getElementById('tam-org-color').value = org.themeColor || '#059669';
        document.getElementById('tam-org-status').value = org.status || 'active';
        document.getElementById('tam-org-allow-brand').checked = (org.allowBranding !== false);
        document.getElementById('tam-org-modal').classList.add('open');
    };

    window.tamHandleLogoUpload = function (input) {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function (e) {
            const img = new Image();
            img.onload = function () {
                const canvas = document.createElement('canvas');
                const max = 180;
                let w = img.width, h = img.height;
                if (w > h) { if (w > max) { h *= max / w; w = max; } }
                else { if (h > max) { w *= max / h; h = max; } }
                canvas.width = w; canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                const dataUrl = canvas.toDataURL('image/png');
                document.getElementById('tam-org-logo').value = dataUrl;
                document.getElementById('tam-logo-preview').src = dataUrl;
                document.getElementById('tam-logo-preview-wrap').style.display = 'block';
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    };

    window.tamSaveOrganization = async function (e) {
        e.preventDefault();
        if (!db) return;
        const orgId = document.getElementById('tam-org-id').value.trim().toLowerCase();
        const orgObj = {
            id: orgId,
            shortName: document.getElementById('tam-org-short').value.trim(),
            name: document.getElementById('tam-org-name').value.trim(),
            tagline: document.getElementById('tam-org-tagline').value.trim(),
            logoUrl: document.getElementById('tam-org-logo').value.trim(),
            themeColor: document.getElementById('tam-org-color').value,
            status: document.getElementById('tam-org-status').value,
            allowBranding: document.getElementById('tam-org-allow-brand').checked,
            updatedAt: Date.now()
        };

        const { ref, update } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");
        await update(ref(db, `erp_tenant_system/tenants/${orgId}`), orgObj);
        window.tamCloseModal('tam-org-modal');
    };

    window.tamDeleteOrg = async function (orgId) {
        if (!confirm(`Delete organization "${orgId}" and all its users? This cannot be undone.`)) return;
        const { ref, remove } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");
        await remove(ref(db, `erp_tenant_system/tenants/${orgId}`));
        await remove(ref(db, 'erp_tenant_system/users/' + orgId));
    };

    window.tamOpenUserModal = function () {
        if (Object.keys(tenantsMap).length === 0) {
            alert("Please create an Organization first!");
            window.tamOpenOrgModal();
            return;
        }
        document.getElementById('tam-user-modal-title').innerText = 'Create New User';
        document.getElementById('tam-u-id').value = '';
        const filterVal = document.getElementById('tam-filter-org').value;
        if (filterVal && filterVal !== 'ALL') document.getElementById('tam-u-org').value = filterVal;
        document.getElementById('tam-u-org').disabled = false;
        document.getElementById('tam-u-fullname').value = '';
        document.getElementById('tam-u-role').value = '';
        document.getElementById('tam-u-username').value = '';
        document.getElementById('tam-u-password').value = '';
        document.getElementById('tam-u-status').value = 'active';
        document.getElementById('tam-user-modal').classList.add('open');
    };

    window.tamEditUser = function (orgId, userId) {
        const u = usersMap[orgId] && usersMap[orgId][userId];
        if (!u) return;
        document.getElementById('tam-user-modal-title').innerText = 'Edit User: ' + u.fullName;
        document.getElementById('tam-u-id').value = userId;
        document.getElementById('tam-u-org').value = orgId;
        document.getElementById('tam-u-org').disabled = true;
        document.getElementById('tam-u-fullname').value = u.fullName || '';
        document.getElementById('tam-u-role').value = u.designation || '';
        document.getElementById('tam-u-username').value = u.username || '';
        document.getElementById('tam-u-password').value = u.password || '';
        document.getElementById('tam-u-status').value = u.status || 'active';
        document.getElementById('tam-user-modal').classList.add('open');
    };

    window.tamSaveUser = async function (e) {
        e.preventDefault();
        if (!db) return;
        const orgId = document.getElementById('tam-u-org').value;
        let userId = document.getElementById('tam-u-id').value;
        if (!userId) userId = 'usr_' + Date.now();

        const userObj = {
            userId: userId,
            orgId: orgId,
            fullName: document.getElementById('tam-u-fullname').value.trim(),
            designation: document.getElementById('tam-u-role').value.trim(),
            username: document.getElementById('tam-u-username').value.trim().toLowerCase(),
            password: document.getElementById('tam-u-password').value.trim(),
            status: document.getElementById('tam-u-status').value,
            updatedAt: Date.now()
        };

        const { ref, update } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");
        const oldPass = (usersMap[orgId] && usersMap[orgId][userId] && usersMap[orgId][userId].password) || userObj.password;
        await update(ref(db, 'erp_tenant_system/users/' + orgId + '/' + userId), userObj);
        await provisionClientFirebaseAuth(orgId, userId, userObj.username, userObj.password, oldPass, userObj.status);
        window.tamCloseModal('tam-user-modal');
    };

    window.tamDeleteUser = async function (orgId, userId) {
        if (!confirm("Delete this user permanently?")) return;
        const { ref, remove } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");
        const delUid = usersMap[orgId] && usersMap[orgId][userId] && usersMap[orgId][userId].firebaseUid;
        if (delUid) await remove(ref(db, 'erp_tenant_system/authorized_uids/' + delUid));
        await remove(ref(db, 'erp_tenant_system/users/' + orgId + '/' + userId));
    };

    // ========================================================================
    // 5. GRANULAR PERMISSION MATRIX MODAL
    // ========================================================================
    window.tamOpenPermModal = function (orgId, userId) {
        const u = usersMap[orgId] && usersMap[orgId][userId];
        if (!u) return;
        currentEditingUser = { orgId, userId };
        const orgName = (tenantsMap[orgId] && tenantsMap[orgId].shortName) || orgId;
        document.getElementById('tam-perm-user-subtitle').innerText = `${u.fullName} (@${u.username}) — ${orgName}`;
        document.getElementById('tam-perm-search').value = '';

        // Combine latest live scan with cloud modules
        const liveScanned = scanSidebarModules();
        const combined = { ...modulesMap, ...liveScanned };
        const userPerms = u.permissions || {};

        // Group by category
        const grouped = {};
        Object.keys(combined).forEach(k => {
            const m = combined[k];
            if (!grouped[m.category]) grouped[m.category] = [];
            grouped[m.category].push(m);
        });

        let html = '';
        Object.keys(grouped).sort().forEach(cat => {
            html += `<div class="tam-perm-cat">${cat}</div>`;
            grouped[cat].forEach(m => {
                const p = userPerms[m.key] || {};
                html += `
                <div class="tam-perm-row" data-mod-name="${m.name.toLowerCase()}" data-mod-key="${m.key}">
                    <div style="font-weight:600; color:#1e293b;">${m.name}</div>
                    <label class="tam-perm-check"><input type="checkbox" class="tp-view" ${p.view ? 'checked' : ''} onchange="window.tamOnViewToggle(this)" /></label>
                    <label class="tam-perm-check"><input type="checkbox" class="tp-add" ${p.add ? 'checked' : ''} onchange="window.tamOnActionToggle(this)" /></label>
                    <label class="tam-perm-check"><input type="checkbox" class="tp-edit" ${p.edit ? 'checked' : ''} onchange="window.tamOnActionToggle(this)" /></label>
                    <label class="tam-perm-check"><input type="checkbox" class="tp-delete" ${p.delete ? 'checked' : ''} onchange="window.tamOnActionToggle(this)" /></label>
                    <label class="tam-perm-check"><input type="checkbox" class="tp-print" ${p.print ? 'checked' : ''} onchange="window.tamOnActionToggle(this)" /></label>
                </div>`;
            });
        });

        document.getElementById('tam-perm-matrix-body').innerHTML = html || '<div style="padding:30px; text-align:center;">No modules scanned yet.</div>';
        document.getElementById('tam-perm-modal').classList.add('open');
    };

    window.tamOnViewToggle = function (cb) {
        if (!cb.checked) {
            const row = cb.closest('.tam-perm-row');
            row.querySelectorAll('.tp-add, .tp-edit, .tp-delete, .tp-print').forEach(x => x.checked = false);
        }
    };

    window.tamOnActionToggle = function (cb) {
        if (cb.checked) {
            const row = cb.closest('.tam-perm-row');
            const viewCb = row.querySelector('.tp-view');
            if (viewCb) viewCb.checked = true;
        }
    };

    window.tamFilterPermModules = function () {
        const q = document.getElementById('tam-perm-search').value.toLowerCase();
        document.querySelectorAll('.tam-perm-row').forEach(row => {
            row.style.display = row.dataset.modName.includes(q) ? 'grid' : 'none';
        });
    };

    window.tamApplyPreset = function (mode) {
        document.querySelectorAll('.tam-perm-row').forEach(row => {
            if (row.style.display === 'none') return;
            const v = row.querySelector('.tp-view');
            const a = row.querySelector('.tp-add');
            const e = row.querySelector('.tp-edit');
            const d = row.querySelector('.tp-delete');
            const p = row.querySelector('.tp-print');

            if (mode === 'full') { v.checked = a.checked = e.checked = d.checked = p.checked = true; }
            else if (mode === 'readonly') { v.checked = p.checked = true; a.checked = e.checked = d.checked = false; }
            else if (mode === 'entry') { v.checked = a.checked = p.checked = true; e.checked = d.checked = false; }
            else { v.checked = a.checked = e.checked = d.checked = p.checked = false; }
        });
    };

    window.tamSavePermissions = async function () {
        if (!db || !currentEditingUser) return;
        const { orgId, userId } = currentEditingUser;
        const permsObj = {};

        document.querySelectorAll('.tam-perm-row').forEach(row => {
            const key = row.dataset.modKey;
            const v = row.querySelector('.tp-view').checked;
            const a = row.querySelector('.tp-add').checked;
            const e = row.querySelector('.tp-edit').checked;
            const d = row.querySelector('.tp-delete').checked;
            const p = row.querySelector('.tp-print').checked;
            if (v || a || e || d || p) {
                permsObj[key] = { view: v, add: a, edit: e, delete: d, print: p };
            }
        });

        const { ref, set } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");
        await set(ref(db, 'erp_tenant_system/users/' + orgId + '/' + userId + '/permissions'), permsObj); alert('✅ পারমিশন সফলভাবে সেভ হয়েছে!');
        window.tamCloseModal('tam-perm-modal');
    };

    // Init
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initTenantSystem);
    } else {
        initTenantSystem();
    }
})();

