import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import AdminPortal from "./AdminPortal";
import "./index.css";

const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
const isAdminRoute = pathname === "/login";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isAdminRoute ? <AdminPortal /> : <App />}
  </StrictMode>,
);
