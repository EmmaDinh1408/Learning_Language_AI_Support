import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  "synthetic-avd": { type: "boolean" }, export: { type: "boolean" }, port: { type: "string", default: "9224" },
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
      expression: `(${probe.toString()})(${Boolean(values.export)})`, awaitPromise: true, returnByValue: true, userGesture: true,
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

async function probe(exportOnly) {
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
  await click("Tiến độ");
  const report = await wait(() => [...document.querySelectorAll("a")].find((node) =>
    node.textContent.trim() === "Xuất báo cáo CSV"), "CSV export");
  const payload = report.getAttribute("href").split(/^(?:eve-report:|data:text\/csv;charset=utf-8;base64,)/)[1];
  const csv = new TextDecoder().decode(Uint8Array.from(atob(payload), (character) => character.charCodeAt(0)));
  if (!csv.includes("Hoạt động sử dụng EVE") || !csv.includes("Câu AAC") || !csv.includes("Ôn từ")) throw new Error("CSV invalid.");
  if (exportOnly) {
    report.click();
    return { csv_requested: true };
  }

  await click("Kế hoạch tuần");
  await click("Lưu bản nháp");
  await wait(() => text("Đã lưu bản nháp."), "week saved");
  await click("Duyệt cho trẻ");
  await wait(() => text("Kế hoạch đã hiện"), "week approved");

  await click("Quản lý lịch");
  const existing = await wait(() => [...document.querySelectorAll("li")].find((entry) =>
    entry.textContent.includes("Lịch QA nâng cấp")), "previous version schedule");
  await click("Sửa", existing);
  await click("Thêm bước");
  const step = await wait(() => document.querySelector('fieldset fieldset input'), "new schedule step");
  fill(step, "Chọn một thẻ AAC");
  await click("Thêm bước");
  const second = await wait(() => document.querySelectorAll('fieldset fieldset')[1]?.querySelector('input'), "second schedule step");
  fill(second, "Xem hình trên thẻ");
  await click("Đưa bước 2 lên");
  await click("Lưu hoạt động");
  await wait(() => !button("Lưu hoạt động"), "schedule saved");

  await click("Soạn tình huống");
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
  await click("Dừng xem");
  await click("Nói chuyện");
  await click("Dùng thẻ AAC");
  await wait(() => document.querySelector(".v2-card-grid"), "AAC board");
  return { csv_data: true, weekly_draft: true, parent_approval: true, schedule_steps: true, bilingual_scenario: true, voice_to_aac: true };
}
