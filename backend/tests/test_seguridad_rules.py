from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest

from rules import (
    calcular_estado_intento_fallido,
    validar_password_recuperacion,
)


@pytest.mark.parametrize(
    "password,es_valida",
    [
        ("clave1", True),          # Borde exacto: 6 caracteres
        ("AdminSegura2026", True),
        ("12345", False),          # Borde inferior: 5 caracteres
        ("", False),               # Vacía
    ],
)
def test_validar_password_recuperacion(password, es_valida):
    # Act
    errores = validar_password_recuperacion(password)

    # Assert
    assert (len(errores) == 0) is es_valida


@pytest.mark.parametrize(
    "intentos_previos,intentos_esperados,bloqueado_esperado",
    [
        (0, 1, False),
        (3, 4, False),  # Borde antes del bloqueo
        (4, 5, True),   # Borde exacto de bloqueo (5to intento)
        (5, 6, True),   # Ya estaba bloqueado, sigue bloqueado
    ],
)
def test_calcular_estado_intento_fallido(
    intentos_previos, intentos_esperados, bloqueado_esperado
):
    # Act
    nuevos_intentos, bloqueado = calcular_estado_intento_fallido(intentos_previos)

    # Assert
    assert nuevos_intentos == intentos_esperados
    assert bloqueado is bloqueado_esperado