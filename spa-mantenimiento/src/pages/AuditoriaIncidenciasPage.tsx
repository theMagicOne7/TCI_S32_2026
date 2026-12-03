import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { API_BASE_URL, getAuthHeaders } from '../data';
import type { LayoutContextType, Incidencia, Repuesto } from '../types';

interface IncidenciaExtendida extends Incidencia {
  maquinaCodigo?: string;
  fotos?: string[];
  fotos_json?: string;
  eventos_json?: string;
}

function IncidenciaCard({
  inc,
  puedeEditarTecnico,
  tema,
}: {
  inc: IncidenciaExtendida;
  puedeEditarTecnico: boolean;
  tema: any;
}) {
  const { actualizarIncidencia, repuestos, actualizarRepuesto } =
    useOutletContext<LayoutContextType>();

  const [codigoRepuesto, setCodigoRepuesto] = useState('');
  const [cantidadUsar, setCantidadUsar] = useState(1);
  const [usarReserva, setUsarReserva] = useState(false);
  const [procesandoPieza, setProcesandoPieza] = useState(false);
  const [errorStock, setErrorStock] = useState<string | null>(null);
  const [fotoAmpliada, setFotoAmpliada] = useState<string | null>(null);

  // Parsear fotos y eventos persistidos en PostgreSQL (TM-07)
  const fotosTicket: string[] = (() => {
    if (Array.isArray(inc.fotos) && inc.fotos.length > 0) return inc.fotos;
    if (inc.fotos_json) {
      try {
        return JSON.parse(inc.fotos_json);
      } catch {
        return [];
      }
    }
    return [];
  })();

  const eventosTicket: { timestamp: string; detalle: string }[] = (() => {
    if (inc.eventos_json) {
      try {
        return JSON.parse(inc.eventos_json);
      } catch {
        return [];
      }
    }
    return [];
  })();

  const cambiarEstado = (nuevoEstado: 'en_progreso') => {
    actualizarIncidencia({ ...inc, estado: nuevoEstado });
  };

  // TM-03 (RN-10): Reservar stock para esta reparación
  const reservarRepuesto = async () => {
    const codLimpio = codigoRepuesto.trim().toUpperCase();
    if (!codLimpio || procesandoPieza) return;
    setProcesandoPieza(true);
    setErrorStock(null);
    try {
      const res = await fetch(`${API_BASE_URL}/repuestos/${encodeURIComponent(codLimpio)}/reservar`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ cantidad: cantidadUsar, incidencia_id: inc.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.detail || 'No se pudo reservar el repuesto.');
      actualizarRepuesto(data as Repuesto);
      setErrorStock(null);
      alert(`🔒 Reservadas ${cantidadUsar} u. de ${codLimpio} para el ticket #${inc.id}.`);
    } catch (err) {
      setErrorStock(err instanceof Error ? err.message : 'Error al reservar stock.');
    } finally {
      setProcesandoPieza(false);
    }
  };

  // TM-01 & TM-02: Consumo atómico único en backend (stock + movimiento + vínculo al ticket)
  const vincularRepuesto = async () => {
    const codLimpio = codigoRepuesto.trim().toUpperCase();
    if (!codLimpio || procesandoPieza) return;

    setProcesandoPieza(true);
    setErrorStock(null);

    const fechaActual = new Date();
    const horaNum = fechaActual.getHours();
    const turno =
      horaNum >= 6 && horaNum < 14 ? 'Mañana' : horaNum >= 14 && horaNum < 22 ? 'Tarde' : 'Noche';

    try {
      const res = await fetch(`${API_BASE_URL}/operaciones/consumo`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          codigo_repuesto: codLimpio,
          cantidad: cantidadUsar,
          incidencia_id: inc.id,
          maquina_codigo: inc.maquinaCodigo || null,
          motivo_uso: `Reparación Ticket #${inc.id}`,
          turno,
          fecha: fechaActual.toLocaleDateString('es-AR'),
          hora: fechaActual.toLocaleTimeString('es-AR', { hour12: false }),
          usar_reserva: usarReserva,
        }),
        signal: AbortSignal.timeout(6000),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.detail || data?.error || 'No se pudo registrar el consumo.');
      }

      // Sincronizamos el repuesto y el ticket recién después de la confirmación atómica
      actualizarRepuesto(data.repuesto as Repuesto);

      const existentes = [...inc.repuestosUtilizados];
      const idx = existentes.findIndex((r) => r.codigo === codLimpio);
      if (idx >= 0) {
        existentes[idx] = { ...existentes[idx], cantidad: existentes[idx].cantidad + cantidadUsar };
      } else {
        existentes.push({ codigo: codLimpio, cantidad: cantidadUsar });
      }

      actualizarIncidencia({
        ...inc,
        repuestosUtilizados: existentes,
      });

      setCodigoRepuesto('');
      setCantidadUsar(1);
      setUsarReserva(false);
      setErrorStock(null);
    } catch (err) {
      setErrorStock(err instanceof Error ? err.message : 'Error al vincular pieza.');
    } finally {
      setProcesandoPieza(false);
    }
  };

  // LOGICA 3: Cierre de ticket y cálculo de tiempos
  const resolverIncidencia = () => {

    if (codigoRepuesto.trim() !== '') {
      setErrorStock(
        'Tenés un código de repuesto escrito sin agregar. Presioná "Añadir Pieza" o borrá el campo antes de cerrar el ticket.'
      );
      return;
    }

    const ahoraMs = Date.now();
    const difMs = ahoraMs - inc.timestampCreacion;
    const difMinutos = Math.floor(difMs / 60000);
    const dias = Math.floor(difMinutos / 1440);
    const horas = Math.floor((difMinutos % 1440) / 60);
    const minutos = difMinutos % 60;

    let tiempoStr = '';
    if (dias > 0) tiempoStr += `${dias}d `;
    if (horas > 0 || dias > 0) tiempoStr += `${horas}h `;
    tiempoStr += `${minutos}m`;

    actualizarIncidencia({
      ...inc,
      estado: 'resuelta',
      fechaResolucion: new Date().toLocaleDateString('es-AR'),
      horaResolucion: new Date().toLocaleTimeString('es-AR', { hour12: false }),
      tiempoTotalStr: tiempoStr === '0m' ? '< 1m' : tiempoStr.trim(),
    });
  };

  const colorEstado = { pendiente: '#fee2e2', en_progreso: '#fef3c7', resuelta: '#dcfce3' };
  const textoEstado = {
    pendiente: '🔴 Pendiente',
    en_progreso: '🟡 En Progreso',
    resuelta: '🟢 Resuelta',
  };

  return (
    <div
      style={{
        border: `1px solid ${tema.borde}`,
        borderRadius: '8px',
        padding: '16px',
        background: tema.fondoInput,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          marginBottom: '10px',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <strong style={{ color: tema.acento, fontSize: '1.1rem' }}>
          {inc.maquina} {inc.maquinaCodigo ? `[ID: ${inc.maquinaCodigo}]` : ''}
        </strong>
        <span
          style={{
            background: colorEstado[inc.estado],
            color: '#1f2937',
            padding: '4px 12px',
            borderRadius: '12px',
            fontSize: '0.8rem',
            fontWeight: 'bold',
          }}
        >
          {textoEstado[inc.estado]}
        </span>
      </div>

      <p style={{ margin: '0 0 12px 0', color: tema.textoPrincipal }}>{inc.descripcion}</p>

      {/* Fotos adjuntas (TM-07) */}
      {fotosTicket.length > 0 && (
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
          {fotosTicket.map((src, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setFotoAmpliada(src)}
              style={{
                padding: 0,
                border: `1px solid ${tema.borde}`,
                borderRadius: '8px',
                overflow: 'hidden',
                cursor: 'pointer',
                background: 'transparent',
              }}
              title="Tocar para ampliar foto"
            >
              <img
                src={src}
                alt={`Evidencia falla ${inc.id} #${i + 1}`}
                style={{
                  width: '90px',
                  height: '90px',
                  objectFit: 'cover',
                  display: 'block',
                }}
              />
            </button>
          ))}
        </div>
      )}

      {/* Modal táctil para ver la foto sin abrir pestañas externas */}
      {fotoAmpliada && (
        <div
          onClick={() => setFotoAmpliada(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.82)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 9999,
          }}
        >
          <img
            src={fotoAmpliada}
            alt="Evidencia ampliada"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '95vw',
              maxHeight: '78vh',
              borderRadius: '10px',
              objectFit: 'contain',
              background: '#000',
            }}
          />
          <button
            type="button"
            onClick={() => setFotoAmpliada(null)}
            style={{
              marginTop: '14px',
              padding: '10px 22px',
              borderRadius: '8px',
              border: 'none',
              background: '#ffffff',
              color: '#111827',
              fontWeight: 700,
              fontSize: '0.95rem',
              cursor: 'pointer',
            }}
          >
            ✕ Cerrar foto
          </button>
        </div>
      )}

      <div
        style={{
          fontSize: '0.85rem',
          color: tema.textoSecundario,
          display: 'flex',
          justifyContent: 'space-between',
          borderTop: `1px solid ${tema.borde}`,
          paddingTop: '10px',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <span>
          Reportó: <b>{inc.operario}</b>
        </span>
        <span>
          Apertura: {inc.fecha} - {inc.hora}
        </span>
      </div>

      {/* Repuestos vinculados */}
      {inc.repuestosUtilizados.length > 0 && (
        <div
          style={{
            marginTop: '16px',
            padding: '10px',
            background: tema.fondoTarjeta,
            borderRadius: '6px',
            border: `1px dashed ${tema.borde}`,
          }}
        >
          <strong style={{ fontSize: '0.85rem', color: tema.textoPrincipal }}>
            Repuestos aplicados en esta reparación:
          </strong>
          <ul
            style={{
              margin: '6px 0 0 0',
              paddingLeft: '20px',
              fontSize: '0.85rem',
              color: tema.textoSecundario,
            }}
          >
            {inc.repuestosUtilizados.map((rep, idx) => (
              <li key={idx}>
                <b>{rep.cantidad}x</b> {rep.codigo}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Bitácora de eventos observables (TM-07) */}
      {eventosTicket.length > 0 && (
        <details style={{ marginTop: '12px', fontSize: '0.8rem', color: tema.textoSecundario }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
            🕒 Historial de eventos del ticket ({eventosTicket.length})
          </summary>
          <ul style={{ margin: '6px 0 0 0', paddingLeft: '18px' }}>
            {eventosTicket.map((ev, i) => (
              <li key={i}>{ev.detalle}</li>
            ))}
          </ul>
        </details>
      )}

      {/* Panel de control técnico */}
      {puedeEditarTecnico && inc.estado !== 'resuelta' && (
        <div style={{ marginTop: '20px', borderTop: `2px solid ${tema.borde}`, paddingTop: '16px' }}>
          
          {inc.estado === 'pendiente' ? (
            <button
              onClick={() => cambiarEstado('en_progreso')}
              style={{
                padding: '8px 16px',
                background: '#d97706',
                color: 'white',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontWeight: 'bold',
                width: '100%',
              }}
            >
              Tomar Tarea (Pasar a En Progreso)
            </button>
          ) : (
            <>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
                <input
                  list={`repuestos-ticket-${inc.id}`}
                  type="text"
                  placeholder="Cód. Repuesto (ej: FIL-001)"
                  value={codigoRepuesto}
                  onChange={(e) => setCodigoRepuesto(e.target.value)}
                  style={{
                    flex: 1,
                    minWidth: '160px',
                    padding: '8px',
                    borderRadius: '6px',
                    border: `1px solid ${tema.borde}`,
                    background: tema.fondoTarjeta,
                    color: tema.textoPrincipal,
                  }}
                />
                <datalist id={`repuestos-ticket-${inc.id}`}>
                  {repuestos.map((r) => (
                    <option key={r.codigo} value={r.codigo}>
                      {r.nombre} (Disp: {r.stock_disponible})
                    </option>
                  ))}
                </datalist>

                <input
                  type="number"
                  min="1"
                  value={cantidadUsar}
                  onChange={(e) => setCantidadUsar(Math.max(1, Number(e.target.value)))}
                  style={{
                    width: '70px',
                    padding: '8px',
                    borderRadius: '6px',
                    border: `1px solid ${tema.borde}`,
                    background: tema.fondoTarjeta,
                    color: tema.textoPrincipal,
                  }}
                />

                <button
                  type="button"
                  disabled={procesandoPieza}
                  onClick={reservarRepuesto}
                  style={{
                    background: tema.fondoTarjeta,
                    color: tema.acento,
                    border: `1px solid ${tema.acento}`,
                    borderRadius: '6px',
                    padding: '0 12px',
                    cursor: 'pointer',
                    fontWeight: 'bold',
                  }}
                >
                  🔒 Reservar
                </button>

                <button
                  type="button"
                  disabled={procesandoPieza}
                  onClick={vincularRepuesto}
                  style={{
                    background: tema.botonPrimario,
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '0 16px',
                    cursor: 'pointer',
                    fontWeight: 'bold',
                  }}
                >
                  {procesandoPieza ? 'Procesando…' : 'Añadir Pieza'}
                </button>
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.82rem',
                  color: tema.textoSecundario,
                  marginBottom: '12px',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={usarReserva}
                  onChange={(e) => setUsarReserva(e.target.checked)}
                />
                Descontar desde unidades previamente reservadas (RN-10)
              </label>

              {errorStock && (
                <div
                  style={{
                    color: '#dc2626',
                    fontSize: '0.85rem',
                    marginBottom: '16px',
                    fontWeight: 'bold',
                  }}
                >
                  ⚠️ {errorStock}
                </div>
              )}

              <button
                onClick={resolverIncidencia}
                style={{
                  padding: '10px 16px',
                  background: '#16a34a',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  width: '100%',
                }}
              >
                Cerrar Ticket como Resuelto
              </button>
            </>
          )}
        </div>
      )}

      {/* METRICAS DE RESOLUCIÓN (Visible al cerrar) */}
      {inc.estado === 'resuelta' && (
        <div
          style={{
            marginTop: '16px',
            padding: '12px',
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: '6px',
            color: '#166534',
            fontSize: '0.9rem',
          }}
        >
          <strong>✅ Reparación Finalizada</strong>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: '6px',
              flexWrap: 'wrap',
            }}
          >
            <span>
              Cierre: {inc.fechaResolucion} - {inc.horaResolucion}
            </span>
            <span>
              ⏱️ Tiempo de resolución: <b>{inc.tiempoTotalStr}</b>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// COMPONENTE PRINCIPAL (La Página)
export function AuditoriaIncidenciasPage() {
  const { tema, incidencias, usuarioActual } = useOutletContext<LayoutContextType>();

  const rolNorm = (usuarioActual.rol || '').toLowerCase();
  const puedeVerTodas =
    usuarioActual.area === 'mantenimiento' ||
    usuarioActual.area === 'direccion' ||
    rolNorm === 'supervisor';

  // TM-05: Gerencia/Dirección (no Supervisor) puede auditar pero no modificar tickets
  const puedeEditarTecnico =
    (usuarioActual.area === 'mantenimiento' || rolNorm === 'supervisor') &&
    !(usuarioActual.area === 'direccion' && rolNorm !== 'supervisor');

  const incidenciasVisibles = puedeVerTodas
    ? incidencias
    : incidencias.filter((inc) => inc.operario.includes(usuarioActual.nombre));

  return (
    <section
      style={{
        background: tema.fondoTarjeta,
        padding: 'clamp(14px, 3vw, 24px)',
        borderRadius: '12px',
        border: `1px solid ${tema.borde}`,
        boxSizing: 'border-box',
      }}
    >
      <h2 style={{ color: tema.textoPrincipal, marginTop: 0 }}>📋 Consola de Mantenimiento</h2>
      <p style={{ color: tema.textoSecundario, marginBottom: '20px' }}>
        {puedeEditarTecnico
          ? 'Gestión técnica y asignación atómica de repuestos a tickets activos.'
          : puedeVerTodas
          ? 'Vista de auditoría y seguimiento de incidencias de planta (Solo Consulta).'
          : 'Seguimiento de sus reportes personales.'}
      </p>

      {incidenciasVisibles.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '40px',
            background: tema.fondoInput,
            borderRadius: '8px',
            color: tema.textoSecundario,
          }}
        >
          No hay tickets de falla registrados en el sistema.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {incidenciasVisibles.map((inc) => (
            <IncidenciaCard
              key={inc.id}
              inc={inc as IncidenciaExtendida}
              puedeEditarTecnico={puedeEditarTecnico}
              tema={tema}
            />
          ))}
        </div>
      )}
    </section>
  );
}