// CAPA DE ABSTRACCIÓN DE RED PARA LAS PETICIONES HTTP
import {
  type AreaPlanta,
  type Incidencia,
  type Maquina,
  type MovimientoStock,
  type OrdenCompra,
  type Repuesto,
  type RolPlanta,
  type UsuarioPlanta,
} from './types/index';

export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
export const TOKEN_STORAGE_KEY = 'token_acceso';
export const USER_STORAGE_KEY = 'usuario_sesion_planta';
export const STOCK_MINIMO_GLOBAL = 5;

export interface LoginRespuesta {
  access_token: string;
  token_type: string;
  usuario: string;
  nombre: string;
  apellido: string;
  rol: string;
  area?: string;
}

export function mapearRespuestaAUsuarioPlanta(respuesta: LoginRespuesta): UsuarioPlanta {
  const rolBackend = (respuesta.rol || '').toLowerCase();
  let rol: RolPlanta = 'operario';

  if (rolBackend === 'supervisor') {
    rol = 'supervisor';
  } else if (rolBackend === 'encargado') {
    rol = 'encargado';
  }

  const areaBackend = (respuesta.area || '').toLowerCase();
  const areasValidas: AreaPlanta[] = ['produccion', 'mantenimiento', 'deposito', 'direccion'];
  const area: AreaPlanta = areasValidas.includes(areaBackend as AreaPlanta)
    ? (areaBackend as AreaPlanta)
    : rol === 'supervisor'
    ? 'direccion'
    : 'produccion';

  const nombre = `${respuesta.nombre || ''} ${respuesta.apellido || ''}`.trim() || respuesta.usuario;
  return { id: respuesta.usuario, nombre, legajo: respuesta.usuario.toUpperCase(), rol, area };
}

export function getAuthHeaders(extraHeaders: Record<string, string> = {}): HeadersInit {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem(TOKEN_STORAGE_KEY)
      : null;

  return {
    ...extraHeaders,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function loginAPI(username: string, password: string): Promise<LoginRespuesta> {
  const res = await fetch(`${API_BASE_URL}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: username.trim(), password, token_captcha: 'humano-verificado' }),
    signal: AbortSignal.timeout(6000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail || 'Credenciales inválidas o error al iniciar sesión.');
  return data as LoginRespuesta;
}

export async function fetchRepuestos(): Promise<Repuesto[]> {
  const res = await fetch(`${API_BASE_URL}/repuestos`, {
    headers: getAuthHeaders(),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.detail || errData?.error || 'Error al obtener el catálogo de repuestos');
  }

  return res.json();
}

export async function fetchRepuestoPorCodigo(codigo: string): Promise<Repuesto> {
  const codLimpio = codigo.trim().toUpperCase();
  const res = await fetch(`${API_BASE_URL}/repuestos/${encodeURIComponent(codLimpio)}`, {
    headers: getAuthHeaders(),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.error || errData?.detail || `Código "${codLimpio}" no registrado en el inventario`);
  }

  return res.json();
}

export async function registrarConsumoAPI(codigo: string, cantidad: number, reparacionId = 1): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/reparaciones/${reparacionId}/consumos`, {
    method: 'POST',
    headers: getAuthHeaders({
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify({
      codigo_repuesto: codigo.trim().toUpperCase(),
      cantidad,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(
      errData?.error || errData?.detail || `Error al registrar consumo del repuesto "${codigo}"`
    );
  }
}
export async function crearRepuestoAPI(nuevo: Repuesto): Promise<Repuesto> {
  const res = await fetch(`${API_BASE_URL}/repuestos`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      codigo: nuevo.codigo.trim().toUpperCase(),
      nombre: nuevo.nombre.trim(),
      stock_disponible: nuevo.stock_disponible,
      ubicacion: nuevo.ubicacion.trim(),
      codigo_fabricante: nuevo.codigo_fabricante?.trim() || null,
      proveedor_habitual: nuevo.proveedor_habitual?.trim() || null,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.detail || errData?.error || `Error al crear el repuesto "${nuevo.codigo}"`);
  }

  return res.json();
}

export async function actualizarRepuestoAPI(repuesto: Repuesto): Promise<Repuesto> {
  const codLimpio = repuesto.codigo.trim().toUpperCase();
  const res = await fetch(`${API_BASE_URL}/repuestos/${encodeURIComponent(codLimpio)}`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      nombre: repuesto.nombre.trim(),
      ubicacion: repuesto.ubicacion.trim(),
      stock_disponible: repuesto.stock_disponible,
      codigo_fabricante: repuesto.codigo_fabricante?.trim() || null,
      proveedor_habitual: repuesto.proveedor_habitual?.trim() || null,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.detail || errData?.error || `Error al actualizar el repuesto "${codLimpio}"`);
  }

  return res.json();
}

export async function fetchMaquinas(): Promise<Maquina[]> {
  const res = await fetch(`${API_BASE_URL}/maquinas`, {
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => null);
    throw new Error(error?.detail || 'Error al cargar las máquinas');
  }
  return res.json();
}

export async function guardarMaquinaAPI(maquina: Maquina, codigoOriginal?: string): Promise<Maquina> {
  const editando = Boolean(codigoOriginal);
  const ruta = editando ? `/${encodeURIComponent(codigoOriginal!)}` : '';
  const res = await fetch(`${API_BASE_URL}/maquinas${ruta}`, {
    method: editando ? 'PATCH' : 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      codigo: maquina.codigo.trim().toUpperCase(),
      nombre: maquina.nombre.trim(),
      descripcion: maquina.descripcion?.trim() || '',
      sector: maquina.sector?.trim() || '',
      tipo: maquina.tipo?.trim() || null,
      marca_modelo: maquina.marca_modelo?.trim() || null,
      numero_serie: maquina.numero_serie?.trim() || null,
      criticidad: maquina.criticidad || 'Media',
      estado: maquina.estado,
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => null);
    throw new Error(error?.detail || 'Error al guardar la máquina');
  }
  return res.json();
}

export async function fetchMovimientos(area?: string): Promise<MovimientoStock[]> {
  const query = area ? `?area=${encodeURIComponent(area)}` : '';
  const res = await fetch(`${API_BASE_URL}/movimientos${query}`, {
    headers: getAuthHeaders(),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.detail || 'Error al obtener el historial de auditorías');
  }

  return res.json();
}

export async function crearMovimientoAPI(
  movimiento: Omit<MovimientoStock, 'id'> & { area?: string }
): Promise<MovimientoStock> {
  const res = await fetch(`${API_BASE_URL}/movimientos`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(movimiento),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.detail || 'Error al guardar el registro de auditoría');
  }

  return res.json();
}

interface IncidenciaBackend {
  id: number;
  timestamp_creacion: number;
  fecha: string;
  hora: string;
  maquina: string;
  descripcion: string;
  operario: string;
  estado: 'pendiente' | 'en_progreso' | 'resuelta' | 'sin_solucion';
  repuestos_utilizados_json?: string;
  fotos_json?: string;
  eventos_json?: string;
  fecha_resolucion?: string | null;
  hora_resolucion?: string | null;
  tiempo_total_str?: string | null;
}

export type IncidenciaConAdjuntos = Incidencia & {
  maquinaCodigo?: string;
  fotos?: string[];
  fotos_json?: string;
  eventos_json?: string;
};

function mapearIncidenciaDesdeAPI(item: IncidenciaBackend): IncidenciaConAdjuntos {
  let repuestosUtilizados: { codigo: string; cantidad: number }[] = [];
  if (item.repuestos_utilizados_json) {
    try {
      repuestosUtilizados = JSON.parse(item.repuestos_utilizados_json);
    } catch {
      repuestosUtilizados = [];
    }
  }

  let fotos: string[] = [];
  if (item.fotos_json) {
    try {
      fotos = JSON.parse(item.fotos_json);
    } catch {
      fotos = [];
    }
  }

  return {
    id: item.id,
    timestampCreacion: item.timestamp_creacion,
    fecha: item.fecha,
    hora: item.hora,
    maquina: item.maquina,
    descripcion: item.descripcion,
    operario: item.operario,
    estado: item.estado === 'sin_solucion' ? 'resuelta' : item.estado,
    repuestosUtilizados,
    fotos,
    fotos_json: item.fotos_json,
    eventos_json: item.eventos_json,
    fechaResolucion: item.fecha_resolucion ?? undefined,
    horaResolucion: item.hora_resolucion ?? undefined,
    tiempoTotalStr: item.tiempo_total_str ?? undefined,
  };
}

export async function fetchIncidencias(): Promise<IncidenciaConAdjuntos[]> {
  const res = await fetch(`${API_BASE_URL}/incidencias`, {
    headers: getAuthHeaders(),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('Error al obtener las incidencias desde PostgreSQL');
  const lista: IncidenciaBackend[] = await res.json();
  return lista.map(mapearIncidenciaDesdeAPI);
}

export async function crearIncidenciaAPI(nueva: IncidenciaConAdjuntos): Promise<IncidenciaConAdjuntos> {
  const res = await fetch(`${API_BASE_URL}/incidencias`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      timestamp_creacion: nueva.timestampCreacion,
      fecha: nueva.fecha,
      hora: nueva.hora,
      maquina: nueva.maquina,
      descripcion: nueva.descripcion,
      operario: nueva.operario,
      fotos_json: JSON.stringify(nueva.fotos || []),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.detail || 'Error al guardar la incidencia en PostgreSQL');
  }
  return mapearIncidenciaDesdeAPI(await res.json());
}

export async function actualizarIncidenciaAPI(inc: IncidenciaConAdjuntos): Promise<IncidenciaConAdjuntos> {
  const res = await fetch(`${API_BASE_URL}/incidencias/${inc.id}`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      estado: inc.estado,
      repuestos_utilizados_json: JSON.stringify(inc.repuestosUtilizados || []),
      fecha_resolucion: inc.fechaResolucion ?? null,
      hora_resolucion: inc.horaResolucion ?? null,
      tiempo_total_str: inc.tiempoTotalStr ?? null,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('Error al actualizar la incidencia en PostgreSQL');
  return mapearIncidenciaDesdeAPI(await res.json());
}

interface OrdenCompraBackend {
  id: string;
  numeroOC: string;
  proveedor: string;
  fechaEmision: string;
  horaEmision?: string | null;
  creadoPor?: string | null;
  fechaRecepcion?: string | null;
  horaRecepcion?: string | null;
  recibidoPor?: string | null;
  observacion?: string | null;
  estado: 'pendiente' | 'parcial' | 'completada' | 'anulada';
  items_json?: string;
}

function mapearOrdenCompraDesdeAPI(item: OrdenCompraBackend): OrdenCompra {
  let items = [];
  if (item.items_json) {
    try {
      items = JSON.parse(item.items_json);
    } catch {
      items = [];
    }
  }
  return {
    id: item.id,
    numeroOC: item.numeroOC,
    proveedor: item.proveedor,
    fechaEmision: item.fechaEmision,
    horaEmision: item.horaEmision ?? undefined,
    creadoPor: item.creadoPor ?? undefined,
    fechaRecepcion: item.fechaRecepcion ?? undefined,
    horaRecepcion: item.horaRecepcion ?? undefined,
    recibidoPor: item.recibidoPor ?? undefined,
    observacion: item.observacion ?? undefined,
    estado: item.estado,
    items,
  };
}

export async function fetchOrdenesCompra(): Promise<OrdenCompra[]> {
  const res = await fetch(`${API_BASE_URL}/ordenes-compra`, {
    headers: getAuthHeaders(),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error('Error al obtener las órdenes de compra desde PostgreSQL');
  const lista: OrdenCompraBackend[] = await res.json();
  return lista.map(mapearOrdenCompraDesdeAPI);
}

export async function crearOrdenCompraAPI(nueva: OrdenCompra): Promise<OrdenCompra> {
  const res = await fetch(`${API_BASE_URL}/ordenes-compra`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      id: nueva.id,
      numeroOC: nueva.numeroOC,
      proveedor: nueva.proveedor,
      fechaEmision: nueva.fechaEmision,
      horaEmision: nueva.horaEmision ?? null,
      creadoPor: nueva.creadoPor ?? null,
      fechaRecepcion: nueva.fechaRecepcion ?? null,
      horaRecepcion: nueva.horaRecepcion ?? null,
      recibidoPor: nueva.recibidoPor ?? null,
      observacion: nueva.observacion ?? null,
      estado: nueva.estado,
      items_json: JSON.stringify(nueva.items || []),
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error('Error al guardar la orden de compra en PostgreSQL');
  return mapearOrdenCompraDesdeAPI(await res.json());
}

export async function actualizarOrdenCompraAPI(oc: OrdenCompra): Promise<OrdenCompra> {
  const res = await fetch(`${API_BASE_URL}/ordenes-compra/${encodeURIComponent(oc.id)}`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      estado: oc.estado,
      items_json: JSON.stringify(oc.items || []),
      fechaRecepcion: oc.fechaRecepcion ?? null,
      horaRecepcion: oc.horaRecepcion ?? null,
      recibidoPor: oc.recibidoPor ?? null,
      observacion: oc.observacion ?? null,
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error('Error al actualizar la orden de compra en PostgreSQL');
  return mapearOrdenCompraDesdeAPI(await res.json());
}