package com.smartspend.app

import android.annotation.SuppressLint
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat

/**
 * SmartSpend for Android.
 * Hosts the SmartSpend web app (bundled in assets/www) in a WebView. Data lives in the
 * WebView's localStorage, private to this app on the device, exactly like the browser version.
 */
class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private var pendingCsv: String? = null

    // System "Save as" dialog for CSV export
    private val createCsv = registerForActivityResult(
        ActivityResultContracts.CreateDocument("text/csv")
    ) { uri: Uri? -> writeCsv(uri) }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        applyBarStyle(dark = isSystemDark())
        super.onCreate(savedInstanceState)

        webView = WebView(this).apply {
            setBackgroundColor(if (isSystemDark()) DARK_BG else LIGHT_BG)
        }
        setContentView(webView)

        // Keep content clear of the status bar, navigation bar and keyboard
        ViewCompat.setOnApplyWindowInsetsListener(webView) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        // Serve assets from an https origin so localStorage behaves like a normal website
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true          // localStorage / sessionStorage
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
        }
        webView.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assetLoader.shouldInterceptRequest(request.url)

            // Stay inside the app; the web app has no external links
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                request.url.host != ASSET_HOST
        }
        webView.webChromeClient = WebChromeClient()   // enables confirm()/alert() dialogs
        webView.addJavascriptInterface(WebBridge(), "AndroidBridge")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("window.ssBack ? window.ssBack() : false") { handled ->
                    if (handled != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })

        if (savedInstanceState != null) webView.restoreState(savedInstanceState)
        else webView.loadUrl("https://$ASSET_HOST/assets/www/index.html")
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    private fun writeCsv(uri: Uri?) {
        val csv = pendingCsv
        pendingCsv = null
        val ok = uri != null && csv != null && runCatching {
            contentResolver.openOutputStream(uri)!!.use { it.write(csv.toByteArray(Charsets.UTF_8)) }
        }.isSuccess
        webView.evaluateJavascript("window.ssCsvSaved && window.ssCsvSaved($ok)", null)
    }

    private fun isSystemDark() =
        (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    private fun applyBarStyle(dark: Boolean) {
        val style = if (dark) SystemBarStyle.dark(DARK_BG) else SystemBarStyle.light(LIGHT_BG, DARK_BG)
        enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
    }

    /** Methods callable from JavaScript as window.AndroidBridge.* */
    inner class WebBridge {
        @JavascriptInterface
        fun saveCsv(fileName: String, content: String) {
            runOnUiThread {
                pendingCsv = content
                createCsv.launch(fileName)
            }
        }

        @JavascriptInterface
        fun setTheme(theme: String) {
            runOnUiThread {
                val dark = theme == "dark"
                applyBarStyle(dark)
                webView.setBackgroundColor(if (dark) DARK_BG else LIGHT_BG)
            }
        }
    }

    companion object {
        private const val ASSET_HOST = WebViewAssetLoader.DEFAULT_DOMAIN
        private val LIGHT_BG = Color.parseColor("#f5f7fb")
        private val DARK_BG = Color.parseColor("#0d1117")
    }
}
