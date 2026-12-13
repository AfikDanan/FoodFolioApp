"""Adds sample recipes to a recipes.db pulled from the emulator: seed.py <db> <count>"""
import json
import sqlite3
import sys

db = sqlite3.connect(sys.argv[1])
steps = ["חותכים את הירקות 10 דקות.", "אופים בתנור ב־180 מעלות 30 דקות.", "מגישים."]
# 8 ingredients, so the add-to-list sheet opens tall enough for a full drag-to-close swipe on the emulator
ingredients = [
    {"name": name, "quantity": qty, "unit": unit, "department": dept}
    for name, qty, unit, dept in [
        ("עגבניות", 4, "יחידה", "פירות וירקות"),
        ("בצל", 2, "יחידה", "פירות וירקות"),
        ("שום", 3, "שן", "פירות וירקות"),
        ("פלפל אדום", 1, "יחידה", "פירות וירקות"),
        ("שמן זית", 2, "כף", "שימורים ויבשים"),
        ("מלח", 1, "כפית", "תבלינים"),
        ("פפריקה", 1, "כפית", "תבלינים"),
        ("ביצים", 4, "יחידה", "מוצרי חלב וביצים"),
    ]
]
cats = [row[0] for row in db.execute("SELECT id FROM categories ORDER BY id")]
for i in range(int(sys.argv[2])):
    cur = db.execute(
        "INSERT INTO recipes (title, ingredients, instructions, totalTime, servings) VALUES (?, ?, ?, ?, ?)",
        (f"מתכון לדוגמה {i + 1}", json.dumps(ingredients), json.dumps({n + 1: s for n, s in enumerate(steps)}), "40", 4),
    )
    db.execute("INSERT INTO recipe_categories VALUES (?, ?)", (cur.lastrowid, cats[i % len(cats)]))
db.commit()
