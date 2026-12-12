import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { encodeMonoWav } from "./audio";
import { post, readSystemStatus } from "./deviceApi";

const verdict: Record<string, string> = {
  ok: "Đạt", reachable: "Đã kết nối qua HTTPS", signed_in: "Phiên hợp lệ",
  configured: "Đã cấp quyền và cấu hình", not_configured: "Chưa cấu hình",
  signin: "Cần kết nối hoặc đăng nhập lại", denied: "Tài khoản chưa có quyền demo",
  limit: "Đã chạm giới hạn", not_deployed: "Gateway chưa triển khai",
  invalid_reply: "Phản hồi không hợp lệ", unavailable: "Dịch vụ chưa phản hồi",
  unknown: "Chưa xác minh", untested: "Chưa kiểm tra", no_text: "Đã chạy, chưa nhận được chữ",
  offline: "Đã chọn chế độ ngoại tuyến",
};
type Speech = { stt: string; tts: string };
type Network = { internet: string; supabase: string; cloud: string };
type Answer = { text: string; provider: string; status: string; modelLabel?: string };
type Mode = "auto" | "online" | "offline";
const providerNames = new Map([
  ["openai", "OpenAI"], ["qwen", "Qwen"], ["gemini", "Gemini"], ["deepseek", "DeepSeek"],
  ["openrouter", "OpenRouter"], ["compatible", "API tương thích"],
]);
const answerLabel = (answer: Answer) => answer.provider === "offline" ? "AI ngoại tuyến"
  : `AI trực tuyến — ${answer.modelLabel ?? providerNames.get(answer.provider) ?? answer.provider}`;
const cloudStatusText = (status?: string) =>
  status === "unavailable" ? "Cloud AI tạm thời không khả dụng" : verdict[status ?? "untested"];

export function PracticeGuide({ token, locale }: { token: string; locale: "vi" | "en" }) {
  const [mode, setMode] = useState<Mode>("auto");
  const [sample, setSample] = useState("turn");
  const [answer, setAnswer] = useState<Answer>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const run = async () => {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setPending(true); setError(""); setAnswer(undefined);
    try {
      const value = await post<Answer>("parent/ai-demo", { mode, sample, locale }, { token, signal: request.signal });
      if (!request.signal.aborted) setAnswer(value);
    } catch (reason) {
      if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : "Chưa tải được gợi ý.");
    } finally {
      active.current = null;
      if (!request.signal.aborted) setPending(false);
    }
  };
  return <section className="v2-form">
    <h2>Gợi ý tập giao tiếp</h2>
    <label>Chủ đề<select value={sample} disabled={pending} onChange={(event) => setSample(event.target.value)}>
      <option value="turn">Chờ đến lượt</option><option value="choice">Chọn giữa hai đồ vật</option>
    </select></label>
    <label>Chế độ<select value={mode} disabled={pending} onChange={(event) => setMode(event.target.value as Mode)}>
      <option value="auto">Tự động</option><option value="online">Ưu tiên trực tuyến</option>
      <option value="offline">Ngoại tuyến</option>
    </select></label>
    <button type="button" disabled={pending} onClick={() => void run()}>{pending ? "Đang lấy gợi ý…" : "Lấy gợi ý"}</button>
    {error && <p role="alert">{error}</p>}
    {answer && <div role="status">
      <strong>{answerLabel(answer)}</strong>
      {answer.status !== "ok" && answer.status !== "offline" && <p>{cloudStatusText(answer.status)}</p>}
      <p>{answer.text}</p>
    </div>}
  </section>;
}

async function checkSpeech(language: "vi" | "en", signal: AbortSignal): Promise<Speech> {
  let decoded: AudioBuffer;
  try {
    const wave = await api.synthesizeSpeech(language === "vi" ? "Xin chào." : "Hello.", true, signal, language);
    decoded = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await wave.arrayBuffer());
    if (!decoded.getChannelData(0).some((sample) => Math.abs(sample) > 0.001)) throw new Error("Silent sample");
  } catch { return { tts: "unavailable", stt: "untested" }; }
  try {
    const samples = new Float32Array(Math.max(4800, decoded.length));
    samples.set(decoded.getChannelData(0));
    const response = await api.transcribeDeviceSpeech(encodeMonoWav([samples], decoded.sampleRate), language, signal);
    return { tts: "ok", stt: response.text.trim() ? "ok" : "no_text" };
  } catch { return { tts: "ok", stt: "unavailable" }; }
}

export function SystemStatus({ token }: { token: string }) {
  const [controller] = useState(() => ({ active: null as AbortController | null }));
  const [local, setLocal] = useState<Awaited<ReturnType<typeof readSystemStatus>>>();
  const [network, setNetwork] = useState<Network>();
  const [speech, setSpeech] = useState<Partial<Record<"vi" | "en", Speech>>>({});
  const [vision, setVision] = useState("untested");
  const [mode, setMode] = useState<Mode>("auto");
  const [sample, setSample] = useState("banana");
  const [locale, setLocale] = useState("vi");
  const [answer, setAnswer] = useState<Answer>();
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const request = new AbortController();
    void readSystemStatus(token, request.signal).then((result) => {
      if (!request.signal.aborted) setLocal(result);
    }).catch((reason: unknown) => {
      if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : "Chưa kiểm tra được backend.");
    });
    return () => { request.abort(); controller.active?.abort(); };
  }, [controller, token]);

  const run = async (action: "network" | "local" | "demo") => {
    if (controller.active) return;
    const request = new AbortController();
    controller.active = request;
    const options = { token, signal: request.signal };
    setPending(action); setError("");
    try {
      if (action === "demo") {
        setAnswer(undefined);
        const result = await post<Answer>("parent/ai-demo", { mode, sample, locale }, options);
        if (!request.signal.aborted) setAnswer(result);
      } else if (action === "network") {
        const result = await post<Network>("parent/system", { action }, options);
        if (!request.signal.aborted) setNetwork(result);
      } else {
        for (const language of ["vi", "en"] as const) {
          const result = await checkSpeech(language, request.signal);
          if (request.signal.aborted) return;
          setSpeech((previous) => ({ ...previous, [language]: result }));
        }
        try {
          const { suggestCardLabel } = await import("./cardVision");
          await suggestCardLabel(`${import.meta.env.BASE_URL}cards/banana.jpg`);
          if (!request.signal.aborted) setVision("ok");
        } catch {
          if (!request.signal.aborted) setVision("unavailable");
        }
      }
    } catch (reason) {
      if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : "Chưa chạy được phép thử.");
    } finally {
      controller.active = null;
      if (!request.signal.aborted) setPending("");
    }
  };

  return <section>
    <h2>Trạng thái hệ thống</h2>
    <dl>
      <dt>Backend</dt><dd>{local?.runtime === "embedded" ? "Đang chạy trên điện thoại" : local ? "Đang chạy trên máy chủ" : "Chưa kiểm tra"}</dd>
      <dt>SQLite</dt><dd>{verdict[local?.sqlite ?? "untested"]}</dd>
      <dt>Internet</dt><dd>{verdict[network?.internet ?? "unknown"]}</dd>
      <dt>Supabase Auth</dt><dd>{verdict[network?.supabase ?? (local && !local.supabaseConfigured ? "not_configured" : "untested")]}</dd>
      <dt>Cloud AI demo</dt><dd>{cloudStatusText(network?.cloud)}</dd>
      <dt>{local?.runtime === "embedded" ? "Vosk VI / EN" : "STT VI / EN"}</dt><dd>{verdict[speech.vi?.stt ?? "untested"]} / {verdict[speech.en?.stt ?? "untested"]}</dd>
      <dt>Piper VI / EN</dt><dd>{verdict[speech.vi?.tts ?? "untested"]} / {verdict[speech.en?.tts ?? "untested"]}</dd>
      <dt>MobileNet V2</dt><dd>{verdict[vision]}</dd>
    </dl>
    <div className="v2-actions">
      <button type="button" disabled={!!pending} onClick={() => void run("local")}>Kiểm tra máy và ảnh</button>
      <button type="button" disabled={!!pending} onClick={() => void run("network")}>Kiểm tra kết nối</button>
    </div>
    <h3>Demo AI dành cho người lớn</h3>
    <p>Demo dùng câu hỏi có sẵn. Phụ huynh kết nối tài khoản Supabase đã được cấp quyền để thử Cloud AI.</p>
    <div className="v2-form">
      <label>Chế độ demo<select value={mode} disabled={!!pending} onChange={(event) => setMode(event.target.value as Mode)}>
        <option value="auto">Tự động</option><option value="online">Ưu tiên trực tuyến</option><option value="offline">Ngoại tuyến</option>
      </select></label>
      <label>Ngôn ngữ<select value={locale} disabled={!!pending} onChange={(event) => setLocale(event.target.value)}>
        <option value="vi">Tiếng Việt</option><option value="en">English</option>
      </select></label>
      <label>Câu hỏi mẫu<select value={sample} disabled={!!pending} onChange={(event) => setSample(event.target.value)}>
        <option value="banana">{locale === "vi" ? "Vỏ chuối chín màu gì?" : "What color is a ripe banana peel?"}</option>
        <option value="cat">{locale === "vi" ? "Con mèo kêu như thế nào?" : "What sound does a cat make?"}</option>
      </select></label>
      <button type="button" className="v2-primary" disabled={!!pending} onClick={() => void run("demo")}>Thử trả lời</button>
    </div>
    {pending && <p role="status">Đang kiểm tra…</p>}
    {error && <p role="alert">{error}</p>}
    {answer && <div role="status">
      <p>{answerLabel(answer)} · {cloudStatusText(answer.status)}</p>
      <p>{answer.text}</p>
    </div>}
  </section>;
}
