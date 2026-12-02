
// CONTRATOS DE DOMINIO, ROLES Y AUDITORÍA

export type RolPlanta = 
  | 'operario' 
  | 'tecnico' 
  | 'deposito' 
  | 'encargado' 
  | 'supervisor' 
  | 'gerente';

export type Turno = 'Mañana' | 'Tarde' | 'Noche';

export type AreaPlanta = 
  | 'produccion'
  | 'mantenimiento'
  | 'deposito'
  | 'direccion';

export interface UsuarioPlanta {
    id: string;
    nombre: string;
    legajo: string;
    rol: RolPlanta;
    area: AreaPlanta;
}

export interface Repuesto {
    codigo: string;
    nombre: string;
    ubicacion: string;
    stock_disponible: number;
    codigo_fabricante?: string | null;
    proveedor_habitual?: string | null;
}

export interface Maquina {
    codigo: string;
    nombre: string;
    descripcion?: string | null;
    sector?: string;
    tipo?: string | null;
    marca_modelo?: string | null;
    numero_serie?: string | null;
    criticidad?: 'Alta' | 'Media' | 'Baja' | string | null;
    estado: 'activa' | 'en_reparacion' | 'fuera_de_servicio';
}

// RN-06: Estructura inmutable del movimiento de stock
export interface MovimientoStock {
    id: number;
    fecha: string;
    hora: string;
    codigo: string;
    cantidad: number;
    operario: string;
    turno: 'Mañana' | 'Tarde' | 'Noche';
    maquinaVinculada?: string;
    motivoUso?: string;
}

export interface TemaPaleta {
    fondoPagina: string;
    fondoTarjeta: string;
    textoPrincipal: string;
    textoSecundario: string;
    borde: string;
    fondoInput: string;
    acento: string;
    botonPrimario: string;
    botonTexto: string;
}

export interface RegistroAuditoria {
    id: string;
    fecha: string;
    hora: string;
    codigoRepuesto: string;
    cantidad: number;
    operario: string;
    maquinaVinculada?: string;
    motivoUso?: string;
    turno: Turno;
}

export interface ItemOrden {
    codigoRepuesto: string;
    cantidadPedida: number;
    cantidadYaRecibida: number;
    proveedor?: string;
    codigoFabricante?: string;
    nombreRepuesto?: string;
}

export interface OrdenCompra {
    id: string;
    numeroOC: string;
    proveedor: string;
    fechaEmision: string;
    horaEmision?: string;
    creadoPor?: string;
    fechaRecepcion?: string;
    horaRecepcion?: string;
    recibidoPor?: string;
    observacion?: string;
    estado: 'pendiente' | 'parcial' | 'completada' | 'anulada';
    items: ItemOrden[];
}

export interface LayoutContextType {
    tema: TemaPaleta;
    esModoOscuro: boolean;
    movimientos: MovimientoStock[];
    agregarMovimiento: (nuevo: MovimientoStock) => void;
    usuarioActual: UsuarioPlanta;
    ordenesCompra: OrdenCompra[];
    agregarOrdenCompra: (nueva: OrdenCompra) => void;
    actualizarOrdenCompra: (ocModificada: OrdenCompra) => void;
    repuestos: Repuesto[];
    actualizarRepuesto: (repuestoModificado: Repuesto) => void;
    guardarRepuesto: (repuesto: Repuesto, codigoOriginal?: string) => Promise<Repuesto>;
    incidencias: Incidencia[];
    agregarIncidencia: (inc: Incidencia) => void;
    actualizarIncidencia: (inc: Incidencia) => void;
}

export type EstadoIncidencia = 'pendiente' | 'en_progreso' | 'resuelta';

export interface RepuestoUtilizado {
  codigo: string;
  cantidad: number;
}

export interface Incidencia {
    id: number;
    timestampCreacion: number;
    fecha: string;
    hora: string;
    maquina: string;
    descripcion: string;
    operario: string;
    estado: EstadoIncidencia;
    repuestosUtilizados: RepuestoUtilizado[];
    fechaResolucion?: string;
    horaResolucion?: string;
    tiempoTotalStr?: string;
}