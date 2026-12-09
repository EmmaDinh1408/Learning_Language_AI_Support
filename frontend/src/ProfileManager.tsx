import { type FormEvent, useEffect, useState } from "react";
import { device, post } from "./deviceApi";
import { switchProfile } from "./profileContext";

export function ApprovedProposals({ token, kind }: { token: string; kind: "week" | "scenario" }) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof device.approvedProposals>>["items"]>([]);
  useEffect(() => {
    const request = new AbortController();
    void device.approvedProposals(token, request.signal).then((result) => {
      if (!request.signal.aborted) setItems(result.items.filter((item) => item.kind === kind));
    }).catch(() => undefined);
    return () => request.abort();
  }, [token, kind]);
  return items.length > 0 && <details>
    <summary>Đề xuất chuyên gia đã chấp thuận</summary>
    <ul className="v2-list">{items.map((item) => <li key={item.id}><strong>{item.title}</strong><p>{item.detail}</p></li>)}</ul>
  </details>;
}

export function ProfileManager({ token }: { token: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof device.profiles>>>();
  const [editing, setEditing] = useState<{ id: string; operation: "rename" | "delete"; name: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void device.profiles(token).then((result) => {
      if (!active) return;
      if (!result.profiles.some(({ id }) => id === result.current)) switchProfile();
      else setData(result);
    })
      .catch(() => { if (active) setError("Chưa tải được danh sách hồ sơ."); });
    return () => { active = false; };
  }, [token]);

  const change = async (operation: string, fields: object) => {
    if (busy) return false;
    setBusy(true); setError("");
    try {
      const result = await post<{ id: string }>("profiles", { operation, ...fields }, { token });
      if (operation === "select") switchProfile(result.id);
      else setData(await device.profiles(token));
      setEditing(undefined);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Chưa đổi được hồ sơ.");
      return false;
    } finally { setBusy(false); }
  };

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (await change("create", { name: String(new FormData(form).get("name")).trim() })) form.reset();
  };

  return <section>
    <h2>Hồ sơ của trẻ</h2>
    {error && <p role="alert">{error}</p>}
    <ul className="v2-list">{data?.profiles.map((item) => <li key={item.id}>
      <strong>{item.name}</strong>
      {item.id === data.current
        ? <span>Đang sử dụng</span>
        : <button type="button" disabled={busy} onClick={() => void change("select", { id: item.id })}>Chuyển hồ sơ</button>}
      <button type="button" disabled={busy} onClick={() => setEditing({ ...item, operation: "rename" })}>Đổi tên</button>
      {item.id !== data.current && <button type="button" disabled={busy} onClick={() => setEditing({ ...item, operation: "delete" })}>Xóa hồ sơ</button>}
    </li>)}</ul>
    {editing && <form className="v2-form" key={editing.operation + editing.id} onSubmit={(event) => {
      event.preventDefault();
      const value = String(new FormData(event.currentTarget).get("value")).trim();
      void change(editing.operation, { id: editing.id, ...(editing.operation === "rename" ? { name: value } : { confirmation: value }) });
    }}>
      <label>{editing.operation === "rename" ? "Tên hồ sơ" : `Nhập “${editing.name}” để xác nhận xóa`}
        <input name="value" required maxLength={30} defaultValue={editing.operation === "rename" ? editing.name : ""} />
      </label>
      <div className="v2-actions">
        <button className="v2-primary" disabled={busy} type="submit">{editing.operation === "rename" ? "Lưu tên" : "Xóa hồ sơ đã chọn"}</button>
        <button type="button" onClick={() => setEditing(undefined)}>Hủy</button>
      </div>
    </form>}
    {data && <form className="v2-form" onSubmit={(event) => void create(event)}>
      <label>Tên hồ sơ mới<input name="name" required maxLength={30} /></label>
      <button className="v2-primary" disabled={busy} type="submit">Thêm hồ sơ</button>
    </form>}
  </section>;
}
