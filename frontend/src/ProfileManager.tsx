import { type FormEvent, useEffect, useState } from "react";
import type { Language } from "./api";
import { device, post } from "./deviceApi";
import { switchProfile } from "./profileContext";

export function ProfileManager({ token, language }: { token: string; language: Language }) {
  const label = (vi: string, en: string) => language === "vi" ? vi : en;
  const [data, setData] = useState<Awaited<ReturnType<typeof device.profiles>>>();
  const [editing, setEditing] = useState<{ id: string; operation: "rename" | "delete"; name: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    void device.profiles(token).then((result) => {
      if (!active) return;
      if (!result.profiles.some(({ id }) => id === result.current)) switchProfile();
      else setData(result);
    })
      .catch(() => { if (active) setError(label("Chưa tải được danh sách hồ sơ.", "Could not load profiles.")); });
    return () => { active = false; };
  }, [token]);

  const change = async (operation: string, fields: object, okText?: string) => {
    if (busy) return false;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await post<{ id: string }>("profiles", { operation, ...fields }, { token });
      if (operation === "select") switchProfile(result.id);
      else setData(await device.profiles(token));
      setEditing(undefined);
      if (okText) setNotice(okText);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : label("Chưa đổi được hồ sơ.", "Could not update the profile."));
      return false;
    } finally { setBusy(false); }
  };

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (await change("create", { name: String(new FormData(form).get("name")).trim() }, label("Đã thêm hồ sơ trẻ mới.", "Child profile added."))) form.reset();
  };

  return <section className="eve-card-panel">
    <h2>{label("Hồ sơ của trẻ", "Child profiles")}</h2>
    <p className="v2-note">{label("Mỗi bé có bộ thẻ, chủ đề, lịch học, bài học và lộ trình cá nhân hóa hoàn toàn tách biệt.", "Each child has separate cards, topics, schedules, lessons, and a personalized learning path.")}</p>
    {error && <p className="eve-feedback is-try" role="alert">{error}</p>}
    {notice && <p className="eve-feedback is-good" role="status">{notice}</p>}
    <ul className="v2-list">{data?.profiles.map((item) => <li key={item.id}>
      <strong>{item.name}</strong>
      {item.id === data.current
        ? <span className="eve-status-done">{label("Đang sử dụng", "In use")}</span>
        : <button type="button" disabled={busy} onClick={() => void change("select", { id: item.id })}>{label("Chuyển hồ sơ", "Switch profile")}</button>}
      <button type="button" disabled={busy} onClick={() => setEditing({ ...item, operation: "rename" })}>{label("Đổi tên", "Rename")}</button>
      {item.id !== data.current && <button type="button" disabled={busy} onClick={() => setEditing({ ...item, operation: "delete" })}>{label("Xóa hồ sơ", "Delete profile")}</button>}
    </li>)}</ul>
    {editing && <form className="eve-subcard v2-form" key={editing.operation + editing.id} onSubmit={(event) => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget);
      const value = String(formData.get("value")).trim();
      const pin = editing.operation === "delete" ? String(formData.get("pin") ?? "").trim() : undefined;
      void change(
        editing.operation,
        {
          id: editing.id,
          ...(editing.operation === "rename" ? { name: value } : { confirmation: value, ...(pin ? { pin } : {}) }),
        },
        editing.operation === "rename" ? label("Đã đổi tên hồ sơ.", "Profile renamed.") : label("Đã xóa hồ sơ đã chọn.", "Selected profile deleted."),
      );
    }}>
      <label>{editing.operation === "rename" ? label("Tên hồ sơ mới", "New profile name") : label(`Nhập “${editing.name}” để xác nhận xóa`, `Enter “${editing.name}” to confirm deletion`)}
        <input name="value" required maxLength={30} defaultValue={editing.operation === "rename" ? editing.name : ""} />
      </label>
      {editing.operation === "delete" && (
        <label>{label("Xác nhận PIN phụ huynh (6 số)", "Confirm parent PIN (6 digits)")}
          <input name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
        </label>
      )}
      <div className="v2-actions">
        <button className="v2-primary" disabled={busy} type="submit">{editing.operation === "rename" ? label("Lưu tên", "Save name") : label("Xóa hồ sơ đã chọn", "Delete selected profile")}</button>
        <button type="button" onClick={() => setEditing(undefined)}>{label("Hủy", "Cancel")}</button>
      </div>
    </form>}
    {data && <form className="eve-subcard v2-form" onSubmit={(event) => void create(event)}>
      <label>{label("Tên hồ sơ mới của bé", "New child profile name")}<input name="name" required maxLength={30} placeholder={label("Ví dụ: Bé Minh, Bé An", "Example: Alex, Sam")} /></label>
      <button className="v2-primary" disabled={busy} type="submit">{label("Thêm hồ sơ mới", "Add profile")}</button>
    </form>}
  </section>;
}
