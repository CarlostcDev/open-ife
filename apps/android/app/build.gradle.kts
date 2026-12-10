plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

android {
    namespace = "com.openife.kiosk"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.openife.kiosk"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "OPENIFE_URL", "\"https://ife.example.invalid\"")
    }
}

dependencies { implementation("androidx.activity:activity-ktx:1.10.0"); implementation("androidx.webkit:webkit:1.12.1") }
