import { Route, Routes } from "react-router";
import Layout from "@/components/Layout";
import AdminHome from "@/pages/admin/AdminHome";
import Classes from "@/pages/Classes";
import Events from "@/pages/Events";
import Home from "@/pages/Home";
import Library from "@/pages/Library";
import NotFound from "@/pages/NotFound";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="classes" element={<Classes />} />
        <Route path="events" element={<Events />} />
        <Route path="library" element={<Library />} />
        <Route path="admin" element={<AdminHome />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
