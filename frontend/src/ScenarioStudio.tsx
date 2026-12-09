import { useState } from "react";
import { defaultCards } from "./ChildActivities";
import type { LocalizedText, ParentState, Scenario } from "./deviceApi";
import { scenarioLibrary } from "./scenarioLibrary";

type SaveScenario = (path: string, body: object, after?: () => void) => Promise<void>;

function TextFields({ label, name, value }: { label: string; name: string; value?: LocalizedText }) {
  return <>
    <label>{label} · Tiếng Việt<input name={`${name}Vi`} required maxLength={200} defaultValue={value?.vi} /></label>
    <label>{label} · English<input name={`${name}En`} maxLength={200} defaultValue={value?.en} /></label>
  </>;
}

export function ScenarioStudio({ state, save, busy }: { state: ParentState; save: SaveScenario; busy: boolean }) {
  const [editing, setEditing] = useState<Scenario | null>();
  const [removing, setRemoving] = useState<string>();
  const cards = [...defaultCards, ...state.cards].filter((card) => !card.hidden);
  const visibleIds = new Set(cards.map(({ id }) => id));
  const cardSelect = (label: string, name: string, cardId: string | undefined, required: boolean) => (
    <label>{label}<select name={name} required={required} defaultValue={cardId ?? ""}>
      <option value="">{required ? "Chọn thẻ" : "Không thêm thẻ"}</option>
      {cards.map((card) => <option key={card.id} value={card.id}>{card.vi}</option>)}
    </select></label>
  );
  return <section>
    <h2>Soạn tình huống</h2>
    <details>
      <summary>Thư viện tình huống Việt–Anh</summary>
      <ul className="v2-list">{scenarioLibrary.map((entry) => <li key={entry.id}>
        <strong>{entry.vi}</strong><span>{entry.en}</span>
        <button type="button" disabled={busy} onClick={() => {
          setEditing({ ...entry, id: "", published: false }); setRemoving(undefined);
        }}>Dùng mẫu</button>
      </li>)}</ul>
    </details>
    <button type="button" disabled={busy} onClick={() => { setEditing(null); setRemoving(undefined); }}>Tạo tình huống</button>
    {editing !== undefined && <form className="v2-form" key={editing?.id || editing?.vi || "new"} onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const value = (name: string) => String(fields.get(name) ?? "").trim();
      const pair = (name: string) => ({ vi: value(`${name}Vi`), en: value(`${name}En`) });
      void save("scenario", {
        operation: "save", id: editing?.id || undefined, ...pair("title"), question: pair("question"), followup: pair("followup"),
        options: [0, 1].map((index) => ({ id: value(`choice${index}`), branches: [pair(`reply${index}`)] })),
        end: [value("end0"), value("end1")].filter(Boolean),
      }, () => setEditing(undefined));
    }}>
      <p>Điền đủ các ô tiếng Anh để mở tình huống ở chế độ English.</p>
      <TextFields label="Tên tình huống" name="title" value={editing ?? undefined} />
      <TextFields label="Câu hỏi mở đầu" name="question" value={editing?.question} />
      {[0, 1].map((index) => <fieldset key={index}>
        <legend>Lựa chọn {index + 1}</legend>
        {cardSelect("Thẻ trả lời", `choice${index}`, editing?.options[index]?.id, true)}
        <TextFields label="Lời đáp của EVE" name={`reply${index}`} value={editing?.options[index]?.branches[0]} />
      </fieldset>)}
      <TextFields label="Câu hỏi tiếp theo" name="followup" value={editing?.followup} />
      {cardSelect("Thẻ kết thúc thứ nhất", "end0", editing?.end[0], true)}
      {cardSelect("Thẻ kết thúc thứ hai (tùy chọn)", "end1", editing?.end[1], false)}
      <div className="v2-actions">
        <button className="v2-primary" type="submit" disabled={busy}>Lưu bản nháp</button>
        <button type="button" disabled={busy} onClick={() => setEditing(undefined)}>Hủy</button>
      </div>
    </form>}
    {!state.scenarios.length && <p>Chưa có tình huống tự soạn.</p>}
    <ul className="v2-list">{state.scenarios.map((scenario) => {
      if (editing?.id === scenario.id) return null;
      const usable = [...scenario.end, ...scenario.options.map((option) => option.id)].every((id) => visibleIds.has(id));
      return <li key={scenario.id}>
        <strong>{scenario.vi} <small>{usable ? scenario.published ? "(đã mở)" : "(bản nháp)" : "(có thẻ không hiển thị)"}</small></strong>
        <button type="button" disabled={busy} onClick={() => { setEditing(scenario); setRemoving(undefined); }}>Sửa</button>
        <button type="button" disabled={busy || (!scenario.published && !usable)} onClick={() => void save("scenario", {
          id: scenario.id, operation: scenario.published ? "unpublish" : "publish",
        })}>{scenario.published ? "Ẩn với trẻ" : "Mở cho trẻ"}</button>
        {removing === scenario.id ? <>
          <button type="button" disabled={busy} onClick={() => void save("scenario", {
            id: scenario.id, operation: "delete",
          }, () => setRemoving(undefined))}>Xác nhận xóa</button>
          <button type="button" disabled={busy} onClick={() => setRemoving(undefined)}>Hủy</button>
        </> : <button type="button" disabled={busy} onClick={() => setRemoving(scenario.id)}>Xóa</button>}
      </li>;
    })}</ul>
  </section>;
}
