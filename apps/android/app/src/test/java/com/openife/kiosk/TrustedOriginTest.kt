package com.openife.kiosk

import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TrustedOriginTest {
    @Test
    fun separatesIdentityNavigationFromMediaPermissions() {
        val app = "https://ife.test/v1/app/"
        val identity = "https://auth.test"
        val origins = KioskOrigins(app, identity)
        assertTrue(origins.allowsNavigation("$identity/login"))
        assertTrue(origins.allowsNavigation("$app?code=example"))
        assertFalse(origins.allowsNavigation("https://sub.auth.test/login"))
        assertFalse(origins.allowsNavigation("https://auth.test:444/login"))
        assertFalse(origins.allowsNavigation("http://auth.test/login"))
        assertFalse(origins.allowsMedia(identity, identity))
        assertFalse(origins.allowsMedia(identity, app))
        assertFalse(origins.allowsMedia(app, identity))
        assertTrue(origins.allowsMedia(app, app))
        assertFalse(KioskOrigins(app, "").allowsNavigation(identity))
    }

    @Test
    fun comparesCanonicalOrigin() {
        val origin = checkNotNull(TrustedOrigin.from("https://ife.example/passenger"))
        assertTrue(origin.matches("https://IFE.EXAMPLE:443/library"))
        assertFalse(origin.matches("https://ife.example.evil.test/"))
        assertFalse(origin.matches("https://ife.example:8443/"))
        assertFalse(origin.matches("http://ife.example/"))
        assertFalse(origin.matches("https://other.example@ife.example/"))
    }

    @Test
    fun restrictsLoopbackAndRejectsUnsupportedSchemes() {
        val origin = checkNotNull(TrustedOrigin.from("http://localhost:4200/"))
        assertTrue(origin.matches("http://localhost:4200/flight"))
        assertFalse(origin.matches("http://127.0.0.1:4200/"))
        assertNull(TrustedOrigin.from("javascript:alert(1)"))
        assertNull(TrustedOrigin.from("https://ife.example:0/"))
        assertNull(TrustedOrigin.from("file:///data/local/index.html"))
    }
}
