import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { MovimientoList } from '../components/MovimientoList';
import type { LayoutContextType, MovimientoStock } from '../types/index';

interface Props {
  areaObjetivo: 'deposito' | 'mantenimiento' | 'produccion';
  titulo: string;
}

type MovimientoAuditado = MovimientoStock & {
  area?: string;
  tipo_movimiento?: 'ingreso' | 'retiro' | 'consumo_incidencia' | string;
};

export function AuditoriaAreaPage({ areaObjetivo, titulo }: Props) {
  const { tema, esModoOscuro, movimientos, usuarioActual } = useOutletContext<LayoutContextType>();
  const [filtroTurno, setFiltroTurno] = useState<string>('todos');
  const [filtroTipo, setFiltroTipo] = useState<string>('todos');

  const rolNorm = (usuarioActual.rol || '').toLowerCase();

  // 1. Control de acceso por área y rol
  const tieneAcceso =
    usuarioActual.area === areaObjetivo ||
    usuarioActual.area === 'direccion' ||
    rolNorm === 'supervisor';

  if (!tieneAcceso) {
    // Si alguien intenta escribir la URL a mano, lo redirigimos o le mostramos error
    return (
      <div style={{ textAlign: 'center', padding: '40px', color: '#991b1b', background: '#fef2f2', borderRadius: '12px' }}>
        <h2>⛔ Acceso Denegado</h2>
        <p>Tu usuario ({usuarioActual.area}) no tiene permisos para ver la auditoría de {areaObjetivo}.</p>
      </div>
    );
  }

  // 2. Filtrado por área de planta
  let movimientosDelArea = (movimientos as MovimientoAuditado[]).filter((m) => {
    if (m.area) return m.area === areaObjetivo;
    if (areaObjetivo === 'deposito') return m.maquinaVinculada === 'N/A' || m.operario.includes('DEP-');
    if (areaObjetivo === 'mantenimiento') return m.operario.includes('MANT-');
    if (areaObjetivo === 'produccion') return m.operario.includes('PROD-');
    return false;
  });

  // 3. Visibilidad según jerarquía (Encargado, Supervisor o Dirección ven todo el sector)
  const esJefe =
    rolNorm === 'encargado' ||
    rolNorm === 'supervisor' ||
    usuarioActual.area === 'direccion';

  if (!esJefe) {
    movimientosDelArea = movimientosDelArea.filter((m) => m.operario.includes(usuarioActual.nombre));
  }

  // 4. Filtros por turno y tipo de operación (ingreso / retiro / consumo en ticket)
  const movimientosVisibles = movimientosDelArea
    .filter((m) => filtroTurno === 'todos' || m.turno === filtroTurno)
    .filter((m) => {
      if (filtroTipo === 'todos') return true;
      const tipoReal =
        m.tipo_movimiento ||
        ((m.motivoUso || '').toLowerCase().includes('ingreso') || (m.motivoUso || '').toLowerCase().includes('oc-')
          ? 'ingreso'
          : m.maquinaVinculada && m.maquinaVinculada !== 'N/A'
          ? 'consumo_incidencia'
          : 'retiro');
      return tipoReal === filtroTipo;
    })
    .map((m) => {
      const tipoReal =
        m.tipo_movimiento ||
        ((m.motivoUso || '').toLowerCase().includes('ingreso') || (m.motivoUso || '').toLowerCase().includes('oc-')
          ? 'ingreso'
          : m.maquinaVinculada && m.maquinaVinculada !== 'N/A'
          ? 'consumo_incidencia'
          : 'retiro');

      const etiquetaTipo =
        tipoReal === 'ingreso'
          ? '[INGRESO]'
          : tipoReal === 'consumo_incidencia'
          ? '[CONSUMO INCIDENCIA]'
          : '[RETIRO]';

      const motivoActual = m.motivoUso || '';
      const motivoEnriquecido = motivoActual.startsWith('[')
        ? motivoActual
        : `${etiquetaTipo} ${motivoActual}`.trim();

      return {
        ...m,
        motivoUso: motivoEnriquecido,
      };
    });

  return (
    <section
      style={{
        background: tema.fondoTarjeta,
        border: `1px solid ${tema.borde}`,
        borderRadius: '12px',
        padding: '20px',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div>
          <h2 style={{ margin: '0 0 5px 0', color: tema.textoPrincipal }}>{titulo}</h2>
          <p style={{ margin: 0, color: tema.textoSecundario, fontSize: '0.85rem' }}>
            {esJefe ? '✅ Viendo todos los registros del sector.' : '👁️ Viendo únicamente tus registros personales.'}
          </p>
        </div>
        <span
          style={{
            background: esJefe ? '#dbeafe' : '#fef3c7',
            color: esJefe ? '#1e40af' : '#b45309',
            padding: '4px 10px',
            borderRadius: '12px',
            fontSize: '0.75rem',
            fontWeight: 'bold',
          }}
        >
          Rol: {usuarioActual.rol.toUpperCase()}
        </span>
      </div>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '15px' }}>
        <select
          value={filtroTurno}
          onChange={(e) => setFiltroTurno(e.target.value)}
          style={{
            padding: '8px 10px',
            borderRadius: '6px',
            border: `1px solid ${tema.borde}`,
            background: tema.fondoInput,
            color: tema.textoPrincipal,
          }}
        >
          <option value="todos">Todos los turnos</option>
          <option value="Mañana">Mañana</option>
          <option value="Tarde">Tarde</option>
          <option value="Noche">Noche</option>
        </select>

        <select
          value={filtroTipo}
          onChange={(e) => setFiltroTipo(e.target.value)}
          style={{
            padding: '8px 10px',
            borderRadius: '6px',
            border: `1px solid ${tema.borde}`,
            background: tema.fondoInput,
            color: tema.textoPrincipal,
          }}
        >
          <option value="todos">Todos los tipos de movimiento</option>
          <option value="ingreso">📥 Ingresos (Recepción OC)</option>
          <option value="retiro">📤 Retiros (Consumo sin máquina)</option>
          <option value="consumo_incidencia">🔧 Consumos en Incidencias</option>
        </select>
      </div>

      {movimientosVisibles.length === 0 ? (
        <p style={{ textAlign: 'center', color: tema.textoSecundario, padding: '20px' }}>
          No hay movimientos para mostrar con los filtros seleccionados.
        </p>
      ) : (
        <MovimientoList movimientos={movimientosVisibles} tema={tema} esModoOscuro={esModoOscuro} />
      )}
    </section>
  );
}