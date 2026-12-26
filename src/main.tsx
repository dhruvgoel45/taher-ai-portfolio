import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import AdminPortal from "./AdminPortal";
import OverleafLogin from "./OverleafLogin";
import "./index.css";

const pathname = window.location.pathname.replace(/\/+$/, "") || "/";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {pathname === "/login/overleaf" ? (
      <OverleafLogin />
    ) : pathname === "/login" ? (
      <AdminPortal />
    ) : (
      <App />
    )}
  </StrictMode>,
);
