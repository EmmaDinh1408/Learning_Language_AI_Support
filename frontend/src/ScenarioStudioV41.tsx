import { useState } from "react";
import {
  CheckCircle2, Copy, Eye, EyeOff, MessageSquarePlus, Play, Plus, RotateCcw, ShieldAlert, Trash2, Volume2,
} from "lucide-react";
import type { Language } from "./api";
import { CardImage } from "./ChildActivities";
import {
  type Card, type ScenarioNodeV41, type ScenarioOptionV41, type ScenarioV41,
  type ScenarioValidationReport, type TopicItem, post,
} from "./deviceApi";

function makeBlankScenario(topics: TopicItem[]): ScenarioV41 {
  return {
    id: "",
    version: 2,
    vi: "",
    en: "",
    topicId: topics[0]?.id || "need",
    difficulty: 1,
    entryNodeId: "n1",
    published: false,
    builtIn: false,
    nodes: [
      {
        id: "n1",
        kind: "prompt",
        vi: "Con muốn chọn gì nào?",
        en: "What would you like to choose?",
        cardId: "want",
        segment: "Bắt đầu",
        options: [
          { id: "o1", cardId: "yes", vi: "Có", en: "Yes", replyVi: "Được thôi, con giỏi lắm!", replyEn: "Sure, great job!", nextNodeId: "n_end" },
          { id: "o2", cardId: "no", vi: "Không", en: "No", replyVi: "Không sao đâu, mình chọn cách khác nhé.", replyEn: "That's okay, let's pick another way.", nextNodeId: "n_end" },
        ],
      },
      {
        id: "n_end",
        kind: "ending",
        vi: "Con đã hoàn thành tình huống thật tốt!",
        en: "You finished the situation wonderfully!",
        cardId: "happy",
        segment: "Kết thúc",
        options: [],
      },
    ],
  };
}

export function ScenarioStudioV41({ token, scenariosV41, cards, topics, language, onChanged, onSpeak }: {
  token: string;
  scenariosV41: ScenarioV41[];
  cards: Card[];
  topics: TopicItem[];
  language: Language;
  onChanged: () => void;
  onSpeak?: (text: string) => void;
}) {
  const [tab, setTab] = useState<"custom" | "builtin">("custom");
  const [draft, setDraft] = useState<ScenarioV41 | null>(null);
  const [expandedNode, setExpandedNode] = useState<string>("n1");
  const [validation, setValidation] = useState<ScenarioValidationReport | null>(null);
  const [testRun, setTestRun] = useState<{ scenario: ScenarioV41; nodeId: string; reply: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const customList = scenariosV41.filter((s) => !s.builtIn);
  const builtinList = scenariosV41.filter((s) => s.builtIn);
  const visibleCards = cards.filter((c) => !c.hidden);
  const cardById = new Map(visibleCards.map((c) => [c.id, c]));

  const updateNode = (nodeId: string, updater: (node: ScenarioNodeV41) => ScenarioNodeV41) => {
    if (!draft) return;
    setDraft({ ...draft, nodes: draft.nodes.map((n) => n.id === nodeId ? updater(n) : n) });
    setValidation(null);
  };

  const addNode = (kind: "prompt" | "ending") => {
    if (!draft) return;
    if (draft.nodes.length >= 100) {
      setError("Mỗi tình huống hỗ trợ tối đa 100 lượt/nút.");
      return;
    }
    const newId = `n${draft.nodes.length + 1}_${Math.random().toString(36).slice(2, 5)}`;
    const endingId = draft.nodes.find((n) => n.kind === "ending")?.id || newId;
    const node: ScenarioNodeV41 = kind === "ending"
      ? { id: newId, kind: "ending", vi: "Con làm tốt lắm!", en: "Great job!", segment: "Kết thúc", options: [] }
      : {
        id: newId, kind: "prompt", vi: "Bước tiếp theo, con muốn nói gì?", en: "Next, what would you like to say?", segment: `Lượt ${draft.nodes.length}`,
        options: [{ id: `o_${Date.now()}`, vi: "Tiếp tục", en: "Continue", replyVi: "Tuyệt vời!", replyEn: "Awesome!", nextNodeId: endingId }],
      };
    setDraft({ ...draft, nodes: [...draft.nodes, node] });
    setExpandedNode(newId);
    setValidation(null);
  };

  const removeNode = (nodeId: string) => {
    if (!draft || draft.nodes.length <= 2) return;
    const remaining = draft.nodes.filter((n) => n.id !== nodeId);
    const fallbackTarget = remaining.find((n) => n.kind === "ending")?.id || remaining[0].id;
    setDraft({
      ...draft,
      entryNodeId: draft.entryNodeId === nodeId ? remaining[0].id : draft.entryNodeId,
      nodes: remaining.map((n) => ({
        ...n,
        options: n.options.map((o) => o.nextNodeId === nodeId ? { ...o, nextNodeId: fallbackTarget } : o),
      })),
    });
    setValidation(null);
  };

  const validateDraft = async () => {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const res = await post<{ validation: ScenarioValidationReport }>("parent/scenario-v41", {
        operation: "validate",
        ...draft,
      }, { token });
      setValidation(res.validation);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Chưa kiểm tra được kịch bản.");
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = async () => {
    if (!draft) return;
    if (!draft.vi.trim()) {
      setError("Hãy nhập tên tình huống tiếng Việt.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await post<{ scenario: ScenarioV41; validation: ScenarioValidationReport }>("parent/scenario-v41", {
        operation: "save",
        ...draft,
        id: draft.id || undefined,
      }, { token });
      setValidation(res.validation);
      setNotice("Đã lưu tình huống nhiều lượt thành công.");
      setDraft(null);
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Tình huống chưa hợp lệ.");
    } finally {
      setBusy(false);
    }
  };

  const runSimpleOp = async (body: object, okText: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await post<{ scenario?: ScenarioV41 }>("parent/scenario-v41", body, { token });
      setNotice(okText);
      onChanged();
      return res;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Thao tác chưa thành công.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="eve-card-panel">
      <div className="eve-section-header">
        <div>
          <h2><MessageSquarePlus aria-hidden="true" /> Kho &amp; Trình soạn Tình huống giao tiếp</h2>
          <p className="v2-note">
            Có sẵn {builtinList.length} tình huống đời sống song ngữ và hỗ trợ tạo kịch bản phân nhánh nhiều lượt (lên đến 100 lượt) có chạy thử ngay.
          </p>
        </div>
        <button type="button" className="v2-primary" onClick={() => {
          const blank = makeBlankScenario(topics);
          setDraft(blank);
          setExpandedNode(blank.entryNodeId);
          setValidation(null);
          setTestRun(null);
          setError("");
        }}>
          <Plus aria-hidden="true" />Tạo tình huống mới
        </button>
      </div>

      {notice && <p className="eve-feedback is-good" role="status">{notice}</p>}
      {error && <p className="eve-feedback is-try" role="alert">{error}</p>}

      {/* Interactive Test-Run Preview */}
      {testRun && (() => {
        const node = testRun.scenario.nodes.find((n) => n.id === testRun.nodeId) || testRun.scenario.nodes[0];
        return (
          <div className="eve-subcard eve-test-run">
            <div className="eve-section-header">
              <div>
                <h3>Chạy thử: {testRun.scenario.vi}</h3>
                <span className="eve-badge">{node?.segment || node?.id}</span>
              </div>
              <div className="v2-actions">
                <button type="button" onClick={() => setTestRun({ scenario: testRun.scenario, nodeId: testRun.scenario.entryNodeId, reply: "" })}>
                  <RotateCcw aria-hidden="true" />Chạy lại
                </button>
                <button type="button" onClick={() => setTestRun(null)}>Đóng chạy thử</button>
              </div>
            </div>
            {testRun.reply && <p className="eve-story-reply">{testRun.reply}</p>}
            {node && (
              <>
                <p className="eve-story-text">{node.vi}{node.en ? ` (${node.en})` : ""}</p>
                {onSpeak && <button type="button" onClick={() => onSpeak(node.vi)}><Volume2 aria-hidden="true" />Nghe thử</button>}
                {node.kind === "ending" ? (
                  <p className="eve-feedback is-good">Kết thúc tình huống hợp lệ!</p>
                ) : (
                  <div className="v2-actions">
                    {node.options.map((opt) => (
                      <button key={opt.id} type="button" className="v2-primary" onClick={() => {
                        setTestRun({ scenario: testRun.scenario, nodeId: opt.nextNodeId, reply: opt.replyVi });
                        if (onSpeak && opt.replyVi) onSpeak(opt.replyVi);
                      }}>
                        {opt.vi} → [{opt.nextNodeId}]
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        );
      })()}

      {/* Multi-turn Scenario Editor */}
      {draft && (
        <div className="eve-subcard v2-form">
          <div className="eve-section-header">
            <h3>{draft.id ? "Chỉnh sửa tình huống nhiều lượt" : "Soạn tình huống mới"} ({draft.nodes.length}/100 nút)</h3>
            <div className="v2-actions">
              <button type="button" disabled={busy} onClick={() => void validateDraft()}>
                <CheckCircle2 aria-hidden="true" />Kiểm tra hợp lệ
              </button>
              <button type="button" onClick={() => setTestRun({ scenario: draft, nodeId: draft.entryNodeId, reply: "" })}>
                <Play aria-hidden="true" />Chạy thử
              </button>
              <button type="button" className="v2-primary" disabled={busy} onClick={() => void saveDraft()}>
                Lưu tình huống
              </button>
              <button type="button" onClick={() => { setDraft(null); setValidation(null); }}>Hủy</button>
            </div>
          </div>

          <div className="eve-form-grid">
            <label>Tên tình huống (Tiếng Việt)
              <input value={draft.vi} maxLength={120} placeholder="Ví dụ: Đi mua trái cây cùng mẹ"
                onChange={(e) => setDraft({ ...draft, vi: e.target.value })} />
            </label>
            <label>Tên tiếng Anh (tùy chọn)
              <input value={draft.en} maxLength={120} placeholder="Example: Buying fruit with Mom"
                onChange={(e) => setDraft({ ...draft, en: e.target.value })} />
            </label>
            <label>Chủ đề
              <select value={draft.topicId} onChange={(e) => setDraft({ ...draft, topicId: e.target.value })}>
                {topics.filter((t) => t.status === "active").map((t) => <option key={t.id} value={t.id}>{t.vi}</option>)}
              </select>
            </label>
            <label>Nút bắt đầu
              <select value={draft.entryNodeId} onChange={(e) => setDraft({ ...draft, entryNodeId: e.target.value })}>
                {draft.nodes.map((n) => <option key={n.id} value={n.id}>{n.id} — {n.vi.slice(0, 32)}</option>)}
              </select>
            </label>
          </div>

          {validation && (
            <div className={validation.valid ? "eve-feedback is-good" : "eve-overlap-banner"} role="status">
              {validation.valid ? (
                <><CheckCircle2 aria-hidden="true" /> Kịch bản hợp lệ ({validation.nodeCount} nút, {validation.endingCount} kết thúc).</>
              ) : (
                <div>
                  <strong><ShieldAlert aria-hidden="true" /> Cần sửa trước khi lưu:</strong>
                  <ul>{validation.errors.map((e, idx) => <li key={idx}>{e}</li>)}</ul>
                </div>
              )}
              {validation.warnings.length > 0 && (
                <ul>{validation.warnings.map((w, idx) => <li key={idx}>Gợi ý: {w}</li>)}</ul>
              )}
            </div>
          )}

          <div className="v2-actions">
            <button type="button" onClick={() => addNode("prompt")}><Plus aria-hidden="true" />Thêm lượt hỏi</button>
            <button type="button" onClick={() => addNode("ending")}><Plus aria-hidden="true" />Thêm kết thúc</button>
          </div>

          <ol className="eve-node-list">
            {draft.nodes.map((node, idx) => {
              const isOpen = expandedNode === node.id;
              return (
                <li key={node.id} className={`eve-node-item ${node.kind === "ending" ? "is-ending" : ""}`}>
                  <button type="button" className="eve-node-header" onClick={() => setExpandedNode(isOpen ? "" : node.id)}>
                    <span>
                      <strong>#{idx + 1} [{node.id}]</strong> {node.kind === "ending" ? "(Kết thúc)" : `(${node.options.length} lựa chọn)`} — {node.vi.slice(0, 50) || "Chưa nhập câu"}
                    </span>
                    <span>{isOpen ? "Thu gọn" : "Mở sửa"}</span>
                  </button>
                  {isOpen && (
                    <div className="eve-node-body">
                      <div className="eve-form-grid">
                        <label>Câu của EVE / Người đồng hành (Việt)
                          <input value={node.vi} maxLength={240} onChange={(e) => updateNode(node.id, (n) => ({ ...n, vi: e.target.value }))} />
                        </label>
                        <label>Câu tiếng Anh (tùy chọn)
                          <input value={node.en} maxLength={240} onChange={(e) => updateNode(node.id, (n) => ({ ...n, en: e.target.value }))} />
                        </label>
                        <label>Nhãn đoạn (ví dụ: Bắt đầu / Trao đổi)
                          <input value={node.segment || ""} maxLength={40} onChange={(e) => updateNode(node.id, (n) => ({ ...n, segment: e.target.value }))} />
                        </label>
                        <label>Thẻ hình minh họa
                          <select value={node.cardId || ""} onChange={(e) => updateNode(node.id, (n) => ({ ...n, cardId: e.target.value || null }))}>
                            <option value="">Không gắn thẻ</option>
                            {visibleCards.map((c) => <option key={c.id} value={c.id}>{c[language] || c.vi}</option>)}
                          </select>
                        </label>
                      </div>

                      {node.kind !== "ending" && (
                        <div className="eve-options-box">
                          <h4>Các lựa chọn trả lời của bé</h4>
                          {node.options.map((opt, oIdx) => (
                            <div key={opt.id} className="eve-option-row">
                              <input placeholder="Nhãn bé chọn (Việt)" value={opt.vi} onChange={(e) =>
                                updateNode(node.id, (n) => ({ ...n, options: n.options.map((o, i) => i === oIdx ? { ...o, vi: e.target.value } : o) }))
                              } />
                              <input placeholder="Phản hồi của EVE" value={opt.replyVi} onChange={(e) =>
                                updateNode(node.id, (n) => ({ ...n, options: n.options.map((o, i) => i === oIdx ? { ...o, replyVi: e.target.value } : o) }))
                              } />
                              <select value={opt.cardId || ""} onChange={(e) =>
                                updateNode(node.id, (n) => ({ ...n, options: n.options.map((o, i) => i === oIdx ? { ...o, cardId: e.target.value || null } : o) }))
                              }>
                                <option value="">Thẻ ảnh…</option>
                                {visibleCards.map((c) => <option key={c.id} value={c.id}>{c.vi}</option>)}
                              </select>
                              <select value={opt.nextNodeId} onChange={(e) =>
                                updateNode(node.id, (n) => ({ ...n, options: n.options.map((o, i) => i === oIdx ? { ...o, nextNodeId: e.target.value } : o) }))
                              }>
                                {draft.nodes.map((target) => (
                                  <option key={target.id} value={target.id}>→ {target.id} ({target.vi.slice(0, 20)})</option>
                                ))}
                              </select>
                              {node.options.length > 1 && (
                                <button type="button" aria-label="Xóa lựa chọn" onClick={() =>
                                  updateNode(node.id, (n) => ({ ...n, options: n.options.filter((_, i) => i !== oIdx) }))
                                }><Trash2 aria-hidden="true" /></button>
                              )}
                            </div>
                          ))}
                          {node.options.length < 6 && (
                            <button type="button" onClick={() => {
                              const endId = draft.nodes.find((n) => n.kind === "ending")?.id || draft.nodes[0].id;
                              const nextOpt: ScenarioOptionV41 = {
                                id: `o_${Date.now()}`, vi: "Lựa chọn mới", en: "New option",
                                replyVi: "Tốt lắm!", replyEn: "Nice!", nextNodeId: endId,
                              };
                              updateNode(node.id, (n) => ({ ...n, options: [...n.options, nextOpt] }));
                            }}>+ Thêm lựa chọn</button>
                          )}
                        </div>
                      )}

                      {draft.nodes.length > 2 && (
                        <button type="button" onClick={() => removeNode(node.id)}>
                          <Trash2 aria-hidden="true" />Xóa nút này
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* Switch between Custom & Built-in library */}
      <div className="eve-chip-row">
        <button type="button" className={tab === "custom" ? "eve-chip is-active" : "eve-chip"} onClick={() => setTab("custom")}>
          Tình huống của gia đình ({customList.length})
        </button>
        <button type="button" className={tab === "builtin" ? "eve-chip is-active" : "eve-chip"} onClick={() => setTab("builtin")}>
          Kho tình huống mẫu có sẵn ({builtinList.length})
        </button>
      </div>

      {tab === "custom" ? (
        customList.length === 0 ? (
          <div className="eve-empty-state">
            <p>Chưa có tình huống tự tạo nào.</p>
            <p className="v2-note">Bạn có thể bấm “Tạo tình huống mới” hoặc nhân bản từ {builtinList.length} tình huống mẫu có sẵn để tùy chỉnh lời thoại theo gia đình.</p>
          </div>
        ) : (
          <ol className="v2-list">
            {customList.map((sc) => (
              <li key={sc.id}>
                <CardImage card={sc.nodes[0]?.cardId ? cardById.get(sc.nodes[0].cardId) : undefined} />
                <div className="eve-schedule-info">
                  <strong>{sc.vi}</strong>
                  <span className="v2-note">{sc.nodes.length} nút · {sc.published ? "Đang hiện cho bé" : "Bản nháp"}</span>
                </div>
                <div className="v2-actions">
                  <button type="button" onClick={() => setTestRun({ scenario: sc, nodeId: sc.entryNodeId, reply: "" })}>
                    <Play aria-hidden="true" />Chạy thử
                  </button>
                  <button type="button" onClick={() => { setDraft(sc); setExpandedNode(sc.entryNodeId); setValidation(null); }}>Sửa</button>
                  <button type="button" disabled={busy} onClick={() => void runSimpleOp(
                    { operation: sc.published ? "unpublish" : "publish", id: sc.id },
                    sc.published ? "Đã chuyển về bản nháp." : "Đã xuất bản cho bé sử dụng.",
                  )}>
                    {sc.published ? <><EyeOff aria-hidden="true" />Ẩn</> : <><Eye aria-hidden="true" />Xuất bản</>}
                  </button>
                  <button type="button" disabled={busy} onClick={() => void runSimpleOp(
                    { operation: "delete", id: sc.id },
                    "Đã xóa tình huống.",
                  )}><Trash2 aria-hidden="true" />Xóa</button>
                </div>
              </li>
            ))}
          </ol>
        )
      ) : (
        <ol className="v2-list">
          {builtinList.map((sc) => (
            <li key={sc.id}>
              <CardImage card={sc.nodes[0]?.cardId ? cardById.get(sc.nodes[0].cardId) : undefined} />
              <div className="eve-schedule-info">
                <strong>{sc.vi}</strong>
                <span className="v2-note">{sc.en} · {sc.nodes.length - 1} lượt trao đổi</span>
              </div>
              <div className="v2-actions">
                <button type="button" onClick={() => setTestRun({ scenario: sc, nodeId: sc.entryNodeId, reply: "" })}>
                  <Play aria-hidden="true" />Chạy thử
                </button>
                <button type="button" disabled={busy} onClick={async () => {
                  const res = await runSimpleOp(
                    { operation: "duplicate-builtin", id: sc.id },
                    `Đã nhân bản “${sc.vi}” sang mục Tình huống của gia đình.`,
                  );
                  if (res?.scenario) {
                    setTab("custom");
                    setDraft(res.scenario);
                    setExpandedNode(res.scenario.entryNodeId);
                  }
                }}>
                  <Copy aria-hidden="true" />Nhân bản để sửa
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
