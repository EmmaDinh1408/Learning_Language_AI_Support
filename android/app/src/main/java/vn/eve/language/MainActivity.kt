package vn.eve.language

import android.Manifest
import android.app.AlertDialog
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.util.Base64
import android.view.Gravity
import android.webkit.CookieManager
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
import java.io.File
import kotlin.math.roundToInt

class MainActivity : Activity() {
    private var pendingPermission: PermissionRequest? = null
    private var pendingFile: ValueCallback<Array<Uri>>? = null
    private lateinit var view: WebView
    private var origin: String? = null
    private var pendingReport: ByteArray? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pendingReport = savedInstanceState?.getByteArray("eveReport")
        promptApiAddress()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putByteArray("eveReport", pendingReport)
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
            address.port > 65535) {
            return null
        }
        return normalized
    }

    private fun startEve(apiUrl: String) {
        val status = TextView(this).apply {
            gravity = Gravity.CENTER
            text = "Đang chuẩn bị dữ liệu EVE trên thiết bị…"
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
                val modelDirectory = File(root, "models")
                if (apiUrl.isEmpty()) {
                    val speechMarker = File(modelDirectory, ".complete")
                    if (!speechMarker.isFile || speechMarker.readText() != installed) {
                        copyAsset("models", root)
                        speechMarker.writeText(installed)
                    }
                }
                if (!Python.isStarted()) Python.start(AndroidPlatform(applicationContext))
                val speech = if (apiUrl.isEmpty()) OfflineSpeech(applicationContext, modelDirectory) else null
                val connection = Python.getInstance().getModule("mobile_entry").callAttr(
                    "start", root.absolutePath,
                    BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_KEY, apiUrl, speech, noBackupFilesDir.absolutePath,
                    BuildConfig.ZIPFORMER_TRIAL,
                ).toString().split("|", limit = 2)
                runOnUiThread { if (!isDestroyed) showWeb(connection[0], connection[1]) }
            } catch (_: Exception) {
                runOnUiThread { status.text = "EVE chưa khởi động được. Kiểm tra dung lượng trống rồi mở lại." }
            }
        }.start()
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

    private fun showWeb(url: String, token: String) {
        origin = url.trimEnd('/')
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        view = WebView(this)
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            textZoom = (resources.configuration.fontScale * 100).roundToInt()
            userAgentString += " EVEAndroid/3.8"
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(web: WebView, request: WebResourceRequest): Boolean {
                val address = request.url
                if (address.scheme == "eve-report") {
                    val current = web.url?.let(Uri::parse)
                    if (request.isForMainFrame && request.hasGesture() &&
                        current != null && "${current.scheme}://${current.authority}" == origin) {
                        exportReport(address.schemeSpecificPart)
                    }
                    return true
                }
                return "${address.scheme}://${address.authority}" != origin
            }
        }
        view.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                if (request.origin.toString().trimEnd('/') != origin ||
                    request.resources.any { it != PermissionRequest.RESOURCE_AUDIO_CAPTURE }) {
                    request.deny()
                    return
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    pendingPermission?.deny()
                    pendingPermission = request
                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 10)
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                if (pendingPermission === request) pendingPermission = null
            }

            override fun onShowFileChooser(web: WebView, response: ValueCallback<Array<Uri>>, parameters: FileChooserParams): Boolean {
                pendingFile?.onReceiveValue(null)
                pendingFile = response
                return try {
                    startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                    }, 11)
                    true
                } catch (_: Exception) {
                    pendingFile = null
                    response.onReceiveValue(null)
                    false
                }
            }
        }
        setContentView(view)
        CookieManager.getInstance().setCookie(url, "eve_mobile=$token; Path=/; HttpOnly; SameSite=Strict") {
            if (!isDestroyed && it) view.loadUrl(url)
        }
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code != 10) return
        val request = pendingPermission ?: return
        pendingPermission = null
        if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
        } else request.deny()
    }

    @Deprecated("File input bridge")
    override fun onActivityResult(code: Int, result: Int, intent: Intent?) {
        super.onActivityResult(code, result, intent)
        if (code == 11) {
            pendingFile?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, intent))
            pendingFile = null
        }
        if (code == 12) {
            val bytes = pendingReport
            pendingReport = null
            val destination = intent?.data
            if (result == RESULT_OK && bytes != null && destination != null) {
                try {
                    val stream = contentResolver.openOutputStream(destination) ?: error("Report destination unavailable")
                    stream.use { it.write(bytes) }
                    Toast.makeText(this, "Đã lưu báo cáo EVE", Toast.LENGTH_SHORT).show()
                } catch (_: Exception) {
                    Toast.makeText(this, "Chưa lưu được báo cáo EVE", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun exportReport(payload: String?) {
        if (pendingReport != null || payload == null || payload.length !in 1..90_000) return
        try {
            val bytes = Base64.decode(payload, Base64.NO_WRAP)
            if (bytes.size !in 4..65_536 || !bytes.toString(Charsets.UTF_8).startsWith("\uFEFF\"Hoạt động sử dụng EVE\"")) return
            pendingReport = bytes
            startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "text/csv"
                putExtra(Intent.EXTRA_TITLE, "EVE-bao-cao.csv")
            }, 12)
        } catch (_: Exception) {
            pendingReport = null
            Toast.makeText(this, "Chưa mở được nơi lưu báo cáo EVE", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onPause() {
        if (::view.isInitialized) view.onPause()
        super.onPause()
    }

    override fun onStop() {
        if (::view.isInitialized) view.evaluateJavascript("document.dispatchEvent(new Event('eve-pause'))", null)
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        if (::view.isInitialized) view.onResume()
    }

    override fun onDestroy() {
        pendingFile?.onReceiveValue(null)
        pendingPermission?.deny()
        if (::view.isInitialized) view.destroy()
        super.onDestroy()
    }
}
