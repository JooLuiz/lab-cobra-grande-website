import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { ptBR } from "./locales/pt-BR";

export const defaultNS = "translation" as const;

export const resources = {
  "pt-BR": { translation: ptBR },
} as const;

// Synchronous init with static resources, so t() works right after import.
void i18n.use(initReactI18next).init({
  resources,
  lng: "pt-BR",
  fallbackLng: "pt-BR",
  defaultNS,
  interpolation: { escapeValue: false },
  initAsync: false,
});

export default i18n;
