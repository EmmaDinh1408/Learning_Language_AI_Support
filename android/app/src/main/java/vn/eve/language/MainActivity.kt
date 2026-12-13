package vn.eve.language

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.app.KeyguardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.Settings
import android.text.InputType
import android.util.Base64
import android.view.Gravity
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import org.json.JSONObject
import java.io.File
import java.security.SecureRandom
import kotlin.math.roundToInt

class MainActivity : Activity() {
    companion object {
        private const val REQ_WEBVIEW_AUDIO = 10
        private const val REQ_FILE_CHOOSER = 11

        private const val REQ_NATIVE_AUDIO = 13
        private const val PREF_MIC_ASKED = "eve_mic_asked"
    }

    private var pendingPermission: PermissionRequest? = null
    private var pendingFile: ValueCallback<Array<Uri>>? = null
    private var pendingCaptureFile: File? = null
    private var pendingCaptureUri: Uri? = null

    private var pendingNativeMicCallback: Boolean = false

    private lateinit var view: WebView
    @Volatile private var pendingAuthCallback: String? = null
    private var origin: String? = null
    @Volatile private var verifiedOriginLoaded: Boolean = false

    private lateinit var nativeRecorder: NativeAudioRecorder
    @Volatile private var bridgeToken: String = ""
    @Volatile private var bridgeTokenExpiresAtMs: Long = 0L
    @Volatile private var trustedMainFrameOrigin: Boolean = false
    private val bridgeTokenTtlMs: Long = 6L * 60L * 60L * 1000L

    // Lifecycle & Picker state (fixes BUG-001, BUG-002, BUG-004, EVE 4.2.1 mic resume)
    private var externalPickerActive: Boolean = false
    private var openedSettingsForMic: Boolean = false
    private var backgroundedAtMs: Long = 0L
    private var wasLockedInBackground: Boolean = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        nativeRecorder = NativeAudioRecorder(applicationContext)
        rotateBridgeToken()

        savedInstanceState?.getString("eveCapturePath")?.let { path ->
            pendingCaptureFile = File(path)
        }
        savedInstanceState?.getString("eveCaptureUri")?.let { uri ->
            pendingCaptureUri = Uri.parse(uri)
        }
        pendingAuthCallback = authCallbackUrl(intent)
        if (pendingAuthCallback != null) setIntent(Intent(this, MainActivity::class.java))
        if (BuildConfig.DEBUG && intent.getBooleanExtra("eve_lan_tools", false)) {
            promptApiAddress()
        } else {
            startEve("")
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val callback = authCallbackUrl(intent) ?: return
        setIntent(Intent(this, MainActivity::class.java))
        pendingAuthCallback = callback
        dispatchPendingAuthCallback()
    }

    private fun authCallbackUrl(intent: Intent?): String? {
        if (intent?.action != Intent.ACTION_VIEW) return null
        val address = intent.data ?: return null
        if (address.scheme != "vn.eve.language" || address.host != "auth" || address.path != "/callback"
            || address.userInfo != null) return null
        return address.toString().takeIf { it.length <= 8192 }
    }

    private fun rotateBridgeToken(): String {
        val bytes = ByteArray(24)
        SecureRandom().nextBytes(bytes)
        val fresh = Base64.encodeToString(bytes, Base64.NO_WRAP or Base64.URL_SAFE)
        bridgeToken = fresh
        bridgeTokenExpiresAtMs = SystemClock.elapsedRealtime() + bridgeTokenTtlMs
        return fresh
    }

    private val renewBridge = Runnable { maintainBridgeToken() }

    private fun maintainBridgeToken() {
        view.removeCallbacks(renewBridge)
        if (!verifiedOriginLoaded || !trustedMainFrameOrigin || !isTrustedOrigin(view.url)) return
        val remaining = bridgeTokenExpiresAtMs - SystemClock.elapsedRealtime()
        val renewEarlyMs = 60_000L
        if (remaining > renewEarlyMs) {
            view.postDelayed(renewBridge, remaining - renewEarlyMs)
            return
        }
        if (nativeRecorder.isRecording()) {
            view.postDelayed(renewBridge, 1_000L)
            return
        }
        val fresh = rotateBridgeToken()
        view.evaluateJavascript(
            "if (location.origin === ${JSONObject.quote(origin)}) {" +
                "window.__EVE_ANDROID_TOKEN__=${JSONObject.quote(fresh)};" +
                "window.__EVE_ANDROID_NATIVE_AUDIO__=true;" +
                "document.dispatchEvent(new CustomEvent('eve-android-ready')); }",
            null,
        )
        view.postDelayed(renewBridge, bridgeTokenTtlMs - renewEarlyMs)
    }

    private fun revokeBridgeToken() {
        if (::view.isInitialized) view.removeCallbacks(renewBridge)
        bridgeToken = ""
        bridgeTokenExpiresAtMs = 0L
        verifiedOriginLoaded = false
        trustedMainFrameOrigin = false
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)

        pendingCaptureFile?.let { outState.putString("eveCapturePath", it.absolutePath) }
        pendingCaptureUri?.let { outState.putString("eveCaptureUri", it.toString()) }
    }

    private fun promptApiAddress() {
        val preferences = getSharedPreferences("eve_demo", MODE_PRIVATE)
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            setSingleLine(true)
            hint = "http://192.168.1.10:8787"
            setText(preferences.getString("api_url", ""))
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle("Khởi động EVE")
            .setMessage("Chọn 'Chạy độc lập' để dùng ngay trên điện thoại (hoạt động cả khi mất mạng), hoặc nhập địa chỉ máy chủ laptop nếu muốn dùng chung dữ liệu LAN.")
            .setView(input)
            .setPositiveButton("Chạy độc lập (Offline)") { _, _ ->
                val previous = preferences.getString("api_url", "")
                preferences.edit().putString("api_url", "").apply()
                if (!previous.isNullOrBlank()) {
                    CookieManager.getInstance().removeAllCookies { runOnUiThread { startEve("") } }
                } else {
                    startEve("")
                }
            }
            .setNeutralButton("Kết nối máy chủ", null)
            .setNegativeButton("Thoát") { _, _ -> finish() }
            .setCancelable(false)
            .create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
                val apiUrl = normalizeApiUrl(input.text.toString())
                if (apiUrl == null) {
                    input.error = "Nhập địa chỉ http://IP-LAPTOP:8787 hoặc https://..."
                    return@setOnClickListener
                }
                val previous = preferences.getString("api_url", null)
                preferences.edit().putString("api_url", apiUrl).apply()
                dialog.dismiss()
                if (previous != null && previous != apiUrl) {
                    CookieManager.getInstance().removeAllCookies {
                        runOnUiThread { startEve(apiUrl) }
                    }
                } else {
                    startEve(apiUrl)
                }
            }
        }
        dialog.show()
    }

    private fun normalizeApiUrl(value: String): String? {
        val normalized = value.trim().trimEnd('/')
        val address = Uri.parse(normalized)
        if (address.scheme !in setOf("http", "https") ||
            address.host.isNullOrBlank() ||
            address.userInfo != null ||
            !address.path.isNullOrEmpty() ||
            address.query != null ||
            address.fragment != null ||
            address.port == 0 ||
            address.port > 65535
        ) {
            return null
        }
        return normalized
    }

    private fun startEve(apiUrl: String) {
        val status = TextView(this).apply {
            gravity = Gravity.CENTER
            setPadding(48, 48, 48, 48)
            textSize = 16f
            text = "Đang chuẩn bị EVE trên điện thoại của bạn…"
        }
        setContentView(status)
        Thread {
            try {
                val root = File(noBackupFilesDir, "runtime-${BuildConfig.VERSION_CODE}")
                val marker = File(root, ".complete")
                val installed = packageManager.getPackageInfo(packageName, 0).lastUpdateTime.toString()
                if (!marker.isFile || marker.readText() != installed) {
                    copyAsset("web", root)
                    copyAsset("content.json", root)
                    marker.writeText(installed)
                }
                val modelDirectory = if (apiUrl.isEmpty()) prepareSpeechPack(root, installed) else null
                if (!Python.isStarted()) Python.start(AndroidPlatform(applicationContext))
                val speech = modelDirectory?.let { OfflineSpeech(applicationContext, it) }
                // EVE 4.2.2: Prewarm local Piper TTS in background immediately so first tap never stalls
                speech?.prewarm("vi")
                val connection = Python.getInstance().getModule("mobile_entry").callAttr(
                    "start", root.absolutePath,
                    BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_KEY, apiUrl, speech, noBackupFilesDir.absolutePath,
                    BuildConfig.ZIPFORMER_TRIAL, if (apiUrl.isEmpty()) OfflineAccountStore(applicationContext) else null,
                ).toString().split("|", limit = 2)
                runOnUiThread { if (!isDestroyed) showWeb(connection[0], connection[1]) }
            } catch (error: Exception) {
                android.util.Log.w("EVE", "Startup failed: ${error.javaClass.simpleName}")
                runOnUiThread {
                    if (!isDestroyed) {
                        status.text = "EVE chưa mở được dữ liệu trên máy. Chạm để thử lại."
                        status.setOnClickListener { startEve("") }
                    }
                }
            }
        }.start()
    }

    private fun prepareSpeechPack(root: File, installed: String): File {
        if (BuildConfig.ZIPFORMER_TRIAL) {
            val marker = File(root, "models/.complete")
            if (!marker.isFile || marker.readText() != installed) {
                copyAsset("models", root)
                marker.writeText(installed)
            }
            return marker.parentFile!!
        }
        val pack = File(noBackupFilesDir, "speech-v1").apply { mkdirs() }
        val models = File(pack, "models")
        val marker = File(models, ".complete")
        if (!marker.isFile) {
            val previous = File(noBackupFilesDir, "runtime-9/models")
            if (!File(previous, ".complete").isFile || !previous.renameTo(models)) {
                copyAsset("models", pack)
                marker.writeText("v1")
            }
        }
        return models
    }

    private fun copyAsset(path: String, root: File) {
        val output = File(root, path)
        val children = assets.list(path) ?: error("Missing bundled asset")
        if (children.isEmpty()) {
            output.parentFile?.mkdirs()
            assets.open(path).use { input -> output.outputStream().use { input.copyTo(it, 1024 * 1024) } }
        } else {
            output.mkdirs()
            for (child in children) copyAsset("$path/$child", root)
        }
    }

    private fun isTrustedOrigin(url: String?): Boolean {
        val expected = origin ?: return false
        val parsed = url?.let(Uri::parse) ?: return false
        return "${parsed.scheme}://${parsed.authority}" == expected
    }

    private fun dispatchJsEvent(name: String, detail: JSONObject? = null) {
        runOnUiThread {
            if (!::view.isInitialized || isDestroyed || !verifiedOriginLoaded) return@runOnUiThread
            if (!isTrustedOrigin(view.url)) return@runOnUiThread
            val payload = detail?.toString() ?: "{}"
            val script = "document.dispatchEvent(new CustomEvent(${JSONObject.quote(name)},{detail:$payload}));"
            view.evaluateJavascript(script, null)
        }
    }

    private fun dispatchPendingAuthCallback() {
        runOnUiThread {
            val callback = pendingAuthCallback ?: return@runOnUiThread
            if (!::view.isInitialized || isDestroyed || !verifiedOriginLoaded || !isTrustedOrigin(view.url)) {
                return@runOnUiThread
            }
            pendingAuthCallback = null
            val safeUrl = JSONObject.quote(callback)
            val script = "window.__EVE_PENDING_AUTH_CALLBACK__=$safeUrl;" +
                "document.dispatchEvent(new CustomEvent('eve-auth-callback',{detail:{url:$safeUrl}}));"
            view.evaluateJavascript(script, null)
        }
    }

    private fun micPermissionStatus(): String {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            return "granted"
        }
        val asked = getSharedPreferences("eve_demo", MODE_PRIVATE).getBoolean(PREF_MIC_ASKED, false)
        return if (asked && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) {
            "permanently_denied"
        } else {
            "prompt"
        }
    }

    private fun showWeb(url: String, token: String) {
        origin = url.trimEnd('/')
        verifiedOriginLoaded = false
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        view = WebView(this)
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            textZoom = (resources.configuration.fontScale * 100).roundToInt()
            userAgentString += " EVEAndroid/${BuildConfig.VERSION_NAME}"
        }
        view.addJavascriptInterface(EveAndroidBridge(), "EveAndroidBridge")
        view.webViewClient = object : WebViewClient() {
            override fun onPageStarted(web: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(web, url, favicon)
                // Cancel any active native capture whenever main-frame navigation begins
                if (::nativeRecorder.isInitialized && nativeRecorder.isRecording()) {
                    nativeRecorder.cancel()
                }
                revokeBridgeToken()
            }

            override fun shouldOverrideUrlLoading(web: WebView, request: WebResourceRequest): Boolean {
                val address = request.url

                val blocked = "${address.scheme}://${address.authority}" != origin
                if (blocked && ::nativeRecorder.isInitialized && nativeRecorder.isRecording()) {
                    nativeRecorder.cancel()
                }
                return blocked
            }

            override fun onPageFinished(web: WebView, loadedUrl: String?) {
                super.onPageFinished(web, loadedUrl)
                if (isTrustedOrigin(loadedUrl) && isTrustedOrigin(web.url)) {
                    verifiedOriginLoaded = true
                    trustedMainFrameOrigin = true
                    bridgeTokenExpiresAtMs = 0L
                    maintainBridgeToken()
                    dispatchPendingAuthCallback()
                } else {
                    if (::nativeRecorder.isInitialized && nativeRecorder.isRecording()) {
                        nativeRecorder.cancel()
                    }
                    revokeBridgeToken()
                }
            }
        }
        view.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                if (request.origin.toString().trimEnd('/') != origin ||
                    request.resources.any { it != PermissionRequest.RESOURCE_AUDIO_CAPTURE }
                ) {
                    request.deny()
                    return
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    pendingPermission?.deny()
                    pendingPermission = request
                    getSharedPreferences("eve_demo", MODE_PRIVATE).edit().putBoolean(PREF_MIC_ASKED, true).apply()
                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_WEBVIEW_AUDIO)
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                if (pendingPermission === request) pendingPermission = null
            }

            @Suppress("DEPRECATION")
            override fun onShowFileChooser(
                web: WebView,
                response: ValueCallback<Array<Uri>>,
                parameters: FileChooserParams,
            ): Boolean {
                if (!isTrustedOrigin(web.url)) {
                    response.onReceiveValue(null)
                    return false
                }
                pendingFile?.onReceiveValue(null)
                pendingFile = response
                pendingCaptureFile = null
                pendingCaptureUri = null
                externalPickerActive = true
                dispatchJsEvent("eve-picker-state", JSONObject().put("active", true))
                return try {
                    val intent = buildImageChooserIntent(parameters)
                    startActivityForResult(intent, REQ_FILE_CHOOSER)
                    true
                } catch (_: Exception) {
                    externalPickerActive = false
                    pendingFile = null
                    pendingCaptureFile = null
                    pendingCaptureUri = null
                    dispatchJsEvent("eve-picker-state", JSONObject().put("active", false))
                    response.onReceiveValue(null)
                    Toast.makeText(this@MainActivity, "Không thể mở thư viện ảnh trên thiết bị này.", Toast.LENGTH_SHORT).show()
                    false
                }
            }
        }
        setContentView(view)
        CookieManager.getInstance().setCookie(url, "eve_mobile=$token; Path=/; HttpOnly; SameSite=Strict") {
            if (!isDestroyed && it) view.loadUrl(url)
        }
    }

    private fun buildImageChooserIntent(parameters: WebChromeClient.FileChooserParams): Intent {
        if (parameters.isCaptureEnabled) {
            val (file, uri) = EveCaptureProvider.createCaptureFile(this)
            val cameraIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            if (cameraIntent.resolveActivity(packageManager) != null) {
                pendingCaptureFile = file
                pendingCaptureUri = uri
                return cameraIntent
            }
            file.delete()
        }
        // Prefer Android Photo Picker on API 33+ (no broad storage permission required),
        // fallback cleanly to Storage Access Framework ACTION_OPEN_DOCUMENT.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val picker = Intent(MediaStore.ACTION_PICK_IMAGES).apply {
                type = "image/*"
            }
            if (picker.resolveActivity(packageManager) != null) {
                return picker
            }
        }
        return Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "image/*"
        }
    }

    inner class EveAndroidBridge {
        private fun verify(token: String?): Boolean {
            val expected = bridgeToken
            if (!verifiedOriginLoaded || !trustedMainFrameOrigin || expected.isEmpty() || token.isNullOrEmpty()) {
                return false
            }
            if (SystemClock.elapsedRealtime() > bridgeTokenExpiresAtMs) {
                return false
            }
            return java.security.MessageDigest.isEqual(
                token.toByteArray(Charsets.UTF_8),
                expected.toByteArray(Charsets.UTF_8),
            )
        }

        private fun buildMicStatusJson(): JSONObject {
            val permission = micPermissionStatus()
            val granted = permission == "granted"
            val permanentlyDenied = permission == "permanently_denied"
            val rationale = !granted && shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)
            return JSONObject()
                .put("ok", true)
                .put("permission", permission)
                .put("status", permission)
                .put("granted", granted)
                .put("permanentlyDenied", permanentlyDenied)
                .put("shouldShowRationale", rationale)
                .put("muted", nativeRecorder.isMicMuted())
                .put("recording", nativeRecorder.isRecording())
                .put("sdkInt", Build.VERSION.SDK_INT)
        }

        @JavascriptInterface
        fun getMicStatus(token: String?): String {
            if (!verify(token)) return """{"ok":false,"code":"unauthorized","error":"unauthorized"}"""
            return buildMicStatusJson().toString()
        }

        @JavascriptInterface
        fun requestMicPermission(token: String?): Boolean {
            if (!verify(token)) return false
            runOnUiThread {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    dispatchJsEvent("eve-native-mic-permission", buildMicStatusJson())
                    return@runOnUiThread
                }
                pendingNativeMicCallback = true
                externalPickerActive = true
                getSharedPreferences("eve_demo", MODE_PRIVATE).edit().putBoolean(PREF_MIC_ASKED, true).apply()
                requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_NATIVE_AUDIO)
            }
            return true
        }

        @JavascriptInterface
        fun openAppSettings(token: String?): Boolean {
            if (!verify(token)) return false
            runOnUiThread {
                try {
                    externalPickerActive = true
                    openedSettingsForMic = true
                    val intent = Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", packageName, null),
                    )
                    startActivity(intent)
                } catch (_: Exception) {
                    externalPickerActive = false
                    openedSettingsForMic = false
                }
            }
            return true
        }

        @JavascriptInterface
        fun startRecording(token: String?): String = startRecording(token, NativeAudioRecorder.MAX_DURATION_MS)

        @JavascriptInterface
        fun startRecording(token: String?, maxMs: Int): String = startRecording(token, maxMs, "")

        @JavascriptInterface
        fun startRecording(token: String?, maxMs: Int, requestId: String?): String {
            if (!verify(token)) return """{"ok":false,"code":"unauthorized","error":"unauthorized","message":"Không hợp lệ."}"""
            val immediateError = nativeRecorder.start(maxMs) { result ->
                if (result.wavBase64 != null) {
                    dispatchJsEvent(
                        "eve-native-audio-done",
                        JSONObject()
                            .put("requestId", requestId.orEmpty().take(64))
                            .put("wavBase64", result.wavBase64)
                            .put("durationMs", result.durationMs)
                            .put("peakLevel", result.peakLevel)
                            .put("autoStopped", result.autoStopped),
                    )
                } else {
                    val code = result.errorCode ?: "record_failed"
                    dispatchJsEvent(
                        "eve-native-audio-error",
                        JSONObject()
                            .put("code", code)
                            .put("error", code)
                            .put("requestId", requestId.orEmpty().take(64))
                            .put("message", result.errorMessage ?: "Chưa thu âm được."),
                    )
                }
            }
            return if (immediateError != null) {
                val code = immediateError.errorCode ?: "record_failed"
                JSONObject()
                    .put("ok", false)
                    .put("code", code)
                    .put("error", code)
                    .put("message", immediateError.errorMessage ?: "Chưa thu âm được.")
                    .toString()
            } else {
                """{"ok":true}"""
            }
        }

        @JavascriptInterface
        fun stopRecording(token: String?): Boolean {
            if (!verify(token)) return false
            nativeRecorder.stop()
            return true
        }

        @JavascriptInterface
        fun cancelRecording(token: String?): Boolean {
            if (!verify(token)) return false
            nativeRecorder.cancel()
            return true
        }
    }

    private fun buildLiveMicStatusPayload(): JSONObject {
        val permission = micPermissionStatus()
        val granted = permission == "granted"
        val permanentlyDenied = permission == "permanently_denied"
        val rationale = !granted && shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)
        return JSONObject()
            .put("ok", true)
            .put("permission", permission)
            .put("status", permission)
            .put("granted", granted)
            .put("permanentlyDenied", permanentlyDenied)
            .put("shouldShowRationale", rationale)
            .put("muted", if (::nativeRecorder.isInitialized) nativeRecorder.isMicMuted() else false)
            .put("recording", if (::nativeRecorder.isInitialized) nativeRecorder.isRecording() else false)
            .put("sdkInt", Build.VERSION.SDK_INT)
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == REQ_WEBVIEW_AUDIO) {
            val request = pendingPermission ?: return
            pendingPermission = null
            if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
                request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
            } else {
                request.deny()
            }
        } else if (code == REQ_NATIVE_AUDIO) {
            externalPickerActive = false
            pendingNativeMicCallback = false
            dispatchJsEvent("eve-native-mic-permission", buildLiveMicStatusPayload())
            dispatchJsEvent("eve-native-mic-status", buildLiveMicStatusPayload())
        }
    }

    @Deprecated("File input bridge")
    override fun onActivityResult(code: Int, result: Int, intent: Intent?) {
        super.onActivityResult(code, result, intent)
        if (code == REQ_FILE_CHOOSER) {
            externalPickerActive = false
            val callback = pendingFile
            pendingFile = null
            val capturedFile = pendingCaptureFile
            val capturedUri = pendingCaptureUri
            pendingCaptureFile = null
            pendingCaptureUri = null
            dispatchJsEvent("eve-picker-state", JSONObject().put("active", false))

            val uris: Array<Uri>? = when {
                result != RESULT_OK -> {
                    capturedFile?.delete()
                    null
                }
                capturedUri != null && capturedFile != null && capturedFile.isFile && capturedFile.length() > 0L -> {
                    arrayOf(capturedUri)
                }
                intent?.data != null -> arrayOf(intent.data!!)
                else -> WebChromeClient.FileChooserParams.parseResult(result, intent)
            }
            callback?.onReceiveValue(uris)

        }
    }



    private fun isDeviceKeyguardLocked(): Boolean = try {
        (getSystemService(KEYGUARD_SERVICE) as? KeyguardManager)?.isDeviceLocked == true
    } catch (_: Exception) {
        false
    }

    override fun onPause() {
        // Always stop active microphone capture and playback when leaving foreground,
        // decoupled completely from parent PIN locking (fixes BUG-001 & BUG-003).
        if (::nativeRecorder.isInitialized && nativeRecorder.isRecording()) {
            nativeRecorder.cancel()
        }
        dispatchJsEvent("eve-audio-stop", JSONObject().put("reason", "pause"))
        if (::view.isInitialized) {
            view.removeCallbacks(renewBridge)
            view.onPause()
        }
        super.onPause()
    }

    override fun onStop() {
        if (!externalPickerActive) {
            backgroundedAtMs = SystemClock.elapsedRealtime()
            wasLockedInBackground = isDeviceKeyguardLocked()
            dispatchJsEvent(
                "eve-app-background",
                JSONObject().put("pickerActive", false).put("deviceLocked", wasLockedInBackground),
            )
        }
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        if (::view.isInitialized) {
            view.onResume()
            maintainBridgeToken()
        }
        val elapsedMs = if (backgroundedAtMs > 0L) {
            (SystemClock.elapsedRealtime() - backgroundedAtMs).coerceAtLeast(0L)
        } else {
            0L
        }
        val fromMicSettings = openedSettingsForMic
        if (fromMicSettings) {
            openedSettingsForMic = false
            externalPickerActive = false
        }
        val fromPicker = externalPickerActive || fromMicSettings
        val lockedNow = wasLockedInBackground || isDeviceKeyguardLocked()
        if (!fromPicker) {
            backgroundedAtMs = 0L
            wasLockedInBackground = false
        }
        dispatchJsEvent("eve-native-mic-status", buildLiveMicStatusPayload())
        dispatchJsEvent(
            "eve-app-resume",
            JSONObject()
                .put("elapsedMs", elapsedMs)
                .put("fromPicker", fromPicker)
                .put("fromMicSettings", fromMicSettings)
                .put("deviceLocked", lockedNow),
        )
    }

    override fun onDestroy() {
        if (::nativeRecorder.isInitialized) nativeRecorder.cancel()
        pendingFile?.onReceiveValue(null)
        pendingPermission?.deny()
        revokeBridgeToken()
        if (::view.isInitialized) view.destroy()
        super.onDestroy()
    }
}
