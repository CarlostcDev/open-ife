import java.net.URI

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val productionUrl = providers.gradleProperty("openIfeProductionUrl").orElse("")
val identityOrigin = providers.gradleProperty("openIfeIdentityOrigin").orElse("")
val demoUrl = "http://localhost:4200/"

fun validatedHttpsUrl(value: String): String? {
    val uri = runCatching { URI(value) }.getOrNull() ?: return null
    if (uri.scheme != "https" || uri.host.isNullOrBlank() || uri.userInfo != null || uri.fragment != null || uri.port !in -1..65535 || uri.port == 0) {
        return null
    }
    return uri.toASCIIString()
}

fun validatedIdentityOrigin(value: String): String? {
    val uri = validatedHttpsUrl(value)?.let(::URI) ?: return null
    if (uri.rawQuery != null || uri.rawPath !in setOf("", "/")) return null
    return uri.toASCIIString()
}

fun stringLiteral(value: String): String = "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""

android {
    namespace = "com.openife.kiosk"
    compileSdk = 35

    buildFeatures {
        buildConfig = true
    }

    defaultConfig {
        applicationId = "com.openife.kiosk"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            buildConfigField("String", "OPENIFE_URL", stringLiteral(demoUrl))
            buildConfigField("String", "OPENIFE_IDENTITY_ORIGIN", stringLiteral(""))
        }
        release {
            buildConfigField("String", "OPENIFE_URL", stringLiteral(validatedHttpsUrl(productionUrl.get()) ?: ""))
            buildConfigField("String", "OPENIFE_IDENTITY_ORIGIN", stringLiteral(validatedIdentityOrigin(identityOrigin.get()) ?: ""))
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    jvmToolchain(21)
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

val validateProductionUrl = tasks.register("validateProductionUrl") {
    val productionUrlValue = productionUrl
    val identityOriginValue = identityOrigin
    inputs.property("openIfeProductionUrl", productionUrlValue)
    inputs.property("openIfeIdentityOrigin", identityOriginValue)
    doLast {
        val app = validatedHttpsUrl(productionUrlValue.get())
        require(app != null) {
            "Establece -PopenIfeProductionUrl=https://<origen>/ con una URL HTTPS válida"
        }
        val identity = identityOriginValue.get()
        if (identity.isNotEmpty()) {
            val validated = validatedIdentityOrigin(identity)
            require(validated != null) {
                "Establece -PopenIfeIdentityOrigin=https://<origen> sin ruta, parámetros ni credenciales"
            }
            val appUri = URI(app)
            val identityUri = URI(validated)
            val appPort = appUri.port.takeIf { it > 0 } ?: 443
            val identityPort = identityUri.port.takeIf { it > 0 } ?: 443
            require(!appUri.host.equals(identityUri.host, ignoreCase = true) || appPort != identityPort) {
                "El origen de identidad debe ser distinto del origen de OpenIFE"
            }
        }
    }
}

tasks.matching { it.name == "preReleaseBuild" }.configureEach {
    dependsOn(validateProductionUrl)
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.0")
    testImplementation("junit:junit:4.13.2")
}
