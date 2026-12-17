// CPSCL ERP - Device Manager Engine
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
        else if (ua.indexOf("Android") !== -1) os = "Android Mobile";
        else if (ua.indexOf("like Mac") !== -1) os = "iPhone/iPad";
        else if (ua.indexOf("Linux") !== -1) os = "Linux";

        let browser = "Chrome";
        if (ua.indexOf("Edg") !== -1) browser = "Edge";
        else if (ua.indexOf("Firefox") !== -1) browser = "Firefox";
        else if (ua.indexOf("Safari") !== -1 && ua.indexOf("Chrome") === -1) browser = "Safari";

        return `${os} (${browser})`;
    }

    async function initDeviceManagerEngine() {
        try {
            const { initializeApp, getApps } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js");
            const { getAuth, onAuthStateChanged, signOut } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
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

                    // ১. বর্তমান ডিভাইসের রেকর্ড ফায়ারবেসে রাখা
                    set(myDeviceRef, {
                        sessionId: currentSessionId,
                        email: user.email || 'Super Admin',
                        deviceName: getDeviceName(),
                        loginTime: new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }),
                        lastActive: Date.now(),
                        status: 'active'
                    }).catch(err => {
                        console.warn("Device registration notice:", err.message);
                    });

                    // ২. প্রতি ৬০ সেকেন্ডে হার্টবিট
                    setInterval(() => {
                        update(myDeviceRef, { lastActive: Date.now() }).catch(() => {});
                    }, 60000);

                    // ৩. রিমোট লগআউট চেক করা
                    onValue(myDeviceRef, (snapshot) => {
                        const val = snapshot.val();
                        if (val && val.status === 'revoked') {
                            remove(myDeviceRef);
                            signOut(auth).then(() => {
                                alert("⚠️ এই কম্পিউটারটি ডিভাইস ম্যানেজার থেকে দূরবর্তীভাবে লগআউট করা হয়েছে!");
                                window.location.reload();
                            });
                        }
                    });

                    // ৪. ডিভাইস তালিকা লাইভ পর্যবেক্ষণ
                    const allDevRef = ref(db, 'admin_active_devices');
                    onValue(allDevRef, (snapshot) => {
                        const data = snapshot.val() || {};
                        renderDevices(data);
                    }, (error) => {
                        console.error("Firebase read error:", error);
                        const c = document.getElementById('device-list-container');
                        if (c) {
                            c.innerHTML = `<div style="text-align:center; padding:30px; color:#ef4444; background:#fef2f2; border-radius:10px; border:1px solid #fecaca;">
                                <b>ফায়ারবেস পারমিশন সমস্যা:</b> ডাটা পড়তে পারছে না। ফায়ারবেস রুলস চেক করুন।
                            </div>`;
                        }
                    });
                }
            });

            // অন্য নির্দিষ্ট ডিভাইস লগআউট
            window.revokeDeviceSession = async function(sId) {
                if (!confirm("আপনি কি নিশ্চিত এই কম্পিউটারটি লগআউট করতে চান?")) return;
                try {
                    const target = ref(db, `admin_active_devices/${sId}`);
                    await update(target, { status: 'revoked' });
                } catch(e) {
                    alert("লগআউট করা যায়নি: " + e.message);
                }
            };

            // অন্য সব ডিভাইস লগআউট
            window.revokeAllOtherDevices = async function() {
                if (!confirm("আপনি কি বর্তমান কম্পিউটার ছাড়া বাকি সব জায়গা থেকে এক ক্লিকে লগআউট করতে চান?")) return;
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
                    alert("ত্রুটি: " + e.message);
                }
            };

        } catch(err) {
            console.error("Device Manager Engine Init Failed:", err);
        }
    }

    function renderDevices(devices) {
        const container = document.getElementById('device-list-container');
        if (!container) return;

        const keys = Object.keys(devices).filter(k => devices[k].status !== 'revoked');
        const badge = document.getElementById('device-count-badge');
        if (badge) badge.innerText = keys.length;

        if (keys.length === 0) {
            container.innerHTML = `<div style="text-align: center; padding: 40px; color: #64748b; background: #fff; border-radius: 12px; border: 1px solid #e2e8f0;">কোনো সক্রিয় ডিভাইস নেই।</div>`;
            return;
        }

        let html = '';
        keys.forEach(k => {
            const dev = devices[k];
            const isCurrent = (dev.sessionId === currentSessionId);
            const icon = dev.deviceName.includes('Mobile') ? 'fa-mobile-screen' : 'fa-desktop';

            html += `
            <div style="display: flex; align-items: center; justify-content: space-between; padding: 18px 22px; margin-bottom: 12px; background: #ffffff; border-radius: 12px; border: 1.5px solid ${isCurrent ? '#86efac' : '#e2e8f0'}; box-shadow: 0 2px 4px rgba(0,0,0,0.02);">
                <div style="display: flex; align-items: center; gap: 16px;">
                    <div style="width: 48px; height: 48px; border-radius: 10px; background: ${isCurrent ? '#dcfce7' : '#f8fafc'}; color: ${isCurrent ? '#15803d' : '#64748b'}; display: flex; align-items: center; justify-content: center; font-size: 20px; border: 1px solid ${isCurrent ? '#bbf7d0' : '#e2e8f0'};">
                        <i class="fa-solid ${icon}"></i>
                    </div>
                    <div>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <h4 style="margin: 0; font-size: 15px; font-weight: 700; color: #0f172a;">${dev.deviceName}</h4>
                            ${isCurrent 
                                ? `<span style="background: #16a34a; color: #fff; padding: 2px 9px; border-radius: 12px; font-size: 11px; font-weight: 700;">এই ডিভাইস (বর্তমান)</span>`
                                : `<span style="background: #f1f5f9; color: #475569; padding: 2px 9px; border-radius: 12px; font-size: 11px; font-weight: 600;">অন্যান্য ডিভাইস</span>`}
                        </div>
                        <div style="margin-top: 5px; font-size: 12px; color: #64748b; display: flex; gap: 15px;">
                            <span><i class="fa-regular fa-clock"></i> লগইন: <b>${dev.loginTime || 'N/A'}</b></span>
                            <span><i class="fa-solid fa-user-shield"></i> ${dev.email || 'Admin'}</span>
                        </div>
                    </div>
                </div>
                <div>
                    ${!isCurrent 
                        ? `<button onclick="window.revokeDeviceSession('${dev.sessionId}')" style="background: #ef4444; color: #fff; border: none; padding: 8px 16px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 6px;">
                            <i class="fa-solid fa-power-off"></i> লগআউট
                           </button>`
                        : `<span style="color: #16a34a; font-weight: 700; font-size: 13px; display: flex; align-items: center; gap: 6px;"><i class="fa-solid fa-circle-check"></i> কানেক্টেড</span>`}
                </div>
            </div>`;
        });

        container.innerHTML = html;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initDeviceManagerEngine);
    } else {
        initDeviceManagerEngine();
    }
})();