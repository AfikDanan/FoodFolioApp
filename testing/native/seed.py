"""Adds sample recipes to a recipes.db pulled from the emulator: seed.py <db> <count>"""
import json
import sqlite3
import sys

db = sqlite3.connect(sys.argv[1])
steps = ["חותכים את הירקות 10 דקות.", "אופים בתנור ב־180 מעלות 30 דקות.", "מגישים."]
ingredients = [{"name": "עגבניות", "quantity": 4, "unit": "יחידה", "department": "פירות וירקות"}]
cats = [row[0] for row in db.execute("SELECT id FROM categories ORDER BY id")]
for i in range(int(sys.argv[2])):
    cur = db.execute(
        "INSERT INTO recipes (title, ingredients, instructions, totalTime, servings) VALUES (?, ?, ?, ?, ?)",
        (f"מתכון לדוגמה {i + 1}", json.dumps(ingredients), json.dumps({n + 1: s for n, s in enumerate(steps)}), "40", 4),
    )
    db.execute("INSERT INTO recipe_categories VALUES (?, ?)", (cur.lastrowid, cats[i % len(cats)]))
db.commit()
