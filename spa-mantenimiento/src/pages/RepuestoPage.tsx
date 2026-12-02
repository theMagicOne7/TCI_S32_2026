// PANTALLA DE GESTIÓN DE STOCK Y CONSULTA QR (CU-01 + TM-01/02)

import { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { RepuestoCard } from '../components/RepuestoCard';
import { QrScannerModal } from '../components/QrScannerModal';
import { API_BASE_URL, fetchRepuestoPorCodigo, getAuthHeaders } from '../data';
import { type LayoutContextType, type Repuesto } from '../types';

export function RepuestosPage() {
  const { tema, esModoOscuro, repuestos, actualizarRepuesto } = useOutletContext<LayoutContextType>();

  const [codigoBuscado, setCodigoBuscado] = useState('FIL-001');
  const [repuesto, setRepuesto] = useState<Repuesto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensajeConsumo, setMensajeConsumo] = useState<string | null>(null);
  const [cantidadAConsumir, setCantidadAConsumir] = useState<number>(1);
    // (Nota: Estos estados deberías pasárselos como props a tu RepuestoCard para que los inputs funcionen)
  const [maquinaVinculada, setMaquinaVinculada] = useState<string>('');
  const [motivoUso, setMotivoUso] = useState<string>('');
  const [procesandoConsumo, setProcesandoConsumo] = useState(false);
  const [mostrarScannerQR, setMostrarScannerQR] = useState(false);

  // Consulta siempre a la API para reflejar el stock persistido en PostgreSQL.
  const consultarRepuesto = async (codigo: string) => {
    const codLimpio = codigo.trim().toUpperCase();
    if (!codLimpio) return;

    setError(null);
    setMensajeConsumo(null);
    try {
      setRepuesto(await fetchRepuestoPorCodigo(codLimpio));
    } catch (err) {
      setRepuesto(null);
      setError(err instanceof Error ? err.message : `El código ${codLimpio} no existe en el sistema.`);
    }
  };

  // TM-01 & TM-02: Operación única atómica en backend (stock + movimiento + vínculo)
  const registrarConsumo = async () => {
    if (!repuesto || procesandoConsumo) return;
    if (cantidadAConsumir <= 0 || cantidadAConsumir > repuesto.stock_disponible) return;

    setProcesandoConsumo(true);
    setError(null);
    setMensajeConsumo(null);

    const fechaActual = new Date();
    const horaNum = fechaActual.getHours();
    const turnoActual =
      horaNum >= 6 && horaNum < 14 ? 'Mañana' : horaNum >= 14 && horaNum < 22 ? 'Tarde' : 'Noche';

    try {
      const res = await fetch(`${API_BASE_URL}/operaciones/consumo`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          codigo_repuesto: repuesto.codigo,
          cantidad: cantidadAConsumir,
          maquina_codigo: maquinaVinculada.trim().toUpperCase() || null,
          motivo_uso: motivoUso.trim(),
          turno: turnoActual,
          fecha: fechaActual.toLocaleDateString('es-AR'),
          hora: fechaActual.toLocaleTimeString('es-AR', { hour12: false }),
        }),
        signal: AbortSignal.timeout(6000),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.detail || data?.error || 'No se pudo confirmar el consumo.');
      }

      const repuestoActualizado: Repuesto = data.repuesto;

      // Recién después de la confirmación atómica de PostgreSQL actualizamos la UI
      setRepuesto(repuestoActualizado);
      actualizarRepuesto(repuestoActualizado);
      setMensajeConsumo(
        `✅ Registrado consumo atómico de ${cantidadAConsumir} u. para ${repuestoActualizado.codigo}.`
      );
      setCantidadAConsumir(1);
      setMaquinaVinculada('');
      setMotivoUso('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar consumo en el servidor.');
    } finally {
      setProcesandoConsumo(false);
    }
  };

  // Carga inicial por defecto (como ya no es asíncrona, no necesitamos useEffect)
  useEffect(() => {
    void consultarRepuesto(codigoBuscado);
  }, []);

  // Limpieza automática del mensaje de éxito
  useEffect(() => {
    if (!mensajeConsumo) return;
    const timer = setTimeout(() => setMensajeConsumo(null), 3500);
    return () => clearTimeout(timer);
  }, [mensajeConsumo]);

  return (
    <>
      <section
        style={{
          background: tema.fondoTarjeta,
          border: `1px solid ${tema.borde}`,
          borderRadius: '12px',
          padding: '18px',
          marginBottom: '20px',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.03)',
        }}
      >
        <label
          htmlFor="input-qr"
          style={{
            display: 'block',
            fontSize: '0.85rem',
            fontWeight: 700,
            marginBottom: '8px',
            color: tema.textoPrincipal,
          }}
        >
          Código QR de Repuesto:
        </label>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', width: '100%', boxSizing: 'border-box' }}>
          <input
            id="input-qr"
            type="text"
            value={codigoBuscado}
            onChange={(e) => setCodigoBuscado(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void consultarRepuesto(codigoBuscado)}
            placeholder="Ingrese código (ej: FIL-001)"
            style={{
              flex: '1 1 180px',
              minWidth: 0,
              padding: '10px 12px',
              borderRadius: '8px',
              border: `1px solid ${tema.borde}`,
              fontSize: '0.95rem',
              color: tema.textoPrincipal,
              background: tema.fondoInput,
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
          <button
            type="button"
            onClick={() => void consultarRepuesto(codigoBuscado)}
            style={{
              background: tema.botonPrimario,
              color: tema.botonTexto,
              border: 'none',
              padding: '10px 16px',
              borderRadius: '8px',
              fontWeight: 700,
              fontSize: '0.9rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Consultar
          </button>
          <button
            type="button"
            onClick={() => setMostrarScannerQR(true)}
            style={{
              background: tema.fondoPagina,
              color: tema.acento,
              border: `1px solid ${tema.acento}`,
              padding: '10px 14px',
              borderRadius: '8px',
              fontWeight: 700,
              fontSize: '0.9rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            📷 Escanear QR
          </button>
        </div>

        {repuestos.length > 0 && (
          <p
            style={{
              margin: '12px 0 0 0',
              fontSize: '0.8rem',
              color: tema.textoSecundario,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              flexWrap: 'wrap',
            }}
          >
            <span>Códigos rápidos:</span>
            {repuestos.slice(0, 4).map((rep) => (
              <code
                key={rep.codigo}
                onClick={() => {
                  setCodigoBuscado(rep.codigo);
                  void consultarRepuesto(rep.codigo);
                }}
                style={{
                  background: esModoOscuro ? '#061b24' : '#f1f5f9',
                  color: tema.acento,
                  padding: '2px 6px',
                  borderRadius: '4px',
                  fontSize: '0.78rem',
                  border: `1px solid ${tema.borde}`,
                  fontFamily: 'monospace',
                  cursor: 'pointer',
                }}
              >
                {rep.codigo}
              </code>
            ))}
          </p>
        )}
      </section>

      {error && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            padding: '16px',
            borderRadius: '12px',
            color: '#991b1b',
            textAlign: 'center',
            marginBottom: '16px',
          }}
        >
          <p style={{ fontWeight: 800, margin: '0 0 4px 0' }}>⚠️ No se pudo completar la operación</p>
          <p style={{ margin: 0, fontSize: '0.85rem', color: '#b91c1c' }}>{error}</p>
        </div>
      )}

      {repuesto && (
        <RepuestoCard
          repuesto={repuesto}
          tema={tema}
          esModoOscuro={esModoOscuro}
          cantidadAConsumir={cantidadAConsumir}
          mensajeConsumo={mensajeConsumo}
          maquinaVinculada={maquinaVinculada}
          motivoUso={motivoUso}
          onMaquinaChange={setMaquinaVinculada}
          onMotivoChange={setMotivoUso}
          onIncrementar={() => setCantidadAConsumir((c) => Math.min(repuesto.stock_disponible, c + 1))}
          onDecrementar={() => setCantidadAConsumir((c) => Math.max(1, c - 1))}
          onCambioCantidad={setCantidadAConsumir}
          onConfirmarConsumo={registrarConsumo}
        />
      )}

      {mostrarScannerQR && (
        <QrScannerModal
          titulo="Escanear QR del Repuesto"
          tema={tema}
          onScanSuccess={(codigoLeido) => {
            setMostrarScannerQR(false);
            setCodigoBuscado(codigoLeido);
            void consultarRepuesto(codigoLeido);
          }}
          onCerrar={() => setMostrarScannerQR(false)}
        />
      )}
    </>
  );
}
