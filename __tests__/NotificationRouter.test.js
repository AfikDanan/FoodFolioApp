import React from "react";
import { render, waitFor } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import NotificationRouter from "../components/NotificationRouter";
import { _resetRoutes, DEFAULT_ACTION } from "../util/notificationRoutes";
import { listJobs, removeJob, retryJob } from "../util/importQueue";

jest.mock("expo-notifications", () => ({
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  clearLastNotificationResponseAsync: jest.fn(async () => {}),
}));
jest.mock("@react-navigation/native", () => ({ StackActions: { popTo: (name, params) => ({ type: "POP_TO", name, params }) } }));
jest.mock("../util/importQueue", () => ({ listJobs: jest.fn(), removeJob: jest.fn(async () => {}), retryJob: jest.fn(async () => {}) }));

const nav = { navigate: jest.fn(), dispatch: jest.fn() };
let n = 0;
const response = (data, actionIdentifier = DEFAULT_ACTION) => ({
  actionIdentifier,
  notification: { date: 1, request: { identifier: `n${++n}`, content: { data } } },
});
// the function the router registered with the system
const tap = (r) => Notifications.addNotificationResponseReceivedListener.mock.calls.at(-1)[0](r);

beforeEach(() => {
  jest.clearAllMocks();
  _resetRoutes();
  Notifications.getLastNotificationResponseAsync.mockResolvedValue(null);
  listJobs.mockResolvedValue([{ id: 4, url: "https://www.tiktok.com/@a/video/1", text: "cap", status: "failed" }]);
});

const mount = (ready = true) => render(<NotificationRouter ready={ready} nav={nav} />);

it("a tap on a saved-recipe notification opens that recipe", async () => {
  mount();
  tap(response({ kind: "import", recipeId: 12 }));
  await waitFor(() => expect(nav.navigate).toHaveBeenCalledWith("RecipeDisplay", { recipeId: 12 }));
});

it("a plain tap on a failed import goes Home and asks it to open that job", async () => {
  mount();
  tap(response({ kind: "import", jobId: 4 }));
  await waitFor(() =>
    expect(nav.dispatch).toHaveBeenCalledWith({
      type: "POP_TO",
      name: "Home",
      params: { screen: "Home Screen", params: { importJob: 4, at: expect.any(Number) } },
    })
  );
  expect(nav.navigate).not.toHaveBeenCalled();
});

it("the retry action retries the job and shows Home", async () => {
  mount();
  tap(response({ kind: "import", jobId: 4 }, "retry"));
  await waitFor(() => expect(retryJob).toHaveBeenCalledWith(4));
  expect(nav.dispatch).toHaveBeenCalledWith({ type: "POP_TO", name: "Home", params: {} });
});

it("the manual action opens Add Recipe with the link and text, then drops the job", async () => {
  mount();
  tap(response({ kind: "import", jobId: 4 }, "manual"));
  await waitFor(() =>
    expect(nav.navigate).toHaveBeenCalledWith("AddRecipe", {
      start: "link",
      prefill: { url: "https://www.tiktok.com/@a/video/1", text: "cap" },
      at: expect.any(Number),
    })
  );
  await waitFor(() => expect(removeJob).toHaveBeenCalledWith(4));
});

it("handles the notification that opened the app, once, even if the listener also gets it", async () => {
  const r = response({ kind: "import", recipeId: 3 });
  Notifications.getLastNotificationResponseAsync.mockResolvedValue(r);
  mount();
  await waitFor(() => expect(nav.navigate).toHaveBeenCalledTimes(1));
  tap(r);
  await new Promise((res) => setTimeout(res, 0));
  expect(nav.navigate).toHaveBeenCalledTimes(1);
});

it("ignores other notifications and waits for the navigator", async () => {
  mount();
  tap(response({ kind: "timer", key: "x" }));
  await new Promise((res) => setTimeout(res, 0));
  expect(nav.navigate).not.toHaveBeenCalled();
  jest.clearAllMocks();
  mount(false);
  expect(Notifications.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
});

it("forgets the last tapped notification once an import one has been routed", async () => {
  mount();
  tap(response({ kind: "import", recipeId: 12 }));
  await waitFor(() => expect(Notifications.clearLastNotificationResponseAsync).toHaveBeenCalledTimes(1));
});

it("does not forget the last tapped notification for a non-import one", async () => {
  mount();
  tap(response({ kind: "timer", key: "x" }));
  await new Promise((res) => setTimeout(res, 0));
  expect(Notifications.clearLastNotificationResponseAsync).not.toHaveBeenCalled();
});
