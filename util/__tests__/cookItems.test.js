import { addItem, itemsFromParams, itemsSignature, removeItem, resolveItems, setServings, swapItem } from "../cookItems";

const recipes = [
  { id: 5, title: "עוף", servings: 4, steps: ["a"] },
  { id: 6, title: "אורז", servings: 4, steps: ["a"] },
  { id: 7, title: "סלט", servings: 2, steps: ["a"] },
];

describe("the dish list", () => {
  it("reads a cooking day (meals × people) or a quick pick", () => {
    expect(itemsFromParams({ picks: { 5: 2 }, people: 3 }, recipes)).toEqual([{ id: 5, servings: 6 }]);
    expect(itemsFromParams({ dishes: [{ id: 6, servings: 4 }] }, recipes)).toEqual([{ id: 6, servings: 4 }]);
    expect(itemsFromParams({}, recipes)).toEqual([]);
  });

  it("turns servings into an amount factor and drops recipes that are gone", () => {
    const r = resolveItems([{ id: 7, servings: 6 }, { id: 99, servings: 2 }], recipes);
    expect(r).toHaveLength(1);
    expect(r[0].r.id).toBe(7);
    expect(r[0].factor).toBe(3);
  });

  it("swaps a recipe and keeps the servings", () => {
    expect(swapItem([{ id: 5, servings: 6 }], 5, 6)).toEqual([{ id: 6, servings: 6 }]);
  });

  it("merges when swapping onto a recipe already in the list", () => {
    const items = [{ id: 5, servings: 6 }, { id: 6, servings: 4 }];
    expect(swapItem(items, 5, 6)).toEqual([{ id: 6, servings: 10 }]);
  });

  it("adds, removes and changes servings", () => {
    let items = addItem([], recipes[2]);
    expect(items).toEqual([{ id: 7, servings: 2 }]);
    items = addItem(items, recipes[2]);
    expect(items).toEqual([{ id: 7, servings: 4 }]);
    expect(setServings(items, 7, 0)).toEqual([{ id: 7, servings: 1 }]);
    expect(removeItem(items, 7)).toEqual([]);
  });

  it("has a signature that changes with any edit and ignores order", () => {
    const a = [{ id: 5, servings: 4 }, { id: 6, servings: 2 }];
    expect(itemsSignature(a)).toBe(itemsSignature([...a].reverse()));
    expect(itemsSignature(a)).not.toBe(itemsSignature(setServings(a, 6, 3)));
  });
});
