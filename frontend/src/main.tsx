import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import DeviceApp from "./DeviceApp";
import "./index.css";

const CloudParent = React.lazy(() => import("./CloudParent"));
const SpecialistPortal = React.lazy(() => import("./SpecialistPortal"));
const params = new URLSearchParams(window.location.search);
const legacy = params.get("version") === "1";
const parentCloud = params.get("parent") === "cloud";
const specialist = params.get("specialist") === "1";
const pwa = params.get("mode") === "pwa";
if (pwa && import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("./eve-worker.js").catch(() => undefined);
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {parentCloud || specialist ? <React.Suspense fallback={<p role="status">Đang mở cổng EVE…</p>}>
      {specialist ? <SpecialistPortal /> : <CloudParent />}
    </React.Suspense> : legacy ? <App /> : <DeviceApp guestOnly={pwa} />}
  </React.StrictMode>,
);
