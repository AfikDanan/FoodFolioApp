# Background share import (AFI-20)

A link shared into FoodFolio (Instagram, TikTok, any site) is imported in the background, with no review step.
The person stays in the app they shared from (Android) and gets one notification per share.
Photos, PDFs and plain text keep the Add Recipe review flow.

## Flow

1. `ShareHandler` (App.js) gets the share. A link calls `enqueueShare({ url, text })` (util/importQueue.js).
2. It asks for notification permission (first share), then:
   - Android: a toast "FoodFolio שומרת את המתכון ברקע" and `moveToBack()` (local module `modules/foodfolio-app-task`,
     JS wrapper util/appTask.js). Without the native module (Expo Go, older build) it behaves like iOS.
   - iOS: the app opens on Home with the toast "שומרים את המתכון ברקע" (a link already saved opens that recipe).
3. The queue imports the jobs one at a time. The Instagram caption is read by the one hidden WebView of the app
   (components/CaptionReaderHost.js, util/captionReading.js); other links go to the API (util/importLink.js).
4. The recipe is saved as it came back (`saveImportedRecipe`), the job is deleted and a notification is shown.
5. Home "נוספו לאחרונה" shows a row only for jobs in progress (pending / running). Failed jobs are never shown on Home or
   the recipes screens: we are a positive app, and the failure notification is the only place to retry or enter the recipe manually.

## Queue states (table `import_queue`)

| Status | Meaning |
| --- | --- |
| pending | waiting for its turn |
| running | being imported; a job found `running` at the start of a run belongs to a killed app and goes back to pending |
| failed | kept (hidden) with an `error` code until the person retries or removes it from the notification, or 7 days pass |

Saved jobs are deleted. Failed jobs older than `FAILED_KEEP_DAYS` = 7 (by `created_at`) are deleted at the start of the first
run after the app starts, so hidden failures do not pile up. Rules:

- A link already saved as a recipe (same source) adds no job; the "המתכון כבר אצלכם" notification is shown.
- The same link shared again while pending/running is one job (Android may deliver a share twice). A failed job shared again is retried.
- `network` / `timeout`: attempts + 1; under 3 attempts the job goes back to pending and the run stops (retried on the next
  app start, foreground or share); the third failure marks it failed.
- `rate-limited` and every other error: failed at once. A TikTok/Instagram link with `no-recipe` fails as `social-no-recipe`.
- The queue runs at app start (after the database is ready), when the app becomes active, and on every share.

## Notifications (util/importAlerts.js, Android channel "imports" = "ייבוא מתכונים")

| Case | Title | Body | Data |
| --- | --- | --- | --- |
| saved | המתכון נשמר | ״{title}״ נוסף לספר המתכונים. | recipeId |
| failed | לא הצלחנו לשמור את המתכון | {error title}. אפשר לנסות שוב או להוסיף אותו ידנית. | jobId; actions "נסו שוב", "הוספה ידנית" |
| already saved | המתכון כבר אצלכם | ״{title}״ כבר שמור בספר המתכונים, לא נשמר עותק נוסף. | recipeId |

Taps (components/NotificationRouter.js, util/notificationRoutes.js): a recipe opens its page; "נסו שוב" retries and shows Home;
"הוספה ידנית" opens Add Recipe with the link and text filled in and removes the job; a plain tap on a failure opens Home with the failed sheet
(retry / manual / remove) over it. If the job no longer exists (removed, or deleted after 7 days), the tap just shows Home with no sheet,
and "הוספה ידנית" falls back to Home.

## Limits

- iOS has no way to return to the source app: the share extension opens FoodFolio.
- On Android, JS timers are paused while the app is in the background. The import does not depend on them (network replies arrive
  through native callbacks), but the 25 s time limit of the caption WebView and the retry waits only count while the app runs.
  If Android freezes the process mid-import, the job stays `running` and is recovered at the next start.
- Notifications need permission; without it the import still happens, and a saved recipe shows on Home. A failure is then not shown anywhere until the job is deleted.
