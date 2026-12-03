// DASHBOARD DE INICIO CON FILTRADO DINÁMICO POR ROL (RBAC)

import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { STOCK_MINIMO_GLOBAL } from '../data';
import type { LayoutContextType, ItemOrden, Repuesto } from '../types';

export function HomePage() {
  const navigate = useNavigate();
  const context = useOutletContext<LayoutContextType>();
  const [mostrarDetalleAlertas, setMostrarDetalleAlertas] = useState(false);
  const [seleccionadosOC, setSeleccionadosOC] = useState<ItemOrden[]>([]);

  // Extraemos el usuario actual y los repuestos del contexto global
  const {
    tema,
    esModoOscuro,
    repuestos = [],
    usuarioActual,
  } = context;

  const rolUsuario = usuarioActual?.rol?.toLowerCase() || '';
  const areaUsuario = usuarioActual?.area?.toLowerCase() || '';
  const esSoloConsulta = areaUsuario === 'direccion' && rolUsuario !== 'supervisor';

  // RN-02 + RN-10: Disponible libre real = stock físico - stock reservado
  const calcularDisponibleLibre = (r: Repuesto & { stock_reservado?: number }) =>
    Math.max(0, r.stock_disponible - (r.stock_reservado || 0));

  const repuestosSinStock = repuestos.filter((r) => calcularDisponibleLibre(r) <= 0);
  const repuestosCriticos = repuestos.filter((r) => {
    const libre = calcularDisponibleLibre(r);
    return libre > 0 && libre <= STOCK_MINIMO_GLOBAL;
  });

  const estaSeleccionado = (codigo: string) =>
    seleccionadosOC.some((item) => item.codigoRepuesto === codigo);

  const handleToggleRepuestoOC = (rep: Repuesto) => {
    if (estaSeleccionado(rep.codigo)) {
      setSeleccionadosOC((prev) => prev.filter((item) => item.codigoRepuesto !== rep.codigo));
    } else {
      const cantidadSugerida = Math.max(1, STOCK_MINIMO_GLOBAL * 2 - rep.stock_disponible);
      setSeleccionadosOC((prev) => [
        ...prev,
        {
          codigoRepuesto: rep.codigo,
          cantidadPedida: cantidadSugerida,
          cantidadYaRecibida: 0,
          proveedor: rep.proveedor_habitual || undefined,
          codigoFabricante: rep.codigo_fabricante || undefined,
          nombreRepuesto: rep.nombre,
        },
      ]);
    }
  };

  const cardStyle = {
    flex: '1 1 260px',
    minWidth: 0,
    background: esModoOscuro ? '#061b24' : '#f8fafc',
    border: `1px solid ${tema.borde}`,
    borderRadius: '12px',
    padding: 'clamp(14px, 3vw, 20px)',
    cursor: 'pointer',
    textAlign: 'left' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '10px',
    boxSizing: 'border-box' as const,
    transition: 'transform 0.15s ease, box-shadow 0.15s ease',
  };

  return (
    <section style={{ padding: '4px 0', width: '100%', boxSizing: 'border-box' }}>
      {/* ── 1. PANEL DE ALERTAS CRÍTICAS DE PLANTA (GMP / RN-02 / RN-10) ── */}
      {(repuestosSinStock.length > 0 || repuestosCriticos.length > 0) && (
        <div
          onClick={() => setMostrarDetalleAlertas((prev) => !prev)}
          style={{
            background: esModoOscuro ? '#2a1215' : '#fef2f2',
            border: '2px solid #ef4444',
            borderRadius: '12px',
            padding: 'clamp(12px, 3vw, 18px)',
            marginBottom: '20px',
            boxShadow: '0 4px 12px rgba(239, 68, 68, 0.1)',
            cursor: 'pointer',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              flexWrap: 'wrap',
              gap: '8px',
              marginBottom: '10px',
            }}
          >
            <h3
              style={{
                color: '#dc2626',
                margin: 0,
                fontSize: 'clamp(0.95rem, 2.8vw, 1.05rem)',
                lineHeight: 1.35,
                flex: '1 1 210px',
              }}
            >
              ⚠️ Alertas Activas de Pañol y Stock{' '}
              <span style={{ whiteSpace: 'nowrap' }}>(Mínimo: {STOCK_MINIMO_GLOBAL} u.)</span>
            </h3>
            <span
              style={{
                color: '#dc2626',
                fontSize: '0.8rem',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                background: esModoOscuro ? '#3f161b' : '#fee2e2',
                padding: '4px 9px',
                borderRadius: '6px',
              }}
            >
              {mostrarDetalleAlertas ? '▲ Ocultar' : '▼ Ver detalle'}
            </span>
          </div>

          <ul
            style={{
              margin: 0,
              paddingLeft: '18px',
              color: esModoOscuro ? '#fca5a5' : '#7f1d1d',
              fontSize: '0.88rem',
              lineHeight: 1.45,
            }}
          >
            {repuestosSinStock.length > 0 && (
              <li>
                Hay <strong>{repuestosSinStock.length} repuesto(s) sin stock disponible</strong> que bloquean operaciones.
              </li>
            )}
            {repuestosCriticos.length > 0 && (
              <li>
                Hay <strong>{repuestosCriticos.length} repuesto(s) en stock crítico (≤ {STOCK_MINIMO_GLOBAL} u.)</strong> requiriendo solicitud a compras.
              </li>
            )}
          </ul>

          {mostrarDetalleAlertas && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                marginTop: '12px',
                paddingTop: '12px',
                borderTop: '1px solid #fca5a5',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                cursor: 'default',
              }}
            >
              {[...repuestosSinStock, ...repuestosCriticos].map((rep) => {
                const seleccionado = estaSeleccionado(rep.codigo);
                const libre = calcularDisponibleLibre(rep);
                return (
                  <div
                    key={rep.codigo}
                    style={{
                      background: esModoOscuro ? '#1f0d10' : '#ffffff',
                      border: '1px solid #fecaca',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                      fontSize: '0.85rem',
                    }}
                  >
                    <div>
                      <strong style={{ color: tema.textoPrincipal }}>{rep.codigo}</strong> —{' '}
                      <span style={{ color: tema.textoSecundario }}>{rep.nombre}</span>
                      {rep.proveedor_habitual && (
                        <span style={{ color: tema.acento, fontSize: '0.78rem', marginLeft: '6px' }}>
                          [{rep.proveedor_habitual}]
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontWeight: 700,
                          color: libre <= 0 ? '#dc2626' : '#b45309',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {libre <= 0 ? 'Sin stock disp. (0 u.)' : `${libre} u. disp.`}
                      </span>

                      {!esSoloConsulta && (
                        <button
                          type="button"
                          onClick={() => handleToggleRepuestoOC(rep)}
                          disabled={seleccionado}
                          style={{
                            padding: '5px 10px',
                            borderRadius: '6px',
                            border: 'none',
                            background: seleccionado ? '#16a34a' : '#0d9488',
                            color: '#ffffff',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {seleccionado ? '✓ En Orden de Compra' : '+ Orden de Compra'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {seleccionadosOC.length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
                  <button
                    type="button"
                    onClick={() =>
                      navigate('/simulador', {
                        state: { itemsPreseleccionados: seleccionadosOC },
                      })
                    }
                    style={{
                      padding: '7px 14px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#dc2626',
                      color: '#ffffff',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Ir a Orden de Compra ({seleccionadosOC.length}) →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── 2. CABECERA DE LA CONSOLA ── */}
      <div style={{ marginBottom: '20px' }}>
        <h2
          style={{
            color: tema.textoPrincipal,
            fontSize: 'clamp(1.15rem, 3.2vw, 1.35rem)',
            margin: '0 0 6px 0',
            fontWeight: 700,
          }}
        >
          Consola de Mantenimiento de Turno
        </h2>
        <p style={{ color: tema.textoSecundario, fontSize: '0.88rem', margin: 0, lineHeight: 1.45 }}>
          Terminal operativo para registro de piezas mecánicas y trazabilidad conforme a normas sanitarias GMP.
          {usuarioActual && (
            <span>
              {' '}
              Sesión iniciada como: <strong>{usuarioActual.nombre}</strong> ({usuarioActual.rol}
              {esSoloConsulta ? ' — Modo Solo Consulta' : ''})
            </span>
          )}
        </p>
      </div>

      {/* Grilla condicionada por rol */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px' }}>
        {/* OP1: OPERARIO -> Reportar Falla */}
        {(rolUsuario.includes('operario') || !rolUsuario) && !esSoloConsulta && (
          <div onClick={() => navigate('/nueva-incidencia')} style={cardStyle}>
            <div style={{ fontSize: '1.8rem' }}>🚨</div>
            <div>
              <h3 style={{ margin: '0 0 4px 0', fontSize: '1.05rem', color: tema.textoPrincipal }}>
                Reportar Falla en Línea
              </h3>
              <p style={{ margin: 0, fontSize: '0.82rem', color: tema.textoSecundario, lineHeight: 1.4 }}>
                Registro rápido de anomalías mecánicas o eléctricas detectadas durante la producción.
              </p>
            </div>
            <button
              style={{
                marginTop: 'auto',
                background: '#f59e0b',
                color: '#fff',
                border: 'none',
                padding: '10px 14px',
                borderRadius: '8px',
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              Reportar Incidencia →
            </button>
          </div>
        )}

        {/* OP2: TÉCNICO o SUPERVISOR -> Módulo de Repuestos (CU-01) */}
        {(rolUsuario.includes('técnico') ||
          rolUsuario.includes('tecnico') ||
          rolUsuario.includes('supervisor') ||
          areaUsuario === 'mantenimiento' ||
          !rolUsuario) &&
          !esSoloConsulta && (
            <div onClick={() => navigate('/repuestos')} style={cardStyle}>
              <div style={{ fontSize: '1.8rem' }}>🔍</div>
              <div>
                <h3 style={{ margin: '0 0 4px 0', fontSize: '1.05rem', color: tema.textoPrincipal }}>
                  Escanear y Consumir Repuesto (CU-01)
                </h3>
                <p style={{ margin: 0, fontSize: '0.82rem', color: tema.textoSecundario, lineHeight: 1.4 }}>
                  Consulta inmediata de stock, ubicación en estantería física y descuento atómico de inventario (RN-01).
                </p>
              </div>
              <button
                style={{
                  marginTop: 'auto',
                  background: tema.botonPrimario,
                  color: tema.botonTexto,
                  border: 'none',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                Abrir Módulo de Repuestos →
              </button>
            </div>
          )}

        {/* OP3: DEPÓSITO o SUPERVISOR -> Recepción de Materiales */}
        {(rolUsuario.includes('depósito') ||
          rolUsuario.includes('deposito') ||
          rolUsuario.includes('supervisor') ||
          areaUsuario === 'deposito' ||
          !rolUsuario) &&
          !esSoloConsulta && (
            <div onClick={() => navigate('/recepcion')} style={cardStyle}>
              <div style={{ fontSize: '1.8rem' }}>📦</div>
              <div>
                <h3 style={{ margin: '0 0 4px 0', fontSize: '1.05rem', color: tema.textoPrincipal }}>
                  Recepción de Materiales
                </h3>
                <p style={{ margin: 0, fontSize: '0.82rem', color: tema.textoSecundario, lineHeight: 1.4 }}>
                  Ingreso transaccional de insumos y componentes mecánicos al pañol de planta para reposición.
                </p>
              </div>
              <button
                style={{
                  marginTop: 'auto',
                  background: tema.fondoTarjeta,
                  color: tema.textoPrincipal,
                  border: `1px solid ${tema.borde}`,
                  padding: '10px 14px',
                  borderRadius: '8px',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                Ver Recepción →
              </button>
            </div>
          )}

        {/* OP4: GERENCIA / DIRECCIÓN (Solo consulta - TM-05) */}
        {esSoloConsulta && (
          <div onClick={() => navigate('/auditorias')} style={cardStyle}>
            <div style={{ fontSize: '1.8rem' }}>📊</div>
            <div>
              <h3 style={{ margin: '0 0 4px 0', fontSize: '1.05rem', color: tema.textoPrincipal }}>
                Panel de Auditoría e Indicadores (Solo Consulta)
              </h3>
              <p style={{ margin: 0, fontSize: '0.82rem', color: tema.textoSecundario, lineHeight: 1.4 }}>
                Visualización de movimientos de inventario, estado de órdenes de compra y trazabilidad GMP.
              </p>
            </div>
            <button
              style={{
                marginTop: 'auto',
                background: tema.acento,
                color: '#fff',
                border: 'none',
                padding: '10px 14px',
                borderRadius: '8px',
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              Ver Auditorías →
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
