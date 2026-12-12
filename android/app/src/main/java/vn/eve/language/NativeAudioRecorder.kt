package vn.eve.language

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs

/**
 * Native Android 16 kHz mono 16-bit PCM recorder for real-device reliability.
 * Avoids WebView getUserMedia/ScriptProcessor failures on Android OEM builds.
 */
class NativeAudioRecorder(private val context: Context) {
    companion object {
        const val SAMPLE_RATE = 16_000
        const val CHANNELS = 1
        const val BITS_PER_SAMPLE = 16
        const val MAX_DURATION_MS = 8_000
        const val MIN_DURATION_MS = 300
        private const val BYTES_PER_SAMPLE = 2
        private const val MAX_PCM_BYTES = SAMPLE_RATE * BYTES_PER_SAMPLE * (MAX_DURATION_MS / 1000)
    }

    data class RecordingResult(
        val wavBase64: String? = null,
        val durationMs: Int = 0,
        val peakLevel: Int = 0,
        val autoStopped: Boolean = false,
        val errorCode: String? = null,
        val errorMessage: String? = null,
    )

    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val recording = AtomicBoolean(false)
    private val canceled = AtomicBoolean(false)
    private var worker: Thread? = null
    private var focusRequest: AudioFocusRequest? = null
    private var activeCallback: ((RecordingResult) -> Unit)? = null

    fun isRecording(): Boolean = recording.get()

    fun isMicMuted(): Boolean = try {
        audioManager.isMicrophoneMute
    } catch (_: Exception) {
        false
    }

    @Synchronized
    fun start(maxMs: Int = MAX_DURATION_MS, onFinished: (RecordingResult) -> Unit): RecordingResult? {
        if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            return RecordingResult(
                errorCode = "permission_denied",
                errorMessage = "Ứng dụng chưa có quyền micro. Hãy cấp quyền Micro trong cài đặt để thu âm.",
            )
        }
        if (isMicMuted()) {
            return RecordingResult(
                errorCode = "mic_muted",
                errorMessage = "Micro của điện thoại đang bị tắt. Hãy bật lại micro rồi thử lại.",
            )
        }
        if (recording.get()) {
            return RecordingResult(
                errorCode = "already_recording",
                errorMessage = "Micro đang thu âm.",
            )
        }

        val clampedMs = maxMs.coerceIn(1_000, MAX_DURATION_MS)
        val minBuf = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        )
        if (minBuf <= 0) {
            return RecordingResult(
                errorCode = "hardware_unavailable",
                errorMessage = "Thiết bị không hỗ trợ thu âm chuẩn 16 kHz.",
            )
        }
        val bufferSize = maxOf(minBuf * 2, 4096)
        val recorder = createRecorder(bufferSize)
            ?: return RecordingResult(
                errorCode = "audio_init_failed",
                errorMessage = "Không thể khởi tạo micro lúc này. Có thể ứng dụng khác đang dùng micro.",
            )

        if (!requestAudioFocus()) {
            try {
                recorder.release()
            } catch (_: Exception) {
            }
            return RecordingResult(
                errorCode = "audio_focus_denied",
                errorMessage = "Không thể lấy quyền âm thanh vì ứng dụng khác đang dùng micro.",
            )
        }

        canceled.set(false)
        recording.set(true)
        activeCallback = onFinished

        val maxBytes = minOf(MAX_PCM_BYTES, SAMPLE_RATE * BYTES_PER_SAMPLE * clampedMs / 1000)
        worker = Thread({
            val pcm = ByteArrayOutputStream(minOf(maxBytes, 65_536))
            val chunk = ByteArray(2048)
            var peak = 0
            var readFailure: String? = null
            var hitMaxDuration = false
            try {
                recorder.startRecording()
                if (recorder.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
                    readFailure = "Không thể bắt đầu thu âm. Kiểm tra xem micro có đang bị tắt hoặc bận không."
                } else {
                    while (recording.get() && pcm.size() < maxBytes) {
                        val read = recorder.read(chunk, 0, minOf(chunk.size, maxBytes - pcm.size()))
                        if (read > 0) {
                            pcm.write(chunk, 0, read)
                            var i = 0
                            while (i + 1 < read) {
                                val sample = ((chunk[i + 1].toInt() shl 8) or (chunk[i].toInt() and 0xFF)).toShort().toInt()
                                val magnitude = abs(sample)
                                if (magnitude > peak) peak = magnitude
                                i += 2
                            }
                        } else if (read == AudioRecord.ERROR_INVALID_OPERATION || read == AudioRecord.ERROR_BAD_VALUE || read == AudioRecord.ERROR_DEAD_OBJECT) {
                            readFailure = "Luồng micro bị gián đoạn. Hãy thử thu âm lại."
                            break
                        }
                    }
                    hitMaxDuration = recording.get() && pcm.size() >= maxBytes
                }
            } catch (_: SecurityException) {
                readFailure = "Quyền micro đã bị thu hồi."
            } catch (_: Exception) {
                readFailure = "Không thể thu âm từ micro trên thiết bị này."
            } finally {
                recording.set(false)
                try {
                    if (recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                        recorder.stop()
                    }
                } catch (_: Exception) {
                }
                try {
                    recorder.release()
                } catch (_: Exception) {
                }
                abandonAudioFocus()
            }

            val cb = synchronized(this) {
                val callback = activeCallback
                activeCallback = null
                worker = null
                callback
            } ?: return@Thread

            if (canceled.get()) {
                cb(RecordingResult(errorCode = "canceled", errorMessage = "Đã dừng thu âm."))
                return@Thread
            }
            if (readFailure != null) {
                cb(RecordingResult(errorCode = "record_failed", errorMessage = readFailure))
                return@Thread
            }
            val raw = pcm.toByteArray()
            if (raw.isEmpty()) {
                cb(RecordingResult(errorCode = "no_audio", errorMessage = "Không nhận được dữ liệu âm thanh từ micro."))
                return@Thread
            }
            val durationMs = (raw.size * 1000) / (SAMPLE_RATE * BYTES_PER_SAMPLE)
            if (durationMs < MIN_DURATION_MS) {
                cb(RecordingResult(errorCode = "too_short", errorMessage = "Bản ghi quá ngắn. Hãy giữ và nói rõ một câu ngắn."))
                return@Thread
            }
            val wav = buildWav(raw)
            cb(
                RecordingResult(
                    wavBase64 = Base64.encodeToString(wav, Base64.NO_WRAP),
                    durationMs = durationMs,
                    peakLevel = peak,
                    autoStopped = hitMaxDuration,
                )
            )
        }, "eve-native-audio")
        worker?.start()
        return null
    }

    @Synchronized
    fun stop() {
        recording.set(false)
    }

    @Synchronized
    fun cancel() {
        canceled.set(true)
        recording.set(false)
    }

    private fun createRecorder(bufferSize: Int): AudioRecord? {
        val sources = intArrayOf(MediaRecorder.AudioSource.VOICE_RECOGNITION, MediaRecorder.AudioSource.MIC)
        for (source in sources) {
            try {
                val candidate = AudioRecord(
                    source,
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    bufferSize,
                )
                if (candidate.state == AudioRecord.STATE_INITIALIZED) {
                    return candidate
                }
                candidate.release()
            } catch (_: SecurityException) {
                return null
            } catch (_: Exception) {
            }
        }
        return null
    }

    private fun requestAudioFocus(): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build()
                    )
                    .build()
                focusRequest = req
                audioManager.requestAudioFocus(req) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
            } else {
                @Suppress("DEPRECATION")
                audioManager.requestAudioFocus(
                    null,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE,
                ) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
            }
        } catch (_: Exception) {
            true
        }
    }

    private fun abandonAudioFocus() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
                focusRequest = null
            } else {
                @Suppress("DEPRECATION")
                audioManager.abandonAudioFocus(null)
            }
        } catch (_: Exception) {
        }
    }

    private fun buildWav(pcm: ByteArray): ByteArray {
        val totalDataLen = pcm.size + 36
        val byteRate = SAMPLE_RATE * CHANNELS * BYTES_PER_SAMPLE
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        header.put("RIFF".toByteArray(Charsets.US_ASCII))
        header.putInt(totalDataLen)
        header.put("WAVE".toByteArray(Charsets.US_ASCII))
        header.put("fmt ".toByteArray(Charsets.US_ASCII))
        header.putInt(16) // PCM chunk size
        header.putShort(1) // PCM format
        header.putShort(CHANNELS.toShort())
        header.putInt(SAMPLE_RATE)
        header.putInt(byteRate)
        header.putShort((CHANNELS * BYTES_PER_SAMPLE).toShort())
        header.putShort(BITS_PER_SAMPLE.toShort())
        header.put("data".toByteArray(Charsets.US_ASCII))
        header.putInt(pcm.size)
        val out = ByteArray(44 + pcm.size)
        System.arraycopy(header.array(), 0, out, 0, 44)
        System.arraycopy(pcm, 0, out, 44, pcm.size)
        return out
    }
}
