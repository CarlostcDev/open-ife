package com.openife.kiosk

import java.net.URI
import java.util.Locale

@ConsistentCopyVisibility
internal data class TrustedOrigin private constructor(val scheme: String, val host: String, val port: Int) {
    fun matches(url: String): Boolean = this == from(url)

    companion object {
        fun from(url: String): TrustedOrigin? {
            val uri = runCatching { URI(url) }.getOrNull() ?: return null
            if (uri.userInfo != null || uri.port == 0 || uri.port !in -1..65535) return null

            val host = uri.host?.lowercase(Locale.ROOT) ?: return null
            val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return null
            val defaultPort = when (scheme) {
                "https" -> 443
                "http" -> 80
                else -> return null
            }
            return TrustedOrigin(scheme, host, if (uri.port == -1) defaultPort else uri.port)
        }
    }
}

internal class KioskOrigins(appUrl: String, identityOrigin: String) {
    private val application = checkNotNull(TrustedOrigin.from(appUrl))
    private val identity = identityOrigin.takeIf { it.isNotEmpty() }?.let {
        checkNotNull(TrustedOrigin.from(it)).also { origin ->
            require(origin.scheme == "https" && origin != application)
        }
    }

    fun allowsNavigation(url: String): Boolean =
        application.matches(url) || identity?.matches(url) == true

    fun allowsMedia(committedPage: String?, requestUrl: String): Boolean =
        committedPage != null && application.matches(committedPage) && application.matches(requestUrl)
}
