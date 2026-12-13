import { MAX_SCREENSHOTS } from "../constants/recipeConstants";

// Hebrew copy for every way an import can fail, shared by the Add Recipe screen, the Home failed-import sheet
// and the failure notification.
export const IMPORT_ERRORS = {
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

/** The copy for an error code; an unknown code reads as the generic failure. */
export const errorFor = (code) => IMPORT_ERRORS[code] || IMPORT_ERRORS.failed;

const hostOf = (url) => String(url || "").trim().match(/^https?:\/\/(?:[^@/?#]*@)?([^/?#:]+)/i)?.[1]?.toLowerCase();

/** "instagram" | "tiktok" for links from those apps, otherwise null. */
export function socialKind(url) {
  const host = hostOf(url);
  if (!host) return null;
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  return null;
}

/** Where a shared link comes from, as it reads after "מייבאים": "מאינסטגרם" | "מטיקטוק" | "מהקישור". */
export function sourceName(url) {
  const kind = socialKind(url);
  return kind === "instagram" ? "מאינסטגרם" : kind === "tiktok" ? "מטיקטוק" : "מהקישור";
}
