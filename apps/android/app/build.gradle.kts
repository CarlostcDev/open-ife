import java.net.URI

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val productionUrl = providers.gradleProperty("openIfeProductionUrl").orElse("")
val demoUrl = "http://localhost:4200/"

fun validatedHttpsUrl(value: String): String? {
    val uri = runCatching { URI(value) }.getOrNull() ?: return null
    if (uri.scheme != "https" || uri.host.isNullOrBlank() || uri.userInfo != null || uri.fragment != null || uri.port !in -1..65535 || uri.port == 0) {
        return null
    }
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
        }
        release {
            buildConfigField("String", "OPENIFE_URL", stringLiteral(validatedHttpsUrl(productionUrl.get()) ?: ""))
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
    inputs.property("openIfeProductionUrl", productionUrlValue)
    doLast {
        require(validatedHttpsUrl(productionUrlValue.get()) != null) {
            "Establece -PopenIfeProductionUrl=https://<origen>/ con una URL HTTPS válida"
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
