// Lays the background-import row and the failed-import sheet out the way the phone does (Yoga).
jest.setTimeout(30000);
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-blur", () => ({ BlurView: () => null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

import React from "react";
import { Dimensions, StyleSheet, View } from "react-native";
import { render, screen } from "@testing-library/react-native";
import ImportJobRow from "../ImportJobRow";
import FailedImportSheet from "../FailedImportSheet";
import { nativeLayout, layoutOf, expectOnScreen } from "../../testing/nativeLayout";

const WIN = { width: 393, height: 852 };
const LONG = "https://www.tiktok.com/@somecook/video/7311222333444555666?is_from_webapp=1&sender_device=pc&web_id=7311222";
beforeEach(() => jest.spyOn(Dimensions, "get").mockReturnValue({ ...WIN, scale: 2, fontScale: 1 }));
afterEach(() => jest.restoreAllMocks());

// the row style HomeScreen gives its list rows
const rowStyle = { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16, minHeight: 68 };
const divider = { borderTopWidth: StyleSheet.hairlineWidth };
const lay = () => nativeLayout(screen.toJSON(), WIN);

it.each([
  ["importing", "running", "מייבאים מטיקטוק…", "בדרך כלל עד חצי דקה"],
  ["failed", "failed", "לא נשמר", "הקישו לפרטים"],
])("the %s row is a full-width row with its title and meta drawn inside it", async (_n, status, title, meta) => {
  render(
    <View style={{ flex: 1, paddingHorizontal: 16 }}>
      <View style={{ borderRadius: 26, overflow: "hidden" }}>
        <ImportJobRow job={{ id: 1, url: LONG, status }} style={[rowStyle, divider]} />
      </View>
    </View>
  );
  const L = await lay();
  const row = layoutOf(L, screen.getByTestId("import-job-1")).frame;
  expect(row.width).toBe(WIN.width - 32);
  expect(row.height).toBeGreaterThanOrEqual(68);
  expectOnScreen(L, screen.getByText(title));
  expectOnScreen(L, screen.getByText(meta));
  const t = layoutOf(L, screen.getByText(title)).frame;
  const m = layoutOf(L, screen.getByText(meta)).frame;
  expect(t.x).toBeGreaterThanOrEqual(row.x);
  expect(t.x + t.width).toBeLessThanOrEqual(row.x + row.width);
  expect(m.y).toBeGreaterThanOrEqual(t.y + t.height - 1); // meta under the title
});

it("the failed-import sheet keeps the title, link and three buttons inside the sheet, with a one-line link", async () => {
  const job = { id: 3, url: LONG, status: "failed", error: "social-no-recipe" };
  render(<FailedImportSheet job={job} onClose={jest.fn()} onRetry={jest.fn()} onManual={jest.fn()} onRemove={jest.fn()} />);
  const L = await lay();
  const sheet = layoutOf(L, screen.getByTestId("sheet-drag")).frame;
  // (the measure here wraps text roughly, so the link's own width is what is checked)
  const order = ["לא הצלחנו לשמור את המתכון", /^לפעמים המתכון/, LONG, "נסו שוב", "הוספה ידנית", "הסרה"];
  let prevBottom = -1;
  for (const q of order) {
    const el = screen.getByText(q);
    expectOnScreen(L, el);
    const f = layoutOf(L, el).frame;
    expect(f.y).toBeGreaterThanOrEqual(prevBottom - 1); // stacked top to bottom
    expect(f.y + f.height).toBeLessThanOrEqual(sheet.y + sheet.height + 1);
    prevBottom = f.y;
  }
  const link = layoutOf(L, screen.getByText(LONG)).frame;
  expect(screen.getByText(LONG).props).toMatchObject({ numberOfLines: 1, ellipsizeMode: "tail" }); // the layout check does not clip text lines
  expect(link.x).toBeGreaterThanOrEqual(sheet.x);
  expect(link.x + link.width).toBeLessThanOrEqual(sheet.x + sheet.width + 1);
  const button = layoutOf(L, screen.getByText("נסו שוב")).frame;
  expect(button.height).toBeLessThan(30);
});
