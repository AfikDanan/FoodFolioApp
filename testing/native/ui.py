"""Find a view on the emulator by its text or content description and print its centre: ui.py <xml> <label> [min_y]
With min_y, the first match whose centre is below that y (e.g. a row inside a sheet, not the same text on the page behind)."""
import re
import sys
import xml.etree.ElementTree as ET

path, label = sys.argv[1:3]
min_y = int(sys.argv[3]) if len(sys.argv) > 3 else -1
for node in ET.parse(path).iter("node"):
    if label in (node.get("text"), node.get("content-desc")):
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds")))
        if (y1 + y2) // 2 <= min_y:
            continue
        print((x1 + x2) // 2, (y1 + y2) // 2)
        sys.exit(0)
sys.exit(f"not on screen: {label}")
