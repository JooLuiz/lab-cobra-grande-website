import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Layout from "@/components/Layout";
import { ptBR } from "@/i18n/locales/pt-BR";
import { renderWithRouter } from "@/test/renderWithRouter";

const { nav } = ptBR.common;

function getNav() {
  return within(screen.getByRole("navigation", { name: nav.label }));
}

describe("Layout", () => {
  it("renders the site name, the nav links and the footer", () => {
    renderWithRouter(<Layout />);

    expect(
      screen.getByRole("link", { name: ptBR.common.siteName }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByText(ptBR.common.footer)).toBeInTheDocument();

    const links = getNav().getAllByRole("link");
    expect(links).toHaveLength(4);
    expect(links.map((link) => link.textContent)).toEqual([
      nav.home,
      nav.classes,
      nav.events,
      nav.library,
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/",
      "/classes",
      "/events",
      "/library",
    ]);
    expect(
      getNav().queryByRole("link", { name: ptBR.pages.admin.title }),
    ).toBeNull();
  });

  it.each([
    ["/", nav.home],
    ["/classes", nav.classes],
    ["/events", nav.events],
    ["/library", nav.library],
  ])("marks only the active link at %s", (route, activeLabel) => {
    renderWithRouter(<Layout />, { route });

    const current = getNav()
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(activeLabel);
  });
});
