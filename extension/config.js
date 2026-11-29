// Konfigurasi Terpusat Ekstensi GovConnect
// Menggunakan IIFE agar tidak mencemari atau bertabrakan dengan lingkup leksikal skrip lain
(function(global) {
  const DEFAULT_API_BASE = "https://govconnect-nu.vercel.app/api/v1";
  const DEFAULT_DASHBOARD_URL = "https://govconnect-nu.vercel.app";

  const WEB_ORIGINS = [
    "https://govconnect-nu.vercel.app",
  ];

  const GovConnectConfig = {
    API_BASE: DEFAULT_API_BASE,
    DASHBOARD_URL: DEFAULT_DASHBOARD_URL,
    WEB_ORIGINS: WEB_ORIGINS,

    async init() {
      try {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) {
          const data = await chrome.storage.sync.get(["customApiBase", "customDashboardUrl"]);
          if (data.customApiBase) this.API_BASE = data.customApiBase.replace(/\/+$/, "");
          if (data.customDashboardUrl) this.DASHBOARD_URL = data.customDashboardUrl.replace(/\/+$/, "");
        }
      } catch (e) {
        // Fallback silently to defaults
      }
      return this;
    },

    isDashboardUrl(url) {
      if (!url) return false;
      try {
        const origin = new URL(url).origin;
        return this.WEB_ORIGINS.includes(origin) || (this.DASHBOARD_URL && origin === new URL(this.DASHBOARD_URL).origin);
      } catch {
        return false;
      }
    },

    async findAuthCookie() {
      if (typeof chrome === "undefined" || !chrome.cookies) return null;

      // Prioritaskan origin produksi https://govconnect-nu.vercel.app beserta WEB_ORIGINS/API_BASE
      const candidates = [
        "https://govconnect-nu.vercel.app",
        ...this.WEB_ORIGINS,
      ];
      if (this.DASHBOARD_URL) {
        try {
          candidates.push(new URL(this.DASHBOARD_URL).origin);
        } catch (_) {}
      }
      if (this.API_BASE) {
        try {
          candidates.push(new URL(this.API_BASE).origin);
        } catch (_) {}
      }

      const uniqueOrigins = Array.from(new Set(candidates.filter(Boolean)));
      for (const origin of uniqueOrigins) {
        try {
          const c = await chrome.cookies.get({ url: origin, name: "govconnect_access_token" });
          if (c?.value) return c.value;
        } catch (_) {}
      }

      try {
        const cookies = await chrome.cookies.getAll({ name: "govconnect_access_token" });
        if (cookies && cookies.length > 0) {
          const now = Date.now() / 1000;
          const validCookie = cookies.find(c => !c.expirationDate || c.expirationDate > now);
          if (validCookie?.value) {
            return validCookie.value;
          }
        }
      } catch (_) {}

      return null;
    }
  };

  global.GovConnectConfig = GovConnectConfig;
})(typeof globalThis !== "undefined" ? globalThis : (typeof self !== "undefined" ? self : this));
