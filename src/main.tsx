import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import ClientApp from "../app/client-app";
import "react-date-range/dist/styles.css";
import "react-date-range/dist/theme/default.css";
import "../app/globals.css";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("The application root element is missing.");

createRoot(rootElement).render(
  <StrictMode>
    <ClientApp />
  </StrictMode>,
);
