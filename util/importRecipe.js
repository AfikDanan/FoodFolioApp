import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import { departments, MAX_SCREENSHOTS } from "../constants/recipeConstants";
import { apiPost, ApiError } from "./api";
import { guessDepartment, parseStepGroups, parseSteps } from "./recipeUtils";

// Kept as an alias so callers read naturally.
export { ApiError as ImportError };

const departmentNames = departments.map((d) => d.name);

// Normalise whatever the API (or the manual form) produced into a draft that
// the review step and the database both understand.
export function toDraft(raw) {
  const minutes = raw.total_minutes;
  const totalTime = raw.totalTime || raw.total_time || (minutes ? `${minutes} דקות` : "לא צוין");
  return {
    title: String(raw.title || "").trim(),
    totalTime,
    servings: raw.servings || 4,
    ingredients: (raw.ingredients || [])
      .filter((i) => i && i.name)
      .map((i) => ({
        name: String(i.name),
        quantity: i.quantity ?? 1,
        optional: !!i.optional,
        ...(i.group ? { group: String(i.group) } : null),
        unit: i.unit || "יחידה",
        department: departmentNames.includes(i.department)
          ? i.department
          : guessDepartment(String(i.name)),
      })),
    suggestedCategory: raw.suggested_category || null,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    fridgeDays: raw.fridge_days ?? null,
    estimatedIdx: (raw.ingredients || [])
      .filter((i) => i && i.name)
      .map((i, idx) => (i.estimated ? idx : null))
      .filter((idx) => idx !== null),
    steps: Array.isArray(raw.steps) ? raw.steps.map(String) : parseSteps(raw.instructions),
    // The part of the dish each step is in, or null; all null when there are no parts.
    stepGroups: Array.isArray(raw.steps)
      ? raw.steps.map((_, i) => raw.step_groups?.[i] || null)
      : parseStepGroups(raw.instructions),
    sourceUrl: raw.source_url || raw.sourceUrl || null,
  };
}

async function postImport(body, opts) {
  const data = await apiPost("/import", body, opts);
  return toDraft(data.recipe);
}

// `categories` are the user's category names; the API may pick one for the recipe.
// Some sites refuse requests from servers (403). A phone is not blocked, so when
// the API cannot read the page we fetch it here and send the HTML instead.
const MAX_HTML_CHARS = 1_800_000;

async function fetchPageOnDevice(url, signal) {
  const controller = new AbortController();
  signal?.addEventListener("abort", () => controller.abort());
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new ApiError("fetch-blocked", String(res.status));
    return (await res.text()).slice(0, MAX_HTML_CHARS);
  } catch (e) {
    throw e instanceof ApiError ? e : new ApiError("fetch-blocked", e.message);
  } finally {
    clearTimeout(timer);
  }
}

// The API takes at most this much text.
export const MAX_TEXT_CHARS = 30000;

const checkText = (text) => {
  if (text.length > MAX_TEXT_CHARS) throw new ApiError("text-too-long", String(text.length));
  return text;
};

// "example.com/cake" -> "https://example.com/cake"; a full link is left alone.
export function normalizeUrl(url) {
  const u = String(url || "").trim();
  return u && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? `https://${u}` : u;
}

// The path keeps its case: Instagram and YouTube ids differ only by it.
const sourceKey = (url) =>
  String(url || "")
    .trim()
    .replace(/^https?:\/\/(www\.)?/i, "")
    .replace(/#.*$/, "")
    .replace(/\/+$/, "")
    .replace(/^[^/?]+/, (host) => host.toLowerCase());

// True when two links point at the same page (scheme, www, hash and a trailing slash do not matter).
export const sameSource = (a, b) => !!sourceKey(a) && sourceKey(a) === sourceKey(b);

// `text` is optional: a caption shared or pasted along with the link.
export async function importFromUrl(url, categories = [], text = "", opts = {}) {
  const link = normalizeUrl(url);
  const caption = checkText(String(text || "").trim());
  const extra = caption ? { text: caption } : {};
  try {
    return await postImport({ type: "url", url: link, categories, ...extra }, opts);
  } catch (e) {
    if (e.code !== "fetch-blocked") throw e;
    const html = await fetchPageOnDevice(link, opts.signal);
    return postImport({ type: "html", url: link, html, categories, ...extra }, opts);
  }
}

export const importFromText = async (text, categories = [], opts = {}) =>
  postImport({ type: "text", text: checkText(String(text).trim()), categories }, opts);

// Downscale before upload: a 12 MP photo costs far more tokens and bandwidth
// than the model needs to read a recipe page.
export async function importFromImage(uri, categories = [], opts = {}) {
  const { base64 } = await manipulateAsync(uri, [{ resize: { width: 1600 } }], {
    compress: 0.7,
    format: SaveFormat.JPEG,
    base64: true,
  });
  return postImport({ type: "image", image: base64, categories }, opts);
}

export { MAX_SCREENSHOTS };

// Several screenshots of one post (the caption, the rest of it, a comment with
// the recipe). Phone screenshots are already about 1080 px wide, so they are
// only recompressed, at that width, to keep the upload small.
export async function importFromImages(uris, categories = [], opts = {}) {
  const list = uris.slice(0, MAX_SCREENSHOTS);
  if (list.length === 1) return importFromImage(list[0], categories, opts);
  const images = [];
  for (const uri of list) {
    const { base64 } = await manipulateAsync(uri, [{ resize: { width: 1080 } }], {
      compress: 0.6,
      format: SaveFormat.JPEG,
      base64: true,
    });
    images.push(base64);
  }
  return postImport({ type: "image", images, categories }, opts);
}

// The API takes a 6 MB body; base64 makes a file a third larger.
const MAX_PDF_BASE64 = 5_900_000;
const MAX_PDF_BYTES = Math.floor((MAX_PDF_BASE64 * 3) / 4);

// A PDF shared into the app. FoodFolio's own PDFs can hold many recipes, and come
// back exactly as they were saved; any other PDF yields one recipe.
export async function importFromPdf(uri, categories = [], opts = {}) {
  // Check the size on disk first: reading a huge file into memory is what we avoid.
  const info = await FileSystem.getInfoAsync(uri);
  if (info.size > MAX_PDF_BYTES) throw new ApiError("too-large", "pdf");
  const pdf = await FileSystem.readAsStringAsync(uri, { encoding: "base64" });
  if (pdf.length > MAX_PDF_BASE64) throw new ApiError("too-large", "pdf");
  try {
    const data = await apiPost("/import-pdf", { pdf, categories }, opts);
    return (data.recipes || []).map(toDraft);
  } catch (e) {
    throw e.code === "bad-request" ? new ApiError("bad-file", e.message) : e;
  }
}
