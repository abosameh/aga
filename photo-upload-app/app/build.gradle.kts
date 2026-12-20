plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val localProps = mutableMapOf<String, String>()
val localPropsFile = file("../local.properties")
if (localPropsFile.exists()) {
    localPropsFile.readLines().forEach { line ->
        val parts = line.split("=", limit = 2)
        if (parts.size == 2) localProps[parts[0].trim()] = parts[1].trim()
    }
}
val githubToken = (localProps["github.token"] ?: "").replace("\\", "\\\\").replace("\"", "\\\"")
val geminiToken = (localProps["gemini.api.key"] ?: "").replace("\\", "\\\\").replace("\"", "\\\"")

android {
    namespace = "com.abosameh.cameraupload"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.abosameh.cameraupload"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "GITHUB_TOKEN", "\"$githubToken\"")
        buildConfigField("String", "GEMINI_API_KEY", "\"$geminiToken\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.2")
}
