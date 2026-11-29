package vn.eve.language

import android.content.Context
import android.util.Base64
import com.google.ai.edge.litertlm.*
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import org.json.JSONArray
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import java.io.File

class NativeRuntime(private val context: Context, private val root: File) {
    private val recognitionModels = mutableMapOf<String, Model>()
    private val voices = mutableMapOf<String, OfflineTts>()
    private var engine: Engine? = null

    @Synchronized
    fun transcribe(language: String, input: String): String {
        val model = recognitionModels.getOrPut(language) {
            val name = if (language == "vi") "vosk-model-small-vn-0.4" else "vosk-model-small-en-us-0.15"
            Model(File(root, "models/$name").absolutePath)
        }
        val pcm = Base64.decode(input, Base64.NO_WRAP)
        return Recognizer(model, 16000f).use { recognizer ->
            recognizer.acceptWaveForm(pcm, pcm.size)
            JSONObject(recognizer.finalResult).optString("text").take(500)
        }
    }

    @Synchronized
    fun speak(language: String, text: String): String {
        val voice = voices.getOrPut(language) {
            val model = if (language == "vi") "vi_VN-vais1000-medium" else "en_US-ljspeech-medium"
            val dir = File(root, "models/vits-piper-$model")
            OfflineTts(config = OfflineTtsConfig(model = OfflineTtsModelConfig(
                vits = OfflineTtsVitsModelConfig(
                    model = File(dir, "$model.onnx").absolutePath,
                    tokens = File(dir, "tokens.txt").absolutePath,
                    dataDir = File(dir, "espeak-ng-data").absolutePath,
                ),
                numThreads = 2,
            )))
        }
        val file = File.createTempFile("eve-tts-", ".wav", context.cacheDir)
        try {
            val speech = voice.generate(text)
            check(speech.samples.isNotEmpty() && speech.save(file.absolutePath))
            return Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
        } finally {
            file.delete()
        }
    }

    @Synchronized
    fun complete(input: String): String {
        val model = File(root, "models/companion.litertlm")
        check(model.isFile) { "APK contains no companion model" }
        val active = engine ?: Engine(EngineConfig(modelPath = model.absolutePath, backend = Backend.CPU())).also {
            it.initialize()
            engine = it
        }
        val messages = JSONArray(input)
        val history = (1 until messages.length() - 1).map { index ->
            val turn = messages.getJSONObject(index)
            if (turn.getString("role") == "user") Message.user(turn.getString("content"))
            else Message.model(turn.getString("content"))
        }
        val config = ConversationConfig(
            systemInstruction = Contents.of(messages.getJSONObject(0).getString("content")),
            initialMessages = history,
            samplerConfig = SamplerConfig(topK = 10, topP = 0.9, temperature = 0.3),
        )
        return active.createConversation(config).use { conversation ->
            conversation.sendMessage(messages.getJSONObject(messages.length() - 1).getString("content")).toString()
        }
    }
}
