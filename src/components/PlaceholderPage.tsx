import { useTranslation } from "react-i18next";

type PlaceholderPageProps = {
  page: "home" | "classes" | "events" | "library" | "admin";
};

export default function PlaceholderPage({ page }: PlaceholderPageProps) {
  const { t } = useTranslation();

  return (
    <section>
      <h1 className="text-2xl font-bold">{t(`pages.${page}.title`)}</h1>
      <p className="mt-2 text-slate-700">{t(`pages.${page}.description`)}</p>
    </section>
  );
}
