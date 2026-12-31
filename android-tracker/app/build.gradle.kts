plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.orangesoundguild.tracker"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.orangesoundguild.tracker"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1"
        buildConfigField("String", "SERVER_URL", "\"https://orangesoundguild.com\"")
    }

    buildFeatures { buildConfig = true }

    // Test installs share one committed key so each build updates the last. They use their
    // own app id, so this key can never sign or replace the Google Play app.
    signingConfigs {
        getByName("debug") {
            storeFile = rootProject.file("signing/test-only.jks")
            storePassword = "osgtest"
            keyAlias = "osgtest"
            keyPassword = "osgtest"
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".test"
            versionNameSuffix = "-test"
        }
        release { isMinifyEnabled = false }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    testOptions { unitTests.isIncludeAndroidResources = true }
}

dependencies {
    implementation("androidx.core:core:1.16.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.14.1")
}
