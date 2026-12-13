#!/usr/bin/env bash
# Walks through the app on an emulator with 27 sample recipes and records what is drawn on each screen.
set -uo pipefail
PKG=com.afikdanan.FoodfolioProject
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT=native-out
mkdir -p "$OUT"

shot() { # shot <name>: screenshot + accessibility tree + native view tree
  adb exec-out screencap -p > "$OUT/$1.png"
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 && adb pull /sdcard/ui.xml "$OUT/$1.xml" > /dev/null
  adb shell dumpsys activity "$PKG" > "$OUT/$1.views.txt" 2>&1
}
tap() { # tap <xml name> <label>
  local at
  at=$(python3 "$HERE/ui.py" "$OUT/$1.xml" "$2") || { echo "MISSING $2 on $1"; return 1; }
  echo "tap $2 at $at"
  adb shell input tap $at
}
launch() { adb shell am force-stop "$PKG"; adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > /dev/null; sleep "${1:-12}"; }

curl -fsSL "$APK_URL" -o app.apk
# Put this checkout's JavaScript into the APK (native code stays as built), so a JS change is checked without a full build.
if [ "${USE_LOCAL_JS:-false}" = "true" ]; then
  mkdir -p swap/assets
  npx expo export:embed --platform android --dev false --entry-file node_modules/expo/AppEntry.js \
    --bundle-output swap/assets/index.android.bundle --assets-dest swap/res || exit 1
  (cd swap && zip -q -0 ../app.apk assets/index.android.bundle)
  zip -q -d app.apk 'META-INF/*.SF' 'META-INF/*.RSA' 'META-INF/*.MF' || true
  TOOLS=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
  "$TOOLS/zipalign" -p -f 4 app.apk aligned.apk && mv aligned.apk app.apk
  keytool -genkeypair -keystore test.jks -storepass android -keypass android -alias test -dname CN=test -keyalg RSA -validity 30 2> /dev/null
  "$TOOLS/apksigner" sign --ks test.jks --ks-pass pass:android app.apk || exit 1
fi
adb root; adb wait-for-device; sleep 2
adb shell wm size 640x1280; adb shell wm density 260 # the default 320x640 device as a 393 dp wide phone
adb install -r -g app.apk
adb logcat -c

launch 25; shot 01-home-first-launch
launch; shot 02-home-empty

DB=/data/data/$PKG/files/SQLite
adb shell am force-stop "$PKG"; sleep 1
mkdir -p db && adb pull "$DB/." db/
python3 "$HERE/seed.py" db/recipes.db 27 && python3 -c "import sqlite3;c=sqlite3.connect('db/recipes.db');c.execute('PRAGMA wal_checkpoint(TRUNCATE)');c.close()"
OWNER=$(adb shell stat -c %u:%g "$DB/recipes.db" | tr -d '\r')
adb shell "rm -f $DB/recipes.db-wal $DB/recipes.db-shm"
adb push db/recipes.db "$DB/recipes.db"; adb shell "chown $OWNER $DB/recipes.db; restorecon $DB/recipes.db"

launch; shot 04-home-27
# go <from> <label> <to>: tap a label on one captured screen, wait, and capture the next one
go() { tap "$1" "$2" && sleep "${4:-3}" && shot "$3"; }
back() { adb shell input keyevent BACK; sleep 2; }

# cook: pick recipes, then a day, then now
go 04-home-27 "בחר מתכונים לבישול" 05-picker
R=$(grep -o 'content-desc="מתכון לדוגמה [0-9]*"' "$OUT/05-picker.xml" | head -2 | sed 's/content-desc="//;s/"//')
A=$(echo "$R" | sed -n 1p); B=$(echo "$R" | sed -n 2p)
tap 05-picker "$A"; sleep 1; go 05-picker "$B" 06-picked 2
go 06-picked "בוחרים יום" 07-date-sheet; back
go 06-picked "מבשלים עכשיו" 08-cook-plan 4
go 08-cook-plan "מתחילים לבשל" 09-cooking 4

# the other screens, each from a fresh start
launch; shot 10-home
go 10-home "מתכונים" 11-all-recipes
go 11-all-recipes "תכנון" 12-meal-plan
go 12-meal-plan "יום בישול" 13-cooking-day 4
launch; go 10-home "קניות" 14-shopping
go 10-home "הוספת מתכון" 15-add-menu
go 15-add-menu "מקישור" 16-add-link
launch; go 10-home "הגדרות" 17-settings
launch; go 10-home "$(grep -o 'content-desc="מתכון לדוגמה [^"]*"' "$OUT/10-home.xml" | head -1 | sed 's/content-desc="//;s/"//')" 18-recipe

# drag-to-close: a real finger swipe (adb input swipe) from the middle of each card, then check the card is gone.
# A card that never opened is reported as DRAG NOT RUN, never as a pass.
center() { python3 "$HERE/ui.py" "$OUT/$1.xml" "$2" ${3:-}; } # center <xml name> <label> [min_y] -> "x y"
swipe_down() { # swipe_down <x> <y> <dy>: a slow, long drag straight down
  local end=$(( $2 + $3 )); [ "$end" -gt 1270 ] && end=1270 # stay on the 1280px screen
  adb shell input swipe "$1" "$2" "$1" "$end" 700; sleep 2
}
drag_check() { # drag_check <open shot> <label on the card> <x> <y> <dy> <after shot>
  if ! center "$1" "$2" > /dev/null 2>&1; then echo "DRAG NOT RUN: '$2' never opened on $1"; return 1; fi
  swipe_down "$3" "$4" "$5"; shot "$6"
  if center "$6" "$2" > /dev/null 2>&1; then echo "DRAG FAIL: '$2' still on $6"; else echo "DRAG OK: '$2' closed on $6"; fi
}
launch; shot 20-home
go 20-home "הוספת מתכון" 21-add-menu
read X Y < <(center 21-add-menu "מקישור") && drag_check 21-add-menu "מקישור" "$X" "$Y" 450 22-add-menu-dragged
launch; go 20-home "$(grep -o 'content-desc="מתכון לדוגמה [^"]*"' "$OUT/20-home.xml" | head -1 | sed 's/content-desc="//;s/"//')" 23-recipe
# the button reads "ערכים תזונתיים" once a recipe has an estimate, "הערכת ערכים תזונתיים" before
go 23-recipe "ערכים תזונתיים" 24-nutrition || go 23-recipe "הערכת ערכים תזונתיים" 24-nutrition
read X Y < <(center 24-nutrition "ערכים תזונתיים · הערכה") && drag_check 24-nutrition "ערכים תזונתיים · הערכה" "$X" "$(( Y + 60 ))" 450 25-nutrition-dragged \
  || echo "DRAG NOT RUN: nutrition card never opened"
# a fresh, unscrolled recipe page: the link is on screen, and a nutrition card left open cannot cover it
launch; go 20-home "$(grep -o 'content-desc="מתכון לדוגמה [^"]*"' "$OUT/20-home.xml" | head -1 | sed 's/content-desc="//;s/"//')" 26-recipe
go 26-recipe "+ לרשימת הקניות" 27-add-sheet
# start on the sheet's first ingredient row (below its subtitle, so not the same name on the page behind), not the top strip
read X Y < <(center 27-add-sheet "בחרו אילו מרכיבים להוסיף") && read IX IY < <(center 27-add-sheet "עגבניות" "$Y") \
  && echo "add-sheet swipe from $IX $IY" && drag_check 27-add-sheet "בחרו אילו מרכיבים להוסיף" "$IX" "$IY" 450 28-add-sheet-dragged \
  || echo "DRAG NOT RUN: add-to-list sheet never opened"
# the same sheet again, dragged by its title (plain text, nothing tappable under the finger)
go 28-add-sheet-dragged "+ לרשימת הקניות" 29-add-sheet-again
read TX TY < <(center 29-add-sheet-again "הוספה לרשימת הקניות") \
  && drag_check 29-add-sheet-again "הוספה לרשימת הקניות" "$TX" "$TY" 450 30-add-sheet-title-dragged \
  || echo "DRAG NOT RUN: add-to-list sheet did not reopen"

adb logcat -d > "$OUT/logcat.txt"
grep -E " E (ReactNative|AndroidRuntime)|FATAL|ReactNativeJS.*([Ee]rror|[Ww]arn)" "$OUT/logcat.txt" | tail -40
ls "$OUT"
