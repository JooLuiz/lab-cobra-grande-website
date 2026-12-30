import { useTranslation } from "react-i18next";
import { Link } from "react-router";

export default function NotFound() {
  const { t } = useTranslation();

  return (
    <section>
      <h1 className="text-2xl font-bold">{t("pages.notFound.title")}</h1>
      <p className="mt-2 text-slate-700">{t("pages.notFound.description")}</p>
      <Link
        to="/"
        className="mt-4 inline-block text-emerald-700 underline underline-offset-4"
      >
        {t("pages.notFound.backHome")}
      </Link>
    </section>
  );
}
