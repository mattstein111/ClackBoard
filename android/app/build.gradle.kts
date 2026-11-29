plugins {
    id("com.android.application")
}

android {
    namespace = "io.github.paulmona.clackboard"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.paulmona.clackboard"
        minSdk = 23
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Sideload builds are signed with the local debug key; there is no store release yet.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    sourceSets["main"].assets.srcDirs("../../dist")

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
