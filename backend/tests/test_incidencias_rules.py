from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest

from models import EstadoIncidencia, EstadoMaquina
from rules import estado_maquina_segun_incidencia


@pytest.mark.parametrize(
    "estado_incidencia,estado_maquina_esperado",
    [
        (EstadoIncidencia.PENDIENTE, EstadoMaquina.EN_REPARACION),
        (EstadoIncidencia.EN_PROGRESO, EstadoMaquina.EN_REPARACION),
        (EstadoIncidencia.RESUELTA, EstadoMaquina.ACTIVA),
        (EstadoIncidencia.SIN_SOLUCION, EstadoMaquina.FUERA_DE_SERVICIO),
    ],
)
def test_estado_maquina_segun_incidencia(estado_incidencia, estado_maquina_esperado):
    # Act
    resultado = estado_maquina_segun_incidencia(estado_incidencia)

    # Assert
    assert resultado == estado_maquina_esperado