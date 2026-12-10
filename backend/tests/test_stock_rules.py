from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest

from rules import (
    calcular_stock_remanente,
    hay_stock_suficiente,
    normalizar_codigo,
)


@pytest.mark.parametrize(
    "entrada,esperado",
    [
        ("  fil-001 ", "FIL-001"),
        ("MOT-005", "MOT-005"),
        ("  pla-104\n", "PLA-104"),
        ("", ""),
    ],
)
def test_normalizar_codigo(entrada, esperado):
    assert normalizar_codigo(entrada) == esperado


@pytest.mark.parametrize(
    "stock,cantidad,esperado",
    [
        (10, 3, True),    # Stock mayor a lo pedido
        (5, 5, True),     # Borde exacto: deja stock en 0
        (2, 3, False),    # RN-02: stock insuficiente
        (0, 1, False),    # Sin stock
        (5, 0, False),    # Cantidad inválida (0)
        (5, -2, False),   # Cantidad negativa
    ],
)
def test_hay_stock_suficiente(stock, cantidad, esperado):
    assert hay_stock_suficiente(stock, cantidad) is esperado


def test_calcular_stock_remanente_exitoso():
    # Arrange
    stock_inicial = 8
    cantidad = 3

    # Act
    remanente = calcular_stock_remanente(stock_inicial, cantidad)

    # Assert
    assert remanente == 5


def test_calcular_stock_remanente_rechaza_saldo_negativo():
    with pytest.raises(ValueError, match="Stock insuficiente"):
        calcular_stock_remanente(stock_disponible=2, cantidad_consumida=3)