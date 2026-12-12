#!/usr/bin/env bash
# Opens the recipe picker from Home on an emulator, with no recipes and with 27, and records what is drawn.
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
adb root; adb wait-for-device; sleep 2
adb shell wm size 1080x2424; adb shell wm density 440
adb install -r -g app.apk
adb logcat -c

launch 25; shot 01-home-first-launch
launch; shot 02-home-empty
tap 02-home-empty "בחר מתכונים לבישול" && sleep 4 && shot 03-picker-empty

DB=/data/data/$PKG/files/SQLite
adb shell am force-stop "$PKG"; sleep 1
mkdir -p db && adb pull "$DB/." db/
python3 "$HERE/seed.py" db/recipes.db 27 && python3 -c "import sqlite3;c=sqlite3.connect('db/recipes.db');c.execute('PRAGMA wal_checkpoint(TRUNCATE)');c.close()"
OWNER=$(adb shell stat -c %u:%g "$DB/recipes.db" | tr -d '\r')
adb shell "rm -f $DB/recipes.db-wal $DB/recipes.db-shm"
adb push db/recipes.db "$DB/recipes.db"; adb shell "chown $OWNER $DB/recipes.db; restorecon $DB/recipes.db"

launch; shot 04-home-27
tap 04-home-27 "בחר מתכונים לבישול" && sleep 4 && shot 05-picker-27
sleep 5; shot 06-picker-27-later
adb logcat -d > "$OUT/logcat.txt"
grep -iE "ReactNative|FATAL|AndroidRuntime" "$OUT/logcat.txt" | tail -60
ls -la "$OUT"
