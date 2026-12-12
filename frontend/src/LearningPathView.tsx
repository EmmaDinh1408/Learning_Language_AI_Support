import { useEffect, useState } from "react";
import { CheckCircle2, Compass, Play, RefreshCw, RotateCcw, Sparkles } from "lucide-react";
import type { Language } from "./api";
import {
  type LearningPathRecalculation,
  type LearningPathV41,
  type TopicMasterySummary,
  dayKey,
  device,
  post,
} from "./deviceApi";

const STATE_TONE: Record<TopicMasterySummary["state"], string> = {
  insufficient_data: "muted",
  not_started: "muted",
  introducing: "info",
  practicing: "info",
  needs_review: "warn",
  completed: "good",
  parent_confirmed: "good",
};

export function LearningPathView({ token, language, onEnableHistory }: {
  token: string;
  language: Language;
  onEnableHistory?: () => void;
}) {
  const [data, setData] = useState<LearningPathV41 | null>(null);
  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);
  const [busyNode, setBusyNode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [recalcReport, setRecalcReport] = useState<LearningPathRecalculation | null>(null);

  const load = async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const res = await device.learningPath(dayKey(), language, token, signal);
      if (!signal?.aborted) setData(res);
    } catch {
      if (!signal?.aborted) setError("Chưa tải được lộ trình cá nhân hóa.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [token, language]);

  const recalculateNow = async () => {
    if (recalculating) return;
    setRecalculating(true);
    setError("");
    try {
      const res = await post<LearningPathV41>("parent/learning-path", {
        operation: "recalculate",
        day: dayKey(),
        locale: language,
      }, { token });
      setData(res);
      if (res.recalculation) setRecalcReport(res.recalculation);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Chưa cập nhật được lộ trình. Vui lòng thử lại.");
    } finally {
      setRecalculating(false);
    }
  };

  const updateState = async (topic: TopicMasterySummary, nextState: "parent_confirmed" | "needs_review" | "practicing") => {
    setBusyNode(topic.nodeId);
    setError("");
    try {
      const note = nextState === "parent_confirmed"
        ? "Phụ huynh xác nhận bé đã dùng vững."
        : nextState === "needs_review"
          ? "Phụ huynh đánh dấu cần ôn nhẹ."
          : "Phụ huynh đặt lại trạng thái đang luyện.";
      const res = await post<{
        nodeId: string;
        state: string;
        path?: LearningPathV41;
        recalculation?: LearningPathRecalculation;
      }>("parent/learning-path", {
        operation: "update",
        nodeId: topic.nodeId,
        state: nextState,
        note,
        day: dayKey(),
        locale: language,
      }, { token });
      if (res.path) {
        setData(res.path);
        if (res.path.recalculation) setRecalcReport(res.path.recalculation);
      } else {
        await load();
      }
      if (res.recalculation) setRecalcReport(res.recalculation);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Chưa cập nhật được trạng thái.");
    } finally {
      setBusyNode(null);
    }
  };

  return (
    <section className="eve-card-panel">
      <div className="eve-section-header">
        <div>
          <h2><Compass aria-hidden="true" /> Lộ trình cá nhân hóa cho bé</h2>
          <p className="v2-note">
            EVE phân tích dữ liệu luyện tập riêng của hồ sơ này và xác nhận của phụ huynh để sắp xếp bài học hôm nay từ dễ đến khó mà không xóa tiến độ đã hoàn thành.
          </p>
        </div>
        <button
          type="button"
          className="v2-primary"
          disabled={loading || recalculating}
          onClick={() => void recalculateNow()}
        >
          <RefreshCw aria-hidden="true" />
          {recalculating ? "Đang cập nhật…" : "Cập nhật lộ trình"}
        </button>
      </div>

      {error && <p className="eve-feedback is-try" role="alert">{error}</p>}

      {recalcReport && (
        <div
          className={`eve-subcard eve-recalc-report is-${recalcReport.status}`}
          role="status"
          aria-live="polite"
        >
          <div className="eve-schedule-meta">
            <span className={`eve-pill-tone is-${recalcReport.status === "changed" ? "good" : recalcReport.status === "insufficient_data" ? "warn" : "info"}`}>
              {recalcReport.status === "changed"
                ? "Cập nhật thành công · Có thay đổi"
                : recalcReport.status === "insufficient_data"
                  ? "Chưa đủ dữ liệu mới"
                  : "Cập nhật thành công · Giữ nguyên lộ trình tối ưu"}
            </span>
          </div>
          <strong>{recalcReport.summaryVi}</strong>
          <p className="v2-note">{recalcReport.reasonVi}</p>
          {(recalcReport.added.length > 0 || recalcReport.movedToReview.length > 0 || recalcReport.deprioritized.length > 0) && (
            <ul className="eve-diff-list">
              {recalcReport.movedToReview.map((item, idx) => (
                <li key={`rev-${idx}`}><strong>Ôn nhẹ ưu tiên:</strong> {item.labelVi} — {item.reasonVi}</li>
              ))}
              {recalcReport.added.map((item, idx) => (
                <li key={`add-${idx}`}><strong>Ưu tiên mới:</strong> {item.labelVi} — {item.reasonVi}</li>
              ))}
              {recalcReport.deprioritized.map((item, idx) => (
                <li key={`dep-${idx}`}><strong>Đã vững / mở khóa bước mới:</strong> {item.labelVi} — {item.reasonVi}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {data && !data.historyEnabled && (
        <div className="eve-overlap-banner" role="status">
          <div>
            <strong>Đang tắt lưu lịch sử luyện tập</strong>
            <p className="v2-note">
              EVE vẫn áp dụng ngay các chủ đề phụ huynh xác nhận thủ công. Bật “Lưu lịch sử luyện tập trên máy” để lộ trình tự thích nghi thêm từ thẻ bé dùng hằng ngày.
            </p>
            {onEnableHistory && (
              <button type="button" className="v2-primary" onClick={onEnableHistory}>Mở Cài đặt Quyền riêng tư</button>
            )}
          </div>
        </div>
      )}

      {loading && !data && <p className="v2-note">Đang phân tích lộ trình học tập…</p>}

      {data && (
        <>
          <div className="eve-metric-grid">
            <div className="eve-metric-card">
              <span>Lượt luyện 30 ngày</span>
              <strong>{data.evidenceSummary.totalExposures}</strong>
            </div>
            <div className="eve-metric-card">
              <span>Thẻ cần ôn nhẹ</span>
              <strong>{data.evidenceSummary.reviewDueCount}</strong>
            </div>
            <div className="eve-metric-card">
              <span>Chủ đề đã vững</span>
              <strong>{data.evidenceSummary.topicsCompleted}/{data.evidenceSummary.totalTopics}</strong>
            </div>
          </div>

          <div className="eve-subcard">
            <h3><Sparkles aria-hidden="true" /> Gợi ý ưu tiên hôm nay (đồng bộ với Bài học hôm nay)</h3>
            <ol className="eve-rec-list">
              {data.recommendations.map((rec) => (
                <li key={rec.id} className="eve-rec-item">
                  <div className="eve-rec-head">
                    <span className="eve-badge">Bước {rec.priority} · ~{rec.estimatedMin} phút</span>
                    <strong>{rec.titleVi}</strong>
                  </div>
                  <p className="v2-note">{rec.reasonVi}</p>
                </li>
              ))}
            </ol>
          </div>

          <div className="eve-subcard">
            <h3>Mức độ làm quen theo từng chủ đề</h3>
            <p className="v2-note">
              Phụ huynh có thể xác nhận khi thấy bé đã dùng vững ngoài đời thực, đặt “Đang luyện”, hoặc đưa vào “Ôn nhẹ”. Trạng thái xác nhận thủ công luôn được ưu tiên lưu giữ và tính lại lộ trình ngay.
            </p>
            <ol className="v2-list">
              {data.topics.map((topic) => (
                <li key={topic.nodeId} className={`eve-topic-row eve-color-${topic.color}`}>
                  <div className="eve-schedule-info">
                    <div className="eve-schedule-meta">
                      <strong>{topic.vi}</strong>
                      <span className={`eve-pill-tone is-${STATE_TONE[topic.state]}`}>{topic.stateLabelVi}</span>
                      <span className="eve-badge">
                        {topic.overrideSource === "parent" ? "Phụ huynh xác nhận" : "Ước tính từ luyện tập"}
                      </span>
                    </div>
                    <span className="v2-note">
                      {topic.completedCards}/{topic.cardCount} thẻ vững · {topic.exposures} lượt luyện
                      {topic.dueCards > 0 ? ` · ${topic.dueCards} thẻ đến lịch ôn` : ""}
                    </span>
                  </div>
                  <div className="v2-actions">
                    {topic.state !== "parent_confirmed" && (
                      <button type="button" disabled={busyNode === topic.nodeId} onClick={() => void updateState(topic, "parent_confirmed")}>
                        <CheckCircle2 aria-hidden="true" />Đã vững
                      </button>
                    )}
                    {topic.state !== "practicing" && (
                      <button type="button" disabled={busyNode === topic.nodeId} onClick={() => void updateState(topic, "practicing")}>
                        <Play aria-hidden="true" />Đang luyện
                      </button>
                    )}
                    {topic.state !== "needs_review" && (
                      <button type="button" disabled={busyNode === topic.nodeId} onClick={() => void updateState(topic, "needs_review")}>
                        <RotateCcw aria-hidden="true" />Ôn nhẹ
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
    </section>
  );
}
