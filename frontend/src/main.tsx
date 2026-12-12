import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import DeviceApp from "./DeviceApp";
import "./index.css";

const CloudParent = React.lazy(() => import("./CloudParent"));
const params = new URLSearchParams(window.location.search);
const legacy = params.get("version") === "1";
const parentCloud = params.get("parent") === "cloud";
const deprecatedSpecialistRoute = params.get("specialist") === "1";
const pwa = params.get("mode") === "pwa";
if (pwa && import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("./eve-worker.js").catch(() => undefined);
}

function RemovedRoleNotice() {
  return (
    <main className="v2-main" style={{ maxWidth: 560, margin: "48px auto", padding: 24 }}>
      <h1>EVE 4.2.2</h1>
      <p>
        Chế độ Chuyên gia đã được gỡ bỏ từ EVE 4.2.2. Hệ thống EVE tập trung vào 2 vai trò chính:
        <strong> Trẻ em</strong> và <strong>Phụ huynh</strong>.
      </p>
      <p>
        <a className="v2-primary" href="./">Quay về ứng dụng EVE</a>
      </p>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {deprecatedSpecialistRoute ? (
      <RemovedRoleNotice />
    ) : parentCloud ? (
      <React.Suspense fallback={<p role="status">Đang mở cổng EVE…</p>}>
        <CloudParent />
      </React.Suspense>
    ) : legacy ? (
      <App />
    ) : (
      <DeviceApp guestOnly={pwa} />
    )}
  </React.StrictMode>,
);
