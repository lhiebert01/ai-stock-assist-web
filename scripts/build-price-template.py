"""Writes public/share-prices-template.xlsx: two columns the paste box on the price
screen accepts. The file is generated, never edited by hand:
    python3 scripts/build-price-template.py"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

wb = Workbook()
ws = wb.active
ws.title = "Share prices"
ws.append(["Ticker", "Price"])
for c in ws[1]:
    c.font, c.fill = Font(bold=True, color="1A2332"), PatternFill("solid", fgColor="E8EEF4")
for n in range(2, 12):                       # ten rows, the most one run can take
    ws[f"A{n}"].number_format = "@"          # text, so a ticker is never read as a date
    ws[f"B{n}"].number_format = "0.00"
ws.column_dimensions["A"].width, ws.column_dimensions["B"].width = 14, 14
ws.freeze_panes = "A2"
wb.save(Path(__file__).resolve().parent.parent / "public" / "share-prices-template.xlsx")
