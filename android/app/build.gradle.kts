plugins {
    id("com.android.application")
}

// The web page and the face code, copied from the repo into the app, so the
// overlay works offline and shows exactly this commit.
val webDir = layout.buildDirectory.dir("generated/web")
val copyWeb by tasks.registering(Sync::class) {
    from(rootProject.file("..")) {
        include("overlay.html", "test-errors.js", "src/**")
        exclude("**/.gitkeep")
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
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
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

    sourceSets {
        getByName("main") {
            assets.srcDir(layout.buildDirectory.dir("generated/web").get().asFile)
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

tasks.named("preBuild") { dependsOn(copyWeb) }

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}
