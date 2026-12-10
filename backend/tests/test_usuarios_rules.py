from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest

from models import AreaUsuario, RolUsuario
from rules import (
    es_supervisor,
    puede_eliminarse_a_si_mismo,
    puede_gestionar_usuarios,
    resolver_area_usuario,
)


@pytest.mark.parametrize(
    "rol,esperado",
    [
        (RolUsuario.SUPERVISOR, True),
        (RolUsuario.OPERARIO, False),
        (RolUsuario.MANTENIMIENTO, False),
        (RolUsuario.ENCARGADO, False),
        ("Supervisor", True),
        ("", False),
    ],
)
def test_es_supervisor_y_gestion_usuarios(rol, esperado):
    # Act
    resultado_supervisor = es_supervisor(rol)
    resultado_gestion = puede_gestionar_usuarios(rol)

    # Assert
    assert resultado_supervisor is esperado
    assert resultado_gestion is esperado


@pytest.mark.parametrize(
    "actual,objetivo,esperado",
    [
        ("ceci", "operario1", True),
        ("ceci", "ceci", False),
        ("Ceci", "  CECI  ", False),
    ],
)
def test_puede_eliminarse_a_si_mismo(actual, objetivo, esperado):
    assert puede_eliminarse_a_si_mismo(actual, objetivo) is esperado


def test_resolver_area_usuario_por_defecto_segun_rol():
    # Arrange & Act
    area_supervisor = resolver_area_usuario(RolUsuario.SUPERVISOR, None)
    area_operario = resolver_area_usuario(RolUsuario.OPERARIO, "")
    area_espacios = resolver_area_usuario(RolUsuario.MANTENIMIENTO, "   ")

    # Assert
    assert area_supervisor == AreaUsuario.DIRECCION
    assert area_operario == AreaUsuario.PRODUCCION
    assert area_espacios == AreaUsuario.PRODUCCION


def test_resolver_area_usuario_explicita_normaliza_y_valida():
    # Act
    area = resolver_area_usuario(RolUsuario.OPERARIO, "  Mantenimiento  ")

    # Assert
    assert area == AreaUsuario.MANTENIMIENTO


def test_resolver_area_usuario_invalida_lanza_error():
    with pytest.raises(ValueError):
        resolver_area_usuario(RolUsuario.OPERARIO, "logistica")