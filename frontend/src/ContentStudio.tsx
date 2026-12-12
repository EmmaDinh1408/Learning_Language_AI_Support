import type { Language } from "./api";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  type AiHealthResponse,
  type ContentStudioDraft,
  type ContentStudioJob,
  device,
  post,
} from "./deviceApi";

const JOB_TYPE_LABELS: Record<ContentStudioJob["jobType"], [string, string]> = {
  topic_pack: ["Gói chủ đề đầy đủ (Chủ đề + Thẻ + Mẫu câu + Bài học + Tình huống)", "Full topic pack (topic, cards, sentences, lesson and scenario)"],
  sentence_pattern_pack: ["Gói mẫu câu giao tiếp (Từ vựng + Mẫu câu luyện tập)", "Sentence practice pack (vocabulary and sentence patterns)"],
  scenario_pack: ["Gói tình huống giao tiếp nhiều lượt", "Multi-turn communication scenario"],
  lesson_pack: ["Gói bài học ngắn", "Short lesson"],
  weekly_pack: ["Gói gợi ý chủ đề tuần", "Weekly topic suggestions"],
};

const STATUS_LABELS: Record<ContentStudioJob["status"], [string, string]> = {
  queued: ["Đang xếp hàng", "Queued"],
  d1_outline: ["D1: Đang lập dàn ý", "Creating an outline"],
  d2_generating: ["D2: Đang tạo bản nháp", "Generating a draft"],
  d3_validated: ["D3: Đã kiểm tra", "Draft checked"],
  ready_for_review: ["Sẵn sàng phụ huynh duyệt", "Ready for parent review"],
  published: ["Đã xuất bản vào hồ sơ bé", "Published to the child’s profile"],
  failed: ["Chưa tạo được học liệu", "Could not generate materials"],
  canceled: ["Đã hủy", "Canceled"],
};

const HEALTH_BADGE: Record<AiHealthResponse["state"], { label: [string, string]; cls: string }> = {
  CLOUD_READY: { label: ["Cloud AI sẵn sàng", "Cloud AI is ready"], cls: "is-good" },
  CLOUD_NOT_CONFIGURED: { label: ["Chưa cấu hình Cloud", "Cloud is not configured"], cls: "is-try" },
  AUTH_REQUIRED: { label: ["Cần đăng nhập Cloud", "Sign in to use Cloud AI"], cls: "is-try" },
  AUTH_EXPIRED: { label: ["Phiên Cloud hết hạn", "Cloud session expired"], cls: "is-try" },
  EDGE_NOT_DEPLOYED: { label: ["Thiếu Edge Function (404)", "Edge Function unavailable (404)"], cls: "is-try" },
  PROVIDER_NOT_CONFIGURED: { label: ["Thiếu khóa AI trên máy chủ", "AI key missing on the server"], cls: "is-try" },
  PROVIDER_AUTH_ERROR: { label: ["Lỗi khóa AI Provider", "AI provider authentication failed"], cls: "is-try" },
  PROVIDER_RATE_LIMITED: { label: ["Tạm giới hạn lượt gọi (429)", "Request limit reached (429)"], cls: "is-try" },
  PROVIDER_TIMEOUT: { label: ["Cloud AI phản hồi chậm (504)", "Cloud AI timed out (504)"], cls: "is-try" },
  EDGE_UNAVAILABLE: { label: ["Không kết nối được Cloud AI", "Cloud AI is unreachable"], cls: "is-try" },
};

function providerLabel(provider: string, language: Language): string {
  if (provider === "offline_topic_catalog") return language === "vi" ? "Kho chủ đề ngoại tuyến có kiểm định (không phải Cloud AI)" : "Reviewed offline topic catalog";
  if (provider === "offline_starter_template") return language === "vi" ? "Mẫu khởi tạo ngoại tuyến (không phải Cloud AI)" : "Offline starter template";
  if (provider === "unsupported_offline") return language === "vi" ? "Ngoại tuyến — chưa có dữ liệu chủ đề này" : "Offline topic unavailable";
  return provider || "cloud";
}

export function ContentStudio({ token, language, onPublished }: {
  language: Language;
  token: string;
  onPublished: () => void;
}) {
  const label = (vi: string, en: string) => language === "vi" ? vi : en;
  const [jobs, setJobs] = useState<ContentStudioJob[]>([]);
  const [selectedJob, setSelectedJob] = useState<ContentStudioJob | null>(null);
  const [editDraft, setEditDraft] = useState<ContentStudioDraft | null>(null);
  const [topicPrompt, setTopicPrompt] = useState("");
  const [jobType, setJobType] = useState<ContentStudioJob["jobType"]>("topic_pack");
  const [ageGroup, setAgeGroup] = useState<"3-5" | "6-8" | "9-10">("3-5");
  const [cardCount, setCardCount] = useState(10);
  const [scenarioTurns, setScenarioTurns] = useState(4);
  const [bilingual, setBilingual] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");


  const [aiHealth, setAiHealth] = useState<AiHealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);


  const loadHealth = async (refresh = false, signal?: AbortSignal) => {
    setCheckingHealth(true);
    try {
      const res = await device.aiHealth(token, refresh, signal);
      if (!signal?.aborted) {
        setAiHealth(res);
      }
    } catch {
      /* ignore transient abort */
    } finally {
      if (!signal?.aborted) setCheckingHealth(false);
    }
  };

  const loadJobs = async (signal?: AbortSignal) => {
    try {
      const res = await device.contentStudioJobs(token, signal);
      if (!signal?.aborted) {
        setJobs(res.jobs);
        if (selectedJob) {
          const refreshed = res.jobs.find((j) => j.id === selectedJob.id);
          if (refreshed) {
            setSelectedJob(refreshed);
            setEditDraft(refreshed.draft);
          }
        }
      }
    } catch {
      /* keep silent on initial load */
    }
  };

  useEffect(() => {
    const ctrl = new AbortController();
    void loadJobs(ctrl.signal);
    void loadHealth(false, ctrl.signal);
    return () => ctrl.abort();
  }, [token]);



  const createJob = async () => {
    const cleaned = topicPrompt.trim();
    if (cleaned.length < 2) {
      setError(label("Hãy nhập tên chủ đề ngắn gọn (ví dụ: Động vật, Trái cây, Phương tiện, Gia đình).", "Enter a short topic, such as animals, fruit, vehicles or family."));
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await post<{ job: ContentStudioJob }>("parent/content-studio", {
        operation: "create",
        idempotencyKey: `cs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        jobType,
        topicPrompt: cleaned,
        ageGroup,
        cardCount,
        scenarioTurns,
        bilingual,

      }, { token });
      setSelectedJob(res.job);
      setEditDraft(res.job.draft);
      if (res.job.status === "ready_for_review") {
        setNotice(label(`Cloud AI (${res.job.provider}) đã tạo xong bản nháp. Hãy kiểm tra trước khi xuất bản.`, `Cloud AI (${res.job.provider}) created a draft. Review it before publishing.`));
      } else if (res.job.status === "failed") {
        setError(res.job.errorMessage || label("Chưa tạo được bản nháp học liệu.", "Could not generate a draft."));
        void loadHealth(true);
      }
      await loadJobs();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : label("Chưa tạo được bản nháp học liệu.", "Could not generate a draft."));
    } finally {
      setBusy(false);
    }
  };

  const saveDraftEdits = async () => {
    if (!selectedJob || !editDraft) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await post<{ job: ContentStudioJob }>("parent/content-studio", {
        operation: "update-draft",
        jobId: selectedJob.id,
        draft: editDraft,
      }, { token });
      setSelectedJob(res.job);
      setEditDraft(res.job.draft);
      setNotice(label("Đã lưu chỉnh sửa và kiểm tra lại bản nháp (D3).", "Changes saved and draft rechecked (D3)."));
      await loadJobs();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : label("Chưa lưu được bản nháp.", "Could not save the draft."));
    } finally {
      setBusy(false);
    }
  };

  const publishSelected = async () => {
    if (!selectedJob) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (editDraft) {
        await post("parent/content-studio", {
          operation: "update-draft",
          jobId: selectedJob.id,
          draft: editDraft,
        }, { token });
      }
      const res = await post<{ job: ContentStudioJob }>("parent/content-studio", {
        operation: "publish",
        jobId: selectedJob.id,
      }, { token });
      setSelectedJob(res.job);
      setEditDraft(res.job.draft);
      const spCount = res.job.published.sentencePatternIds?.length ?? 0;
      setNotice(
        language === "en" ? `Published to the child’s profile (${res.job.published.cardIds?.length ?? 0} new cards, ${spCount} sentence patterns).` : `Đã xuất bản thành công vào hồ sơ của bé (${res.job.published.cardIds?.length ?? 0} thẻ mới` +
        `${spCount > 0 ? `, ${spCount} mẫu câu` : ""}` +
        `${res.job.published.lessonId ? ", 1 bài học" : ""}` +
        `${res.job.published.scenarioId ? ", 1 tình huống" : ""})!`,
      );
      await loadJobs();
      onPublished();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : label("Chưa xuất bản được học liệu.", "Could not publish materials."));
    } finally {
      setBusy(false);
    }
  };


  const healthBadge = aiHealth ? HEALTH_BADGE[aiHealth.state] : null;

  return (
    <section className="eve-card-panel">
      <div className="eve-section-header">
        <div>
          <h2><Wand2 aria-hidden="true" /> {label("AI tạo học liệu (D1–D4)", "AI learning materials (D1–D4)")}</h2>
          <p className="v2-note">
            {label("Tạo nhanh bộ chủ đề, thẻ AAC, mẫu câu, bài học ngắn và tình huống giao tiếp theo quy trình 4 bước: Lập dàn ý → Tạo bản nháp → Kiểm tra ngữ nghĩa & an toàn → Phụ huynh duyệt xuất bản.", "Create topics, AAC cards, sentences, lessons and scenarios. Review the outline, generated draft and safety checks before publishing.")}
          </p>
        </div>
      </div>

      {/* EVE 4.2.2 Cloud AI Connectivity & Auth Status Panel */}
      <div className="eve-subcard" aria-live="polite">
        <div className="eve-section-header">
          <div>
            <h3><Cloud aria-hidden="true" /> {label("Trạng thái kết nối Cloud AI", "Cloud AI connection")}</h3>
            {aiHealth ? (
              <p className={`eve-feedback ${healthBadge?.cls ?? ""}`} style={{ margin: "6px 0 0" }}>
                <strong>[{healthBadge && label(...healthBadge.label)}]</strong> {label(aiHealth.messageVi, aiHealth.messageEn)}
              </p>
            ) : (
              <p className="v2-note">{label("Đang kiểm tra trạng thái kết nối Cloud AI…", "Checking the Cloud AI connection…")}</p>
            )}
          </div>
          <button
            type="button"
            disabled={checkingHealth}
            onClick={() => void loadHealth(true)}
          >
            <RefreshCw aria-hidden="true" />
            {checkingHealth ? label("Đang kiểm tra…", "Checking…") : label("Kiểm tra kết nối Cloud AI", "Check Cloud AI connection")}
          </button>
        </div>

        {aiHealth?.services?.contentStudio && (
          <p className="v2-note" style={{ marginTop: 8 }}>
            {label("Dịch vụ Content Studio:", "Content Studio service:")} <strong>{aiHealth.services.contentStudio.state}</strong>
            {aiHealth.services.contentStudio.httpStatus ? ` (HTTP ${aiHealth.services.contentStudio.httpStatus})` : ""}
            {aiHealth.services.contentStudio.primaryModel ? ` · Model: ${aiHealth.services.contentStudio.primaryModel}` : ""}
            {aiHealth.services.voiceCompanion
              ? ` · Voice Companion: ${aiHealth.services.voiceCompanion.state} (HTTP ${aiHealth.services.voiceCompanion.httpStatus || 0})`
              : ""}
          </p>
        )}



      </div>

      <div className="eve-privacy-note">
        <ShieldCheck aria-hidden="true" />
        <span>
          <strong>{label("Bảo vệ riêng tư:", "Privacy:")}</strong>{" "}
          {label("Chỉ gửi chủ đề học tập và nhóm tuổi. Bản nháp chờ phụ huynh duyệt trước khi xuất bản.", "Only the learning topic and age group are sent. A parent reviews each draft before publication.")}
        </span>
      </div>

      {/* D1-D2 Creation Form */}
      <div className="eve-subcard v2-form">
        <h3>{label("Bước 1 & 2 — Chọn chủ đề muốn tạo", "Steps 1 and 2 — Choose a topic")}</h3>
        <div className="eve-form-grid">
          <label>{label("Chủ đề học tập (2–80 ký tự)", "Learning topic (2–80 characters)")}
            <input
              value={topicPrompt}
              maxLength={80}
              placeholder={label("Ví dụ: Động vật, Trái cây, Phương tiện giao thông, Gia đình...", "For example, animals, fruit, vehicles or family...")}
              onChange={(e) => setTopicPrompt(e.target.value)}
            />
          </label>
          <label>{label("Loại bộ học liệu", "Material type")}
            <select value={jobType} onChange={(e) => setJobType(e.target.value as ContentStudioJob["jobType"])}>
              {(Object.entries(JOB_TYPE_LABELS) as [ContentStudioJob["jobType"], [string, string]][]).map(([k, v]) => (
                <option key={k} value={k}>{label(...v)}</option>
              ))}
            </select>
          </label>
          <label>{label("Nhóm tuổi của bé", "Child’s age group")}
            <select value={ageGroup} onChange={(e) => setAgeGroup(e.target.value as "3-5" | "6-8" | "9-10")}>
              <option value="3-5">{label("3–5 tuổi (rất ngắn gọn, quen thuộc)", "Ages 3–5 (short, familiar expressions)")}</option>
              <option value="6-8">{label("6–8 tuổi (câu ngắn 2–4 từ)", "Ages 6–8 (short sentences of 2–4 words)")}</option>
              <option value="9-10">{label("9–10 tuổi (tình huống mở rộng)", "Ages 9–10 (extended scenarios)")}</option>
            </select>
          </label>
          <label>{label("Số lượng thẻ gợi ý (4–20)", "Number of cards (4–20)")}
            <input type="number" min={4} max={20} value={cardCount} onChange={(e) => setCardCount(Number(e.target.value) || 8)} />
          </label>
          <label>{label("Số lượt tình huống (3–20)", "Scenario turns (3–20)")}
            <input type="number" min={3} max={20} value={scenarioTurns} onChange={(e) => setScenarioTurns(Number(e.target.value) || 4)} />
          </label>
        </div>
        <label className="v2-check">
          <input type="checkbox" checked={bilingual} onChange={(e) => setBilingual(e.target.checked)} />
          {label("Tạo song ngữ Việt – Anh", "Create in Vietnamese and English")}
        </label>
        <div className="v2-actions">
          <button type="button" className="v2-primary" disabled={busy} onClick={() => void createJob()}>
            <Cloud aria-hidden="true" />{busy ? label("Đang xử lý…", "Processing…") : label("Tạo bằng Cloud AI", "Generate with Cloud AI")}
          </button>

        </div>

      </div>

      {notice && <p className="eve-feedback is-good" role="status">{notice}</p>}
      {error && <p className="eve-feedback is-try" role="alert">{error}</p>}

      {/* D3-D4 Review & Approval Drawer */}
      {selectedJob && (
        <div className="eve-subcard">
          <div className="eve-section-header">
            <div>
              <h3>
                <Layers aria-hidden="true" /> {label("Bản nháp:", "Draft:")} {selectedJob.input.topicPrompt}
              </h3>
              <p className="v2-note">
                {label("Trạng thái:", "Status:")} <strong>{label(...STATUS_LABELS[selectedJob.status])}</strong> · {label("Nguồn:", "Source:")}{" "}
                <strong>{providerLabel(selectedJob.provider, language)}</strong>
                {selectedJob.model ? ` (${selectedJob.model})` : ""}
              </p>
            </div>
            {selectedJob.status === "ready_for_review" && (
              <div className="v2-actions">
                <button type="button" disabled={busy} onClick={() => void saveDraftEdits()}>{label("Lưu chỉnh sửa nháp", "Save draft changes")}</button>
                <button type="button" className="v2-primary" disabled={busy} onClick={() => void publishSelected()}>
                  <CheckCircle2 aria-hidden="true" />{label("Duyệt & Xuất bản cho bé", "Approve and publish")}
                </button>
              </div>
            )}
          </div>

          {selectedJob.status === "failed" && (
            <div className="eve-overlap-banner" role="alert">
              <AlertCircle aria-hidden="true" />
              <div>
                <strong>{selectedJob.errorMessage}</strong>
                <button type="button" disabled={busy} onClick={() => void createJob()}>{label("Thử lại bằng Cloud AI", "Retry with Cloud AI")}</button>
              </div>
            </div>
          )}

          {selectedJob.validation?.warnings && selectedJob.validation.warnings.length > 0 && (
            <div className="eve-inline-alert">
              <strong>{label("Lưu ý kiểm tra (D3):", "Review notes (D3):")}</strong>
              <ul>
                {selectedJob.validation.warnings.map((w, idx) => <li key={idx}>{w}</li>)}
              </ul>
            </div>
          )}

          {editDraft && selectedJob.status !== "failed" && (
            <div className="eve-draft-review">
              {editDraft.topic && (
                <div className="eve-draft-block">
                  <h4>{label("Chủ đề mới", "New topic")}</h4>
                  <div className="eve-form-grid">
                    <label>{label("Tên tiếng Việt", "Vietnamese name")}
                      <input
                        disabled={selectedJob.status === "published"}
                        value={editDraft.topic.vi}
                        onChange={(e) => setEditDraft({ ...editDraft, topic: { ...editDraft.topic!, vi: e.target.value } })}
                      />
                    </label>
                    <label>{label("Tên tiếng Anh", "English name")}
                      <input
                        disabled={selectedJob.status === "published"}
                        value={editDraft.topic.en}
                        onChange={(e) => setEditDraft({ ...editDraft, topic: { ...editDraft.topic!, en: e.target.value } })}
                      />
                    </label>
                  </div>
                </div>
              )}

              {editDraft.cards && editDraft.cards.length > 0 && (
                <div className="eve-draft-block">
                  <h4>{label("Thẻ giao tiếp (", "Communication cards (")}{editDraft.cards.filter((c) => c.selected !== false).length}/{editDraft.cards.length}{label(" được chọn)", " selected)")}</h4>
                  <ol className="v2-list">
                    {editDraft.cards.map((card, idx) => (
                      <li key={idx}>
                        <input
                          type="checkbox"
                          disabled={selectedJob.status === "published"}
                          checked={card.selected !== false}
                          onChange={(e) => {
                            const next = editDraft.cards!.map((c, i) => i === idx ? { ...c, selected: e.target.checked } : c);
                            setEditDraft({ ...editDraft, cards: next });
                          }}
                        />
                        <input
                          aria-label={`${label("Nhãn Việt thẻ", "Vietnamese card label")} ${idx + 1}`}
                          disabled={selectedJob.status === "published"}
                          value={card.vi}
                          onChange={(e) => {
                            const next = editDraft.cards!.map((c, i) => i === idx ? { ...c, vi: e.target.value } : c);
                            setEditDraft({ ...editDraft, cards: next });
                          }}
                        />
                        <input
                          aria-label={`${label("Nhãn Anh thẻ", "English card label")} ${idx + 1}`}
                          disabled={selectedJob.status === "published"}
                          value={card.en}
                          onChange={(e) => {
                            const next = editDraft.cards!.map((c, i) => i === idx ? { ...c, en: e.target.value } : c);
                            setEditDraft({ ...editDraft, cards: next });
                          }}
                        />
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {editDraft.sentencePatterns && editDraft.sentencePatterns.length > 0 && (
                <div className="eve-draft-block">
                  <h4>
                    {label("Mẫu câu luyện tập (", "Practice sentences (")}{editDraft.sentencePatterns.filter((p) => p.selected !== false).length}/{editDraft.sentencePatterns.length}{label(" được chọn)", " selected)")}
                  </h4>
                  <ol className="v2-list">
                    {editDraft.sentencePatterns.map((pattern, idx) => (
                      <li key={idx}>
                        <input
                          type="checkbox"
                          disabled={selectedJob.status === "published"}
                          checked={pattern.selected !== false}
                          onChange={(e) => {
                            const next = editDraft.sentencePatterns!.map((p, i) =>
                              i === idx ? { ...p, selected: e.target.checked } : p,
                            );
                            setEditDraft({ ...editDraft, sentencePatterns: next });
                          }}
                        />
                        <input
                          aria-label={`${label("Mẫu câu Việt", "Vietnamese sentence")} ${idx + 1}`}
                          disabled={selectedJob.status === "published"}
                          value={pattern.patternVi}
                          onChange={(e) => {
                            const next = editDraft.sentencePatterns!.map((p, i) =>
                              i === idx ? { ...p, patternVi: e.target.value } : p,
                            );
                            setEditDraft({ ...editDraft, sentencePatterns: next });
                          }}
                        />
                        <input
                          aria-label={`${label("Mẫu câu Anh", "English sentence")} ${idx + 1}`}
                          disabled={selectedJob.status === "published"}
                          value={pattern.patternEn ?? ""}
                          onChange={(e) => {
                            const next = editDraft.sentencePatterns!.map((p, i) =>
                              i === idx ? { ...p, patternEn: e.target.value } : p,
                            );
                            setEditDraft({ ...editDraft, sentencePatterns: next });
                          }}
                        />
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {selectedJob.validation?.parentSummary && selectedJob.validation.parentSummary.length > 0 && (
                <div className="eve-draft-block">
                  <h4>{label("Cách các thẻ kết hợp khi bé giao tiếp", "How the cards work together")}</h4>
                  <ul className="v2-list">
                    {selectedJob.validation.parentSummary.map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}

              {editDraft.phrases && editDraft.phrases.length > 0 && (
                <div className="eve-draft-block">
                  <h4>{label("Cụm câu giao tiếp gợi ý (", "Suggested phrases (")}{editDraft.phrases.length})</h4>
                  <ul className="v2-list">
                    {editDraft.phrases.map((p, idx) => (
                      <li key={idx}>
                        <strong>{p.vi}</strong>
                        {p.en ? <span className="v2-note"> · {p.en}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {editDraft.lesson && (
                <div className="eve-draft-block">
                  <h4>{label("Bài học ngắn đính kèm", "Included lesson")}</h4>
                  <p><strong>{editDraft.lesson.titleVi}</strong> ({editDraft.lesson.steps?.length ?? 0}{label(" bước)", " steps)")}</p>
                </div>
              )}

              {editDraft.scenario && (
                <div className="eve-draft-block">
                  <h4>{label("Tình huống giao tiếp đính kèm", "Included scenario")}</h4>
                  <p><strong>{editDraft.scenario.vi}</strong> ({editDraft.scenario.nodes?.length ?? 0}{label(" nút hội thoại)", " dialogue nodes)")}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Checkpointed Job History */}
      {jobs.length > 0 && (
        <div className="eve-subcard">
          <h3><Sparkles aria-hidden="true" /> {label("Lịch sử phiên tạo học liệu gần đây", "Recent material generation history")}</h3>
          <ol className="v2-list">
            {jobs.map((job) => (
              <li key={job.id}>
                <div className="eve-schedule-info">
                  <strong>{job.input.topicPrompt}</strong>
                  <span className="v2-note">
                    {label(...STATUS_LABELS[job.status])} · {providerLabel(job.provider, language)} · {new Date(job.createdAt).toLocaleString(label("vi-VN", "en-US"))}
                  </span>
                </div>
                <button type="button" onClick={() => { setSelectedJob(job); setEditDraft(job.draft); setError(""); setNotice(""); }}>
                  {label("Mở xem", "View")}
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
