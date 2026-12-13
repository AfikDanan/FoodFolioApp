import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Image,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
  StyleSheet,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ExpoImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  fetchAllCategories,
  fetchAllRecipesWithCategories,
  insertRecipeWithCategories,
} from "../util/database";
import {
  importFromUrl,
  importFromImages,
  importFromPdf,
  MAX_SCREENSHOTS,
  importFromText,
  toDraft,
  normalizeUrl,
  sameSource,
} from "../util/importRecipe";
import { isSocialUrl } from "../util/share";
import { track } from "../util/telemetry";
import { EVENTS } from "../constants/telemetryEvents";
import { count } from "../util/hebrew";
import ScreenStatusBar from "../components/ScreenStatusBar";
import {
  displayUnit,
  formatQty,
  ingredientGroups,
  parseIngredientLine,
  textToIngredients,
  parseQty,
  stepsToObject,
  tintFor,
} from "../util/recipeUtils";
import {
  RoundButton,
  Segmented,
  Chip,
  Checkbox,
  DepartmentIcon,
  useToast,
} from "../components/UI/kit";
import Button from "../components/UI/Button";
import { F, G, SCREEN_PAD } from "../constants/theme";
import { READ_INSTAGRAM_IN_WEBVIEW } from "../constants/config";

// Loaded only when the feature is on, so switching the flag off never touches the native module.
const CaptionReader = READ_INSTAGRAM_IN_WEBVIEW ? require("../components/CaptionReader").default : null;

// Screens of a cooking session that is running: saving a recipe must not close them.
const COOK_ROUTES = ["CookTogether", "CookingMode"];

// Asks before an unsaved draft is thrown away.
const confirmDiscard = (message, confirmLabel, onConfirm) =>
  Alert.alert("לזרוק את הטיוטה?", message, [
    { text: "להמשיך לערוך", style: "cancel" },
    { text: confirmLabel, style: "destructive", onPress: onConfirm },
  ]);

const SOCIAL_ERRORS = ["needs-caption", "social-no-recipe"];

const STAGES = [
  "קורא את התוכן",
  "מחלץ מרכיבים והוראות",
  "ממיר יחידות ומשייך מחלקות בסופר",
  "מכין את המתכון לבדיקה",
];

const TITLES = {
  form: "מתכון חדש",
  importing: "רגע…",
  review: "בדיקה לפני שמירה",
  multi: "מתכונים מהקובץ",
  error: "לא זוהה מתכון",
};

const ERRORS = {
  "no-recipe": { title: "לא זוהה מתכון", sub: "אפשר לנסות שוב, או להזין את המתכון ידנית." },
  "rate-limited": { title: "הגעתם למגבלת הייבוא להיום", sub: "אפשר להזין את המתכון ידנית, או לנסות שוב מחר." },
  "fetch-blocked": {
    title: "האתר לא מאפשר קריאה אוטומטית",
    sub: "אפשר להעתיק את טקסט המתכון מהאתר ולהדביק אותו כאן, או לצלם מסך ולייבא כתמונה.",
  },
  "needs-caption": {
    title: "לא הצלחנו לקרוא את הפוסט",
    sub: "כנראה שזה פוסט מחשבון פרטי: גם אם אתם עוקבים אחריו, FoodFolio לא רואה אותו. צלמו מסך של הפוסט אחרי שפתחתם את הכיתוב המלא (״עוד״), ובחרו כאן את צילומי המסך, עד " + MAX_SCREENSHOTS + ".",
  },
  "social-no-recipe": {
    title: "לא מצאנו מתכון בטקסט של הפוסט",
    sub: "לפעמים המתכון נמצא בתגובות או בסרטון עצמו. צלמו מסך של המקום שבו הוא כתוב ובחרו כאן את צילומי המסך.",
  },
  "bad-file": {
    title: "לא הצלחנו לקרוא את הקובץ",
    sub: "אפשר לשתף לכאן קובץ PDF של מתכונים. אם זה PDF סרוק, צלמו אותו ויבאו כתמונה.",
  },
  "too-large": {
    title: "הקובץ גדול מדי",
    sub: "אפשר לשתף פחות מתכונים בכל פעם, או לייבא את המתכון כתמונה.",
  },
  network: { title: "אין חיבור לשרת", sub: "בדקו את החיבור לאינטרנט ונסו שוב." },
  timeout: {
    title: "השרת לא הגיב בזמן",
    sub: "הייבוא לוקח יותר מדי זמן. אפשר לנסות שוב, או להדביק רק את טקסט המתכון.",
  },
  "bad-request": {
    title: "לא הצלחנו לקרוא את הקישור או הטקסט",
    sub: "בדקו שהקישור מלא ושהטקסט הוא מתכון, ונסו שוב.",
  },
  "text-too-long": {
    title: "הטקסט ארוך מדי",
    sub: "אפשר להדביק עד 30,000 תווים. כדאי להדביק רק את המתכון עצמו.",
  },
  failed: { title: "הייבוא נכשל", sub: "משהו השתבש בצד שלנו. אפשר לנסות שוב, או להזין ידנית." },
};

function AddRecipeScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [tab, setTab] = useState("link");
  const [phase, setPhase] = useState("form"); // form | importing | review | error
  const [stage, setStage] = useState(0);
  const [url, setUrl] = useState("");
  const [pasted, setPasted] = useState("");
  const [photos, setPhotos] = useState([]);
  const [manual, setManual] = useState({ title: "", ingredients: "", steps: "" });
  const [draft, setDraft] = useState(null);
  // Several recipes from one PDF: the drafts and which of them to save.
  const [drafts, setDrafts] = useState([]);
  const [keep, setKeep] = useState(new Set());
  const [categories, setCategories] = useState([]);
  const [categoryId, setCategoryId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errorCode, setErrorCode] = useState(null);
  const stageTimer = useRef(null);
  // Only the latest import may show its result; the running one can be cancelled.
  const requestId = useRef(0);
  const abortRef = useRef(null);
  const savedRef = useRef(false);
  const savingRef = useRef(false); // a ref, so a second tap while checking for duplicates is ignored

  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const handledShare = useRef(null);

  // Instagram never shows a server its caption, so read the post in a hidden WebView on
  // the phone first (see CaptionReader). Detecting the host here, not from an API error,
  // also works against an API that has not been redeployed.
  const [readerUrl, setReaderUrl] = useState(null);
  const addedFrom = useRef(null); // how the recipe under review was made, for usage stats
  const readerDone = useRef(null);
  const readCaption = (u) =>
    new Promise((resolve) => {
      readerDone.current = resolve;
      setReaderUrl(u);
    });
  const finishReader = (text) => {
    setReaderUrl(null);
    readerDone.current?.(text);
    readerDone.current = null;
  };
  const importLink = async (link, names, text = "", opts) => {
    if (CaptionReader && /^https?:\/\/([\w-]+\.)?instagram\.com\//i.test(link)) {
      const caption = await readCaption(link);
      if (caption) return importFromText(caption, names, opts);
    }
    return importFromUrl(link, names, text, opts);
  };

  // Work that would be lost if the screen closed: a draft under review, or a manual one being typed.
  const hasDraft =
    phase === "review" ||
    phase === "multi" ||
    (phase === "form" && tab === "manual" && !!(manual.title + manual.ingredients + manual.steps).trim());
  const dirtyRef = useRef(false);
  dirtyRef.current = hasDraft;

  // Back button, swipe and the close button all end here.
  useEffect(
    () =>
      navigation.addListener?.("beforeRemove", (e) => {
        if (!dirtyRef.current || savedRef.current) return;
        e.preventDefault();
        confirmDiscard("יש כאן מתכון שעוד לא נשמר. אם תצאו, הוא יימחק.", "לזרוק", () => {
          dirtyRef.current = false;
          navigation.dispatch(e.data.action);
        });
      }),
    [navigation]
  );

  useEffect(() => {
    fetchAllCategories().then((c) => {
      setCategories(c || []);
      setCategoriesLoaded(true);
    });
    return () => {
      clearInterval(stageTimer.current);
      abortRef.current?.abort();
    };
  }, []);

  // Something was shared into the app (Instagram, TikTok, a browser...): import it right away.
  useEffect(() => {
    const shared = route?.params?.shared;
    const stamp = route?.params?.at;
    if (!shared || !categoriesLoaded || handledShare.current === stamp) return;
    handledShare.current = stamp;
    const names = categories.map((c) => c.name);
    const start = () => {
      if (shared.pdf) {
        runImport((o) => importFromPdf(shared.pdf, names, o), null, { source: "share" });
      } else if (shared.images?.length) {
        setTab("photo");
        setPhotos(shared.images);
        runImport((o) => importFromImages(shared.images, names, o), null, { source: "share" });
      } else if (shared.url) {
        setTab("link");
        setUrl(shared.url);
        setPasted(shared.text || "");
        runImport((o) => importLink(shared.url, names, shared.text, o), shared.url, { source: "share" });
      } else if ((shared.text || "").length >= 20) {
        setTab("link");
        setPasted(shared.text);
        runImport((o) => importFromText(shared.text, names, o), null, { source: "share" });
      }
    };
    if (dirtyRef.current) {
      confirmDiscard("הגיע תוכן חדש לשיתוף. להחליף את המתכון שעוד לא נשמר?", "להחליף", start);
    } else start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.params?.at, categoriesLoaded]);

  // Opened from the + menu: jump straight to the chosen way of adding (link | screenshot | manual | pdf).
  const handledStart = useRef(null);
  useEffect(() => {
    const start = route?.params?.start;
    const stamp = route?.params?.at;
    if (!start || route?.params?.shared || handledStart.current === stamp) return;
    if ((start === "screenshot" || start === "pdf") && !categoriesLoaded) return; // import needs the category names
    handledStart.current = stamp;
    if (start === "manual") resetToForm("manual");
    else if (start === "screenshot" || start === "pdf") {
      setTab(start === "pdf" ? "link" : "photo");
      // wait for the screen transition so the system picker is not dismissed by it (InteractionManager is gone from RN core)
      const timer = setTimeout(() => (start === "pdf" ? importPdfFile() : importScreenshots()), PICKER_DELAY);
      return () => clearTimeout(timer);
    } else resetToForm("link");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.params?.start, route?.params?.at, categoriesLoaded]);

  const canSubmit =
    (tab === "link" && (url.trim().length > 0 || pasted.trim().length >= 20)) ||
    (tab === "photo" && photos.length > 0) ||
    (tab === "manual" && manual.title.trim().length > 0);

  // `fromUrl` is the link being imported, used to word errors for Instagram and TikTok.
  // `fromImages`: the link is only the source of screenshots, not what was read.
  // `source` is what the person used, for the anonymous usage stats: link | instagram | text | image | pdf | share.
  const runImport = async (work, fromUrl = null, { fromImages = false, source = null } = {}) => {
    const kind = source || (fromImages ? "image" : /instagram\.com\//i.test(fromUrl || "") ? "instagram" : fromUrl ? "link" : "text");
    addedFrom.current = kind;
    track(EVENTS.import_started, { source: kind });
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const mine = ++requestId.current;
    const isLatest = () => mine === requestId.current;
    setPhase("importing");
    setStage(0);
    clearInterval(stageTimer.current);
    // Stages are request milestones, not real backend progress: advance while
    // we wait, but never past the last "preparing" stage until the reply lands.
    stageTimer.current = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 2)), 1600);
    try {
      let result = await work({ signal: controller.signal });
      if (!isLatest()) return; // superseded or cancelled: its result is not wanted
      clearInterval(stageTimer.current);
      setStage(STAGES.length);
      if (Array.isArray(result)) {
        if (result.length === 0) throw Object.assign(new Error("empty"), { code: "no-recipe" });
        if (result.length > 1) {
          setDrafts(result);
          setKeep(new Set(result.map((_, i) => i)));
          setPhase("multi");
          track(EVENTS.import_succeeded, { source: kind, recipe_count: result.length });
          return;
        }
        result = result[0];
      }
      track(EVENTS.import_succeeded, { source: kind, recipe_count: 1 });
      setDraft({ ...result, sourceUrl: fromUrl || result.sourceUrl || null });
      const suggested = categories.find((c) => c.name === result.suggestedCategory);
      setCategoryId(suggested ? suggested.id : null);
      setPhase("review");
    } catch (e) {
      if (!isLatest()) return;
      clearInterval(stageTimer.current);
      const code = e.code || "failed";
      // A social post we could read but that holds no recipe usually has it in the
      // video or the comments: the fix is the same as for an unreadable post.
      const shown = !fromImages && isSocialUrl(fromUrl) && code === "no-recipe" ? "social-no-recipe" : code;
      track(EVENTS.import_failed, { source: kind, error: shown });
      setErrorCode(shown);
      setPhase("error");
    }
  };

  const cancelImport = () => {
    requestId.current += 1; // whatever is still running is now ignored
    abortRef.current?.abort();
    clearInterval(stageTimer.current);
    finishReader("");
    resetToForm();
  };

  const submit = async () => {
    if (!canSubmit) return;
    const link = normalizeUrl(url) || null; // a bare "example.com" becomes https://example.com
    if (tab === "link") {
      const names = categories.map((c) => c.name);
      runImport(
        (o) => (link ? importLink(link, names, pasted, o) : importFromText(pasted, names, o)),
        link
      );
    } else if (tab === "photo") {
      runImport((o) => importFromImages(photos, categories.map((c) => c.name), o), link, {
        fromImages: true,
        source: "image",
      });
    } else {
      addedFrom.current = "manual";
      // A line ending with ":" ("לציפוי:") starts a part of the dish.
      const ingredients = textToIngredients(manual.ingredients, parseIngredientLine);
      setDraft(
        toDraft({
          title: manual.title,
          ingredients: ingredients.length
            ? ingredients
            : [{ name: "מרכיב", quantity: 1, unit: "יחידה" }],
          instructions: stepsToObject(manual.steps.split("\n").filter((l) => l.trim())),
          tags: [
            ...(ingredients.some((i) => ["בשר ועוף", "דגים"].includes(i.department))
              ? []
              : ["צמחוני"]),
            ...(ingredients.length > 0 && ingredients.length <= 5 ? ["מהיר"] : []),
          ],
        })
      );
      setPhase("review");
    }
  };

  const pickPhoto = async (fromCamera) => {
    const perm = fromCamera
      ? await ExpoImagePicker.requestCameraPermissionsAsync()
      : await ExpoImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return [];
    const room = MAX_SCREENSHOTS - (fromCamera ? photos.length : 0);
    const result = fromCamera
      ? await ExpoImagePicker.launchCameraAsync({ quality: 0.8 })
      : await ExpoImagePicker.launchImageLibraryAsync({
          quality: 0.8,
          allowsMultipleSelection: true,
          selectionLimit: MAX_SCREENSHOTS,
          orderedSelection: true,
        });
    if (result.canceled) return [];
    const uris = result.assets.map((a) => a.uri);
    // The camera adds a page; the gallery picks the whole set again.
    const next = fromCamera ? [...photos, ...uris].slice(0, MAX_SCREENSHOTS) : uris.slice(0, room);
    setPhotos(next);
    return next;
  };

  const categoryIdFor = (d) => categories.find((c) => c.name === d.suggestedCategory)?.id;

  const saveMany = async () => {
    const chosen = drafts.filter((_, i) => keep.has(i));
    if (!chosen.length || saving) return;
    setSaving(true);
    let saved = 0;
    for (const d of chosen) {
      try {
        const id = categoryIdFor(d);
        await insertRecipeWithCategories({
          title: d.title.trim(),
          ingredients: d.ingredients,
          instructions: stepsToObject(d.steps),
          totalTime: d.totalTime,
          servings: d.servings,
          tags: d.tags,
          fridgeDays: d.fridgeDays,
          estimatedIdx: d.estimatedIdx,
          sourceUrl: d.sourceUrl || null,
          categoryIds: id ? [id] : [],
        });
        saved += 1;
      } catch (e) {
        console.error("Error saving recipe from PDF:", e);
      }
    }
    toast(
      saved === chosen.length
        ? saved === 1 ? "מתכון אחד נשמר" : `${saved} מתכונים נשמרו`
        : `נשמרו ${saved} מתוך ${chosen.length} מתכונים`
    );
    resetKeepingCook({ name: "Home", params: { screen: "All Recipes" } });
  };

  // Replace the stack with Home (+ the saved recipe), but leave a running cooking session on it.
  const resetKeepingCook = (...top) => {
    savedRef.current = true; // saved: closing no longer needs a warning
    const cooking = (navigation.getState?.().routes || []).filter((r) => COOK_ROUTES.includes(r.name));
    const routes = [top[0], ...cooking, ...top.slice(1)];
    navigation.reset({ index: routes.length - 1, routes });
  };

  // A recipe already saved from the same link, if any.
  const findSameSource = async () => {
    if (!draft.sourceUrl) return null;
    try {
      const rows = await fetchAllRecipesWithCategories();
      return rows.find((r) => sameSource(r.source_url, draft.sourceUrl)) || null;
    } catch (e) {
      return null; // the check is a courtesy, never a reason to block saving
    }
  };

  const save = async () => {
    if (!draft.title.trim() || saving || savingRef.current) return;
    savingRef.current = true;
    const same = await findSameSource();
    savingRef.current = false;
    if (!same) return saveDraft();
    Alert.alert("המתכון כבר קיים", `כבר שמרתם מתכון מהקישור הזה: ״${same.title}״.`, [
      { text: "ביטול", style: "cancel" },
      { text: "פתיחת המתכון", onPress: () => navigation.navigate("RecipeDisplay", { recipeId: same.id }) },
      { text: "לשמור בכל זאת", onPress: saveDraft },
    ]);
  };

  const saveDraft = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const id = await insertRecipeWithCategories({
        title: draft.title.trim(),
        ingredients: draft.ingredients,
        instructions: stepsToObject(draft.steps),
        totalTime: draft.totalTime,
        servings: draft.servings,
        tags: draft.tags,
        fridgeDays: draft.fridgeDays,
        estimatedIdx: draft.estimatedIdx,
        sourceUrl: draft.sourceUrl || null,
        categoryIds: categoryId ? [categoryId] : [],
      });
      const cat = categories.find((c) => c.id === categoryId);
      if (addedFrom.current === "manual") track(EVENTS.recipe_added_manually);
      toast(cat ? `נשמר ב״${cat.name}״` : "המתכון נשמר");
      resetKeepingCook({ name: "Home" }, { name: "RecipeDisplay", params: { recipeId: id } });
    } catch (e) {
      console.error("Error saving recipe:", e);
      savingRef.current = false;
      setSaving(false);
      toast("השמירה נכשלה, נסו שוב");
    }
  };

  // Private or unreadable post: neither app lets you copy a caption, so the
  // person screenshots the post and picks the screenshots here. The link is
  // kept as the recipe's source.
  const importScreenshots = async () => {
    setTab("photo");
    const picked = await pickPhoto(false);
    if (!picked?.length) return; // cancelled: stay on this screen
    const link = url.trim() || null;
    runImport((o) => importFromImages(picked, categories.map((c) => c.name), o), link, {
      fromImages: true,
      source: "image",
    });
  };

  // "מקובץ PDF": pick a PDF file and read it with the same import as a PDF shared into the app.
  const importPdfFile = async () => {
    setTab("link");
    // importFromPdf reads a file uri with expo-file-system (no base64/data input), which a browser file cannot give it.
    if (Platform.OS === "web") {
      toast("ייבוא מקובץ PDF זמין באפליקציה בטלפון. אפשר להדביק כאן קישור");
      return;
    }
    let DocumentPicker;
    try {
      // required here, not at the top: a dev client built without the native module must still open this screen
      DocumentPicker = require("expo-document-picker");
    } catch (e) {
      console.warn("expo-document-picker is unavailable:", e?.message);
      toast("ייבוא PDF דורש עדכון של האפליקציה");
      return;
    }
    let picked;
    try {
      picked = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true });
    } catch (e) {
      console.warn("Error picking PDF:", e);
      toast("לא הצלחנו לפתוח את הקובץ, נסו שוב");
      return;
    }
    const uri = picked?.canceled ? null : picked?.assets?.[0]?.uri;
    if (!uri) return; // cancelled: stay on this screen
    runImport((o) => importFromPdf(uri, categories.map((c) => c.name), o), null, { source: "pdf" });
  };

  const resetToForm = (nextTab) => {
    if (nextTab) setTab(nextTab);
    setPhase("form");
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 10 }]}>
      <ScreenStatusBar style={Platform.OS === "ios" ? "light" : "dark"} />
      <View style={styles.header}>
        <Text style={styles.title}>{TITLES[phase]}</Text>
        <RoundButton icon="close" onPress={() => navigation.goBack()} />
      </View>
      {readerUrl && CaptionReader ? <CaptionReader url={readerUrl} onDone={finishReader} /> : null}

      {phase === "form" && (
        <>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { key: "link", label: "קישור", icon: "link-outline" },
                { key: "photo", label: "צילום", icon: "camera-outline" },
                { key: "manual", label: "ידני", icon: "create-outline" },
              ]}
            />

            {tab === "link" && (
              <>
                <Text style={styles.lead}>
                  מדביקים קישור מכל אתר מתכונים. המרכיבים, ההוראות והזמנים יחולצו ותוכלו לבדוק לפני
                  שמירה.
                </Text>
                <View style={styles.urlBox}>
                  <Ionicons name="link-outline" size={19} color={G.label2} />
                  <TextInput
                    style={styles.urlInput}
                    value={url}
                    onChangeText={setUrl}
                    placeholder="https://"
                    placeholderTextColor={G.label3}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                  />
                </View>
                <TouchableOpacity
                  style={{ alignSelf: "flex-start" }}
                  onPress={async () => setUrl((await Clipboard.getStringAsync()) || url)}
                >
                  <Text style={styles.pasteLink}>הדבקה מהלוח</Text>
                </TouchableOpacity>
                <TextInput
                  style={styles.pasteBox}
                  value={pasted}
                  onChangeText={setPasted}
                  placeholder="טקסט המתכון או הכיתוב של הסרטון (אפשר גם יחד עם הקישור)"
                  placeholderTextColor={G.label3}
                  multiline
                />
                <View style={styles.videoCard}>
                  <View style={styles.videoHead}>
                    <Ionicons name="videocam-outline" size={22} color={G.primary} />
                    <Text style={styles.videoTitle}>מתכונים מסרטונים</Text>
                  </View>
                  <Text style={styles.videoText}>
                    הכי פשוט: לשתף את הסרטון מאינסטגרם או מטיקטוק ישירות ל-FoodFolio. אם הייבוא לא
                    מצליח (למשל בחשבון פרטי), פותחים את הכיתוב המלא, מצלמים מסך ומשתפים את צילומי
                    המסך ל-FoodFolio, עד {MAX_SCREENSHOTS}.
                  </Text>
                </View>
              </>
            )}

            {tab === "photo" && (
              <>
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.dropzone}
                  onPress={() => pickPhoto(true)}
                >
                  {photos.length > 0 ? (
                    <>
                      <Image source={{ uri: photos[0] }} style={styles.preview} resizeMode="cover" />
                      {photos.length > 1 && (
                        <View style={styles.photoCount}>
                          <Text style={styles.photoCountText}>{photos.length} תמונות</Text>
                        </View>
                      )}
                    </>
                  ) : (
                    <>
                      <Ionicons name="camera-outline" size={34} color={G.label2} />
                      <Text style={styles.dropTitle}>צילום דף מתכון</Text>
                      <Text style={styles.dropSub}>
                        ספר בישול, מחברת בכתב יד או צילומי מסך (עד {MAX_SCREENSHOTS}).
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
                <TouchableOpacity style={styles.secondary} onPress={() => pickPhoto(false)}>
                  <Ionicons name="images-outline" size={18} color={G.label} />
                  <Text style={styles.secondaryText}>
                    בחירה מהגלריה (אפשר כמה צילומי מסך)
                  </Text>
                </TouchableOpacity>
                {photos.length > 0 && (
                  <TouchableOpacity style={{ alignSelf: "center" }} onPress={() => setPhotos([])}>
                    <Text style={styles.pasteLink}>ניקוי התמונות</Text>
                  </TouchableOpacity>
                )}
              </>
            )}

            {tab === "manual" && (
              <View style={{ gap: 12 }}>
                <Field
                  label="שם המתכון"
                  value={manual.title}
                  onChangeText={(t) => setManual((m) => ({ ...m, title: t }))}
                />
                <Field
                  label="מרכיבים, אחד בכל שורה. שורה כמו „לציפוי:” פותחת חלק חדש"
                  value={manual.ingredients}
                  height={120}
                  onChangeText={(t) => setManual((m) => ({ ...m, ingredients: t }))}
                />
                <Field
                  label="אופן ההכנה, שלב בכל שורה"
                  value={manual.steps}
                  height={110}
                  onChangeText={(t) => setManual((m) => ({ ...m, steps: t }))}
                />
              </View>
            )}
          </ScrollView>
          </KeyboardAvoidingView>
          <Cta
            label={tab === "manual" ? "המשך לבדיקה" : "ייבוא המתכון"}
            disabled={!canSubmit}
            onPress={submit}
            bottom={insets.bottom}
          />
        </>
      )}

      {phase === "importing" && (
        <View style={styles.body}>
          <View style={{ alignItems: "center", paddingVertical: 24 }}>
            <ActivityIndicator size="large" color={G.primary} />
          </View>
          <View style={styles.stages}>
            {STAGES.map((label, i) => {
              const done = i < stage;
              const current = i === stage;
              return (
                <View key={label} style={styles.stageRow}>
                  <Ionicons
                    name={done ? "checkmark-circle" : "ellipse-outline"}
                    size={20}
                    color={done ? G.label : current ? G.primary : G.label3}
                  />
                  <Text
                    style={[
                      styles.stageText,
                      { color: done ? G.label : current ? G.primary : G.label3 },
                    ]}
                  >
                    {label}
                  </Text>
                </View>
              );
            })}
          </View>
          <TouchableOpacity style={[styles.secondary, { alignSelf: "center" }]} onPress={cancelImport}>
            <Text style={styles.secondaryText}>ביטול</Text>
          </TouchableOpacity>
        </View>
      )}

      {phase === "error" && (
        <View style={[styles.body, { alignItems: "center", gap: 14, paddingTop: 40 }]}>
          <Ionicons name="alert-circle-outline" size={44} color={G.warnText} />
          <Text style={styles.errorTitle}>{ERRORS[errorCode]?.title || ERRORS.failed.title}</Text>
          <Text style={styles.errorSub}>{ERRORS[errorCode]?.sub || ERRORS.failed.sub}</Text>
          {SOCIAL_ERRORS.includes(errorCode) ? (
            <>
              <TouchableOpacity style={styles.primarySmall} onPress={importScreenshots}>
                <Text style={styles.primarySmallText}>בחירת צילומי מסך</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondary} onPress={() => resetToForm()}>
                <Text style={styles.secondaryText}>נסו שוב</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity style={styles.primarySmall} onPress={() => resetToForm()}>
              <Text style={styles.primarySmallText}>נסו שוב</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.secondary} onPress={() => resetToForm("manual")}>
            <Text style={styles.secondaryText}>הזנה ידנית</Text>
          </TouchableOpacity>
        </View>
      )}

      {phase === "review" && draft && (
        <>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.reviewTop}>
              <View style={[styles.thumb, { backgroundColor: tintFor(1, draft.title) }]} />
              <View style={{ flex: 1, gap: 4 }}>
                <TextInput
                  style={styles.titleInput}
                  value={draft.title}
                  onChangeText={(t) => setDraft((d) => ({ ...d, title: t }))}
                  multiline
                />
                <Text style={styles.meta}>
                  {[draft.totalTime, count(draft.servings, "מנה אחת", "מנות")].join(" · ")}
                </Text>
              </View>
            </View>

            <View style={styles.labelRow}>
              <Text style={styles.label}>קטגוריה</Text>
              {draft.suggestedCategory && categoryId === categories.find((c) => c.name === draft.suggestedCategory)?.id ? (
                <Text style={styles.labelSub}>✦ הוצע אוטומטית</Text>
              ) : null}
            </View>
            <View style={styles.wrap}>
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  on={categoryId === c.id}
                  onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
                />
              ))}
            </View>

            {draft.tags.length > 0 && (
              <>
                <Text style={styles.label}>תגיות</Text>
                <View style={styles.wrap}>
                  {draft.tags.map((t) => (
                    <TouchableOpacity
                      key={t}
                      style={styles.tagPill}
                      onPress={() =>
                        setDraft((d) => ({ ...d, tags: d.tags.filter((x) => x !== t) }))
                      }
                    >
                      <Text style={styles.tagText}>{t}</Text>
                      <Ionicons name="close" size={14} color={G.label2} />
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            <View style={styles.labelRow}>
              <Text style={styles.label}>מרכיבים ({draft.ingredients.length})</Text>
              <Text style={styles.labelSub}>משויכים למחלקות בסופר</Text>
            </View>
            <View style={styles.card}>
              {ingredientGroups(draft.ingredients).map((g, gi) => (
                <React.Fragment key={`g${gi}`}>
                  {!!g.name && <Text style={[styles.groupHead, gi > 0 && styles.divider]}>{g.name}</Text>}
                  {g.items.map(({ ing, index: i }, k) => (
                    <View key={i} style={[styles.ingRow, (k > 0 || (gi > 0 && !g.name)) && styles.divider]}>
                      <Text style={styles.ingText}>
                        {formatQty(parseQty(ing.quantity))} {displayUnit(parseQty(ing.quantity), ing.unit) ? `${displayUnit(parseQty(ing.quantity), ing.unit)} ` : ""}
                        {ing.name}
                      </Text>
                      <DepartmentIcon name={ing.department} size={20} />
                      <Text style={styles.deptName}>{ing.department}</Text>
                    </View>
                  ))}
                </React.Fragment>
              ))}
            </View>
            <Text style={styles.meta}>{draft.steps.length} שלבי הכנה זוהו</Text>
          </ScrollView>
          <Cta label="שמירה למתכונים" onPress={save} disabled={!draft.title.trim() || saving} bottom={insets.bottom} />
        </>
      )}

      {phase === "multi" && (
        <>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>נמצאו {drafts.length} מתכונים</Text>
              <TouchableOpacity
                onPress={() =>
                  setKeep(keep.size === drafts.length ? new Set() : new Set(drafts.map((_, i) => i)))
                }
              >
                <Text style={styles.pasteLink}>
                  {keep.size === drafts.length ? "ניקוי" : "בחירת הכל"}
                </Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.meta}>
              כל מתכון יישמר בקטגוריה שלו אם יש לכם קטגוריה בשם הזה. אפשר לערוך כל מתכון אחרי השמירה.
            </Text>
            {drafts.map((d, i) => {
              const toggle = () =>
                setKeep((prev) => {
                  const next = new Set(prev);
                  if (next.has(i)) next.delete(i);
                  else next.add(i);
                  return next;
                });
              const cat = categories.find((c) => c.id === categoryIdFor(d));
              return (
                <TouchableOpacity key={i} activeOpacity={0.8} style={styles.multiRow} onPress={toggle}>
                  <Checkbox label={d.title} checked={keep.has(i)} onPress={toggle} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.multiTitle}>{d.title}</Text>
                    <Text style={styles.meta}>
                      {[
                        cat?.name,
                        count(d.ingredients.length, "מרכיב אחד", "מרכיבים"),
                        count(d.steps.length, "שלב אחד", "שלבים"),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <Cta
            label={keep.size ? `שמירת ${count(keep.size, "מתכון אחד", "מתכונים")}` : "בחרו מתכון אחד לפחות"}
            onPress={saveMany}
            disabled={keep.size === 0 || saving}
            bottom={insets.bottom}
          />
        </>
      )}
    </View>
  );
}

function Field({ label, value, onChangeText, height }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.field, height ? { height, textAlignVertical: "top", paddingTop: 12 } : null]}
        value={value}
        onChangeText={onChangeText}
        multiline={!!height}
        placeholderTextColor={G.label3}
      />
    </View>
  );
}

function Cta({ label, onPress, disabled, bottom }) {
  return (
    <View style={[styles.ctaWrap, { paddingBottom: Math.max(bottom, 16) }]}>
      <Button title={label} disabled={disabled} onPress={onPress} />
    </View>
  );
}

const PICKER_DELAY = 350; // ms: about one screen transition

export default AddRecipeScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 14,
  },
  title: { fontFamily: F.display900, fontSize: 28, color: G.label },
  body: { paddingHorizontal: SCREEN_PAD, paddingBottom: 24, gap: 16 },
  pasteBox: {
    minHeight: 110,
    borderRadius: 14,
    backgroundColor: G.surface,
    borderWidth: 1,
    borderColor: G.sep,
    padding: 14,
    fontFamily: F.body,
    fontSize: 15,
    color: G.label,
    textAlignVertical: "top",
  },
  pasteLink: { fontFamily: F.semi, fontSize: 14, color: G.primary },
  videoCard: {
    backgroundColor: G.surface,
    borderWidth: 1,
    borderColor: G.sep,
    borderRadius: 18,
    padding: 16,
    gap: 12,
    marginTop: 6,
  },
  videoHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  videoTitle: { fontFamily: F.bold, fontSize: 16, color: G.label },
  videoText: { fontFamily: F.body, fontSize: 14, lineHeight: 21, color: G.label2Strong },
  tagPill: {
    height: 32,
    paddingStart: 12,
    paddingEnd: 10,
    borderRadius: 16,
    backgroundColor: G.primarySoft,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  tagText: { fontFamily: F.medium, fontSize: 13, color: G.label },
  lead: { fontFamily: F.body, fontSize: 15, lineHeight: 23, color: G.label2Strong },
  urlBox: {
    height: 52,
    borderRadius: 14,
    backgroundColor: G.surface,
    borderWidth: 1,
    borderColor: G.sep,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
  },
  urlInput: {
    flex: 1,
    fontFamily: F.body,
    fontSize: 15,
    color: G.label,
    writingDirection: "ltr",
  },
  dropzone: {
    height: 300,
    borderRadius: 22,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: G.sepStrong,
    backgroundColor: G.fill,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 24,
    overflow: "hidden",
  },
  preview: { ...StyleSheet.absoluteFillObject },
  dropTitle: { fontFamily: F.semi, fontSize: 16, color: G.label },
  dropSub: { fontFamily: F.body, fontSize: 13, color: G.label2, textAlign: "center" },
  secondary: {
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: G.sepStrong,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 22,
  },
  secondaryText: { fontFamily: F.semi, fontSize: 15, color: G.label },
  field: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: G.surface,
    borderWidth: 1,
    borderColor: G.sep,
    paddingHorizontal: 14,
    fontFamily: F.body,
    fontSize: 15,
    color: G.label,
  },
  label: { fontFamily: F.display700, fontSize: 17, color: G.label },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  labelSub: { fontFamily: F.body, fontSize: 12, color: G.label2 },
  stages: { backgroundColor: G.surface, borderRadius: 18, borderWidth: 1, borderColor: G.sep, padding: 16, gap: 16 },
  stageRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  stageText: { fontFamily: F.medium, fontSize: 15 },
  errorTitle: { fontFamily: F.display700, fontSize: 22, color: G.label },
  errorSub: { fontFamily: F.body, fontSize: 15, color: G.label2, textAlign: "center" },
  primarySmall: {
    height: 48,
    borderRadius: 14,
    backgroundColor: G.primary,
    paddingHorizontal: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  primarySmallText: { fontFamily: F.semi, fontSize: 15, color: G.white },
  reviewTop: { flexDirection: "row", gap: 14, alignItems: "center" },
  thumb: { width: 84, height: 84, borderRadius: 16 },
  titleInput: {
    fontFamily: F.display700,
    fontSize: 21,
    color: G.label,
    borderBottomWidth: 1,
    borderBottomColor: G.sepStrong,
    paddingVertical: 4,
  },
  meta: { fontFamily: F.body, fontSize: 13, color: G.label2 },
  photoCount: {
    position: "absolute",
    bottom: 10,
    right: 10,
    backgroundColor: G.scrimStrong,
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  photoCountText: { fontFamily: F.semi, fontSize: 13, color: G.white },
  multiRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: G.surface,
    borderWidth: 1,
    borderColor: G.sep,
    borderRadius: 14,
    padding: 14,
  },
  multiTitle: { fontFamily: F.semi, fontSize: 16, color: G.label },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { backgroundColor: G.surface, borderRadius: 16, borderWidth: 1, borderColor: G.sep },
  ingRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 11, paddingHorizontal: 14 },
  divider: { borderTopWidth: 1, borderTopColor: G.sep },
  ingText: { flex: 1, fontFamily: F.medium, fontSize: 14, color: G.label },
  groupHead: { fontFamily: F.semi, fontSize: 14, color: G.primary, paddingTop: 12, paddingBottom: 4, paddingHorizontal: 14 },
  deptImg: { width: 20, height: 20, resizeMode: "contain" },
  deptName: { fontFamily: F.medium, fontSize: 11, color: G.label2, minWidth: 56 },
  ctaWrap: { paddingHorizontal: SCREEN_PAD, paddingTop: 8 },
});
