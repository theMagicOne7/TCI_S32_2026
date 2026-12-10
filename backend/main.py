from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordBearer
from sqlmodel import SQLModel, Session, create_engine, select, delete, or_, text
from passlib.context import CryptContext
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from typing import List
import json
import jwt
import os
import hashlib
import secrets
import smtplib
from email.message import EmailMessage
from datetime import datetime, timedelta, timezone

from models import (
    RolUsuario,
    AreaUsuario,
    Usuario,
    Repuesto,
    RepuestoCreate,
    RepuestoUpdate,
    ReservaRequest,
    Reparacion,
    ConsumoRepuesto,
    ConsumoRequest,
    ConsumoUnificadoRequest,
    ConsumoResponse,
    ErrorResponse,
    EstadoIncidencia,
    Incidencia,
    IncidenciaCreate,
    IncidenciaUpdate,
    EstadoMaquina,
    Maquina,
    MaquinaCreate,
    MaquinaUpdate,
    CodigoRecuperacion,
    MovimientoStock,
    MovimientoStockCreate,
    OrdenCompra,
    OrdenCompraCreate,
    OrdenCompraUpdate,
    RecepcionOCRequest,
)

from rules import (
    calcular_estado_intento_fallido,
    calcular_stock_remanente,
    es_supervisor,
    estado_maquina_segun_incidencia,
    hay_stock_suficiente,
    normalizar_codigo,
    puede_eliminarse_a_si_mismo,
    resolver_area_usuario,
    validar_password_recuperacion,
)

# ==========================================
# 1. CONFIGURACIÓN DE BASE DE DATOS Y SEGURIDAD (TM-05)
# ==========================================

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+pg8000://postgres:postgres@db-mantenimiento:5432/mantenimiento_db"
)
engine = create_engine(DATABASE_URL)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# TM-05: Secreto JWT externalizado (no hardcodeado en el código fuente)
SECRET_KEY = os.getenv("JWT_SECRET_KEY") or secrets.token_urlsafe(32)
ALGORITHM = "HS256"

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")

# ==========================================
# 2. LIFESPAN: CREACIÓN DE TABLAS Y ÚNICO SUPERVISOR INICIAL
# ==========================================

def seed_initial_data() -> None:
    with Session(engine) as session:
        # Usuario administrador inicial si la base está vacía.
        if not session.exec(select(Usuario.id)).first():
            usuario_principal = Usuario(
                username="ceci",
                nombre="Cecilia",
                apellido="Ballarre",
                hashed_password=pwd_context.hash("admin123"),
                rol=RolUsuario.SUPERVISOR,
                area=AreaUsuario.DIRECCION,
            )
            session.add(usuario_principal)

        # Catálogo mínimo para que el circuito de consulta y consumo pueda
        # demostrarse desde el primer arranque sin cargar datos manualmente.
        if not session.exec(select(Repuesto.codigo)).first():
            for repuesto in (
                Repuesto(
                    codigo="FIL-001",
                    nombre="Filtro de aire industrial",
                    stock_disponible=12,
                    stock_minimo=5,
                    stock_reservado=0,
                    ubicacion="Estante A-4",
                    codigo_fabricante="MANN-C14200",
                    proveedor_habitual="Filtros Sur S.A.",
                ),
                Repuesto(
                    codigo="MOT-005",
                    nombre="Motor trifásico de cinta transportadora",
                    stock_disponible=3,
                    stock_minimo=5,
                    stock_reservado=0,
                    ubicacion="Depósito B-12",
                    codigo_fabricante="WEG-W22-1.5HP",
                    proveedor_habitual="Automatización Industrial S.R.L.",
                ),
                Repuesto(
                    codigo="PLA-104",
                    nombre="Placa de control PLC principal",
                    stock_disponible=8,
                    stock_minimo=5,
                    stock_reservado=0,
                    ubicacion="Armario eléctrico 1",
                    codigo_fabricante="SIEMENS-S7-1200",
                    proveedor_habitual="Automatización Industrial S.R.L.",
                ),
            ):
                session.add(repuesto)

        session.commit()


def preparar_columnas_existentes() -> None:
    """Actualiza instalaciones ya creadas sin perder los datos existentes."""
    if engine.dialect.name != "postgresql":
        return
    with engine.begin() as conexion:
        conexion.execute(text("ALTER TABLE usuario ADD COLUMN IF NOT EXISTS email VARCHAR"))
        conexion.execute(text("ALTER TABLE usuario ADD COLUMN IF NOT EXISTS area VARCHAR DEFAULT 'produccion'"))
        conexion.execute(text("ALTER TABLE incidencia ALTER COLUMN timestamp_creacion TYPE BIGINT"))
        conexion.execute(text("ALTER TABLE incidencia ADD COLUMN IF NOT EXISTS maquina_codigo VARCHAR"))
        conexion.execute(text("ALTER TABLE incidencia ADD COLUMN IF NOT EXISTS fotos_json VARCHAR DEFAULT '[]'"))
        conexion.execute(text("ALTER TABLE incidencia ADD COLUMN IF NOT EXISTS eventos_json VARCHAR DEFAULT '[]'"))
        conexion.execute(text("ALTER TABLE maquina ADD COLUMN IF NOT EXISTS descripcion VARCHAR"))
        conexion.execute(text("ALTER TABLE maquina ADD COLUMN IF NOT EXISTS tipo VARCHAR"))
        conexion.execute(text("ALTER TABLE maquina ADD COLUMN IF NOT EXISTS marca_modelo VARCHAR"))
        conexion.execute(text("ALTER TABLE maquina ADD COLUMN IF NOT EXISTS numero_serie VARCHAR"))
        conexion.execute(text("ALTER TABLE maquina ADD COLUMN IF NOT EXISTS criticidad VARCHAR DEFAULT 'Media'"))
        conexion.execute(text("ALTER TABLE repuesto ADD COLUMN IF NOT EXISTS stock_minimo INTEGER DEFAULT 5"))
        conexion.execute(text("ALTER TABLE repuesto ADD COLUMN IF NOT EXISTS stock_reservado INTEGER DEFAULT 0"))
        conexion.execute(text("ALTER TABLE repuesto ADD COLUMN IF NOT EXISTS codigo_fabricante VARCHAR"))
        conexion.execute(text("ALTER TABLE repuesto ADD COLUMN IF NOT EXISTS proveedor_habitual VARCHAR"))
        conexion.execute(text("ALTER TABLE movimientostock ADD COLUMN IF NOT EXISTS tipo_movimiento VARCHAR DEFAULT 'retiro'"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    SQLModel.metadata.create_all(engine)
    preparar_columnas_existentes()
    seed_initial_data()
    yield


# ==========================================
# 3. INICIALIZACIÓN DE FASTAPI, CORS Y RATE LIMIT
# ==========================================
limiter = Limiter(key_func=get_remote_address)
app = FastAPI(
    title="API Gestión Planta Farmacéutica - Auth, RBAC e Inventario",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def get_session():
    with Session(engine) as session:
        yield session


def enviar_codigo_recuperacion(destinatario: str, codigo: str) -> None:
    usuario_smtp = os.getenv("SMTP_USER")
    clave_smtp = os.getenv("SMTP_PASSWORD")
    if not usuario_smtp or not clave_smtp:
        raise HTTPException(status_code=503, detail="El correo de recuperación todavía no está configurado.")

    mensaje = EmailMessage()
    mensaje["Subject"] = "CLG Planta - código 2FA de desbloqueo y recuperación"
    mensaje["From"] = usuario_smtp
    mensaje["To"] = destinatario
    mensaje.set_content(
        "Solicitaste desbloquear o recuperar tu acceso a CLG Planta.\n\n"
        f"Tu código 2FA es: {codigo}\n\n"
        "Vence en 15 minutos. Si no solicitaste este código, ignorá este correo."
    )

    host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    puerto = int(os.getenv("SMTP_PORT", "465"))
    try:
        if puerto == 465:
            with smtplib.SMTP_SSL(host, puerto, timeout=10) as smtp:
                smtp.login(usuario_smtp, clave_smtp)
                smtp.send_message(mensaje)
        else:
            with smtplib.SMTP(host, puerto, timeout=10) as smtp:
                smtp.send_message(mensaje)
    except OSError as error:
        raise HTTPException(status_code=502, detail="No se pudo enviar el correo de recuperación.") from error

# ==========================================
# 4. DEPENDENCIAS DE VALIDACIÓN DE SESIÓN Y RBAC (TM-05)
# ==========================================
def obtener_usuario_actual(
    token: str = Depends(oauth2_scheme),
    session: Session = Depends(get_session)
) -> Usuario:

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if not username:
            raise HTTPException(status_code=401, detail="Token inválido")
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Token expirado o inválido")

    user = session.exec(select(Usuario).where(Usuario.username == username)).first()
    if not user or user.bloqueado:
        raise HTTPException(status_code=401, detail="Usuario no autorizado, suspendido o bloqueado")
    return user

def verificar_supervisor(usuario_actual: Usuario) -> None:
    if not es_supervisor(usuario_actual.rol):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acceso denegado: Se requiere rol de Supervisor para esta acción.",
        )


def verificar_escritura_operativa(usuario_actual: Usuario) -> None:
    """TM-05: Gerencia/Dirección (no Supervisor) tiene perfil de solo consulta."""
    area_val = usuario_actual.area.value if hasattr(usuario_actual.area, "value") else (usuario_actual.area or "")
    if area_val == "direccion" and usuario_actual.rol != RolUsuario.SUPERVISOR:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acceso denegado: El perfil de Gerencia es de solo consulta.",
        )


def verificar_permiso_deposito_o_mando(usuario_actual: Usuario) -> None:
    """TM-04 / TM-05: Solo Depósito, Encargado o Supervisor pueden recepcionar compras."""
    verificar_escritura_operativa(usuario_actual)
    area_val = usuario_actual.area.value if hasattr(usuario_actual.area, "value") else (usuario_actual.area or "")
    if area_val != "deposito" and usuario_actual.rol not in (RolUsuario.ENCARGADO, RolUsuario.SUPERVISOR):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acceso denegado: Solo personal de Depósito, Encargado o Supervisor puede recepcionar compras.",
        )


def buscar_maquina_por_identificador(
    session: Session,
    maquina_codigo: str | None = None,
    referencia_texto: str | None = None,
) -> Maquina | None:
    """TM-06: Prioriza el identificador estable (código PK) y usa texto como respaldo."""
    if maquina_codigo:
        maq = session.get(Maquina, maquina_codigo.strip().upper())
        if maq:
            return maq
    texto = (referencia_texto or "").strip()
    if not texto:
        return None
    # Si viene con formato "CAL-001 - Caldera", extraer el código antes del guion
    posible_codigo = texto.split(" - ")[0].strip().upper()
    maq_exacta = session.get(Maquina, posible_codigo)
    if maq_exacta:
        return maq_exacta
    return session.exec(
        select(Maquina).where(
            or_(
                Maquina.codigo.ilike(texto),
                Maquina.nombre.ilike(f"%{texto}%"),
            )
        )
    ).first()


def _registrar_evento_incidencia(incidencia: Incidencia, evento: str) -> None:
    try:
        eventos = json.loads(incidencia.eventos_json or "[]")
    except Exception:
        eventos = []
    eventos.append({
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "detalle": evento,
    })
    incidencia.eventos_json = json.dumps(eventos, ensure_ascii=False)


# ==========================================
# 5. ENDPOINTS DE AUTENTICACIÓN Y GESTIÓN DE PERSONAL
# ==========================================
@app.get("/health")
def health_check():
    """Walking skeleton para verificar estado de la API (M3)"""
    return {"status": "ok", "servicio": "auth-backend"}

@app.post("/login")
@limiter.limit("5/minute")
def login(request: Request, datos: dict, session: Session = Depends(get_session)):
    username = datos.get("username")
    password = datos.get("password")
    token_captcha = datos.get("token_captcha")

    # 1. Verificación de humano (Captcha)
    if not token_captcha:
        raise HTTPException(status_code=400, detail="Falta validación Captcha")

    # 2. Buscar usuario en PostgreSQL
    user = session.exec(select(Usuario).where(Usuario.username == username)).first()
    if not user:
        raise HTTPException(status_code=401, detail="Credenciales inválidas")

    # 3. Verificar bloqueo o suspensión
    if user.bloqueado:
        if user.intentos_fallidos >= 5:
            raise HTTPException(
                status_code=403,
                detail="Usuario bloqueado por múltiples intentos fallidos. Podés desbloquearlo con un código 2FA a tu correo o contactar al supervisor."
            )
        raise HTTPException(
            status_code=403,
            detail="Usuario suspendido por un supervisor. Contacte a administración."
        )

    # 4. Verificar contraseña hasheada con bcrypt (jamás texto plano)
    if not pwd_context.verify(password, user.hashed_password):
        user.intentos_fallidos, user.bloqueado = calcular_estado_intento_fallido(user.intentos_fallidos)
        session.commit()
        raise HTTPException(status_code=401, detail="Credenciales inválidas")

    # 5. Login exitoso: resetear contador de errores
    if user.intentos_fallidos != 0:
        user.intentos_fallidos = 0
        session.commit()

    area_valor = user.area.value if hasattr(user.area, "value") else (user.area or "produccion")

    # 6. Emitir JWT para mantener la sesión entre requests
    payload = {
        "sub": user.username,
        "rol": user.rol.value,
        "area": area_valor,
        "exp": datetime.now(timezone.utc) + timedelta(hours=2)
    }
    token = jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)

    return {
        "access_token": token,
        "token_type": "bearer",
        "usuario": user.username,
        "nombre": user.nombre,
        "apellido": user.apellido,
        "rol": user.rol.value,
        "area": area_valor,
    }


@app.post("/auth/recuperacion/solicitar")
@limiter.limit("3/minute")
def solicitar_recuperacion(request: Request, datos: dict, session: Session = Depends(get_session)):
    username = (datos.get("username") or "").strip()
    user = session.exec(select(Usuario).where(Usuario.username == username)).first()

    if not user:
        return {"mensaje": "Si el usuario tiene un correo registrado, enviamos un código 2FA."}

    # Si fue suspendido manualmente por un supervisor (bloqueado=True con intentos < 5),
    # no permitimos autodesbloqueo por correo.
    if user.bloqueado and user.intentos_fallidos < 5:
        raise HTTPException(
            status_code=403,
            detail="Tu cuenta fue suspendida por un supervisor. Contactá a administración para reactivarla."
        )

    if not user.email:
        raise HTTPException(
            status_code=400,
            detail="Este usuario no tiene un correo registrado. La cuenta permanece bloqueada; contactá al supervisor."
        )

    codigo = f"{secrets.randbelow(1_000_000):06d}"
    registro = CodigoRecuperacion(
        username=user.username,
        codigo_hash=hashlib.sha256(codigo.encode()).hexdigest(),
        vence_en=datetime.now(timezone.utc) + timedelta(minutes=15),
    )
    session.add(registro)
    session.commit()

    try:
        enviar_codigo_recuperacion(user.email, codigo)
    except HTTPException:
        raise HTTPException(
            status_code=502,
            detail="No se pudo enviar el correo con el código 2FA. La cuenta permanece bloqueada; contactá al supervisor."
        )

    return {"mensaje": f"Enviamos un código 2FA de 6 dígitos al correo registrado de '{user.username}'."}


@app.post("/auth/recuperacion/verificar")
@limiter.limit("5/minute")
def confirmar_recuperacion(request: Request, datos: dict, session: Session = Depends(get_session)):
    username = (datos.get("username") or "").strip()
    codigo = (datos.get("codigo") or "").strip()
    nueva_password = datos.get("nueva_password") or ""
    if validar_password_recuperacion(nueva_password):
        raise HTTPException(status_code=400, detail="La nueva contraseña debe tener al menos 6 caracteres.")

    registro = session.exec(
        select(CodigoRecuperacion)
        .where(CodigoRecuperacion.username == username)
        .where(CodigoRecuperacion.usado == False)
        .order_by(CodigoRecuperacion.id.desc())
    ).first()
    if not registro or registro.vence_en < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="El código no es válido o venció.")
    if not secrets.compare_digest(registro.codigo_hash, hashlib.sha256(codigo.encode()).hexdigest()):
        raise HTTPException(status_code=400, detail="El código no es válido o venció.")

    user = session.exec(select(Usuario).where(Usuario.username == username)).first()
    if not user:
        raise HTTPException(status_code=400, detail="El código no es válido o venció.")
    if user.bloqueado and user.intentos_fallidos < 5:
        raise HTTPException(
            status_code=403,
            detail="Tu cuenta fue suspendida por un supervisor. Contactá a administración para reactivarla."
        )

    user.hashed_password = pwd_context.hash(nueva_password)
    user.bloqueado = False
    user.intentos_fallidos = 0
    registro.usado = True
    session.add(user)
    session.add(registro)
    session.commit()
    return {"mensaje": "Contraseña actualizada y usuario desbloqueado. Ya podés iniciar sesión."}

@app.post("/usuarios", status_code=201)
def crear_nuevo_usuario(
    datos: dict,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session)
):
    """Permite únicamente a usuarios con rol Supervisor registrar nuevos usuarios"""
    verificar_supervisor(usuario_actual)

    nuevo_username = (datos.get("username") or "").strip()
    nueva_password = datos.get("password")
    nuevo_rol = datos.get("rol")
    nueva_area = datos.get("area")
    nombre = (datos.get("nombre") or datos.get("nombre_completo") or nuevo_username).strip()
    apellido = (datos.get("apellido") or "").strip()
    email = (datos.get("email") or "").strip().lower() or None

    if not nuevo_username or not nueva_password or not nuevo_rol:
        raise HTTPException(status_code=400, detail="Faltan datos obligatorios (username, password, rol)")

    # Validar que el rol enviado exista en el Enum
    try:
        rol_enum = RolUsuario(nuevo_rol)
    except ValueError:
        roles_validos = [r.value for r in RolUsuario]
        raise HTTPException(status_code=400, detail=f"Rol inválido. Opciones: {roles_validos}")

    # Validar área (por defecto 'direccion' si es Supervisor, o 'produccion' si no se indica)
    try:
        area_enum = resolver_area_usuario(rol_enum, nueva_area)
    except ValueError:
        areas_validas = [a.value for a in AreaUsuario]
        raise HTTPException(status_code=400, detail=f"Área inválida. Opciones: {areas_validas}")

    # Verificar que no exista un usuario duplicado
    existente = session.exec(
        select(Usuario.id).where(Usuario.username.ilike(nuevo_username))).first()
    if existente:
        raise HTTPException(status_code=400, detail="El nombre de usuario ya está en uso")

    nuevo_usuario = Usuario(
        username=nuevo_username,
        apellido=apellido,
        nombre=nombre,
        email=email,
        hashed_password=pwd_context.hash(nueva_password),
        rol=rol_enum,
        area=area_enum,
    )
    session.add(nuevo_usuario)
    session.commit()
    session.refresh(nuevo_usuario)

    return {
        "mensaje": f"Usuario '{nuevo_usuario.username}' creado exitosamente por {usuario_actual.username}",
        "usuario": {
            "id": nuevo_usuario.id,
            "username": nuevo_usuario.username,
            "apellido": nuevo_usuario.apellido,
            "nombre": nuevo_usuario.nombre,
            "email": nuevo_usuario.email,
            "rol": nuevo_usuario.rol.value,
            "area": nuevo_usuario.area.value,
            "bloqueado": nuevo_usuario.bloqueado,
            "intentos_fallidos": nuevo_usuario.intentos_fallidos,
        },
        "rol": nuevo_usuario.rol.value,
        "area": nuevo_usuario.area.value,
    }

@app.delete("/usuarios/{username_a_eliminar}", status_code=200)
def eliminar_usuario(
    username_a_eliminar: str,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session)
):

    verificar_supervisor(usuario_actual)

    # Evitar que el usuario se elimine a sí mismo por accidente
    if not puede_eliminarse_a_si_mismo(usuario_actual.username, username_a_eliminar):
        raise HTTPException(
            status_code=400,
            detail="No puedes eliminar tu propia cuenta de usuario activa."
        )

    # Buscar el usuario a eliminar en la base de datos
    stmt = (
        delete(Usuario)
        .where(Usuario.username == username_a_eliminar)
        .returning(Usuario.id)
    )
    eliminado = session.exec(stmt).first()
    if not eliminado:
        raise HTTPException(status_code=404, detail="El usuario no existe")

    session.commit()
    return {"mensaje": f"Usuario '{username_a_eliminar}' eliminado exitosamente"}

@app.get("/usuarios")
def listar_usuarios(
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session)
):
    usuarios = session.exec(select(Usuario).order_by(Usuario.id)).all()
    return [
        {
            "id": u.id,
            "username": u.username,
            "apellido": u.apellido,
            "nombre": u.nombre,
            "email": u.email,
            "rol": u.rol.value if hasattr(u.rol, "value") else u.rol,
            "area": u.area.value if hasattr(u.area, "value") else (u.area or "produccion"),
            "bloqueado": u.bloqueado,
            "intentos_fallidos": u.intentos_fallidos
        }
        for u in usuarios
    ]

@app.put("/usuarios/{username_a_editar}")
def editar_usuario(
    username_a_editar: str,
    datos: dict,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session)
):

    verificar_supervisor(usuario_actual)

    nuevo_username = (datos.get("username") or "").strip() or None
    nueva_password = datos.get("password")
    nuevo_rol = datos.get("rol")
    nueva_area = datos.get("area")
    nuevo_apellido = datos.get("apellido")
    nuevo_nombre = datos.get("nombre")
    nuevo_email = datos.get("email")
    nuevo_bloqueado = datos.get("bloqueado")

    if nuevo_username and nuevo_username.lower() != username_a_editar.lower():
        candidatos = session.exec(
            select(Usuario).where(
                or_(
                    Usuario.username == username_a_editar,
                    Usuario.username.ilike(nuevo_username),
                )
            )
        ).all()
        user_db = next((u for u in candidatos if u.username == username_a_editar), None)
        if not user_db:
            raise HTTPException(status_code=404, detail="El usuario no existe")
        if any(u.id != user_db.id for u in candidatos):
            raise HTTPException(status_code=400, detail="El nuevo nombre de usuario ya está en uso")
        user_db.username = nuevo_username
    else:
        user_db = session.exec(
            select(Usuario).where(Usuario.username == username_a_editar)
        ).first()
        if not user_db:
            raise HTTPException(status_code=404, detail="El usuario no existe")

    if nuevo_apellido is not None:
        user_db.apellido = nuevo_apellido

    if nuevo_nombre is not None:
        user_db.nombre = nuevo_nombre

    if nuevo_email is not None:
        user_db.email = nuevo_email.strip().lower() or None

    if nuevo_bloqueado is not None:
        if bool(nuevo_bloqueado) and usuario_actual.username.lower() == user_db.username.lower():
            raise HTTPException(
                status_code=400,
                detail="No podés suspender tu propia cuenta de supervisor activa."
            )
        user_db.bloqueado = bool(nuevo_bloqueado)
        if not user_db.bloqueado:
            user_db.intentos_fallidos = 0

    if nueva_password:
        user_db.hashed_password = pwd_context.hash(nueva_password)

    if nuevo_rol:
        try:
            user_db.rol = RolUsuario(nuevo_rol)
        except ValueError:
            roles_validos = [r.value for r in RolUsuario]
            raise HTTPException(status_code=400, detail=f"Rol inválido. Opciones: {roles_validos}")

    if nueva_area:
        try:
            user_db.area = AreaUsuario(nueva_area.strip().lower())
        except ValueError:
            areas_validas = [a.value for a in AreaUsuario]
            raise HTTPException(status_code=400, detail=f"Área inválida. Opciones: {areas_validas}")

    session.commit()
    session.refresh(user_db)

    return {
        "mensaje": f"Usuario '{user_db.username}' actualizado exitosamente",
        "usuario": user_db.username,
        "rol": user_db.rol.value,
        "area": user_db.area.value if hasattr(user_db.area, "value") else user_db.area,
        "apellido": user_db.apellido,
        "nombre": user_db.nombre,
        "email": user_db.email,
        "bloqueado": user_db.bloqueado,
    }

# ==========================================
# 6. CRUD DE MÁQUINAS DE PLANTA
# ==========================================

@app.get("/maquinas", response_model=List[Maquina])
def listar_maquinas(
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    return session.exec(select(Maquina).order_by(Maquina.codigo)).all()


@app.post("/maquinas", response_model=Maquina, status_code=status.HTTP_201_CREATED)
def crear_maquina(
    datos: MaquinaCreate,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    verificar_escritura_operativa(usuario_actual)
    codigo_norm = normalizar_codigo(datos.codigo)
    if session.get(Maquina, codigo_norm):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Ya existe una máquina con código '{codigo_norm}'.",
        )

    nueva = Maquina(
        codigo=codigo_norm,
        nombre=datos.nombre.strip(),
        sector=datos.sector.strip(),
        descripcion=(datos.descripcion or "").strip() or None,
        tipo=(datos.tipo or "").strip() or None,
        marca_modelo=(datos.marca_modelo or "").strip() or None,
        numero_serie=(datos.numero_serie or "").strip() or None,
        criticidad=(datos.criticidad or "Media").strip() or "Media",
        estado=datos.estado,
    )
    session.add(nueva)
    session.commit()
    session.refresh(nueva)
    return nueva


@app.patch("/maquinas/{codigo}", response_model=Maquina)
def actualizar_maquina(
    codigo: str,
    datos: MaquinaUpdate,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    verificar_escritura_operativa(usuario_actual)
    maquina = session.get(Maquina, normalizar_codigo(codigo))
    if not maquina:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Máquina no encontrada.")

    if datos.nombre is not None:
        maquina.nombre = datos.nombre.strip()
    if datos.sector is not None:
        maquina.sector = datos.sector.strip()
    if datos.descripcion is not None:
        maquina.descripcion = datos.descripcion.strip() or None
    if datos.tipo is not None:
        maquina.tipo = datos.tipo.strip() or None
    if datos.marca_modelo is not None:
        maquina.marca_modelo = datos.marca_modelo.strip() or None
    if datos.numero_serie is not None:
        maquina.numero_serie = datos.numero_serie.strip() or None
    if datos.criticidad is not None:
        maquina.criticidad = datos.criticidad.strip() or "Media"
    if datos.estado is not None:
        maquina.estado = datos.estado
    elif datos.activa is not None:
        maquina.estado = EstadoMaquina.ACTIVA if datos.activa else EstadoMaquina.FUERA_DE_SERVICIO

    session.add(maquina)
    session.commit()
    session.refresh(maquina)
    return maquina


# ==========================================
# 7. INVENTARIO, RESERVAS (RN-10) Y CONSUMO TRANSACCIONAL (TM-01/02/03)
# ==========================================

@app.get("/repuestos", response_model=List[Repuesto])
def listar_repuestos(
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    return session.exec(select(Repuesto).order_by(Repuesto.codigo)).all()


@app.get(
    "/repuestos/{codigo}",
    response_model=Repuesto,
    responses={404: {"model": ErrorResponse}},
)
def obtener_repuesto(
    codigo: str,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    repuesto = session.get(Repuesto, codigo.strip().upper())
    if not repuesto:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"error": f"Repuesto '{codigo}' no encontrado."},
        )
    return repuesto


@app.post("/repuestos", response_model=Repuesto, status_code=status.HTTP_201_CREATED)
def crear_repuesto(
    datos: RepuestoCreate,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    verificar_escritura_operativa(usuario_actual)
    codigo_norm = normalizar_codigo(datos.codigo)
    if session.get(Repuesto, codigo_norm):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"El repuesto '{codigo_norm}' ya existe en el inventario.",
        )

    nuevo = Repuesto(
        codigo=codigo_norm,
        nombre=datos.nombre.strip(),
        stock_disponible=datos.stock_disponible,
        stock_minimo=datos.stock_minimo,
        stock_reservado=datos.stock_reservado,
        ubicacion=datos.ubicacion.strip(),
        codigo_fabricante=(datos.codigo_fabricante or "").strip() or None,
        proveedor_habitual=(datos.proveedor_habitual or "").strip() or None,
    )
    session.add(nuevo)
    session.commit()
    session.refresh(nuevo)
    return nuevo


@app.patch(
    "/repuestos/{codigo}",
    response_model=Repuesto,
    responses={404: {"model": ErrorResponse}},
)
def actualizar_repuesto(
    codigo: str,
    datos: RepuestoUpdate,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    verificar_escritura_operativa(usuario_actual)
    repuesto = session.get(Repuesto, codigo.strip().upper())
    if not repuesto:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"error": f"Repuesto '{codigo}' no encontrado."},
        )

    if datos.nombre is not None:
        repuesto.nombre = datos.nombre.strip()
    if datos.ubicacion is not None:
        repuesto.ubicacion = datos.ubicacion.strip()
    if datos.stock_disponible is not None:
        repuesto.stock_disponible = datos.stock_disponible
    if datos.stock_minimo is not None:
        repuesto.stock_minimo = datos.stock_minimo
    if datos.stock_reservado is not None:
        repuesto.stock_reservado = datos.stock_reservado
    if datos.codigo_fabricante is not None:
        repuesto.codigo_fabricante = datos.codigo_fabricante.strip() or None
    if datos.proveedor_habitual is not None:
        repuesto.proveedor_habitual = datos.proveedor_habitual.strip() or None

    session.add(repuesto)
    session.commit()
    session.refresh(repuesto)
    return repuesto


@app.post("/repuestos/{codigo}/reservar", response_model=Repuesto)
def reservar_repuesto(
    codigo: str,
    datos: ReservaRequest,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    """TM-03 (RN-10): Reserva atómica protegida contra concurrencia."""
    verificar_escritura_operativa(usuario_actual)
    cod_norm = codigo.strip().upper()
    repuesto = session.exec(
        select(Repuesto).where(Repuesto.codigo == cod_norm).with_for_update()
    ).first()
    if not repuesto:
        raise HTTPException(status_code=404, detail=f"Repuesto '{cod_norm}' no encontrado.")

    disponible_libre = repuesto.stock_disponible - repuesto.stock_reservado
    if disponible_libre < datos.cantidad:
        raise HTTPException(
            status_code=409,
            detail=f"Stock libre insuficiente para reservar '{cod_norm}'. Libre: {disponible_libre}, solicitado: {datos.cantidad}.",
        )

    repuesto.stock_reservado += datos.cantidad
    session.add(repuesto)
    session.commit()
    session.refresh(repuesto)
    return repuesto


@app.post("/repuestos/{codigo}/liberar", response_model=Repuesto)
def liberar_reserva_repuesto(
    codigo: str,
    datos: ReservaRequest,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    """TM-03 (RN-10): Libera unidades reservadas de forma atómica."""
    verificar_escritura_operativa(usuario_actual)
    cod_norm = codigo.strip().upper()
    repuesto = session.exec(
        select(Repuesto).where(Repuesto.codigo == cod_norm).with_for_update()
    ).first()
    if not repuesto:
        raise HTTPException(status_code=404, detail=f"Repuesto '{cod_norm}' no encontrado.")

    if repuesto.stock_reservado < datos.cantidad:
        raise HTTPException(
            status_code=409,
            detail=f"No se pueden liberar {datos.cantidad} u. (reservadas actualmente: {repuesto.stock_reservado}).",
        )

    repuesto.stock_reservado -= datos.cantidad
    session.add(repuesto)
    session.commit()
    session.refresh(repuesto)
    return repuesto


@app.post("/operaciones/consumo", status_code=status.HTTP_201_CREATED)
def registrar_consumo_unificado(
    datos: ConsumoUnificadoRequest,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    """
    TM-01 & TM-02: Operación única y atómica con bloqueo de fila (with_for_update).
    Descuenta stock, graba MovimientoStock (retiro o consumo_incidencia) y vincula al ticket.
    Si cualquier paso falla, PostgreSQL revierte toda la transacción.
    """
    verificar_escritura_operativa(usuario_actual)
    cod_norm = datos.codigo_repuesto.strip().upper()

    # Bloqueo pesimista a nivel fila para evitar consumos concurrentes que excedan el saldo
    repuesto = session.exec(
        select(Repuesto).where(Repuesto.codigo == cod_norm).with_for_update()
    ).first()
    if not repuesto:
        raise HTTPException(status_code=404, detail=f"Repuesto '{cod_norm}' no encontrado.")

    disponible_efectivo = (
        repuesto.stock_disponible
        if datos.usar_reserva
        else (repuesto.stock_disponible - repuesto.stock_reservado)
    )
    if disponible_efectivo < datos.cantidad:
        raise HTTPException(
            status_code=409,
            detail=f"Stock insuficiente para '{cod_norm}'. Disponible: {disponible_efectivo}, solicitado: {datos.cantidad}.",
        )

    ahora = datetime.now(timezone.utc)
    fecha_str = (datos.fecha or "").strip() or ahora.strftime("%d/%m/%Y")
    hora_str = (datos.hora or "").strip() or ahora.strftime("%H:%M:%S")
    area_val = usuario_actual.area.value if hasattr(usuario_actual.area, "value") else (usuario_actual.area or "mantenimiento")
    nombre_operario = f"{usuario_actual.nombre or usuario_actual.username} ({usuario_actual.username.upper()})"

    # 1. Descontar stock físico (y reserva si correspondía)
    repuesto.stock_disponible -= datos.cantidad
    if datos.usar_reserva:
        repuesto.stock_reservado = max(0, repuesto.stock_reservado - datos.cantidad)
    session.add(repuesto)

    # 2. Vincular incidencia si se informó incidencia_id
    maquina_ref = (datos.maquina_codigo or "").strip().upper() or "N/A"
    tipo_mov = "retiro"
    if datos.incidencia_id is not None:
        incidencia = session.exec(
            select(Incidencia).where(Incidencia.id == datos.incidencia_id).with_for_update()
        ).first()
        if not incidencia:
            raise HTTPException(status_code=404, detail=f"Incidencia #{datos.incidencia_id} no encontrada.")

        tipo_mov = "consumo_incidencia"
        maquina_ref = incidencia.maquina_codigo or incidencia.maquina

        try:
            lista_usados = json.loads(incidencia.repuestos_utilizados_json or "[]")
        except Exception:
            lista_usados = []

        existente_item = next((i for i in lista_usados if i.get("codigo") == cod_norm), None)
        if existente_item:
            existente_item["cantidad"] = existente_item.get("cantidad", 0) + datos.cantidad
        else:
            lista_usados.append({"codigo": cod_norm, "cantidad": datos.cantidad})
        incidencia.repuestos_utilizados_json = json.dumps(lista_usados, ensure_ascii=False)
        _registrar_evento_incidencia(incidencia, f"Consumo de {datos.cantidad} u. de {cod_norm} por {nombre_operario}")
        session.add(incidencia)

        # Registro formal en ConsumoRepuesto
        reparacion = session.get(Reparacion, incidencia.id)
        if not reparacion:
            reparacion = Reparacion(
                id=incidencia.id,
                equipo=maquina_ref,
                descripcion=incidencia.descripcion,
                estado="ACTIVA",
            )
            session.add(reparacion)
            session.flush()
        session.add(
            ConsumoRepuesto(
                reparacion_id=incidencia.id,
                codigo_repuesto=cod_norm,
                cantidad_consumida=datos.cantidad,
                stock_remanente=repuesto.stock_disponible,
            )
        )

    # 3. Registrar MovimientoStock inmutable en la misma transacción
    motivo_final = (datos.motivo_uso or "").strip() or (
        f"Consumo en ticket #{datos.incidencia_id}" if datos.incidencia_id else "Retiro directo de pañol"
    )
    movimiento = MovimientoStock(
        fecha=fecha_str,
        hora=hora_str,
        codigo=cod_norm,
        cantidad=datos.cantidad,
        tipo_movimiento=tipo_mov,
        operario=nombre_operario,
        turno=datos.turno,
        motivoUso=motivo_final,
        maquinaVinculada=maquina_ref,
        area=area_val,
    )
    session.add(movimiento)

    session.commit()
    session.refresh(repuesto)
    session.refresh(movimiento)

    return {
        "repuesto": repuesto,
        "movimiento": movimiento,
    }


@app.post(
    "/reparaciones/{reparacion_id}/consumos",
    response_model=ConsumoResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
    },
)
def registrar_consumo_repuesto(
    reparacion_id: int,
    datos: ConsumoRequest,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    """Mantiene compatibilidad con pruebas OpenAPI protegidas con bloqueo de fila (TM-02)."""
    verificar_escritura_operativa(usuario_actual)
    reparacion = session.get(Reparacion, reparacion_id)
    if not reparacion:
        reparacion = Reparacion(
            id=reparacion_id,
            equipo="Desconocido",
            descripcion="Reparación creada automáticamente al registrar consumo.",
            estado="ACTIVA",
        )
        session.add(reparacion)
        session.flush()

    cod_norm = datos.codigo_repuesto.strip().upper()
    repuesto = session.exec(
        select(Repuesto).where(Repuesto.codigo == cod_norm).with_for_update()
    ).first()
    if not repuesto:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"error": f"Repuesto '{cod_norm}' no encontrado."},
        )

    disponible_libre = repuesto.stock_disponible - repuesto.stock_reservado
    if disponible_libre < datos.cantidad:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={
                "error": f"Stock insuficiente para '{repuesto.codigo}'. Disponible: {disponible_libre}, solicitado: {datos.cantidad}."
            },
        )

    repuesto.stock_disponible -= datos.cantidad
    consumo = ConsumoRepuesto(
        reparacion_id=reparacion_id,
        codigo_repuesto=repuesto.codigo,
        cantidad_consumida=datos.cantidad,
        stock_remanente=repuesto.stock_disponible,
    )

    session.add(repuesto)
    session.add(consumo)
    session.commit()
    session.refresh(consumo)

    return ConsumoResponse(
        id_consumo=consumo.id,
        reparacion_id=consumo.reparacion_id,
        codigo_repuesto=consumo.codigo_repuesto,
        cantidad_consumida=consumo.cantidad_consumida,
        stock_remanente=consumo.stock_remanente,
        timestamp=consumo.timestamp,
    )


# ==========================================
# 8. CRUD DE INCIDENCIAS (TM-06 / TM-07)
# ==========================================

@app.get("/incidencias", response_model=List[Incidencia])
def listar_incidencias(
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    return session.exec(select(Incidencia).order_by(Incidencia.id.desc())).all()


@app.post("/incidencias", response_model=Incidencia, status_code=status.HTTP_201_CREATED)
def crear_incidencia(
    datos: IncidenciaCreate,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    verificar_escritura_operativa(usuario_actual)
    maq = buscar_maquina_por_identificador(session, datos.maquina_codigo, datos.maquina)
    codigo_estable = maq.codigo if maq else (datos.maquina_codigo or "").strip().upper() or None

    nueva = Incidencia(
        timestamp_creacion=datos.timestamp_creacion,
        fecha=datos.fecha,
        hora=datos.hora,
        maquina=datos.maquina.strip(),
        maquina_codigo=codigo_estable,
        descripcion=datos.descripcion.strip(),
        operario=datos.operario.strip(),
        fotos_json=datos.fotos_json or "[]",
        estado=EstadoIncidencia.PENDIENTE,
    )
    _registrar_evento_incidencia(nueva, f"Falla reportada por {nueva.operario}")
    session.add(nueva)

    # Pasar la máquina asociada a EN_REPARACION
    if maq:
        maq.estado = EstadoMaquina.EN_REPARACION
        session.add(maq)

    session.commit()
    session.refresh(nueva)
    return nueva


@app.patch("/incidencias/{incidencia_id}", response_model=Incidencia)
def actualizar_incidencia(
    incidencia_id: int,
    datos: IncidenciaUpdate,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    verificar_escritura_operativa(usuario_actual)
    incidencia = session.get(Incidencia, incidencia_id)
    if not incidencia:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incidencia no encontrada.")

    if datos.estado is not None:
        incidencia.estado = datos.estado
        _registrar_evento_incidencia(incidencia, f"Cambio de estado a '{datos.estado.value}' por {usuario_actual.username}")
    if datos.repuestos_utilizados_json is not None:
        incidencia.repuestos_utilizados_json = datos.repuestos_utilizados_json
    if datos.fotos_json is not None:
        incidencia.fotos_json = datos.fotos_json
    if datos.fecha_resolucion is not None:
        incidencia.fecha_resolucion = datos.fecha_resolucion
    if datos.hora_resolucion is not None:
        incidencia.hora_resolucion = datos.hora_resolucion
    if datos.tiempo_total_str is not None:
        incidencia.tiempo_total_str = datos.tiempo_total_str

    # Cuando el técnico (Mantenimiento) toma la falla en progreso, abre la Reparación real
    if datos.estado == EstadoIncidencia.EN_PROGRESO:
        reparacion = session.get(Reparacion, incidencia.id)
        if not reparacion:
            session.add(
                Reparacion(
                    id=incidencia.id,
                    equipo=incidencia.maquina_codigo or incidencia.maquina,
                    descripcion=incidencia.descripcion,
                    estado="ACTIVA",
                )
            )

    # Cuando el técnico resuelve la falla, cierra la Reparación y devuelve la máquina a ACTIVA
    elif datos.estado == EstadoIncidencia.RESUELTA:
        reparacion = session.get(Reparacion, incidencia.id)
        if reparacion:
            reparacion.estado = "FINALIZADA"
            session.add(reparacion)

        maq = buscar_maquina_por_identificador(session, incidencia.maquina_codigo, incidencia.maquina)
        if maq:
            maq.estado = EstadoMaquina.ACTIVA
            session.add(maq)

    # Cuando la reparación no tiene solución, cierra la Reparación y deja la máquina FUERA_DE_SERVICIO
    elif datos.estado == EstadoIncidencia.SIN_SOLUCION:
        reparacion = session.get(Reparacion, incidencia.id)
        if reparacion:
            reparacion.estado = "SIN_SOLUCION"
            session.add(reparacion)

        maq = buscar_maquina_por_identificador(session, incidencia.maquina_codigo, incidencia.maquina)
        if maq:
            maq.estado = EstadoMaquina.FUERA_DE_SERVICIO
            session.add(maq)

    session.add(incidencia)
    session.commit()
    session.refresh(incidencia)
    return incidencia
# ==========================================
# 9. AUDITORÍAS Y MOVIMIENTOS DE STOCK
# ==========================================

@app.get("/movimientos", response_model=List[MovimientoStock])
def listar_movimientos(
    area: str | None = None,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    query = select(MovimientoStock).order_by(MovimientoStock.id.desc())
    if area:
        query = query.where(MovimientoStock.area == area)
    return session.exec(query).all()


@app.post("/movimientos", response_model=MovimientoStock, status_code=status.HTTP_201_CREATED)
def registrar_movimiento(
    datos: MovimientoStockCreate,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    verificar_escritura_operativa(usuario_actual)
    nuevo = MovimientoStock(
        fecha=datos.fecha,
        hora=datos.hora,
        codigo=normalizar_codigo(datos.codigo),
        cantidad=datos.cantidad,
        tipo_movimiento=datos.tipo_movimiento,
        operario=datos.operario.strip(),
        turno=datos.turno.strip(),
        motivoUso=datos.motivoUso.strip(),
        maquinaVinculada=datos.maquinaVinculada.strip(),
        area=datos.area,
    )
    session.add(nuevo)
    session.commit()
    session.refresh(nuevo)
    return nuevo

# ==========================================
# 10. ÓRDENES DE COMPRA Y RECEPCIÓN TRANSACCIONAL (TM-04)
# ==========================================

@app.get("/ordenes-compra", response_model=List[OrdenCompra])
def listar_ordenes_compra(
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    return session.exec(select(OrdenCompra)).all()


@app.post("/ordenes-compra", response_model=OrdenCompra, status_code=status.HTTP_201_CREATED)
def crear_orden_compra(
    datos: OrdenCompraCreate,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    verificar_escritura_operativa(usuario_actual)
    existente = session.get(OrdenCompra, datos.id)
    if existente:
        return existente

    nueva = OrdenCompra(
        id=datos.id,
        numeroOC=datos.numeroOC,
        proveedor=datos.proveedor,
        fechaEmision=datos.fechaEmision,
        horaEmision=datos.horaEmision,
        creadoPor=datos.creadoPor,
        fechaRecepcion=datos.fechaRecepcion,
        horaRecepcion=datos.horaRecepcion,
        recibidoPor=datos.recibidoPor,
        observacion=datos.observacion,
        estado=datos.estado,
        items_json=datos.items_json,
    )
    session.add(nueva)
    session.commit()
    session.refresh(nueva)
    return nueva


@app.patch("/ordenes-compra/{oc_id}", response_model=OrdenCompra)
def actualizar_orden_compra(
    oc_id: str,
    datos: OrdenCompraUpdate,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    verificar_permiso_deposito_o_mando(usuario_actual)
    oc = session.exec(
        select(OrdenCompra).where(OrdenCompra.id == oc_id).with_for_update()
    ).first()
    if not oc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Orden de compra no encontrada.")

    if datos.estado is not None:
        oc.estado = datos.estado
    if datos.items_json is not None:
        oc.items_json = datos.items_json
    if datos.fechaRecepcion is not None:
        oc.fechaRecepcion = datos.fechaRecepcion
    if datos.horaRecepcion is not None:
        oc.horaRecepcion = datos.horaRecepcion
    if datos.recibidoPor is not None:
        oc.recibidoPor = datos.recibidoPor
    if datos.observacion is not None:
        oc.observacion = datos.observacion

    session.add(oc)
    session.commit()
    session.refresh(oc)
    return oc


@app.post("/ordenes-compra/{oc_id}/recepcionar", response_model=OrdenCompra)
def recepcionar_orden_compra_atomica(
    oc_id: str,
    datos: RecepcionOCRequest,
    usuario_actual: Usuario = Depends(obtener_usuario_actual),
    session: Session = Depends(get_session),
):
    """
    TM-04: Recepción transaccional atómica.
    Bloquea la OC con with_for_update(), valida remanentes, suma stock (o da de alta),
    graba MovimientoStock (tipo 'ingreso') y actualiza la OC en una única transacción.
    """
    verificar_permiso_deposito_o_mando(usuario_actual)

    oc = session.exec(
        select(OrdenCompra).where(OrdenCompra.id == oc_id).with_for_update()
    ).first()
    if not oc:
        raise HTTPException(status_code=404, detail="Orden de compra no encontrada.")
    if oc.estado in ("completada", "anulada"):
        raise HTTPException(status_code=409, detail=f"La orden {oc.numeroOC} ya está en estado '{oc.estado}'.")

    try:
        items_oc = json.loads(oc.items_json or "[]")
    except Exception:
        items_oc = []

    mapa_ingresos = {
        i.codigoRepuesto.strip().upper(): i
        for i in datos.items
        if i.cantidadIngresada > 0
    }
    if not mapa_ingresos:
        raise HTTPException(status_code=400, detail="Debe ingresar al menos una unidad para recepcionar.")

    ahora = datetime.now(timezone.utc)
    fecha_str = (datos.fecha or "").strip() or ahora.strftime("%d/%m/%Y")
    hora_str = (datos.hora or "").strip() or ahora.strftime("%H:%M:%S")
    nombre_receptor = f"{usuario_actual.nombre or usuario_actual.username} ({usuario_actual.rol.value})"

    todas_completas = True
    for item in items_oc:
        cod = item["codigoRepuesto"].strip().upper()
        pedida = int(item.get("cantidadPedida", 0))
        ya_recibida = int(item.get("cantidadYaRecibida", 0))
        remanente = pedida - ya_recibida

        ingreso_req = mapa_ingresos.get(cod)
        if ingreso_req:
            cant_in = ingreso_req.cantidadIngresada
            if cant_in > remanente:
                raise HTTPException(
                    status_code=409,
                    detail=f"La cantidad recibida de '{cod}' ({cant_in}) supera el remanente pendiente ({remanente}).",
                )
            ya_recibida += cant_in
            item["cantidadYaRecibida"] = ya_recibida

            # Bloqueo del repuesto o alta atómica si es código nuevo
            repuesto = session.exec(
                select(Repuesto).where(Repuesto.codigo == cod).with_for_update()
            ).first()
            if repuesto:
                repuesto.stock_disponible += cant_in
                if not repuesto.proveedor_habitual and oc.proveedor:
                    repuesto.proveedor_habitual = oc.proveedor
                session.add(repuesto)
            else:
                nuevo_rep = Repuesto(
                    codigo=cod,
                    nombre=(ingreso_req.nombreNuevo or item.get("nombreRepuesto") or f"Repuesto {cod}").strip(),
                    stock_disponible=cant_in,
                    stock_minimo=5,
                    stock_reservado=0,
                    ubicacion=(ingreso_req.ubicacionNueva or "Depósito Central").strip(),
                    codigo_fabricante=item.get("codigoFabricante"),
                    proveedor_habitual=oc.proveedor,
                )
                session.add(nuevo_rep)

            # Movimiento de ingreso auditado
            session.add(
                MovimientoStock(
                    fecha=fecha_str,
                    hora=hora_str,
                    codigo=cod,
                    cantidad=cant_in,
                    tipo_movimiento="ingreso",
                    operario=nombre_receptor,
                    turno=datos.turno,
                    motivoUso=f"Ingreso a depósito por {oc.numeroOC}",
                    maquinaVinculada="N/A",
                    area="deposito",
                )
            )

        if ya_recibida < pedida:
            todas_completas = False

    oc.items_json = json.dumps(items_oc, ensure_ascii=False)
    oc.estado = "completada" if todas_completas else "parcial"
    oc.fechaRecepcion = fecha_str
    oc.horaRecepcion = hora_str
    oc.recibidoPor = nombre_receptor
    if datos.observacion and datos.observacion.strip():
        oc.observacion = datos.observacion.strip()

    session.add(oc)
    session.commit()
    session.refresh(oc)
    return oc