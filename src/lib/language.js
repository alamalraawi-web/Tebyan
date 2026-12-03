import { readCachedUserPreferences } from "./userPreferences.js";

const LANGUAGE_NAMES = {
  ar: "Arabic",
  en: "English",
  fr: "French",
  es: "Spanish",
  de: "German",
  tr: "Turkish",
  zh: "Simplified Chinese",
};

const SUPPORTED_LANGUAGES = new Set(Object.keys(LANGUAGE_NAMES));

export function getTibyanLanguage() {
  if (typeof window === "undefined") return "ar";

  const runtimeLanguage = window.__TIBYAN_SETTINGS__?.language;
  if (SUPPORTED_LANGUAGES.has(runtimeLanguage)) return runtimeLanguage;

  const cachedLanguage = readCachedUserPreferences()?.language;
  return SUPPORTED_LANGUAGES.has(cachedLanguage) ? cachedLanguage : "ar";
}

export function getTibyanLanguageInstruction() {
  const language = getTibyanLanguage();
  const languageName = LANGUAGE_NAMES[language] || LANGUAGE_NAMES.ar;

  return [
    "",
    "[RESPONSE LANGUAGE OVERRIDE — HIGHEST PRIORITY]",
    `The user's selected application language is ${languageName} (${language}).`,
    `Write every new assistant reply entirely in ${languageName}, using natural, professional wording and the correct native script.`,
    "Do not answer in Arabic merely because earlier conversation messages or other instructions are written in Arabic.",
    "Use the selected language for greetings, explanations, follow-up questions, headings, warnings, and summaries.",
    "Keep medicine names, clinical terms, laboratory values, units, dates, and proper nouns accurate.",
    "Preserve the user's requested structure and formatting.",
    "Only switch to another language if the user explicitly asks for that language.",
    "[END RESPONSE LANGUAGE OVERRIDE]",
  ].join("\\n");
}
