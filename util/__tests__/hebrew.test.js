import { count } from "../hebrew";

it("uses the singular form for exactly one", () => {
  expect(count(1, "מתכון אחד", "מתכונים")).toBe("מתכון אחד");
});

it("puts the number before the plural form", () => {
  expect(count(0, "מתכון אחד", "מתכונים")).toBe("0 מתכונים");
  expect(count(2, "מתכון אחד", "מתכונים")).toBe("2 מתכונים");
  expect(count(12, "מוצר אחד", "מוצרים")).toBe("12 מוצרים");
});
