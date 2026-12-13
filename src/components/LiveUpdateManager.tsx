import React, { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

// Set by /admin/ after a successful login and cleared on logout. It only controls
// whether this notice is shown; it grants no access to anything.
const STAFF_NOTICE_KEY = "bataar_staff_update_notice";
const isStaffDevice = () => {
  try { return localStorage.getItem(STAFF_NOTICE_KEY) === "1"; } catch { return false; }
};

export const LiveUpdateManager: React.FC = () => {
  const [hasUpdate, setHasUpdate] = useState(false);
  const [isStaff, setIsStaff] = useState(isStaffDevice);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === STAFF_NOTICE_KEY || event.key === null) setIsStaff(isStaffDevice()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => {
    let version: string | null = null;
    let checking = false;
    const controller = new AbortController();
    const check = async () => {
      if (checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const res = await fetch(`/app-version.json?_t=${Date.now()}`, { cache: "no-store", signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        const next = data.version || String(data.buildTime || "");
        if (next && version && next !== version) setHasUpdate(true);
        if (next && !version) version = next;
      } catch { /* Keep the current page usable when offline. */ }
      finally { checking = false; }
    };
    const onControllerChange = () => setHasUpdate(true);
    void check();
    const interval = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    navigator.serviceWorker?.addEventListener("controllerchange", onControllerChange);
    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
      navigator.serviceWorker?.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);
  // Guests never see the update notice; the service worker updates them on a later visit.
  if (!hasUpdate || !isStaff) return null;
  return <div role="status" className="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] bg-stone-900 text-amber-300 px-4 py-2 rounded-xl shadow-xl text-xs">
    <span>Шинэ хувилбар бэлэн. Ажлаа дуусгасны дараа шинэчлээрэй.</span>
    <button className="ml-3 font-bold" onClick={() => {
      if (window.confirm("Хадгалаагүй мэдээлэл арилж болзошгүй. Хуудсыг шинэчлэх үү?")) window.location.reload();
    }}><RefreshCw className="inline w-3 h-3 mr-1" />Шинэчлэх</button>
  </div>;
};
