#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077

test -s .signing/admin.p12 && test -s .signing/password || {
    echo 'Restore the original .signing folder before building.' >&2
    exit 1
}
cd mobile
if [ ! -d panel/node_modules ]; then npm ci --prefix panel; fi
npm --prefix panel run build
flutter pub get
flutter analyze --no-pub
flutter test --no-pub --reporter expanded
flutter build apk --release
apk=build/app/outputs/flutter-apk/app-release.apk
tools="${ANDROID_HOME:?Set ANDROID_HOME}/build-tools/36.0.0"
"$tools/apksigner" verify --verbose "$apk"
"$tools/zipalign" -c 4 "$apk"
if [ -f ../Othman-Admin.apk ]; then
    signer() { "$tools/apksigner" verify --print-certs "$1" | grep 'certificate SHA-256 digest'; }
    test "$(signer "$apk")" = "$(signer ../Othman-Admin.apk)" || exit 1
fi
cp "$apk" ../Othman-Admin.apk
