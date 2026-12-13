// Native layout check for Jest: lays out a rendered React Native tree with Yoga, the flexbox engine that
// React Native uses on iOS and Android, so a test can catch what the web preview hides (a flex: 1 child of a
// parent with no height collapses to 0 on the phone, an absolute footer floats to the top, and so on).
//
//   const layout = await nativeLayout(screen.toJSON(), { width: 393, height: 852, rtl: true });
//   expectOnScreen(layout, screen.getByText("המשך"));
//
// Text is measured roughly (0.55em per character, wrapped to the width it gets), which is enough to tell
// "has room" from "has none". Modal children are laid out over the whole window, like the native Modal.
import { loadYoga, Align, Direction, Display, Edge, Errata, FlexDirection, Gutter, Justify, MeasureMode, Overflow, PositionType, Wrap } from "yoga-layout/load";
import { StyleSheet } from "react-native";

let yogaPromise;
const yoga = () => (yogaPromise ||= loadYoga());

// React Native lays out with every Yoga "errata" (old behaviours it keeps for compatibility) turned on, while the
// yoga-layout package starts with none. One of them stretches a `flexGrow` child over all the free height while it
// is measured, so without this a test passes on a screen that is blank on the phone.
const newNode = (Y) => {
  const config = Y.Config.create();
  config.setErrata(Errata.All);
  return Y.Node.createWithConfig(config);
};

const ALIGN = {
  auto: Align.Auto,
  "flex-start": Align.FlexStart,
  center: Align.Center,
  "flex-end": Align.FlexEnd,
  stretch: Align.Stretch,
  baseline: Align.Baseline,
  "space-between": Align.SpaceBetween,
  "space-around": Align.SpaceAround,
};
const JUSTIFY = {
  "flex-start": Justify.FlexStart,
  center: Justify.Center,
  "flex-end": Justify.FlexEnd,
  "space-between": Justify.SpaceBetween,
  "space-around": Justify.SpaceAround,
  "space-evenly": Justify.SpaceEvenly,
};
const DIRECTION = {
  row: FlexDirection.Row,
  column: FlexDirection.Column,
  "row-reverse": FlexDirection.RowReverse,
  "column-reverse": FlexDirection.ColumnReverse,
};

// Host types that draw text and size to it.
const TEXT_TYPES = new Set(["Text", "RCTText", "TextInput", "RCTSinglelineTextInputView", "RCTMultilineTextInputView"]);
const SCROLL_TYPES = new Set(["RCTScrollView", "AndroidHorizontalScrollView", "RCTHorizontalScrollView"]);

const textOf = (node) =>
  typeof node === "string" || typeof node === "number"
    ? String(node)
    : (node?.children || []).map(textOf).join("");

function setEdges(yn, s, prefix, setter) {
  const v = (k) => s[k];
  const set = (edge, val) => val !== undefined && val !== null && setter.call(yn, edge, val);
  set(Edge.All, v(prefix));
  set(Edge.Horizontal, v(`${prefix}Horizontal`));
  set(Edge.Vertical, v(`${prefix}Vertical`));
  set(Edge.Top, v(`${prefix}Top`));
  set(Edge.Bottom, v(`${prefix}Bottom`));
  set(Edge.Left, v(`${prefix}Left`));
  set(Edge.Right, v(`${prefix}Right`));
  set(Edge.Start, v(`${prefix}Start`));
  set(Edge.End, v(`${prefix}End`));
}

function applyStyle(Y, yn, s) {
  const num = (k, fn) => s[k] !== undefined && s[k] !== null && fn(s[k]);
  if (s.display === "none") yn.setDisplay(Display.None);
  if (s.flex !== undefined) yn.setFlex(s.flex);
  num("flexGrow", (x) => yn.setFlexGrow(x));
  num("flexShrink", (x) => yn.setFlexShrink(x));
  num("flexBasis", (x) => yn.setFlexBasis(x));
  num("width", (x) => yn.setWidth(x));
  num("height", (x) => yn.setHeight(x));
  num("minWidth", (x) => yn.setMinWidth(x));
  num("minHeight", (x) => yn.setMinHeight(x));
  num("maxWidth", (x) => yn.setMaxWidth(x));
  num("maxHeight", (x) => yn.setMaxHeight(x));
  num("aspectRatio", (x) => yn.setAspectRatio(x));
  if (s.flexDirection) yn.setFlexDirection(DIRECTION[s.flexDirection]);
  if (s.flexWrap) yn.setFlexWrap(s.flexWrap === "wrap" ? Wrap.Wrap : Wrap.NoWrap);
  if (s.justifyContent) yn.setJustifyContent(JUSTIFY[s.justifyContent]);
  if (s.alignItems) yn.setAlignItems(ALIGN[s.alignItems]);
  if (s.alignSelf) yn.setAlignSelf(ALIGN[s.alignSelf]);
  if (s.alignContent) yn.setAlignContent(ALIGN[s.alignContent]);
  if (s.position === "absolute") yn.setPositionType(PositionType.Absolute);
  if (s.overflow === "hidden") yn.setOverflow(Overflow.Hidden);
  if (s.direction === "rtl") yn.setDirection(Direction.RTL);
  if (s.direction === "ltr") yn.setDirection(Direction.LTR);
  num("gap", (x) => yn.setGap(Gutter.All, x));
  num("rowGap", (x) => yn.setGap(Gutter.Row, x));
  num("columnGap", (x) => yn.setGap(Gutter.Column, x));
  setEdges(yn, s, "padding", yn.setPadding);
  setEdges(yn, s, "margin", yn.setMargin);
  const pos = (edge, val) => val !== undefined && val !== null && yn.setPosition(edge, val);
  pos(Edge.Top, s.top);
  pos(Edge.Bottom, s.bottom);
  pos(Edge.Left, s.left);
  pos(Edge.Right, s.right);
  pos(Edge.Start, s.start);
  pos(Edge.End, s.end);
  const bw = s.borderWidth;
  if (bw) yn.setBorder(Edge.All, bw);
  ["Top", "Bottom", "Left", "Right", "Start", "End"].forEach((e) => {
    const w = s[`border${e}Width`];
    if (w) yn.setBorder(Edge[e], w);
  });
}

// Rough text size: 0.55em per character, wrapped to the width on offer.
function measureText(text, s) {
  const fontSize = s.fontSize || 14;
  const lineH = s.lineHeight || Math.round(fontSize * 1.35);
  const full = Math.ceil(text.length * fontSize * 0.55);
  return (width, widthMode) => {
    if (!text) return { width: 0, height: lineH };
    if (widthMode === MeasureMode.Undefined || full <= width) return { width: full, height: lineH };
    const lines = Math.max(1, Math.ceil(full / Math.max(1, width)));
    return { width, height: lineH * lines };
  };
}

function build(Y, json, entries, parent) {
  if (json == null || typeof json === "string" || typeof json === "number") return null;
  if (Array.isArray(json)) return json.map((j) => build(Y, j, entries, parent));
  const style = StyleSheet.flatten(json.props?.style) || {};
  const yn = newNode(Y);
  applyStyle(Y, yn, style);
  const entry = { json, yn, parent, style, children: [] };
  entries.push(entry);

  if (json.type === "Modal") {
    // a native Modal is its own window: lay its children out over the whole screen
    yn.setPositionType(PositionType.Absolute);
    yn.setPosition(Edge.All, 0);
  }

  if (TEXT_TYPES.has(json.type)) {
    const text = textOf(json) || json.props?.value || json.props?.placeholder || "";
    yn.setMeasureFunc(measureText(text, style));
    return entry;
  }

  let kids = json.children || [];
  if (SCROLL_TYPES.has(json.type)) {
    // children overflow along the scroll axis; contentContainerStyle styles the content view
    const horizontal = !!json.props?.horizontal;
    yn.setOverflow(Overflow.Scroll);
    if (horizontal) yn.setFlexDirection(FlexDirection.Row);
    entry.scroll = horizontal ? "x" : "y";
    const content = kids.find((k) => k && typeof k === "object");
    if (content) {
      content.props = { ...content.props, style: [content.props?.style, json.props?.contentContainerStyle] };
      if (horizontal) content.props.style = [content.props.style, { flexDirection: "row" }];
    }
  }
  kids.forEach((k) => {
    const child = build(Y, k, entries, entry);
    if (child && !Array.isArray(child)) {
      yn.insertChild(child.yn, yn.getChildCount());
      entry.children.push(child);
    }
  });
  return entry;
}

/** Lays out a test renderer tree (screen.toJSON()) as the phone would. */
export async function nativeLayout(json, { width = 393, height = 852, rtl = true } = {}) {
  const Y = await yoga();
  const entries = [];
  const rootJson = Array.isArray(json) ? { type: "View", props: { style: { flex: 1 } }, children: json } : json;
  const screen = newNode(Y);
  screen.setWidth(width);
  screen.setHeight(height);
  const root = build(Y, rootJson, entries, null);
  if (root) screen.insertChild(root.yn, 0);
  screen.calculateLayout(width, height, rtl ? Direction.RTL : Direction.LTR);

  // absolute frames, and the visible part after clipping by scroll views and overflow: hidden
  const frames = new Map();
  const walk = (e, ox, oy, clip) => {
    const l = e.yn.getComputedLayout();
    const x = ox + l.left;
    const y = oy + l.top;
    const frame = { x, y, width: l.width, height: l.height };
    let nextClip = clip;
    if (e.scroll || e.style.overflow === "hidden") {
      // a vertical scroll view shows its content only inside its own box
      nextClip = intersect(clip, frame);
    }
    if (e.json.type === "Modal") nextClip = { x: 0, y: 0, width, height };
    frames.set(e.json, { frame, visible: intersect(clip, frame) });
    e.children.forEach((c) => walk(c, x, y, nextClip));
  };
  if (root) walk(root, 0, 0, { x: 0, y: 0, width, height });
  screen.freeRecursive();
  return { frames, width, height };
}

function intersect(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.width, b.x + b.width);
  const bt = Math.min(a.y + a.height, b.y + b.height);
  return { x, y, width: Math.max(0, r - x), height: Math.max(0, bt - y) };
}

// RNTL query results are composite or host instances; find the matching host JSON node.
function frameOf(layout, instance) {
  let host = instance;
  while (host && typeof host.type !== "string") host = host.children?.[0];
  for (const [json, f] of layout.frames) {
    if (json.type === host?.type && json.props === host?.props) return f;
  }
  // props objects differ between toJSON() and the instance tree; match on type + testID/text instead
  const id = host?.props?.testID;
  const label = host?.props?.accessibilityLabel;
  const text = host ? textOf({ children: host.children?.map((c) => (typeof c === "string" ? c : c?.props?.children)) }) : "";
  for (const [json, f] of layout.frames) {
    if (json.type !== host?.type) continue;
    if (id && json.props?.testID === id) return f;
    if (!id && label && json.props?.accessibilityLabel === label) return f;
    if (!id && !label && text && textOf(json) === text) return f;
  }
  return null;
}

/** The frame and visible part of a query result, e.g. layoutOf(layout, screen.getByText("המשך")). */
export function layoutOf(layout, instance) {
  const f = frameOf(layout, instance);
  if (!f) throw new Error("nativeLayout: element not found in the laid-out tree");
  return f;
}

/** Fails unless the element has a size and at least `min` points of it are inside the screen and its clips. */
export function expectOnScreen(layout, instance, { min = 8 } = {}) {
  const { frame, visible } = layoutOf(layout, instance);
  const ok = visible.width >= Math.min(min, frame.width || min) && visible.height >= Math.min(min, frame.height || min) && frame.width > 0 && frame.height > 0;
  if (!ok) {
    throw new Error(
      `expected element on screen, but frame=${JSON.stringify(frame)} visible=${JSON.stringify(visible)}`
    );
  }
}
