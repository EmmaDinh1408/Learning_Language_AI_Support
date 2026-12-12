import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  "synthetic-avd": { type: "boolean" }, port: { type: "string", default: "9224" },
} });
if (!values["synthetic-avd"] || !/^\d{1,5}$/.test(values.port)) throw new Error("Use the dedicated synthetic AVD.");
const host = "127.0.0.1:" + values.port;
const page = (await (await fetch("http://" + host + "/json/list")).json())
  .find(({ type, url }) => type === "page" && url.startsWith("http://127.0.0.1:"));
if (!page) throw new Error("Start standalone EVE and forward its WebView debugger.");
const endpoint = new URL(page.webSocketDebuggerUrl);
if (endpoint.protocol !== "ws:" || endpoint.host !== host) throw new Error("WebView debugger must be on loopback.");
const socket = new WebSocket(endpoint);
let timer;
try {
  const result = await new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error("Parent workflow timed out.")), 120_000);
    socket.addEventListener("error", reject, { once: true });
    socket.addEventListener("open", () => socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: {
      expression: `(${probe.toString()})()`, awaitPromise: true, returnByValue: true, userGesture: true,
    } })), { once: true });
    socket.addEventListener("message", ({ data }) => {
      const reply = JSON.parse(data);
      if (reply.id !== 1) return;
      const error = reply.result?.exceptionDetails;
      if (error || reply.error) reject(new Error(error?.exception?.description ?? reply.error?.message ?? error.text));
      else resolve(reply.result.result.value);
    });
  });
  console.log(JSON.stringify(result));
} finally {
  clearTimeout(timer);
  socket.close();
}

async function probe() {
  const { user } = await (await fetch("/api/auth/session")).json();
  if (user?.email !== "eve-upgrade-37@example.test") throw new Error("Select the synthetic upgrade fixture.");
  const wait = async (query, label) => {
    for (let step = 0; step < 55; step++) {
      const result = query();
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 180));
    }
    throw new Error("Cannot find " + label + ". " + document.querySelector('[role="alert"]')?.textContent);
  };
  const button = (label, root = document) => [...root.querySelectorAll("button")].find((node) =>
    !node.disabled && (node.getAttribute("aria-label") === label || node.textContent.trim() === label));
  const click = async (label, root = document) => (await wait(() => button(label, root), label)).click();
  const text = (value) => document.body.innerText.includes(value);
  const fill = (field, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };

  if (!button("Về chế độ trẻ")) {
    await click("Góc phụ huynh");
    fill(await wait(() => document.querySelector('input[name="pin"]'), "PIN input"), "373737");
    await click("Mở khóa");
  }
  await click("Tiến độ của trẻ");
  await wait(() => document.querySelector(".eve-metric-grid"), "progress dashboard");
  if (document.querySelector('a[href^="eve-report:"], a[download$=".csv"]') || text("Xuất báo cáo CSV")) throw new Error("CSV control still visible.");

  await click("Kế hoạch học tập");
  await click("Lịch học");
  await click("Kế hoạch mục tiêu tuần & Gợi ý đồng hành nâng cao");
  await click("Lưu bản nháp");
  await wait(() => text("Đã lưu bản nháp."), "week saved");
  await click("Duyệt cho trẻ");
  await wait(() => text("Kế hoạch đã hiện"), "week approved");

  const recurring = await wait(() => [...document.querySelectorAll(".eve-accordion-trigger")].find(node => node.textContent.includes("Thói quen lặp lại")), "daily routines");
  if (recurring.getAttribute("aria-expanded") === "false") recurring.click();
  const existing = await wait(() => [...document.querySelectorAll("li")].find((entry) =>
    entry.textContent.includes("Lịch QA nâng cấp")), "previous version schedule");
  await click("Sửa", existing);
  const stepFields = () => [...document.querySelectorAll("fieldset fieldset")];
  if (stepFields().length > 2) throw new Error("Unexpected steps in synthetic schedule.");
  while (stepFields().length < 2) {
    const before = stepFields().length;
    await click("Thêm bước");
    await wait(() => stepFields().length > before, "step added");
  }
  const [firstField, secondField] = stepFields();
  fill(firstField.querySelector("input"), "Chọn một thẻ AAC");
  const second = secondField.querySelector("input");
  fill(second, "Xem hình trên thẻ");
  await click("Lên", second.closest("fieldset"));
  await click("Lưu", second.closest("form"));
  await wait(() => !second.isConnected, "schedule saved");

  await click("Tình huống");
  await click("Trình soạn tình huống 2 bước cũ (tương thích ngược)");
  (await wait(() => document.querySelector("details summary"), "scenario library")).click();
  await click("Dùng mẫu");
  await click("Lưu bản nháp");
  const draft = await wait(() => [...document.querySelectorAll("li")].find((entry) =>
    entry.textContent.includes("Nhờ người lớn giúp") && button("Mở cho trẻ", entry)), "scenario in parent drafts");
  await click("Mở cho trẻ", draft);
  await wait(() => text("(đã mở)"), "published story");

  await click("Về chế độ trẻ");
  await click("Lịch hôm nay");
  await wait(() => text("Gợi ý học hôm nay"), "approved child plan");
  await click("Xem các bước");
  await wait(() => text("Xem hình trên thẻ"), "first reordered child step");
  await click("Bước tiếp");
  await wait(() => text("Chọn một thẻ AAC"), "second reordered child step");
  await click("Đóng");
  await click("Nói chuyện");
  await click("Dùng thẻ AAC");
  await wait(() => document.querySelector(".v2-card-grid"), "AAC board");
  return { csv_control_absent: true, weekly_draft: true, parent_approval: true, schedule_steps: true, bilingual_scenario: true, voice_to_aac: true };
}
