package vn.eve.language

import android.content.Context
import android.os.SystemClock
import android.util.Base64
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import java.io.File
import java.text.Normalizer
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

/**
 * Local on-device speech engine (Vosk STT + Sherpa-ONNX Piper VITS TTS).
 *
 * EVE 4.2.2 reliability upgrades:
 * - Decoupled STT and TTS locks so speech recognition never blocks TTS playback.
 * - Background prewarm() launched during app startup so first-tap audio never stalls 10-15s.
 * - Bounded in-memory LRU WAV cache for short UI/learning/reply phrases (<= 140 chars).
 * - Explicit AudioEngineState telemetry (privacy-safe: never logs child text).
 */
class OfflineSpeech(private val context: Context, private val models: File) {
    private val sttLock = Any()
    private val ttsLock = Any()
    private val cacheLock = Any()

    private var recognizerModel: Pair<String, Model>? = null
    private var voiceModel: Pair<String, OfflineTts>? = null
    private var zipformer: OfflineRecognizer? = null

    @Volatile private var ttsState: String = "UNINITIALIZED"
    @Volatile private var loadedVoiceLanguage: String = ""
    @Volatile private var lastWarmupMs: Long = 0L
    @Volatile private var lastErrorCode: String = ""
    @Volatile private var prewarmStarted: Boolean = false

    private val maxCacheEntries = 120
    private val wavCache = object : LinkedHashMap<String, String>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean {
            return size > maxCacheEntries
        }
    }

    private fun recognitionPath(language: String) = File(models, when (language) {
        "vi" -> "vosk-model-small-vn-0.4"
        "en" -> "vosk-model-small-en-us-0.15"
        else -> error("Unsupported speech language.")
    })

    private fun voiceDirectory(language: String): Pair<String, File> {
        val model = when (language) {
            "vi" -> "vi_VN-vais1000-medium"
            "en" -> "en_US-ljspeech-medium"
            else -> error("Unsupported speech language.")
        }
        return model to File(models, "vits-piper-$model")
    }

    fun canRecognize(language: String): Boolean = File(recognitionPath(language), "am/final.mdl").isFile

    fun canSynthesize(language: String): Boolean {
        val (model, directory) = runCatching { voiceDirectory(language) }.getOrNull() ?: return false
        return File(directory, "$model.onnx").isFile && File(directory, "tokens.txt").isFile
    }

    fun getStatusJson(): String {
        val cacheCount = synchronized(cacheLock) { wavCache.size }
        return JSONObject().apply {
            put("state", ttsState)
            put("loadedLanguage", loadedVoiceLanguage)
            put("warmupMs", lastWarmupMs)
            put("cacheSize", cacheCount)
            put("error", lastErrorCode)
            put("viReady", canSynthesize("vi"))
            put("enReady", canSynthesize("en"))
        }.toString()
    }

    private val prewarmPhrasesVi = listOf(
        // 6 main child tabs
        "Bảng giao tiếp",
        "Bài học hôm nay",
        "Nói chuyện",
        "Luyện nói",
        "Tình huống",
        "Lịch hôm nay",
        // Practice sub-tabs
        "Từ vựng",
        "Mẫu câu",
        // Essential Communication phrases (highest priority instant playback)
        "Đau",
        "Giúp con",
        "Không",
        "Không muốn",
        "Dừng lại",
        "Con muốn nghỉ",
        "Con muốn uống nước",
        "Con muốn đi vệ sinh",
        "Con sợ",
        "Đừng chạm vào con",
        "Có người làm con đau",
    )

    private val prewarmPhrasesEn = listOf(
        "AAC Board",
        "Lessons",
        "Voice chat",
        "Practice",
        "Stories",
        "Schedule",
        "Vocabulary",
        "Sentence patterns",
        "It hurts",
        "Help me",
        "No",
        "Stop",
    )

    /**
     * Prewarms the local Piper VITS TTS engine off the UI thread at startup so the first
     * child tap does not experience a 10-15 second cold-start stall, then cooperatively
     * pre-caches high-frequency tabs & Essential phrases without blocking live speak() calls.
     */
    fun prewarm(defaultLanguage: String = "vi") {
        if (prewarmStarted) return
        prewarmStarted = true
        val lang = if (defaultLanguage == "en") "en" else "vi"
        if (!canSynthesize(lang)) {
            ttsState = "ERROR"
            lastErrorCode = "model_missing"
            return
        }
        val thread = Thread {
            val started = SystemClock.elapsedRealtime()
            try {
                // Keep voice selection and generation under the same lock because changing
                // languages releases the previous native voice.
                val probeText = if (lang == "vi") "Chào" else "Hi"
                val warmupAudio = synchronized(ttsLock) { ensureVoiceLoaded(lang).generate(probeText) }
                if (warmupAudio.samples.isNotEmpty()) {
                    lastWarmupMs = SystemClock.elapsedRealtime() - started
                    ttsState = "READY"
                    lastErrorCode = ""
                }
                // Cooperatively pre-cache tabs & Essential Communication phrases one by one.
                val targets = if (lang == "vi") prewarmPhrasesVi else prewarmPhrasesEn
                for (phrase in targets) {
                    val key = "$lang:$phrase"
                    val alreadyCached = synchronized(cacheLock) { wavCache.containsKey(key) }
                    if (alreadyCached) continue
                    // Yield briefly so any live child tap takes priority on ttsLock
                    Thread.sleep(25)
                    runCatching { speak(lang, phrase) }
                }
            } catch (err: Exception) {
                ttsState = "ERROR"
                lastErrorCode = err.javaClass.simpleName
                android.util.Log.w("EVE", "TTS prewarm failed: ${err.javaClass.simpleName}")
            }
        }
        thread.name = "eve-tts-prewarm"
        thread.isDaemon = true
        thread.priority = Thread.MIN_PRIORITY + 1
        thread.start()
    }

    private fun ensureVoiceLoaded(language: String): OfflineTts {
        synchronized(ttsLock) {
            voiceModel?.takeIf { it.first == language }?.second?.let {
                if (ttsState != "READY") ttsState = "READY"
                return it
            }
            ttsState = "INITIALIZING"
            lastErrorCode = ""
            val started = SystemClock.elapsedRealtime()
            voiceModel?.second?.release()
            voiceModel = null
            val (model, directory) = voiceDirectory(language)
            val modelFile = File(directory, "$model.onnx")
            val tokensFile = File(directory, "tokens.txt")
            val dataDir = File(directory, "espeak-ng-data")
            check(modelFile.isFile && tokensFile.isFile) { "Missing local Piper TTS files for $language." }
            val loaded = OfflineTts(
                config = OfflineTtsConfig(
                    model = OfflineTtsModelConfig(
                        vits = OfflineTtsVitsModelConfig(
                            model = modelFile.absolutePath,
                            tokens = tokensFile.absolutePath,
                            dataDir = dataDir.absolutePath,
                            // Match the Vietnamese Piper model config; keep Sherpa defaults for EN.
                            noiseScale = if (language == "vi") 0.5f else 0.667f,
                            noiseScaleW = if (language == "vi") 0.333f else 0.8f,
                            lengthScale = 1.0f,
                        ),
                        numThreads = 2,
                    ),
                ),
            )
            voiceModel = language to loaded
            loadedVoiceLanguage = language
            lastWarmupMs = SystemClock.elapsedRealtime() - started
            ttsState = "READY"
            return loaded
        }
    }

    fun transcribe(language: String, encodedPcm: String): String = synchronized(sttLock) {
        zipformer?.release()
        zipformer = null
        val model = recognizerModel?.takeIf { it.first == language }?.second ?: run {
            recognizerModel?.second?.close()
            recognizerModel = null
            Model(recognitionPath(language).absolutePath).also { recognizerModel = language to it }
        }
        val pcm = Base64.decode(encodedPcm, Base64.NO_WRAP)
        return Recognizer(model, 16000f).use { recognizer ->
            recognizer.acceptWaveForm(pcm, pcm.size)
            JSONObject(recognizer.finalResult).optString("text").take(500)
        }
    }

    fun transcribeZipformer(encodedPcm: String): String = synchronized(sttLock) {
        check(BuildConfig.ZIPFORMER_TRIAL)
        val directory = File(models, "zipformer-vi")
        val encoder = File(directory, "encoder.int8.onnx")
        val decoder = File(directory, "decoder.onnx")
        val joiner = File(directory, "joiner.int8.onnx")
        val tokens = File(directory, "tokens.txt")
        check(listOf(encoder, decoder, joiner, tokens).all { it.isFile })
        val pcm = ByteBuffer.wrap(Base64.decode(encodedPcm, Base64.NO_WRAP)).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        val samples = FloatArray(pcm.remaining()) { pcm.get() / 32768f }
        if (samples.none { abs(it) >= 32 / 32768f }) return ""
        recognizerModel?.second?.close()
        recognizerModel = null
        val recognizer = zipformer ?: OfflineRecognizer(
            config = OfflineRecognizerConfig(
                modelConfig = OfflineModelConfig(
                    transducer = OfflineTransducerModelConfig(encoder.path, decoder.path, joiner.path),
                    tokens = tokens.path,
                    numThreads = 2,
                ),
                decodingMethod = "modified_beam_search",
            ),
        ).also { zipformer = it }
        val stream = recognizer.createStream()
        try {
            stream.acceptWaveform(samples, 16000)
            recognizer.decode(stream)
            return recognizer.getResult(stream).text.trim().lowercase().take(500)
        } finally {
            stream.release()
        }
    }

    fun speak(language: String, text: String): String {
        val cleaned = Normalizer.normalize(text.trim(), Normalizer.Form.NFC)
        require(cleaned.isNotEmpty()) { "Text must not be empty." }
        val cacheKey = if (cleaned.length <= 140) "$language:$cleaned" else null
        if (cacheKey != null) {
            synchronized(cacheLock) {
                wavCache[cacheKey]?.let { return it }
            }
        }
        return synchronized(ttsLock) {
            if (cacheKey != null) {
                synchronized(cacheLock) {
                    wavCache[cacheKey]?.let { return it }
                }
            }
            val voice = ensureVoiceLoaded(language)
            val file = File.createTempFile("eve-tts-", ".wav", context.cacheDir)
            try {
                val audio = voice.generate(cleaned)
                check(audio.samples.isNotEmpty() && audio.save(file.absolutePath))
                val encoded = Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
                if (cacheKey != null) {
                    synchronized(cacheLock) {
                        wavCache[cacheKey] = encoded
                    }
                }
                encoded
            } catch (err: Exception) {
                lastErrorCode = err.javaClass.simpleName
                throw err
            } finally {
                file.delete()
            }
        }
    }
}
