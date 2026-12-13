import { cancelCaption, completeCaption, readCaption, registerCaptionHost } from "../captionReading";

const host = () => ({ start: jest.fn(), stop: jest.fn() });

it("resolves null at once when no host is mounted", async () => {
  await expect(readCaption("https://instagram.com/p/1")).resolves.toBeNull();
});

it("serves requests one at a time", async () => {
  const h = host();
  const off = registerCaptionHost(h);
  const a = readCaption("https://instagram.com/p/1");
  const b = readCaption("https://instagram.com/p/2");
  expect(h.start).toHaveBeenCalledTimes(1);
  expect(h.start).toHaveBeenLastCalledWith("https://instagram.com/p/1");
  completeCaption("caption one");
  await expect(a).resolves.toBe("caption one");
  expect(h.start).toHaveBeenLastCalledWith("https://instagram.com/p/2");
  completeCaption(null);
  await expect(b).resolves.toBeNull();
  off();
});

it("an aborted request leaves the others alone", async () => {
  const h = host();
  const off = registerCaptionHost(h);
  const controller = new AbortController();
  const a = readCaption("https://instagram.com/p/1");
  const b = readCaption("https://instagram.com/p/2", { signal: controller.signal });
  const c = readCaption("https://instagram.com/p/3");
  controller.abort();
  await expect(b).resolves.toBeNull();
  completeCaption("one");
  await expect(a).resolves.toBe("one");
  expect(h.start).toHaveBeenLastCalledWith("https://instagram.com/p/3");
  completeCaption("three");
  await expect(c).resolves.toBe("three");
  off();
});

it("aborting the request being read stops it and moves on", async () => {
  const h = host();
  const off = registerCaptionHost(h);
  const controller = new AbortController();
  const a = readCaption("https://instagram.com/p/1", { signal: controller.signal });
  const b = readCaption("https://instagram.com/p/2");
  controller.abort();
  await expect(a).resolves.toBeNull();
  expect(h.start).toHaveBeenLastCalledWith("https://instagram.com/p/2");
  cancelCaption();
  await expect(b).resolves.toBeNull();
  off();
});

it("unmounting the host gives up what is waiting", async () => {
  const off = registerCaptionHost(host());
  const a = readCaption("https://instagram.com/p/1");
  const b = readCaption("https://instagram.com/p/2");
  off();
  await expect(a).resolves.toBeNull();
  await expect(b).resolves.toBeNull();
});
