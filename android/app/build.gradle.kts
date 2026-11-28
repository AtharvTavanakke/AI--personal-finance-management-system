plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.smartspend.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.smartspend.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Signs release with the debug key so `assembleRelease` gives an installable APK.
            // Replace with your own keystore before publishing to the Play Store.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    // Web app files are copied in at build time (see syncWebAssets below)
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/webassets"))
}

/*
 * Copies the web app (index.html, app.js, styles.css) from the folder above /android
 * into the APK, and swaps the Chart.js CDN link for a bundled copy so the app works offline.
 * Edit the web files as usual — every build picks up the latest version.
 */
val webRoot = rootProject.projectDir.parentFile
val syncWebAssets by tasks.registering(Sync::class) {
    from(webRoot) {
        include("index.html", "app.js", "styles.css")
        filter { line: String ->
            line.replace(
                "https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js",
                "vendor/chart.umd.min.js"
            )
        }
    }
    from("src/main/webvendor") { into("vendor") }
    into(layout.buildDirectory.dir("generated/webassets/www"))
}
tasks.named("preBuild") { dependsOn(syncWebAssets) }

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
