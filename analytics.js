window.dataLayer = window.dataLayer || [];

function gtag() {
  window.dataLayer.push(arguments);
}

window.gtag = gtag;
gtag("js", new Date());
gtag("config", "G-0VL077X91B");

window.trackEvent = function trackEvent(eventName, params) {
  if (typeof window.gtag !== "function") return;
  try {
    window.gtag("event", eventName, params || {});
  } catch (e) {
    /* ignore analytics errors */
  }
};
