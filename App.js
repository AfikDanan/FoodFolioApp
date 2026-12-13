import React, { useEffect, useState } from "react";
import { View, Text, ActivityIndicator, Platform, StyleSheet } from "react-native";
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
import { initTelemetry, trackScreen } from "./util/telemetry";
import { notificationBehavior } from "./util/timerAlerts";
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
import MyTabs from "./components/MyTabs";
import { ToastProvider } from "./components/UI/kit";
import Button from "./components/UI/Button";
import { F, G, T } from "./constants/theme";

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
const navigationRef = createNavigationContainerRef();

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

// Opens Add Recipe with whatever another app shared (a link, or text such as a caption).
function ShareHandler({ ready }) {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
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
      navigationRef.navigate("AddRecipe", { shared: { url, text }, at: Date.now() });
    } else if (pdf) {
      navigationRef.navigate("AddRecipe", { shared: { pdf: fileUri(pdf.path) }, at: Date.now() });
    } else if (images.length) {
      navigationRef.navigate("AddRecipe", { shared: { images }, at: Date.now() });
    } else if (text) {
      navigationRef.navigate("AddRecipe", { shared: { url, text }, at: Date.now() });
    }
    resetShareIntent();
  }, [ready, hasShareIntent, shareIntent, resetShareIntent]);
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
        initTelemetry(); // not awaited: never holds up startup, never throws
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

  return (
    <ShareIntentProvider options={SHARE_INTENT_OPTIONS}>
    <RtlRoot>
    <SafeAreaProvider>
      <ToastProvider>
        <StatusBar style="dark" />
        <NavigatorBoundary onReset={() => setNavReady(false)}>
        <NavigationContainer ref={navigationRef} onReady={() => setNavReady(true)} onStateChange={onNavigationStateChange}>
          <ShareHandler ready={navReady} />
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
