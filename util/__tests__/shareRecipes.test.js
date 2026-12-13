import { collectPhotos, PHOTO_BUDGET } from "../shareRecipes";

jest.mock("expo-print", () => ({}));
jest.mock("expo-sharing", () => ({}));
jest.mock("expo-file-system/legacy", () => ({}));
jest.mock("expo-image-manipulator", () => ({ manipulateAsync: jest.fn(), SaveFormat: {} }));
jest.mock("expo-asset", () => ({ Asset: {} }));
jest.mock("@expo-google-fonts/heebo/400Regular/Heebo_400Regular.ttf", () => 1, { virtual: true });
jest.mock("@expo-google-fonts/heebo/500Medium/Heebo_500Medium.ttf", () => 1, { virtual: true });
jest.mock("@expo-google-fonts/heebo/600SemiBold/Heebo_600SemiBold.ttf", () => 1, { virtual: true });
jest.mock("@expo-google-fonts/heebo/700Bold/Heebo_700Bold.ttf", () => 1, { virtual: true });
jest.mock("@expo-google-fonts/heebo/900Black/Heebo_900Black.ttf", () => 1, { virtual: true });

describe("collectPhotos", () => {
  const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const big = "x".repeat(Math.floor(PHOTO_BUDGET * 0.6));

  it("stops adding photos once the budget is spent", async () => {
    const load = jest.fn(async () => big);
    const images = await collectPhotos(rows, 700, load);
    expect(Object.keys(images)).toEqual(["1"]);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("keeps every photo that fits", async () => {
    const images = await collectPhotos(rows, 700, async () => "small");
    expect(Object.keys(images)).toHaveLength(3);
  });
});
