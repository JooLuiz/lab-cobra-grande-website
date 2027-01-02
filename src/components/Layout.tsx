import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet } from "react-router";

const NAV_ITEMS = [
  { to: "/", key: "home", end: true },
  { to: "/classes", key: "classes", end: false },
  { to: "/events", key: "events", end: false },
  { to: "/library", key: "library", end: false },
] as const;

const CONTAINER = "mx-auto w-full max-w-5xl px-4";

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return isActive
    ? "font-semibold text-emerald-700 underline underline-offset-4"
    : "text-slate-700 hover:text-emerald-700";
}

export default function Layout() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <header className="border-b border-slate-200">
        <div
          className={`${CONTAINER} flex flex-wrap items-center justify-between gap-4 py-4`}
        >
          <Link to="/" className="text-lg font-bold">
            {t("common.siteName")}
          </Link>
          <nav aria-label={t("common.nav.label")}>
            <ul className="flex flex-wrap gap-x-4 gap-y-2">
              {NAV_ITEMS.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} className={navLinkClass}>
                    {t(`common.nav.${item.key}`)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main className={`${CONTAINER} flex-1 py-8`}>
        <Outlet />
      </main>
      <footer className="border-t border-slate-200">
        <p className={`${CONTAINER} py-4 text-sm text-slate-600`}>
          {t("common.footer")}
        </p>
      </footer>
    </div>
  );
}
