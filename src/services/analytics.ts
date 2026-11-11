/// <reference types="vite/client" />

export const analyticsPreferenceKey = "bodybeat.analytics";

const measurementId = import.meta.env.VITE_GA4_MEASUREMENT_ID;
export const analyticsAvailable =
  !import.meta.env.SSR &&
  import.meta.env.PROD &&
  location.hostname === "bodybeat.tsilva.eu" &&
  typeof measurementId === "string" &&
  /^G-[A-Z0-9]+$/.test(measurementId);

interface AnalyticsWindow extends Window {
  dataLayer?: IArguments[];
}

let enabled = false;
let started = false;

export function readAnalyticsPreference(): boolean {
  if (import.meta.env.SSR) return true;
  try {
    return localStorage.getItem(analyticsPreferenceKey) !== "denied";
  } catch {
    return true;
  }
}

export function storeAnalyticsPreference(allowed: boolean): void {
  try {
    if (allowed) localStorage.removeItem(analyticsPreferenceKey);
    else localStorage.setItem(analyticsPreferenceKey, "denied");
  } catch {
    // The current page can still honor a choice when storage is unavailable.
  }
}

function gtag(..._command: unknown[]): void {
  ((window as AnalyticsWindow).dataLayer ??= []).push(arguments);
}

export function setAnalyticsEnabled(allowed: boolean): void {
  if (!analyticsAvailable || allowed === enabled) return;
  enabled = allowed;
  Object.assign(window, { [`ga-disable-${measurementId}`]: !allowed });
  if (!allowed) return;

  if (!started) {
    started = true;
    gtag("consent", "default", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    gtag("js", new Date());
    gtag("config", measurementId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: location.origin + "/",
      page_referrer: "",
    });
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    document.head.append(script);
  }

  gtag("event", "page_view", {
    send_to: measurementId,
    page_location: location.origin + "/",
    page_referrer: "",
  });
}
