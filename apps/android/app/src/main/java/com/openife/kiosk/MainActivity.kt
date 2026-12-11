package com.openife.kiosk

import android.annotation.SuppressLint
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : ComponentActivity() {
    private val origin = checkNotNull(TrustedOrigin.from(BuildConfig.OPENIFE_URL))
    private lateinit var screen: FrameLayout
    private var browser: WebView? = null
    private var errorPanel: View? = null
    private var loadedOrigin: String? = null
    private val kiosk by lazy { DeviceKiosk(this) }
    private val permissions = MediaPermissionBroker(this) { url ->
        loadedOrigin?.let(origin::matches) == true && origin.matches(url)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        useImmersiveMode()
        screen = FrameLayout(this)
        setContentView(screen)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                browser?.takeIf(WebView::canGoBack)?.goBack()
            }
        })
        kiosk.configureOwner()
        startBrowser()
    }

    override fun onResume() {
        super.onResume()
        kiosk.enterLockTask()
        browser?.onResume()
        useImmersiveMode()
    }

    override fun onPause() {
        browser?.onPause()
        super.onPause()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) useImmersiveMode()
    }

    override fun onDestroy() {
        destroyBrowser()
        super.onDestroy()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun startBrowser() {
        destroyBrowser()
        errorPanel?.let(screen::removeView)
        errorPanel = null
        browser = WebView(this).apply {
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                setSupportMultipleWindows(false)
                javaScriptCanOpenWindowsAutomatically = false
            }
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
            webViewClient = OriginClient()
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) = permissions.request(request)
                override fun onPermissionRequestCanceled(request: PermissionRequest) = permissions.cancel(request)
            }
            screen.addView(this)
            loadUrl(BuildConfig.OPENIFE_URL)
        }
    }

    private fun destroyBrowser() {
        loadedOrigin = null
        permissions.clear()
        browser?.let {
            screen.removeView(it)
            it.destroy()
        }
        browser = null
    }

    private fun useImmersiveMode() {
        WindowCompat.getInsetsController(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }

    private fun showRetry() {
        loadedOrigin = null
        permissions.clear()
        browser?.visibility = View.GONE
        if (errorPanel != null) return
        val panel = LinearLayout(this).apply {
            gravity = Gravity.CENTER
            orientation = LinearLayout.VERTICAL
            addView(TextView(context).apply { setText(R.string.connection_unavailable) })
            addView(Button(context).apply {
                setText(R.string.retry)
                setOnClickListener { startBrowser() }
            })
        }
        errorPanel = panel
        screen.addView(panel, FrameLayout.LayoutParams(-1, -1))
    }

    private inner class OriginClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
            request.isForMainFrame && !origin.matches(request.url.toString())

        override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
            loadedOrigin = null
            permissions.clear()
            if (!origin.matches(url)) {
                view.stopLoading()
                showRetry()
            }
        }

        override fun onPageCommitVisible(view: WebView, url: String) {
            if (origin.matches(url)) loadedOrigin = url
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) showRetry()
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            destroyBrowser()
            showRetry()
            return true
        }
    }
}
