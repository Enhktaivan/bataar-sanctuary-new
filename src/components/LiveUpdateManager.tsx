import React from "react";

// Visitors no longer see a "new version" banner. The service worker
// (vite-plugin-pwa, autoUpdate) installs the new build in the background,
// and the next page load shows it.
export const LiveUpdateManager: React.FC = () => null;
