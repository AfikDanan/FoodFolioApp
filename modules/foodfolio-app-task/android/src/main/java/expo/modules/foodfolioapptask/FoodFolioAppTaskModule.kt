package expo.modules.foodfolioapptask

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Sends FoodFolio's task to the back, so the app the person shared from (Instagram, TikTok...) comes to the front again.
class FoodFolioAppTaskModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FoodFolioAppTask")

    // true when there was an activity to move
    Function("moveToBack") {
      appContext.currentActivity?.moveTaskToBack(true) ?: false
    }
  }
}
