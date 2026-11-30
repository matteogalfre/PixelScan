#!/usr/bin/env bash
# Build de test (signé avec la clé de debug) puis installation sur le téléphone branché.
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export PATH="$JAVA_HOME/bin:$PATH"
npx expo prebuild -p android --no-install > /dev/null
(cd android && ./gradlew assembleRelease -q)
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb shell monkey -p com.matteogalfre.pixelscan -c android.intent.category.LAUNCHER 1 > /dev/null
echo "Installé et lancé."
