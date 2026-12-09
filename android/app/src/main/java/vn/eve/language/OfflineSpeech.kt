package vn.eve.language

import android.content.Context
import android.util.Base64
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

class OfflineSpeech(private val context: Context, private val models: File) {
    private var recognizerModel: Pair<String, Model>? = null
    private var voiceModel: Pair<String, OfflineTts>? = null
    private var zipformer: OfflineRecognizer? = null

    private fun recognitionPath(language: String) = File(models, when (language) {
        "vi" -> "vosk-model-small-vn-0.4"
        "en" -> "vosk-model-small-en-us-0.15"
        else -> error("Unsupported speech language.")
    })

    fun canRecognize(language: String): Boolean = File(recognitionPath(language), "am/final.mdl").isFile

    @Synchronized
    fun transcribe(language: String, encodedPcm: String): String {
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

    @Synchronized
    fun transcribeZipformer(encodedPcm: String): String {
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
        val recognizer = zipformer ?: OfflineRecognizer(config = OfflineRecognizerConfig(
            modelConfig = OfflineModelConfig(
                transducer = OfflineTransducerModelConfig(encoder.path, decoder.path, joiner.path),
                tokens = tokens.path,
                numThreads = 2,
            ),
            decodingMethod = "modified_beam_search",
        )).also { zipformer = it }
        val stream = recognizer.createStream()
        try {
            stream.acceptWaveform(samples, 16000)
            recognizer.decode(stream)
            return recognizer.getResult(stream).text.trim().lowercase().take(500)
        } finally {
            stream.release()
        }
    }

    @Synchronized
    fun speak(language: String, text: String): String {
        val voice = voiceModel?.takeIf { it.first == language }?.second ?: run {
            voiceModel?.second?.release()
            voiceModel = null
            val model = when (language) {
                "vi" -> "vi_VN-vais1000-medium"
                "en" -> "en_US-ljspeech-medium"
                else -> error("Unsupported speech language.")
            }
            val directory = File(models, "vits-piper-$model")
            OfflineTts(config = OfflineTtsConfig(model = OfflineTtsModelConfig(
                vits = OfflineTtsVitsModelConfig(
                    model = File(directory, "$model.onnx").absolutePath,
                    tokens = File(directory, "tokens.txt").absolutePath,
                    dataDir = File(directory, "espeak-ng-data").absolutePath,
                ),
                numThreads = 2,
            ))).also { voiceModel = language to it }
        }
        val file = File.createTempFile("eve-tts-", ".wav", context.cacheDir)
        try {
            val audio = voice.generate(text)
            check(audio.samples.isNotEmpty() && audio.save(file.absolutePath))
            return Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
        } finally {
            file.delete()
        }
    }
}
