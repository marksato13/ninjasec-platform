"""36-P-07. Lectura de órdenes para conciliación, sin ejecutar fórmulas ni acceder a la BD."""
from __future__ import annotations

import re
import unicodedata
from collections import Counter
from dataclasses import dataclass, replace
from decimal import Decimal
from io import BytesIO
from xml.etree.ElementTree import fromstring
from zipfile import ZipFile

from openpyxl import load_workbook

_MB = 1024**2
_FIELDS = ("Orden", "Cotización", "RUC", "Moneda", "Importe")
_HEADERS = {
    "orden": "Orden", "norden": "Orden", "noorden": "Orden", "nodeorden": "Orden", "ndeorden": "Orden",
    "nrodeorden": "Orden", "nroorden": "Orden", "numerodeorden": "Orden",
    "cotizacion": "Cotización", "nodecotizacion": "Cotización", "numerodecotizacion": "Cotización",
    "ncotizacion": "Cotización", "ndecotizacion": "Cotización",
    "ruc": "RUC", "moneda": "Moneda", "importe": "Importe", "total": "Importe", "monto": "Importe",
}


@dataclass(frozen=True)
class OrderRow:
    row: int
    number: str
    quote: str
    tax_id: str
    currency: str
    amount: Decimal | None
    errors: tuple[str, ...]


class _SheetError(ValueError):
    """Solo estos mensajes del lector se pueden entregar al usuario."""


def _check_archive(data: bytes) -> None:
    if len(data) > 2 * _MB:
        raise _SheetError("El archivo supera el límite de 2 MB.")
    with ZipFile(BytesIO(data)) as archive:
        if sum(entry.file_size for entry in archive.infolist()) > 16 * _MB:
            raise _SheetError("El contenido descomprimido supera el límite de 16 MB.")
        for entry in archive.infolist():
            name = entry.filename.lower()
            if name.startswith(("xl/externallinks/", "xl/querytables/", "xl/connections.", "xl/vbaproject.")):
                raise _SheetError("Usa un archivo XLSX sin macros ni conexiones externas.")
            if name.endswith(".rels"):
                relations = fromstring(archive.read(entry))
                if any(link.get("TargetMode") == "External" for link in relations):
                    raise _SheetError("Usa un archivo XLSX sin vínculos externos.")


def _headers(cells) -> dict[str, int] | None:
    columns = {}
    repeated = None
    for i, cell in enumerate(cells):
        if not isinstance(cell.value, str) or cell.data_type == "f":
            continue
        text = unicodedata.normalize("NFKD", cell.value.casefold())
        field = _HEADERS.get(re.sub("[^a-z]", "", text))
        if field:
            if field in columns:
                repeated = field
            columns[field] = i
    if len(columns) != len(_FIELDS):
        return None
    if repeated:
        raise _SheetError(f"El encabezado {repeated} está repetido.")
    return columns


def _parse_row(index: int, cells) -> OrderRow | None:
    if not any(c is not None and c.value is not None and str(c.value).strip() for c in cells):
        return None
    errors = []
    values = []
    for name, cell in zip(_FIELDS, cells):
        value = cell.value if cell is not None else None
        if isinstance(value, float) and value.is_integer():
            value = int(value)
        text = "" if value is None else str(value).strip().upper()
        if not text:
            errors.append(f"Falta el campo {name}.")
        elif cell.data_type == "f" or (isinstance(value, str) and text.startswith(("=", "+", "@", "-"))):
            errors.append(f"{name} contiene una fórmula. Pega solo valores.")
            text = ""
        elif cell.data_type in ("b", "e", "d"):
            errors.append(f"{name} contiene un valor no válido.")
            text = ""
        values.append(text)

    number, quote, tax_id, currency, raw_amount = values
    for name, code in (("Orden", number), ("Cotización", quote)):
        if len(code) > 20 or code.startswith("-"):
            errors.append(f"{name} debe ser un código válido de hasta 20 caracteres.")
    if tax_id and not re.fullmatch("[0-9]{11}", tax_id):
        errors.append("El RUC debe tener 11 dígitos.")
    if currency and currency not in ("PEN", "USD"):
        errors.append("La moneda debe ser PEN o USD.")
    amount = None
    if raw_amount:
        if re.fullmatch(r"[0-9]{1,10}(?:[.,][0-9]{1,2})?", raw_amount):
            amount = Decimal(raw_amount.replace(",", ".")).quantize(Decimal("0.01"))
        else:
            errors.append("El importe debe ser de 0 a 9999999999.99, con hasta dos decimales y sin separador de miles.")
    return OrderRow(index, number, quote, tax_id, currency, amount, tuple(errors))


def _read(sheet) -> list[OrderRow]:
    # Algunas plantillas omiten las dimensiones o conservan las de una edición anterior.
    sheet.reset_dimensions()
    rows = []
    columns = None
    for index, cells in enumerate(sheet.iter_rows(), 1):
        if columns is None:
            if index > 15:
                break
            columns = _headers(cells)
            continue
        selected = [cells[columns[key]] if columns[key] < len(cells) else None for key in _FIELDS]
        row = _parse_row(index, selected)
        if row is not None:
            rows.append(row)
            if len(rows) > 200:
                raise _SheetError("El archivo admite hasta 200 filas de datos.")

    if columns is None:
        raise _SheetError("Incluye Orden, Cotización, RUC, Moneda e Importe en las primeras 15 filas.")
    if not rows:
        raise _SheetError("No hay órdenes para conciliar.")

    numbers = Counter(row.number for row in rows if row.number)
    quotes = Counter(row.quote for row in rows if row.quote)
    for i, row in enumerate(rows):
        errors = list(row.errors)
        if numbers[row.number] > 1:
            errors.append("Orden duplicada en el archivo.")
        if quotes[row.quote] > 1:
            errors.append("Cotización duplicada en el archivo.")
        rows[i] = replace(row, errors=tuple(errors))
    return rows


def parse_orders(data: bytes) -> list[OrderRow]:
    """Devuelve todas las filas con sus incidencias o rechaza el archivo completo."""
    try:
        _check_archive(data)
        book = load_workbook(BytesIO(data), read_only=True, data_only=False, keep_links=False)
        try:
            sheet = book["Origen"] if "Origen" in book.sheetnames else book.worksheets[0]
            return _read(sheet)
        finally:
            book.close()
    except _SheetError:
        raise
    except Exception as exc:
        # ZipFile y openpyxl pueden incluir nombres de archivo o valores en la excepción.
        raise ValueError("No se pudo leer el archivo. Usa un libro XLSX válido.") from exc
