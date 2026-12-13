jest.mock("../database", () => ({ getMeta: jest.fn(), setMeta: jest.fn() }));
jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
jest.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 3 },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  setNotificationCategoryAsync: jest.fn(async () => []),
  scheduleNotificationAsync: jest.fn(async () => "id"),
}));

const N = require("expo-notifications");
const { Platform } = require("react-native");
const { notifyImported, notifyImportFailed, notifyAlreadySaved, askImportPermission, _resetImportAlerts } = require("../importAlerts");
const { notificationBehavior } = require("../timerAlerts");

beforeEach(() => {
  jest.clearAllMocks();
  _resetImportAlerts();
  Platform.OS = "android";
  N.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
});

it("sets up the imports channel and the retry / manual actions", async () => {
  await notifyImported({ id: 1, title: "פשטידה" });
  expect(N.setNotificationChannelAsync).toHaveBeenCalledWith("imports", expect.objectContaining({ name: "ייבוא מתכונים", importance: 3 }));
  expect(N.setNotificationCategoryAsync).toHaveBeenCalledWith("import-failed", [
    expect.objectContaining({ identifier: "retry", buttonTitle: "נסו שוב" }),
    expect.objectContaining({ identifier: "manual", buttonTitle: "הוספה ידנית" }),
  ]);
});

it("shows the saved, failed and already-saved notifications at once with their data", async () => {
  await notifyImported({ id: 5, title: "פשטידה" });
  expect(N.scheduleNotificationAsync).toHaveBeenLastCalledWith({
    content: { title: "המתכון נשמר", body: "״פשטידה״ נוסף לספר המתכונים.", data: { kind: "import", recipeId: 5 }, sound: false },
    trigger: { channelId: "imports" },
  });
  await notifyImportFailed({ id: 9 }, "network");
  expect(N.scheduleNotificationAsync).toHaveBeenLastCalledWith({
    content: {
      title: "לא הצלחנו לשמור את המתכון",
      body: "אין חיבור לשרת. אפשר לנסות שוב או להוסיף אותו ידנית.",
      data: { kind: "import", jobId: 9 },
      categoryIdentifier: "import-failed",
      sound: false,
    },
    trigger: { channelId: "imports" },
  });
  await notifyAlreadySaved({ id: 5, title: "פשטידה" });
  expect(N.scheduleNotificationAsync).toHaveBeenLastCalledWith(
    expect.objectContaining({
      content: expect.objectContaining({ title: "המתכון כבר אצלכם", body: "״פשטידה״ כבר שמור בספר המתכונים, לא נשמר עותק נוסף." }),
    })
  );
});

it("shows nothing without permission, and never throws", async () => {
  N.getPermissionsAsync.mockResolvedValue({ granted: false });
  await expect(notifyImported({ id: 1, title: "x" })).resolves.toBeNull();
  N.getPermissionsAsync.mockResolvedValue({ granted: true });
  N.scheduleNotificationAsync.mockRejectedValueOnce(new Error("native"));
  await expect(notifyImported({ id: 1, title: "x" })).resolves.toBeNull();
});

it("does nothing on web", async () => {
  Platform.OS = "web";
  await notifyImported({ id: 1, title: "x" });
  expect(await askImportPermission()).toBe(false);
  expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it("asks for permission when the system still allows it", async () => {
  N.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
  N.requestPermissionsAsync.mockResolvedValue({ granted: true });
  expect(await askImportPermission()).toBe(true);
});

it("an import notification shows as a banner without a sound, also in the foreground", () => {
  const b = notificationBehavior({ request: { content: { data: { kind: "import" } } } });
  expect(b).toMatchObject({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false });
});
