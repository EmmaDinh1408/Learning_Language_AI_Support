import { type FormEvent, useEffect, useState } from "react";

export const primaryProfile = "00000000-0000-0000-0000-000000000000";
type CloudRequest = (path: string, method: string, body?: object) => Promise<unknown>;
type Grant = { specialist_id: string };
type Proposal = { id: string; kind: "week" | "scenario"; title: string; detail: string; status: string };
const proposalStatus: Record<string, string> = { pending: "Chờ duyệt", approved: "Đã chấp thuận", declined: "Đã từ chối" };

export function SpecialistSharing({ profile, owner, request }: { profile: string; owner: string; request: CloudRequest }) {
  const [grants, setGrants] = useState<Grant[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [serial, setSerial] = useState(0);
  useEffect(() => {
    let active = true;
    const profileFilter = "profile_id=eq." + encodeURIComponent(profile) + "&owner_id=eq." + encodeURIComponent(owner);
    const load = async () => {
      const [permissions, suggestions] = await Promise.all([
        request("/rest/v1/eve_specialist_grants?select=specialist_id&" + profileFilter, "GET"),
        request("/rest/v1/eve_specialist_proposals?select=id,kind,title,detail,status&order=created_at.desc&" + profileFilter, "GET"),
      ]);
      if (active) {
        setGrants((permissions ?? []) as Grant[]);
        setProposals((suggestions ?? []) as Proposal[]);
      }
    };
    void load().catch(() => { if (active) setStatus("Chưa tải được quyền chia sẻ."); });
    return () => { active = false; };
  }, [profile, owner, request, serial]);

  const change = async (action: string, body: object) => {
    setBusy(true); setStatus("");
    try {
      await request("/rest/v1/rpc/" + action, "POST", body);
      setSerial((count) => count + 1);
      setStatus("Đã ghi nhận thay đổi.");
      return true;
    } catch {
      setStatus("Chưa lưu được. Hãy kiểm tra hồ sơ và mã tài khoản chuyên gia.");
      return false;
    } finally { setBusy(false); }
  };

  const grant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const specialist = String(new FormData(form).get("specialist")).trim().toLowerCase();
    if (await change("eve_manage_specialist", { child: profile, specialist, enabled: true })) form.reset();
  };

  return <section>
    <h2>Chia sẻ với chuyên gia</h2>
    <p>Chuyên gia được xem số lượt hoạt động theo ngày của hồ sơ đang chọn và gửi đề xuất để phụ huynh xem xét.</p>
    {status && <p role="status">{status}</p>}
    <form className="v2-form" onSubmit={(event) => void grant(event)}>
      <label>Mã tài khoản chuyên gia<input name="specialist" required maxLength={36} /></label>
      <button type="submit" className="v2-primary" disabled={busy}>Cấp quyền</button>
    </form>
    <ul className="v2-list">{grants.map(({ specialist_id }) => <li key={specialist_id}>
      <code>{specialist_id}</code>
      <button type="button" disabled={busy} onClick={() => void change("eve_manage_specialist",
        { child: profile, specialist: specialist_id, enabled: false })}>Thu hồi</button>
    </li>)}</ul>
    <h3>Đề xuất</h3>
    <button type="button" disabled={busy} onClick={() => setSerial((count) => count + 1)}>Tải lại đề xuất</button>
    <ul className="v2-list">{proposals.map((proposal) => <li key={proposal.id}>
      <strong>{proposal.title}</strong>
      <span>{proposal.kind === "week" ? "Kế hoạch học" : "Tình huống"} · {proposalStatus[proposal.status]}</span>
      <p>{proposal.detail}</p>
      {proposal.status === "pending" && <div className="v2-actions">
        <button type="button" disabled={busy} onClick={() => void change("eve_decide_proposal", { proposal: proposal.id, approve: true })}>Chấp thuận đề xuất</button>
        <button type="button" disabled={busy} onClick={() => void change("eve_decide_proposal", { proposal: proposal.id, approve: false })}>Từ chối</button>
      </div>}
      {proposal.status === "approved" && <p>Dùng nội dung này khi soạn bản nháp trong Góc phụ huynh.</p>}
    </li>)}</ul>
  </section>;
}
