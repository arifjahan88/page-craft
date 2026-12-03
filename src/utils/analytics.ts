// ─── Privacy-Safe Google Tag Manager (GTM) & GA4 Analytics ───────────────────
// Supports both Web and Tauri Desktop builds driven by .env variables:
//   - VITE_GTM_ID (preferred: manage GA4 inside GTM to avoid double-counting)
//   - VITE_GA_MEASUREMENT_ID (fallback: direct gtag.js if VITE_GTM_ID is empty)
//   - VITE_ENABLE_ANALYTICS_IN_DEV ("true" to test during local development)
//
// Never send private user file names, disk paths, or PDF search query text.

export type AnalyticsEventName =
  | "pdf_open"
  | "pdf_print"
  | "pdf_extract_images"
  | "pdf_search"
  | "make_pdf_upload"
  | "make_pdf_image_view"
  | "make_pdf_image_edit"
  | "make_pdf_generate"
  | "theme_change";

type AnalyticsMode = "none" | "gtm" | "ga4";

const IS_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const PLATFORM: "desktop" | "web" = IS_TAURI ? "desktop" : "web";
const APP_VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.0.0";

const GTM_ID = (import.meta.env.VITE_GTM_ID ?? "").trim();
const GA_ID = (import.meta.env.VITE_GA_MEASUREMENT_ID ?? "").trim();
const ENABLE_IN_DEV = (import.meta.env.VITE_ENABLE_ANALYTICS_IN_DEV ?? "").toLowerCase() === "true";

const CLIENT_ID_STORAGE_KEY = "pagecraft-analytics-cid";

let initialized = false;
let activeMode: AnalyticsMode = "none";
let lastTrackedPath: string | null = null;

function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}.${Math.floor(Math.random() * 1e10)}`;
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `${Date.now()}.${Math.floor(Math.random() * 1e10)}`;
  }
}

function injectScriptOnce(id: string, src: string): void {
  if (document.getElementById(id)) return;
  const script = document.createElement("script");
  script.id = id;
  script.async = true;
  script.src = src;
  document.head.appendChild(script);
}

/**
 * Initialize GTM (preferred) or direct GA4 once at app startup.
 * Safe to call offline, behind ad-blockers, or under React StrictMode.
 */
export function initAnalytics(): void {
  if (typeof window === "undefined" || initialized) return;
  initialized = true;

  if (import.meta.env.DEV && !ENABLE_IN_DEV) {
    activeMode = "none";
    return;
  }

  try {
    if (GTM_ID) {
      activeMode = "gtm";
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        "gtm.start": Date.now(),
        event: "gtm.js",
        platform: PLATFORM,
        app_version: APP_VERSION,
      });

      injectScriptOnce(
        "pagecraft-gtm-script",
        `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(GTM_ID)}`
      );

      if (document.body && !document.getElementById("pagecraft-gtm-noscript")) {
        const noscript = document.createElement("noscript");
        noscript.id = "pagecraft-gtm-noscript";
        const iframe = document.createElement("iframe");
        iframe.src = `https://www.googletagmanager.com/ns.html?id=${encodeURIComponent(GTM_ID)}`;
        iframe.height = "0";
        iframe.width = "0";
        iframe.style.display = "none";
        iframe.style.visibility = "hidden";
        noscript.appendChild(iframe);
        document.body.prepend(noscript);
      }
      return;
    }

    if (GA_ID) {
      activeMode = "ga4";
      window.dataLayer = window.dataLayer || [];
      window.gtag = function (...args: unknown[]) {
        window.dataLayer?.push(args);
      };

      window.gtag("js", new Date());

      const config: Record<string, unknown> = {
        send_page_view: false,
        platform: PLATFORM,
        app_version: APP_VERSION,
      };

      if (IS_TAURI) {
        config.client_id = getOrCreateClientId();
        config.cookie_flags = "SameSite=None;Secure";
      }

      window.gtag("config", GA_ID, config);

      injectScriptOnce(
        "pagecraft-ga4-script",
        `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`
      );
    }
  } catch {
    // Never break app startup if analytics scripts fail to initialize
    activeMode = "none";
  }
}

/**
 * Track a virtual SPA screen/page view (deduplicated for StrictMode).
 */
export function trackPageView(pagePath: string, pageTitle: string): void {
  if (activeMode === "none" || pagePath === lastTrackedPath) return;
  lastTrackedPath = pagePath;

  const payload = {
    page_path: pagePath,
    page_title: pageTitle,
    platform: PLATFORM,
    app_version: APP_VERSION,
  };

  try {
    if (activeMode === "gtm") {
      window.dataLayer?.push({
        event: "virtual_page_view",
        ...payload,
      });
    } else if (activeMode === "ga4") {
      window.gtag?.("event", "page_view", payload);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Track a privacy-safe custom feature event.
 */
export function trackEvent(
  eventName: AnalyticsEventName,
  params?: Record<string, string | number | boolean>
): void {
  if (activeMode === "none") return;

  const payload = {
    ...params,
    platform: PLATFORM,
    app_version: APP_VERSION,
  };

  try {
    if (activeMode === "gtm") {
      window.dataLayer?.push({
        event: eventName,
        ...payload,
      });
    } else if (activeMode === "ga4") {
      window.gtag?.("event", eventName, payload);
    }
  } catch {
    /* ignore */
  }
}
