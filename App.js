import React, { useEffect, useState } from "react";
import { View, Text, ActivityIndicator, Platform, StyleSheet, ToastAndroid } from "react-native";
import { StatusBar } from "expo-status-bar";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import Constants from "expo-constants";
import { ShareIntentProvider, useShareIntentContext } from "expo-share-intent";
import {
  createStackNavigator,
  CardStyleInterpolators,
} from "@react-navigation/stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import {
  Heebo_300Light,
  Heebo_400Regular,
  Heebo_500Medium,
  Heebo_600SemiBold,
  Heebo_700Bold,
  Heebo_900Black,
} from "@expo-google-fonts/heebo";
import { initDB } from "./util/database";
import { splitShared } from "./util/share";
import { loadShoppingList } from "./util/shopping";
import { loadMeals } from "./util/mealSettings";
import { loadPrefs } from "./util/prefs";
import { needsConsent } from "./util/privacyConsent";
import { initTelemetry, trackScreen } from "./util/telemetry";
import { notificationBehavior } from "./util/timerAlerts";
import { enqueueShare, startImportQueue } from "./util/importQueue";
import { askImportPermission } from "./util/importAlerts";
import { moveToBack } from "./util/appTask";
import NotificationRouter from "./components/NotificationRouter";
import * as Notifications from "expo-notifications";
import { I18nManager } from "react-native";
import EditRecipeScreen from "./screens/EditRecipeScreen";
import RecipeDetailScreen from "./screens/RecipeDetailScreen";
import CookingModeScreen from "./screens/CookingModeScreen";
import CookTogetherScreen from "./screens/CookTogetherScreen";
import QuickCookScreen from "./screens/QuickCookScreen";
import AddRecipeScreen from "./screens/AddRecipeScreen";
import AddCategoryScreen from "./screens/AddCategory/AddCategoryScreen";
import SettingsScreen from "./screens/SettingsScreen";
import PrivacyPolicyScreen from "./screens/PrivacyPolicyScreen";
import PrivacyConsent from "./components/PrivacyConsent";
import MyTabs from "./components/MyTabs";
import { ToastProvider, useToast } from "./components/UI/kit";
import Button from "./components/UI/Button";
import { F, G, T } from "./constants/theme";
import { READ_INSTAGRAM_IN_WEBVIEW } from "./constants/config";

// The one hidden WebView that reads Instagram captions (native only; the module is not loaded when the feature is off).
const CaptionReaderHost = Platform.OS !== "web" && READ_INSTAGRAM_IN_WEBVIEW ? require("./components/CaptionReaderHost").default : null;

I18nManager.forceRTL(true);
I18nManager.allowRTL(true);

// forceRTL is native-only; on web the direction comes from the document.
const RtlRoot = Platform.OS === "web" ? (props) => (
        <View dir="rtl" style={{ flex: 1, maxWidth: 430, marginLeft: "auto", marginRight: "auto" }} {...props} />
      ) : React.Fragment;
if (Platform.OS === "web") {
  document.documentElement.setAttribute("dir", "rtl");
  document.documentElement.setAttribute("lang", "he");
}

// Show the cooking reminder (and ring a finished timer) even while the app is open (no-op on web).
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => notificationBehavior(notification),
  });
}

const Stack = createStackNavigator();
export const navigationRef = createNavigationContainerRef();

// Report each screen the person lands on, once per change of screen.
let lastScreen = null;
const onNavigationStateChange = () => {
  const name = navigationRef.getCurrentRoute()?.name;
  if (name && name !== lastScreen) {
    lastScreen = name;
    trackScreen(name);
  }
};

// Expo Go has no native share module; only a development/production build does.
const SHARE_INTENT_OPTIONS = { disabled: Constants.appOwnership === "expo" || Platform.OS === "web" };

const fileUri = (path) => (/^[a-z]+:\/\//i.test(path) ? path : `file://${path}`);

// Whatever another app shared. A link is imported in the background (the person stays in the app they shared from);
// a PDF, screenshots or plain text open Add Recipe for a look before saving.
export function ShareHandler({ ready }) {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const toast = useToast();

  const importInBackground = async ({ url, text }) => {
    let result = null;
    // Ask first: the queue imports at once, and a notification that finishes while the prompt is open would be dropped.
    await askImportPermission();
    try {
      result = await enqueueShare({ url, text });
    } catch (e) {
      console.warn("Could not queue the shared link:", e);
      navigationRef.navigate("AddRecipe", { shared: { url, text }, at: Date.now() });
      return;
    }
    if (Platform.OS === "android" && moveToBack()) {
      // moved already; the toast is the only thing that shows over the app they return to
      ToastAndroid.show("FoodFolio שומרת את המתכון ברקע", ToastAndroid.SHORT);
      return;
    }
    // iOS, or a build without the native module: the app stays open, so show where it is going
    if (result.status === "duplicate") {
      navigationRef.navigate("RecipeDisplay", { recipeId: result.recipeId });
    } else {
      navigationRef.navigate("Home");
      toast("שומרים את המתכון ברקע");
    }
  };

  useEffect(() => {
    if (!ready || !hasShareIntent) return;
    // Keep the text that came with a link: for Instagram and TikTok it is often
    // the caption, which is where the recipe is written.
    // A PDF (FoodFolio's own recipe book, or any recipe PDF) is imported as a file.
    const pdf = (shareIntent?.files || []).find(
      (f) => f?.mimeType === "application/pdf" || /\.pdf$/i.test(f?.fileName || f?.path || "")
    );
    // Screenshots of a post (or a photo of a recipe page), up to 4.
    const images = (shareIntent?.files || [])
      .filter((f) => /^image\//i.test(f?.mimeType || ""))
      .map((f) => fileUri(f.path))
      .slice(0, 4);
    const { url, text } = splitShared(shareIntent || {});
    // A link wins over images: some apps attach a preview picture to a shared
    // post, and the post (with its caption) is what the person meant to share.
    if (url) {
      importInBackground({ url, text });
    } else if (pdf) {
      navigationRef.navigate("AddRecipe", { shared: { pdf: fileUri(pdf.path) }, at: Date.now() });
    } else if (images.length) {
      navigationRef.navigate("AddRecipe", { shared: { images }, at: Date.now() });
    } else if (text) {
      navigationRef.navigate("AddRecipe", { shared: { url, text }, at: Date.now() });
    }
    resetShareIntent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, hasShareIntent, shareIntent, resetShareIntent]);
  return null;
}

// Imports the queued links at start and whenever the app comes back to the front.
function ImportQueueRunner() {
  useEffect(() => startImportQueue(), []);
  return null;
}

const headerOptions = {
  headerStyle: { backgroundColor: G.bg, elevation: 0, shadowOpacity: 0 },
  headerTintColor: G.label,
  headerTitleStyle: { fontFamily: F.display700, fontSize: 20 },
  headerTitleAlign: "center",
  headerBackButtonDisplayMode: "minimal",
  cardStyle: { backgroundColor: G.bg },
};

// A short message with one button: used when startup fails and when a screen crashes.
function Problem({ message, action, onPress }) {
  return (
    <View style={styles.center}>
      <Text style={styles.problemText}>{message}</Text>
      <Button title={action} onPress={onPress} />
    </View>
  );
}

// A crash inside a screen shows this instead of a white screen; the button starts the navigator over at Home.
export class NavigatorBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error) {
    console.warn("Screen crashed:", error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Problem
        message="משהו השתבש"
        action="חזרה להתחלה"
        onPress={() => {
          this.setState({ failed: false });
          this.props.onReset?.();
        }}
      />
    );
  }
}

export default function App() {
  const [dbInitialized, setDbInitialized] = useState(false);
  const [startupFailed, setStartupFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [navReady, setNavReady] = useState(false);
  // Until the current privacy policy is approved the consent screen replaces the app, and nothing is sent anywhere.
  const [consentNeeded, setConsentNeeded] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    Heebo_300Light,
    Heebo_400Regular,
    Heebo_500Medium,
    Heebo_600SemiBold,
    Heebo_700Bold,
    Heebo_900Black,
  });

  useEffect(() => {
    async function loadResourcesAndDataAsync() {
      try {
        await initDB();
        // The browser preview uses an in-memory database, so start it with samples.
        if (Platform.OS === "web" && __DEV__) {
          const { seedSampleData } = await import("./util/devSeed");
          const { fetchAllRecipes } = await import("./util/database");
          if (!(await fetchAllRecipes())?.length) await seedSampleData();
        }
        await loadShoppingList(); // primes the cart badge
        await loadMeals();
        await loadPrefs();
        const needed = needsConsent();
        if (!needed) initTelemetry(); // not awaited: never holds up startup, never throws
        setConsentNeeded(needed);
        setDbInitialized(true);
      } catch (e) {
        console.warn("Application setup failed:", e);
        setStartupFailed(true);
      }
    }

    loadResourcesAndDataAsync();
  }, [attempt]);

  const retry = () => {
    setStartupFailed(false);
    setAttempt((n) => n + 1);
  };

  if (startupFailed) {
    return <Problem message="לא הצלחנו לפתוח את האפליקציה" action="ניסיון חוזר" onPress={retry} />;
  }

  // If only the fonts fail, carry on with the system fonts rather than waiting forever.
  if (!dbInitialized || !(fontsLoaded || fontError)) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={G.primary} />
        <Text style={{ marginTop: 10, color: G.label2 }}>טוען...</Text>
      </View>
    );
  }

  // The shared-link provider stays mounted, so a share that arrives now is held until the person approves.
  if (consentNeeded) {
    return (
      <ShareIntentProvider options={SHARE_INTENT_OPTIONS}>
      <RtlRoot>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <PrivacyConsent
          onAccepted={() => {
            setConsentNeeded(false);
            initTelemetry();
          }}
        />
      </SafeAreaProvider>
      </RtlRoot>
      </ShareIntentProvider>
    );
  }

  return (
    <ShareIntentProvider options={SHARE_INTENT_OPTIONS}>
    <RtlRoot>
    <SafeAreaProvider>
      <ToastProvider>
        <StatusBar style="dark" />
        <ImportQueueRunner />
        {CaptionReaderHost ? <CaptionReaderHost /> : null}
        <NavigatorBoundary onReset={() => setNavReady(false)}>
        <NavigationContainer ref={navigationRef} onReady={() => setNavReady(true)} onStateChange={onNavigationStateChange}>
          <ShareHandler ready={navReady} />
          <NotificationRouter ready={navReady} nav={navigationRef} />
          <Stack.Navigator
            initialRouteName="Home"
            screenOptions={headerOptions}
          >
            <Stack.Screen
              name="Home"
              component={MyTabs}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="RecipeDisplay"
              component={RecipeDetailScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="CookingMode"
              component={CookingModeScreen}
              options={{
                headerShown: false,
                cardStyle: { backgroundColor: G.cookBg },
              }}
            />
            <Stack.Screen name="QuickCook" component={QuickCookScreen} options={{ headerShown: false }} />
            <Stack.Screen
              name="CookTogether"
              component={CookTogetherScreen}
              options={{
                headerShown: false,
                cardStyle: { backgroundColor: G.cookBg },
              }}
            />
            <Stack.Screen
              name="AddRecipe"
              component={AddRecipeScreen}
              options={{
                headerShown: false,
                presentation: "modal",
                // swipe down to close; on Android the stack leaves gestures off unless they are asked for. The swipe is a normal
                // removal, so AddRecipeScreen's beforeRemove (discard confirm for an unsaved draft) still runs
                gestureEnabled: true,
                gestureDirection: "vertical",
                // iOS shows a card over the page; on Android that left a black band behind the status bar
                cardStyleInterpolator:
                  Platform.OS === "ios" ? CardStyleInterpolators.forModalPresentationIOS : CardStyleInterpolators.forVerticalIOS,
              }}
            />
            <Stack.Screen
              name="EditRecipe"
              component={EditRecipeScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="AddCategory"
              component={AddCategoryScreen}
              options={{ title: "קטגוריה חדשה" }}
            />
            <Stack.Screen
              name="Settings"
              component={SettingsScreen}
              options={{ title: "הגדרות" }}
            />
            <Stack.Screen
              name="PrivacyPolicy"
              component={PrivacyPolicyScreen}
              options={{ title: "מדיניות פרטיות" }}
            />
          </Stack.Navigator>
        </NavigationContainer>
        </NavigatorBoundary>
      </ToastProvider>
    </SafeAreaProvider>
    </RtlRoot>
    </ShareIntentProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24, backgroundColor: G.bg },
  problemText: { ...T.subhead, textAlign: "center" },
});
