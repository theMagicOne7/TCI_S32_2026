"""Reglas de negocio PURAS de CLG Planta (sin base de datos ni HTTP)."""

from models import (
    AreaUsuario,
    EstadoIncidencia,
    EstadoMaquina,
    RolUsuario,
)

MIN_PASSWORD_LENGTH = 6
MAX_INTENTOS_FALLIDOS = 5


def es_supervisor(rol: RolUsuario | str) -> bool:
    """True si el rol corresponde a Supervisor."""
    valor = rol.value if isinstance(rol, RolUsuario) else str(rol)
    return valor == RolUsuario.SUPERVISOR.value


def puede_gestionar_usuarios(rol: RolUsuario | str) -> bool:
    """Solo Supervisor puede crear, editar o eliminar personal."""
    return es_supervisor(rol)


def puede_eliminarse_a_si_mismo(username_actual: str, username_objetivo: str) -> bool:
    """Impide que un supervisor borre su propia cuenta (case-insensitive)."""
    return username_actual.strip().lower() != username_objetivo.strip().lower()


def resolver_area_usuario(rol: RolUsuario, area_solicitada: str | None) -> AreaUsuario:
    """Si no se indica área, Supervisor va a dirección y el resto a producción."""
    if not area_solicitada or not area_solicitada.strip():
        return AreaUsuario.DIRECCION if rol == RolUsuario.SUPERVISOR else AreaUsuario.PRODUCCION
    return AreaUsuario(area_solicitada.strip().lower())


def validar_password_recuperacion(password: str) -> list[str]:
    """Devuelve lista de errores de contraseña en recuperación (vacía si es válida)."""
    errores: list[str] = []
    if len(password) < MIN_PASSWORD_LENGTH:
        errores.append(f"mínimo {MIN_PASSWORD_LENGTH} caracteres")
    return errores


def calcular_estado_intento_fallido(intentos_previos: int) -> tuple[int, bool]:
    """Incrementa intentos fallidos y determina si el usuario queda bloqueado."""
    nuevos_intentos = intentos_previos + 1
    bloqueado = nuevos_intentos >= MAX_INTENTOS_FALLIDOS
    return nuevos_intentos, bloqueado


def normalizar_codigo(codigo: str) -> str:
    """Normaliza códigos de máquinas y repuestos (trim + mayúsculas)."""
    return codigo.strip().upper()


def hay_stock_suficiente(stock_disponible: int, cantidad_solicitada: int) -> bool:
    """RN-02: nunca permitir consumo mayor al stock disponible."""
    if cantidad_solicitada <= 0:
        return False
    return stock_disponible >= cantidad_solicitada


def calcular_stock_remanente(stock_disponible: int, cantidad_consumida: int) -> int:
    """Calcula el saldo de inventario luego de validar stock suficiente."""
    if not hay_stock_suficiente(stock_disponible, cantidad_consumida):
        raise ValueError("Stock insuficiente o cantidad inválida")
    return stock_disponible - cantidad_consumida


def estado_maquina_segun_incidencia(estado_incidencia: EstadoIncidencia) -> EstadoMaquina | None:
    """Determina a qué estado pasa la máquina según el estado de su incidencia."""
    if estado_incidencia in (EstadoIncidencia.PENDIENTE, EstadoIncidencia.EN_PROGRESO):
        return EstadoMaquina.EN_REPARACION
    if estado_incidencia == EstadoIncidencia.RESUELTA:
        return EstadoMaquina.ACTIVA
    if estado_incidencia == EstadoIncidencia.SIN_SOLUCION:
        return EstadoMaquina.FUERA_DE_SERVICIO
    return None