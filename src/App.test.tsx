import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "@/App";
import { ptBR } from "@/i18n/locales/pt-BR";
import { renderWithRouter } from "@/test/renderWithRouter";

function expectLayoutLandmarks() {
  expect(screen.getByRole("banner")).toBeInTheDocument();
  expect(screen.getByRole("main")).toBeInTheDocument();
  expect(screen.getByRole("contentinfo")).toBeInTheDocument();
}

describe("App routes", () => {
  it.each([
    ["/", "home"],
    ["/classes", "classes"],
    ["/events", "events"],
    ["/library", "library"],
    ["/admin", "admin"],
  ] as const)("renders %s inside the layout", (route, key) => {
    renderWithRouter(<App />, { route });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      ptBR.pages[key].title,
    );
    expect(screen.getByText(ptBR.pages[key].description)).toBeInTheDocument();
    expectLayoutLandmarks();
  });

  it("renders NotFound with a link home for an unknown path", () => {
    renderWithRouter(<App />, { route: "/rota-inexistente" });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      ptBR.pages.notFound.title,
    );
    expect(
      screen.getByText(ptBR.pages.notFound.description),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: ptBR.pages.notFound.backHome }),
    ).toHaveAttribute("href", "/");
    expectLayoutLandmarks();
  });
});
