#!/bin/bash
# Builds dist/band-switch.user.js, dist/band-switch-bookmarklet.txt and dist/BandSwitch-1.0.apk
set -euo pipefail
ROOT=$(cd "$(dirname "$0")" && pwd)
OUT=$ROOT/build/apk
DIST=$ROOT/dist
AJ=/usr/lib/android-sdk/platforms/android-23/android.jar
KS=$ROOT/android/release.jks
KSPASS=bandswitch-local
q() { grep -v "Picked up" || true; }

mkdir -p "$DIST" "$ROOT/build"
[ -x "$ROOT/build/node_modules/.bin/terser" ] || npm install --prefix "$ROOT/build" --silent terser@5 >/dev/null
python3 "$ROOT/tools/build_web.py"

rm -rf "$OUT" && mkdir -p "$OUT/classes" "$OUT/assets"
cp "$ROOT/src/core.js" "$ROOT/src/ui.js" "$ROOT/android/index.html" "$OUT/assets/"
javac -Xlint:-options -nowarn --release 8 -cp "$AJ" -d "$OUT/classes" "$ROOT"/android/src/app/bandswitch/*.java 2>&1 | q
dalvik-exchange --dex --min-sdk-version=21 --output="$OUT/classes.dex" "$OUT/classes" 2>&1 | q
aapt package -f -0 arsc -M "$ROOT/android/AndroidManifest.xml" -S "$ROOT/android/res" -A "$OUT/assets" \
  -I "$AJ" -F "$OUT/unsigned.apk"
(cd "$OUT" && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass "$KSPASS" -keypass "$KSPASS" -alias bandswitch -keyalg RSA \
    -keysize 2048 -validity 10000 -dname "CN=Band Switch" 2>&1 | q
fi
apksigner sign --ks "$KS" --ks-pass pass:$KSPASS --ks-key-alias bandswitch --out "$DIST/BandSwitch-1.0.apk" "$OUT/aligned.apk" 2>&1 | q
rm -f "$DIST/BandSwitch-1.0.apk.idsig"
echo "APK: $(du -k "$DIST/BandSwitch-1.0.apk" | cut -f1) KB"
