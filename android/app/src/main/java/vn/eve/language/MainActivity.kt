package vn.eve.language

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.TextView
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import java.io.File

class MainActivity : Activity() {
    private var pendingPermission: PermissionRequest? = null
    private var pendingFile: ValueCallback<Array<Uri>>? = null
    private lateinit var view: WebView
    private var origin: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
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
                    copyAsset("models", root)
                    copyAsset("content.json", root)
                    marker.writeText(installed)
                }
                if (!Python.isStarted()) Python.start(AndroidPlatform(applicationContext))
                val runtime = NativeRuntime(applicationContext, root)
                val connection = Python.getInstance().getModule("mobile_entry").callAttr(
                    "start", root.absolutePath, noBackupFilesDir.absolutePath, runtime,
                    BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_KEY,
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
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(web: WebView, request: WebResourceRequest): Boolean {
                val address = request.url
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
