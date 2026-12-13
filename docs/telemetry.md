# Anonymous usage telemetry

FoodFolio sends a small set of anonymous usage events to PostHog Cloud (US) so we can see how the app is used: which import ways work, whether people cook, and later whether they subscribe. It is a thin JS client in `util/telemetry.js` (no SDK, no native module). It is the only code that talks to PostHog.

## Consent gate

Nothing is queued or sent until the person approves the current privacy policy version (`prefs.privacyConsent`, see `util/privacyConsent.js` and `constants/privacyPolicy.js`). `App.js` calls `initTelemetry()` at start only when consent exists, otherwise right after the person accepts on the consent screen, so `app_installed` and `app_opened` are sent after consent and never before. `active()` in `util/telemetry.js` also checks consent, so a raised `POLICY_VERSION` pauses telemetry until the new version is approved. The consent screen has the usage-data switch (the same as `prefs.telemetry`). The anonymous id is shown in Settings so a person can ask for their usage data to be deleted.

## What is sent

Every event carries these properties: `$process_person_profile: false` (no person profile), `$geoip_disable: true`, `$lib: "foodfolio-rn"`, `app_version`, `platform`, `locale`, plus a random `distinct_id` (stored in the local `app_meta` table under `telemetry_id`; it is not the install id and is not linked to anything else).

| Event | When | Props |
| --- | --- | --- |
| `app_installed` | First run only, when the id is created | none |
| `app_opened` | App start | none |
| `screen_viewed` | The visible screen changes | `screen` (route name) |
| `import_started` | An import begins | `source`: link, instagram, text, image, pdf, share |
| `import_succeeded` | An import returned recipes | `source`, `recipe_count` |
| `import_failed` | An import failed | `source`, `error` (error code: cancelled, timeout, no-recipe, social-no-recipe, ...) |
| `recipe_added_manually` | A recipe typed by hand was saved | none |
| `cook_session_started` | Cooking begins | `recipe_count`, `mode` (now, by, single), `from_plan` |
| `cook_session_completed` | A cooking run finishes (once per run) | `recipe_count` |
| `cook_prep_started` | The combined prep list opens | `item_count` |
| `cook_prep_finished` | Prep ends, with "מוכן" or "לדלג" | `item_count`, `skipped` |
| `feature_used` | A feature is used | `feature`: shopping_list_share, meal_plan_cook, nutrition, pdf_export, plan_cook_day |
| `paywall_viewed` | Paywall shown (not built yet) | free-form flags |
| `trial_started` | Trial started (not built yet) | free-form flags |
| `subscription_started` | Subscription started (not built yet) | free-form flags |

The paywall helpers `trackPaywallViewed`, `trackTrialStarted`, `trackSubscriptionStarted` exist in `util/telemetry.js`; call them from the paywall when it is built.

## What is never sent

Recipe titles, ingredients, steps, categories, links, pasted text, names, shopping items, diet or allergy settings, contacts, location, advertising ids. The client drops any prop that is not a string/number/boolean, any string longer than 40 characters, and the keys `title`, `name`, `url`, `text`, `ingredients`, `steps`, `sourceUrl`. New events must keep to small flags, counts and fixed codes.

## Behavior

- Events are queued in memory and sent in one POST to `https://us.i.posthog.com/batch/` when 20 are queued, every 30 seconds while the app is active, and when the app goes to the background. On failure at most 100 events are kept (oldest dropped); nothing is written to disk.
- It is a complete no-op (no network, no id) when the key is empty, in tests, on web, or when the person switched it off in Settings > Privacy ("שיתוף נתוני שימוש אנונימיים", on by default, saved as `prefs.telemetry`). Switching it off drops the queue.
- It never throws.

## Setting the key

Use the PostHog project API key (`phc_...`, write-only) as `EXPO_PUBLIC_POSTHOG_KEY`. Do not commit it to the repo if you would rather keep it out of history; EAS env or a local `.env` both work.

- Locally: add `EXPO_PUBLIC_POSTHOG_KEY=phc_...` to `.env`.
- Builds: add `"EXPO_PUBLIC_POSTHOG_KEY": "phc_..."` under `env` of the `apk`, `development` and `production` profiles in `eas.json` (next to `EXPO_PUBLIC_API_URL`), or set it as an EAS environment variable.

With no key the app sends nothing.

## PostHog project settings

- Cloud region: US (`us.i.posthog.com`), chosen by Bar 2026-12-13. The privacy policy says US; keep them in sync.
- Project settings > "Discard client IP data": on.
- Session replay: off. Autocapture: not applicable (the client sends only the events above). Surveys, heatmaps, error tracking: off.
- Person profiles are not created (`$process_person_profile: false`).

## Store privacy labels

- Apple App Store: Data collected = Usage Data > Product Interaction. Not linked to the user. Not used for tracking.
- Google Play Data safety: Data collected = App activity (app interactions). Not shared with third parties. Collected anonymously. It is optional for the user (they can switch it off in Settings; it is on by default, so describe it as opt-out).
- Update the privacy policy page to mention anonymous usage statistics and the Settings switch.

## Funnel to build in PostHog

`app_installed` > `import_succeeded` > `cook_session_started` > `cook_session_completed` > `paywall_viewed` > `trial_started` > `subscription_started`

Also useful: `import_failed` broken down by `source` and `error`, and `feature_used` broken down by `feature`.
