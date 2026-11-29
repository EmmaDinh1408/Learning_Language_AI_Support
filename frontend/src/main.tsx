import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import DeviceApp from "./DeviceApp";
import CloudParent from "./CloudParent";
import "./index.css";

const params = new URLSearchParams(window.location.search);
const legacy = params.get("version") === "1";
const parentCloud = params.get("parent") === "cloud";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {parentCloud ? <CloudParent /> : legacy ? <App /> : <DeviceApp />}
  </React.StrictMode>,
);
