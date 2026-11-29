// Background Service Worker — GovConnect
// Mode Panel Samping Cerdas dengan Deteksi Semantik & Sinkronisasi Profil Otomatis

importScripts('config.js');
GovConnectConfig.init().catch(() => {});

function isGovConnectDashboardUrl(url) {
  if (typeof GovConnectConfig !== "undefined") {
    return GovConnectConfig.isDashboardUrl(url);
  }
  if (!url) return false;
  try {
    return (self.GOVCONNECT_WEB_ORIGINS || []).includes(new URL(url).origin);
  } catch {
    return false;
  }
}

// ============================================================
// Cache Profil DI MEMORI (T6)
// Profil berisi PII lengkap. Kita TIDAK lagi menyimpannya ke
// chrome.storage.local (disk, plaintext). Hanya hidup di memori
// service worker dan dihapus saat browser/logout. Bila SW tidur,
// profil diambil ulang dari API saat dibutuhkan.
// ============================================================
let memoryProfile = null;

// ============================================================
// Klik ikon toolbar ekstensi membuka/menutup panel samping melayang yang menimpa web (tanpa membelah layar)
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab?.id) return;
  if (tab.url?.startsWith("chrome://") || tab.url?.startsWith("chrome-extension://")) return;

  chrome.tabs.sendMessage(tab.id, { action: "TOGGLE_FLOATING_SIDEBAR" }).catch(() => {
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content_script.js"]
    }).then(() => {
      setTimeout(() => {
        chrome.tabs.sendMessage(tab.id, { action: "TOGGLE_FLOATING_SIDEBAR" }).catch(() => {});
      }, 120);
    }).catch(() => {});
  });
});

// ============================================================
// Konfigurasi Perilaku Panel
// ============================================================
// GovConnect menggunakan floating overlay sidebar yang disuntikkan ke halaman
// sehingga tidak memerlukan konfigurasi chrome.sidePanel bawaan Chrome.
function setupPanelBehavior() {
  // No-op / fallback aman agar tidak memicu ReferenceError pada service worker
}

chrome.runtime.onInstalled.addListener(() => {
  setupPanelBehavior();
  setupContextMenus();
  updateActionBehavior();
  setupOffscreenDocument();
});

chrome.runtime.onStartup.addListener(() => {
  setupPanelBehavior();
  updateActionBehavior();
  setupOffscreenDocument();
});

// ============================================================
// Inisialisasi Offscreen Document
// ============================================================
let offscreenCreatingPromise = null;

async function setupOffscreenDocument() {
  try {
    if (await chrome.offscreen.hasDocument()) {
      return;
    }
    if (!offscreenCreatingPromise) {
      offscreenCreatingPromise = chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: ['WORKERS'],
        justification: 'Menjalankan komputasi semantik untuk pencocokan formulir di background worker'
      }).finally(() => {
        offscreenCreatingPromise = null;
      });
    }
    await offscreenCreatingPromise;
    console.log("GovConnect: Offscreen document berhasil dibuat.");
  } catch (err) {
    console.warn("GovConnect: Gagal membuat offscreen document:", err);
  }
}

// Catatan CWS MV3: Remote dictionary update ke domain tidak aktif dihapus untuk
// kepatuhan kebijakan zero remotely hosted config/code.

// ============================================================
// Inisialisasi Menu Klik Kanan
// ============================================================
async function setupContextMenus() {
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: "govconnect_open_sidepanel",
        title: "Buka Panel Samping GovConnect",
        contexts: ["action", "page"]
      });

      chrome.contextMenus.create({
        id: "govconnect_open_dashboard",
        title: "Buka Dashboard Web GovConnect",
        contexts: ["action", "page"]
      });
    });
  } catch (err) {
    console.warn("Context menu setup warning:", err);
  }
}

// ============================================================
// Update Label & Tooltip Action Toolbar
// ============================================================
async function updateActionBehavior() {
  chrome.action.setTitle({
    title: "GovConnect — Asisten Pengisian Formulir Otomatis"
  });
}

// ============================================================
// Klik Kanan Context Menu Handler
// ============================================================
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "govconnect_open_sidepanel") {
    if (tab && tab.id) {
      if (chrome.sidePanel && typeof chrome.sidePanel.open === "function") {
        chrome.sidePanel.open({ tabId: tab.id }).catch(() => {
          chrome.tabs.sendMessage(tab.id, { action: "TOGGLE_FLOATING_SIDEBAR" }).catch(() => {});
        });
      } else {
        chrome.tabs.sendMessage(tab.id, { action: "TOGGLE_FLOATING_SIDEBAR" }).catch(() => {});
      }
    }
  } else if (info.menuItemId === "govconnect_open_dashboard") {
    // Token TIDAK lagi ditempel di URL (#token=) — hash bocor ke riwayat/Referer.
    // Sinkronisasi sesi terjadi otomatis lewat bridge content-script (origin-verified).
    await GovConnectConfig.init();
    const dashboardUrl = GovConnectConfig.DASHBOARD_URL || "https://govconnect-nu.vercel.app";
    chrome.tabs.create({ url: dashboardUrl });
  }
});

// ============================================================
// Auto-Sync Token dari Backend HttpOnly Cookie atau Tab Dashboard
// ============================================================
async function tryAutoSyncFromOpenTabs() {
  try {
    await GovConnectConfig.init();
    // 1. Coba sinkronisasi langsung dari Cookie HttpOnly (https://govconnect-nu.vercel.app)
    let cookieToken = null;
    if (typeof GovConnectConfig !== "undefined" && typeof GovConnectConfig.findAuthCookie === "function") {
      cookieToken = await GovConnectConfig.findAuthCookie();
    } else if (chrome.cookies) {
      try {
        const cookies = await chrome.cookies.getAll({ name: "govconnect_access_token" });
        if (cookies && cookies.length > 0) {
          const now = Date.now() / 1000;
          const valid = cookies.find(c => !c.expirationDate || c.expirationDate > now);
          if (valid?.value) cookieToken = valid.value;
        }
      } catch (_) {}
    }

    // 2. Ambil informasi email atau token fallback dari tab dashboard yang sedang terbuka
    let email = "";
    try {
      const tabs = await chrome.tabs.query({});
      const dashboardTab = tabs.find(t => isGovConnectDashboardUrl(t.url));

      if (dashboardTab?.id) {
        const results = await chrome.scripting.executeScript({
          target: { tabId: dashboardTab.id },
          func: () => ({
            token: localStorage.getItem("govconnect_token"),
            email: localStorage.getItem("govconnect_email")
          })
        });

        const extracted = results?.[0]?.result;
        if (extracted?.email) email = extracted.email;
        if (!cookieToken && extracted?.token) {
          cookieToken = extracted.token;
        }
      }
    } catch (_) {}

    if (cookieToken) {
      await chrome.storage.local.set({
        govconnect_token: cookieToken,
        ...(email ? { govconnect_email: email } : {})
      });
      return cookieToken;
    }
  } catch (err) {
    console.warn("Auto-sync from open tabs error:", err);
  }
  return null;
}

// Listener perubahan cookie backend untuk auto-login / auto-logout di ekstensi
if (chrome.cookies && chrome.cookies.onChanged) {
  chrome.cookies.onChanged.addListener((changeInfo) => {
    if (changeInfo.cookie.name === "govconnect_access_token") {
      if (changeInfo.removed) {
        memoryProfile = null;
        chrome.storage.local.remove([
          "govconnect_token",
          "govconnect_email",
          "govconnect_cached_profile"
        ]);
      } else if (changeInfo.cookie.value) {
        chrome.storage.local.set({
          govconnect_token: changeInfo.cookie.value
        });
      }
    }
  });
}

// Duplicate action click listener removed

// ============================================================
// Komunikasi Pesan Antar Komponen Ekstensi & Web App
// ============================================================
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "GET_CURRENT_TAB_INFO") {
    if (sender.tab) {
      sendResponse({ tab: sender.tab });
      return false;
    }
    chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(tabs => {
      if (tabs && tabs.length > 0) {
        sendResponse({ tab: tabs[0] });
      } else {
        chrome.tabs.query({ active: true }).then(allActive => {
          sendResponse({ tab: allActive[0] || null });
        });
      }
    }).catch(() => {
      sendResponse({ tab: null });
    });
    return true;
  }

  if (message.action === "FORWARD_TO_TAB") {
    const targetTabId = message.tabId;
    if (targetTabId) {
      const cb = (resp) => {
        const err = chrome.runtime.lastError;
        sendResponse(err ? { error: err.message } : resp);
      };
      if (message.options && typeof message.options === "object") {
        chrome.tabs.sendMessage(targetTabId, message.tabMessage, message.options, cb);
      } else {
        chrome.tabs.sendMessage(targetTabId, message.tabMessage, cb);
      }
      return true;
    }
  }

  if (message.action === "SEND_TAB_MESSAGE") {
    const tabId = message.tabId || sender.tab?.id;
    if (tabId) {
      chrome.tabs.sendMessage(tabId, message.message).then(res => {
        sendResponse(res || null);
      }).catch(() => {
        sendResponse(null);
      });
      return true;
    }
    sendResponse(null);
    return false;
  }

  if (message.action === "CLOSE_SIDEBAR") {
    const tabId = sender.tab?.id;
    if (tabId) {
      chrome.tabs.sendMessage(tabId, { action: "CLOSE_FLOATING_SIDEBAR" }).catch(() => {});
    }
    sendResponse({ success: true });
    return false;
  }
  if (message.action === "SEMANTIC_RESULT") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs && tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, message).catch(() => { });
      } else {
        chrome.tabs.query({ active: true }, (allTabs) => {
          if (allTabs && allTabs[0]?.id) {
            chrome.tabs.sendMessage(allTabs[0].id, message).catch(() => { });
          }
        });
      }
    });
    sendResponse({ success: true });
    return true;
  }

  if (message.action === "SEMANTIC_FALLBACK") {
    if (message._forwardedToOffscreen) {
      return false;
    }
    (async () => {
      try {
        const hasDoc = await chrome.offscreen.hasDocument();
        const creating = Boolean(offscreenCreatingPromise);
        if (!hasDoc || creating) {
          await setupOffscreenDocument();
          for (let attempt = 0; attempt < 10; attempt++) {
            const ping = await chrome.runtime.sendMessage({ action: "PING_OFFSCREEN" }).catch(() => null);
            if (ping?.success) break;
            await new Promise(r => setTimeout(r, 150));
          }
          await chrome.runtime.sendMessage({
            ...message,
            _forwardedToOffscreen: true
          }).catch(() => {});
        }
      } catch (err) {
        console.warn("GovConnect: Gagal menyiapkan/meneruskan offscreen semantic fallback:", err);
      }
    })();
    return false;
  }

  if (message.action === "FORM_UPDATED") {
    sendResponse({ success: true });
    return false;
  }

  if (message.action === "GET_TOKEN") {
    chrome.storage.local.get("govconnect_token", (result) => {
      sendResponse({ token: result.govconnect_token || null });
    });
    return true;
  }

  if (message.action === "CLEAR_TOKEN") {
    memoryProfile = null;
    chrome.storage.local.remove([
      "govconnect_token",
      "govconnect_email",
      "govconnect_cached_profile"
    ], () => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === "SYNC_AUTH_FROM_COOKIE") {
    tryAutoSyncFromOpenTabs().then((token) => {
      sendResponse({ token: token });
    });
    return true;
  }

  if (message.action === "PROFILE_UPDATED" || message.action === "SET_CACHED_PROFILE") {
    // Simpan profil DI MEMORI saja (T6) — jangan tulis PII ke disk.
    if (message.profile) {
      memoryProfile = message.profile;
    }
    // Bersihkan sisa cache lama yang mungkin masih tertulis di versi sebelumnya.
    chrome.storage.local.remove("govconnect_cached_profile");
    if (sendResponse) sendResponse({ success: true });
    return true;
  }

  if (message.action === "GET_CACHED_PROFILE") {
    sendResponse({ profile: memoryProfile });
    return true;
  }

  if (message.action === "OPEN_SIDEPANEL") {
    const tabId = message.tabId || sender.tab?.id;
    if (tabId) {
      chrome.tabs.sendMessage(tabId, { action: "TOGGLE_FLOATING_ASSISTANT" }).catch(() => { });
    }
    sendResponse({ success: true });
    return true;
  }
});
