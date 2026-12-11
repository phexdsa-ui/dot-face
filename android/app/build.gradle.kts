plugins {
    id("com.android.application")
}

// The web page and the face code, copied from the repo into the app, so the
// overlay works offline and shows exactly this commit.
val webDir = layout.buildDirectory.dir("generated/web")
// MediaPipe (face tracking, for Me in the menu) is fetched by the workflow
// into android/mediapipe/ (see .github/workflows/android-overlay.yml); a build
// without it still works, only Me then has nothing to load.
val copyWeb by tasks.registering(Sync::class) {
    from(rootProject.file("..")) {
        // Every page and script of the repo, wherever it lives, so moving files
        // into folders needs no change here: the floater (overlay.html) and the
        // singer (tests/test-sing.html, opened by Singer in the menu) and what they import.
        include("**/*.html", "**/*.js", "ui/*.css", "src/**", "media/**/*.mp3", "media/fonts/*.ttf")
        exclude("**/.gitkeep", "android/**", "docs/**", ".github/**", "node_modules/**")
    }
    from(rootProject.file("mediapipe/package")) {
        include("vision_bundle.mjs", "wasm/vision_wasm_internal.*")
        rename("vision_bundle.mjs", "vision_bundle.js")
        into("mediapipe")
    }
    from(rootProject.file("mediapipe")) {
        include("face_landmarker.task")
        into("mediapipe")
    }
    // The AI voice filter for Listen (VoiceModel.java), fetched by the
    // workflow into android/models/; without it Listen uses the light filter.
    from(rootProject.file("models")) {
        include("vocals.onnx")
        into("models")
    }
    into(webDir.map { it.dir("web") })
}

android {
    namespace = "com.phex.dotface"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.phex.dotface"
        minSdk = 26
        targetSdk = 35
        // Phones only: ONNX Runtime's native code for the other ABIs would only add size.
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
        // The repo was re-created on 2026-12-08 and its run numbers restarted,
        // so add 10000: Android refuses an update with a lower versionCode
        // than the installed app (it says the package is invalid).
        versionCode = 10000 + (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "0.1." + (System.getenv("GITHUB_RUN_NUMBER") ?: "0")
    }

    // A fixed debug key (android/debug.keystore, the standard public debug
    // password), so a new build installs over the old one.
    signingConfigs {
        getByName("debug") {
            storeFile = rootProject.file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    androidResources {
        noCompress += listOf("wasm", "task", "mp3", "onnx")
    }

    sourceSets {
        getByName("main") {
            assets.srcDir(layout.buildDirectory.dir("generated/web").get().asFile)
        }
    }

    // IShell.aidl: the shell helper the Tools ring runs through Shizuku.
    buildFeatures { aidl = true }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

tasks.named("preBuild") { dependsOn(copyWeb) }

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    // Runs the AI voice filter (VoiceModel.java).
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.20.0")
    // Tools › Switch account: ADB shell commands through Shizuku (no root).
    implementation("dev.rikka.shizuku:api:13.1.5")
    // JVM unit tests for plain Java logic (src/test, run by the workflow).
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303") // Android's org.json is a stub in JVM tests
    // On-device text reading for the IG event helper (model from Play services, small APK).
    implementation("com.google.android.gms:play-services-mlkit-text-recognition:19.0.1")
    implementation("dev.rikka.shizuku:provider:13.1.5")
}
