// CPSCL ERP - Security Engine (Active Sessions & Password Management)
(function() {
    let currentSessionId = localStorage.getItem('cpscl_device_session_id');
    if (!currentSessionId) {
        currentSessionId = 'dev_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
        localStorage.setItem('cpscl_device_session_id', currentSessionId);
    }

    function getDeviceName() {
        const ua = navigator.userAgent;
        let os = "Windows PC";
        if (ua.indexOf("Win") !== -1) os = "Windows PC";
        else if (ua.indexOf("Mac") !== -1) os = "Mac OS";
        else if (ua.indexOf("Android") !== -1) os = "Android";
        else if (ua.indexOf("like Mac") !== -1) os = "iOS";
        else if (ua.indexOf("Linux") !== -1) os = "Linux";

        let browser = "Chrome";
        if (ua.indexOf("Edg") !== -1) browser = "Edge";
        else if (ua.indexOf("Firefox") !== -1) browser = "Firefox";
        else if (ua.indexOf("Safari") !== -1 && ua.indexOf("Chrome") === -1) browser = "Safari";

        return `${os} (${browser})`;
    }

    async function initSecurityEngine() {
        try {
            const { initializeApp, getApps } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js");
            const { getAuth, onAuthStateChanged, signOut, updatePassword } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
            const { getDatabase, ref, set, onValue, update, remove } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");

            const firebaseConfig = {
                apiKey: "AIzaSyA1PhRiTkICNCd8sA4he3ZxKjHtIzM0d5E",
                authDomain: "mousumi-computer.firebaseapp.com",
                databaseURL: "https://mousumi-computer-default-rtdb.firebaseio.com",
                projectId: "mousumi-computer",
                storageBucket: "mousumi-computer.firebasestorage.app",
                messagingSenderId: "104820462623",
                appId: "1:104820462623:web:e3abae9533cc841463712a"
            };

            const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
            const auth = getAuth(app);
            const db = getDatabase(app);

            onAuthStateChanged(auth, (user) => {
                if (user) {
                    const myDeviceRef = ref(db, `admin_active_devices/${currentSessionId}`);

                    // Register active session
                    set(myDeviceRef, {
                        sessionId: currentSessionId,
                        email: user.email || 'Super Admin',
                        deviceName: getDeviceName(),
                        loginTime: new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }),
                        lastActive: Date.now(),
                        status: 'active'
                    }).catch(() => {});

                    // Heartbeat every 60s
                    setInterval(() => {
                        update(myDeviceRef, { lastActive: Date.now() }).catch(() => {});
                    }, 60000);

                    // Remote logout listener
                    onValue(myDeviceRef, (snapshot) => {
                        const val = snapshot.val();
                        if (val && val.status === 'revoked') {
                            remove(myDeviceRef);
                            signOut(auth).then(() => {
                                alert("⚠️ This device was remotely signed out.");
                                window.location.reload();
                            });
                        }
                    });

                    // Live active sessions listener
                    const allDevRef = ref(db, 'admin_active_devices');
                    onValue(allDevRef, (snapshot) => {
                        const data = snapshot.val() || {};
                        renderDevices(data);
                    }, () => {
                        const c = document.getElementById('device-list-container');
                        if (c) c.innerHTML = `<div style="text-align:center; padding:20px; color:#ef4444; background:#fef2f2; border-radius:8px;">Permission error: Please check database rules.</div>`;
                    });
                }
            });

            // Password Change Handler
            window.handleAdminPasswordChange = async function(event) {
                if (event) event.preventDefault();
                const p1 = document.getElementById('new-admin-password').value;
                const p2 = document.getElementById('confirm-admin-password').value;
                const statusBox = document.getElementById('pass-change-status');
                const btn = document.getElementById('btn-save-password');

                statusBox.innerHTML = '';

                if (p1.length < 6) {
                    statusBox.innerHTML = '<span style="color:#ef4444; font-weight:600;"><i class="fa-solid fa-circle-exclamation"></i> Password must be at least 6 characters.</span>';
                    return;
                }
                if (p1 !== p2) {
                    statusBox.innerHTML = '<span style="color:#ef4444; font-weight:600;"><i class="fa-solid fa-circle-exclamation"></i> Passwords do not match.</span>';
                    return;
                }

                btn.disabled = true;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating...';

                try {
                    const currentUser = auth.currentUser;
                    if (currentUser) {
                        await updatePassword(currentUser, p1);
                        statusBox.innerHTML = '<span style="color:#16a34a; font-weight:600;"><i class="fa-solid fa-circle-check"></i> Password updated successfully!</span>';
                        document.getElementById('new-admin-password').value = '';
                        document.getElementById('confirm-admin-password').value = '';
                    } else {
                        statusBox.innerHTML = '<span style="color:#ef4444; font-weight:600;">No active user session. Please re-login.</span>';
                    }
                } catch (err) {
                    if (err.code === 'auth/requires-recent-login') {
                        statusBox.innerHTML = '<span style="color:#ef4444; font-weight:600;">Security notice: Please log out and log back in, then retry.</span>';
                    } else {
                        statusBox.innerHTML = `<span style="color:#ef4444; font-weight:600;">${err.message}</span>`;
                    }
                } finally {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fa-solid fa-lock"></i> Update Password';
                }
            };

            // Revoke single device
            window.revokeDeviceSession = async function(sId) {
                if (!confirm("Sign out this device?")) return;
                try {
                    await update(ref(db, `admin_active_devices/${sId}`), { status: 'revoked' });
                } catch(e) {
                    alert("Action failed: " + e.message);
                }
            };

            // Revoke all other devices
            window.revokeAllOtherDevices = async function() {
                if (!confirm("Sign out from all other devices?")) return;
                try {
                    const allRef = ref(db, 'admin_active_devices');
                    onValue(allRef, async (snap) => {
                        const all = snap.val() || {};
                        for (let k in all) {
                            if (k !== currentSessionId) {
                                await update(ref(db, `admin_active_devices/${k}`), { status: 'revoked' });
                            }
                        }
                    }, { onlyOnce: true });
                } catch(e) {
                    alert("Error: " + e.message);
                }
            };

        } catch(err) {
            console.error("Security Engine Init Error:", err);
        }
    }

    function renderDevices(devices) {
        const container = document.getElementById('device-list-container');
        if (!container) return;

        const keys = Object.keys(devices).filter(k => devices[k].status !== 'revoked');
        const badge = document.getElementById('device-count-badge');
        if (badge) badge.innerText = keys.length;

        if (keys.length === 0) {
            container.innerHTML = `<div style="text-align: center; padding: 30px; color: #64748b; background: #fff; border-radius: 10px; border: 1px solid #e2e8f0;">No active devices found.</div>`;
            return;
        }

        let html = '';
        keys.forEach(k => {
            const dev = devices[k];
            const isCurrent = (dev.sessionId === currentSessionId);
            const icon = dev.deviceName.includes('Android') || dev.deviceName.includes('iOS') ? 'fa-mobile-screen' : 'fa-desktop';

            html += `
            <div style="display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; margin-bottom: 10px; background: #ffffff; border-radius: 10px; border: 1.5px solid ${isCurrent ? '#86efac' : '#e2e8f0'}; box-shadow: 0 1px 3px rgba(0,0,0,0.02);">
                <div style="display: flex; align-items: center; gap: 14px;">
                    <div style="width: 44px; height: 44px; border-radius: 8px; background: ${isCurrent ? '#dcfce7' : '#f8fafc'}; color: ${isCurrent ? '#15803d' : '#64748b'}; display: flex; align-items: center; justify-content: center; font-size: 18px; border: 1px solid ${isCurrent ? '#bbf7d0' : '#e2e8f0'};">
                        <i class="fa-solid ${icon}"></i>
                    </div>
                    <div>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <h4 style="margin: 0; font-size: 14px; font-weight: 700; color: #0f172a;">${dev.deviceName}</h4>
                            ${isCurrent 
                                ? `<span style="background: #16a34a; color: #fff; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: 700;">This Device</span>`
                                : `<span style="background: #f1f5f9; color: #475569; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: 600;">Active</span>`}
                        </div>
                        <div style="margin-top: 4px; font-size: 12px; color: #64748b; display: flex; gap: 12px;">
                            <span><i class="fa-regular fa-clock"></i> ${dev.loginTime || 'N/A'}</span>
                            <span><i class="fa-solid fa-user-shield"></i> ${dev.email || 'Admin'}</span>
                        </div>
                    </div>
                </div>
                <div>
                    ${!isCurrent 
                        ? `<button onclick="window.revokeDeviceSession('${dev.sessionId}')" style="background: #ef4444; color: #fff; border: none; padding: 7px 14px; border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 5px;">
                            <i class="fa-solid fa-power-off"></i> Sign Out
                           </button>`
                        : `<span style="color: #16a34a; font-weight: 600; font-size: 12px; display: flex; align-items: center; gap: 5px;"><i class="fa-solid fa-circle-check"></i> Connected</span>`}
                </div>
            </div>`;
        });

        container.innerHTML = html;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSecurityEngine);
    } else {
        initSecurityEngine();
    }
})();