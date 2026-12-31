import { describe, expect, it } from "vitest";
import i18n from "@/i18n";
import { ptBR } from "@/i18n/locales/pt-BR";

describe("i18n", () => {
  it("uses pt-BR", () => {
    expect(i18n.language).toBe("pt-BR");
  });

  it("returns dictionary values", () => {
    expect(i18n.t("pages.home.title")).toBe(ptBR.pages.home.title);
    expect(i18n.t("common.siteName")).toBe(ptBR.common.siteName);
  });

  it("returns the key for a missing entry", () => {
    // @ts-expect-error unknown keys must fail typecheck
    expect(i18n.t("pages.unknown.key")).toBe("pages.unknown.key");
  });
});
