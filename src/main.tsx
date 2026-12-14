import { restoreBookingOrigin } from './bookingNavigation';
import "./bataar-app.js";
import "./index.css";
import "./mobile.css";
import React from "react";
import ReactDOM from "react-dom/client";
import { createPortal } from "react-dom";
import { AIAssistantWidget } from "./components/AIAssistantWidget";
import { LiveUpdateManager } from "./components/LiveUpdateManager";
import bookingPolicy from "./bookingPolicy.json";

// The bundled site renders these languages; Italian main content falls back to English.
const MAIN_CONTENT_LANGS = ["mn", "en", "ko", "zh", "ja", "ru", "de", "fr"];
const storedLanguage = () => { try { return localStorage.getItem("bataar_lang"); } catch { return null; } };
// Keep <html lang> equal to the language actually shown. A wrong value (it was always "mn")
// makes browsers offer auto-translation, which turns the camp name "Өлгий" into "cradle".
const syncDocumentLanguage = (lang: string | null) => {
  document.documentElement.lang = !lang ? "mn" : MAIN_CONTENT_LANGS.includes(lang) ? lang : "en";
};
syncDocumentLanguage(storedLanguage());
window.addEventListener("bataar-language-change", ((event: CustomEvent<{lang?: string}>) => syncDocumentLanguage(event.detail?.lang ?? storedLanguage())) as EventListener);

// The existing site is bundled separately; attach this entry to its contact column.
const FooterTermsLink = () => {
  const [target, setTarget] = React.useState<HTMLElement | null>(null);
  const [lang, setLang] = React.useState(() => storedLanguage() || "mn");
  React.useEffect(() => {
    const update = (event: Event) => setLang((event as CustomEvent<{lang?: string}>).detail?.lang || storedLanguage() || "mn");
    window.addEventListener("bataar-language-change", update);
    return () => window.removeEventListener("bataar-language-change", update);
  }, []);
  const policyLang = (Object.hasOwn(bookingPolicy, lang) ? lang : "en") as keyof typeof bookingPolicy;
  React.useEffect(() => {
    let mount: HTMLDivElement | null = null;
    const attach = () => {
      const footer = document.querySelector("footer");
      if (!footer) return;
      const email = footer.querySelector('a[href="mailto:bataartravel@gmail.com"]');
      let column = email?.parentElement ?? null;
      while (column && column !== footer && !column.querySelector(":scope > h4")) column = column.parentElement;
      if (!column || column === footer) column = footer.querySelector("div") ?? footer;
      if (mount?.isConnected && mount.parentElement === column) return;
      mount?.remove();
      mount = document.createElement("div");
      mount.id = "bataar-footer-terms-entry";
      mount.className = "mt-5";
      column.appendChild(mount);
      setTarget(mount);
    };
    const observer = new MutationObserver(attach);
    observer.observe(document.body, {childList: true, subtree: true});
    attach();
    return () => { observer.disconnect(); mount?.remove(); };
  }, []);
  return target ? createPortal(
    <div className="space-y-3"><a href={"/booking-terms.html?lang=" + policyLang} className="block underline text-sm">{bookingPolicy[policyLang][0]}</a></div>, target) : null;
};

// Mount AI Concierge and Real-time Live Update Manager
const mountWidgets = () => {
  restoreBookingOrigin();
  let conciergeContainer = document.getElementById("bataar-ai-concierge-root");
  if (!conciergeContainer) {
    conciergeContainer = document.createElement("div");
    conciergeContainer.id = "bataar-ai-concierge-root";
    document.body.appendChild(conciergeContainer);
  }
  const conciergeRoot = ReactDOM.createRoot(conciergeContainer);
  conciergeRoot.render(
    <React.StrictMode>
      <LiveUpdateManager />
      <AIAssistantWidget />
      <FooterTermsLink />
    </React.StrictMode>
  );
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountWidgets);
} else {
  mountWidgets();
}
