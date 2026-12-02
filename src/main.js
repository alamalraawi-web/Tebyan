import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App.js";
import "./lib/aiLocalHistory.js"; // Clean expired AI histories at app startup, even outside chat pages.

import "./index.css";
import "./App.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error(
    "لم يتم العثور على العنصر root داخل index.html"
  );
}

/*
  نقرأ الإعدادات قبل أول Render لمنع وميض الوضع النهاري
  إذا كان المستخدم قد اختار الوضع الليلي مسبقاً.
*/
const SETTINGS_STORAGE_KEY = "tibyan-app-settings-v1";

const DEFAULT_SETTINGS = {
  language: "ar",
  theme: "system",
  largeText: false,
  highContrast: false,
  reducedMotion: false,
  dataSaver: false,
  hideSensitivePreview: true,
};

function readInitialSettings() {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(SETTINGS_STORAGE_KEY) || "{}"
    );
    return { ...DEFAULT_SETTINGS, ...stored };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function applyInitialSettings() {
  const settings = readInitialSettings();

  const resolvedTheme =
    settings.theme === "system"
      ? window.matchMedia?.("(prefers-color-scheme: dark)")?.matches
        ? "dark"
        : "light"
      : settings.theme;

  const directions = {
    ar: "rtl",
    en: "ltr",
    fr: "ltr",
    es: "ltr",
    de: "ltr",
    tr: "ltr",
    zh: "ltr",
  };

  const root = document.documentElement;

  root.lang = settings.language || "ar";
  root.dir = directions[settings.language] || "rtl";
  root.dataset.tibyanTheme = resolvedTheme;
  root.dataset.tibyanLanguage = settings.language || "ar";
  root.style.colorScheme = resolvedTheme;

  root.classList.toggle(
    "tibyan-text-large",
    Boolean(settings.largeText)
  );
  root.classList.toggle(
    "tibyan-high-contrast",
    Boolean(settings.highContrast)
  );
  root.classList.toggle(
    "tibyan-reduced-motion",
    Boolean(settings.reducedMotion)
  );
  root.classList.toggle(
    "tibyan-data-saver",
    Boolean(settings.dataSaver)
  );
  root.classList.toggle(
    "tibyan-hide-sensitive-preview",
    Boolean(settings.hideSensitivePreview)
  );
}

applyInitialSettings();

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
