// Every anonymous usage event the app can send (see util/telemetry.js and docs/telemetry.md).
export const EVENTS = {
  app_installed: "app_installed",
  app_opened: "app_opened",
  screen_viewed: "screen_viewed",
  import_started: "import_started",
  import_succeeded: "import_succeeded",
  import_failed: "import_failed",
  recipe_added_manually: "recipe_added_manually",
  cook_session_started: "cook_session_started",
  cook_session_completed: "cook_session_completed",
  cook_prep_started: "cook_prep_started",
  cook_prep_finished: "cook_prep_finished",
  feature_used: "feature_used",
  paywall_viewed: "paywall_viewed",
  trial_started: "trial_started",
  subscription_started: "subscription_started",
};
