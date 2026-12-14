"""36-P-07. Planillas ficticias en memoria, sin archivos de Excel ni base de datos."""
from decimal import Decimal
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from openpyxl import Workbook

from app.modules.work_orders.services.order_sheet import OrderRow, parse_orders


HEADERS = ["N.º de orden", "Cotización", "RUC", "Moneda", "Importe"]
ROW = ["ot-01 ", " cot-01", "20123456789", "pen", 125.50]


def workbook(*rows, header=HEADERS, start=1, template=False):
    file = Workbook()
    sheet = file.active
    if template:
        sheet.title = "Sistema"
        sheet.append(HEADERS)
        sheet.append(ROW)
        sheet = file.create_sheet("Origen")
    for _ in range(start - 1):
        sheet.append(["Instrucciones de llenado"])
    sheet.append(header)
    for row in rows:
        sheet.append(row)
    out = BytesIO()
    file.save(out)
    return out.getvalue()


def test_template_prefers_origin_and_ignores_calculations_outside_inputs():
    data = workbook(
        [1, *ROW, "=SUM(F11)"], [2, None, None, None, None, None, "=1"],
        [3, "Ot-02", "Cot-02", 20123456789, "USD", "90,05", "=1"],
        header=["x", *HEADERS, "Resultado"], start=10, template=True,
    )
    assert parse_orders(data) == [
        OrderRow(11, "OT-01", "COT-01", ROW[2], "PEN", Decimal("125.50"), ()),
        OrderRow(13, "OT-02", "COT-02", ROW[2], "USD", Decimal("90.05"), ()),
    ]


def test_first_tab_reordered_columns_header_on_row_fifteen_and_text_ids():
    data = workbook(
        ["usd", "00002", "00000000001", "00001", 0],
        header=["Moneda", "Cotizacion", "RUC", "Orden", "Importe"], start=15,
    )
    assert parse_orders(data) == [OrderRow(16, "00001", "00002", "00000000001", "USD", Decimal("0.00"), ())]


def test_missing_fields_report_every_issue_but_ignore_empty_rows():
    rows = parse_orders(workbook([], [None, None, "123", "eur", None], ROW))
    assert [r.row for r in rows] == [3, 4]
    assert len(rows[0].errors) == 5
    assert rows[0].amount is None
    assert not rows[1].errors


def test_all_duplicate_occurrences_are_marked_after_normalization():
    rows = parse_orders(workbook(
        ROW, [" OT-01", "COT-02", *ROW[2:]], ["OT-03", "COT-01", *ROW[2:]],
    ))
    assert [len(row.errors) for row in rows] == [2, 1, 1]
    assert rows[1].errors[0] in rows[0].errors
    assert rows[2].errors[0] in rows[0].errors
    assert rows[1].errors != rows[2].errors


@pytest.mark.parametrize("column", range(5))
def test_formula_in_any_input_rejects_row_without_echoing_formula(column):
    row = ROW.copy()
    row[column] = "=SUM(A1:A2)"
    item, = parse_orders(workbook(row))
    assert "fórmula" in " ".join(item.errors).lower()
    assert "SUM" not in str(item)


@pytest.mark.parametrize("amount", [-1, 1.201, "NaN", "Infinity", "2,999.01", "10000000000", True])
def test_does_not_round_or_guess_invalid_amounts(amount):
    item, = parse_orders(workbook([*ROW[:4], amount]))
    assert item.errors and item.amount is None


def test_exactly_two_hundred_rows_are_allowed():
    rows = [[f"OT-{n}", f"COT-{n}", *ROW[2:]] for n in range(201)]
    assert len(parse_orders(workbook(*rows[:200]))) == 200
    with pytest.raises(ValueError, match="200"):
        parse_orders(workbook(*rows))


def test_errors_for_bad_headers_missing_data_and_broken_workbooks():
    for data in (b"", b"no es Excel", workbook(), workbook(ROW, start=16),
                 workbook(ROW, header=HEADERS[:-1]), workbook(ROW, header=[*HEADERS, "RUC"])):
        with pytest.raises(ValueError):
            parse_orders(data)


@pytest.mark.parametrize("extra", ["xl/connections.xml", "xl/externalLinks/externalLink1.xml", "xl/vbaProject.bin"])
def test_external_connections_and_macros_are_rejected(extra):
    out = BytesIO(workbook(ROW))
    with ZipFile(out, "a") as file:
        file.writestr(extra, "<data/>")
    with pytest.raises(ValueError):
        parse_orders(out.getvalue())


def test_compressed_and_uncompressed_limits():
    with pytest.raises(ValueError, match="2 MB"):
        parse_orders(b"x" * (2 * 1024**2 + 1))
    out = BytesIO(workbook(ROW))
    with ZipFile(out, "a", compression=ZIP_DEFLATED) as file:
        file.writestr("xl/padding.bin", b"x" * 16 * 1024**2)
    with pytest.raises(ValueError, match="16 MB"):
        parse_orders(out.getvalue())


def test_preamble_is_not_a_header_even_with_repeated_labels():
    data = workbook(["N° Orden", "Cotización", "RUC", "Moneda", "Importe"], ROW, header=["Total", "Total"])
    item, = parse_orders(data)
    assert item.row == 3 and not item.errors


def test_external_relationship_is_rejected_without_opening_it():
    out = BytesIO(workbook(ROW))
    with ZipFile(out, "a") as file:
        file.writestr("xl/worksheets/_rels/sheet1.xml.rels",
                      '<Relationships><Relationship TargetMode="External" Target="https://example.invalid/"/></Relationships>')
    with pytest.raises(ValueError, match="externos"):
        parse_orders(out.getvalue())
