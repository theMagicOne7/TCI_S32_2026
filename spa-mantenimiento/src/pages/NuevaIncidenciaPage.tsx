import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { QrScannerModal } from '../components/QrScannerModal';
import { fetchMaquinas } from '../data';
import type { LayoutContextType, Incidencia, Maquina } from '../types';

// Comprime y redimensiona la imagen en el navegador para evitar que el celular se quede sin memoria
function comprimirImagen(archivo: File, maxAncho = 900, calidad = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen inválido'));
      img.onload = () => {
        let ancho = img.width;
        let alto = img.height;
        if (ancho > maxAncho) {
          alto = Math.round((alto * maxAncho) / ancho);
          ancho = maxAncho;
        }
        const canvas = document.createElement('canvas');
        canvas.width = ancho;
        canvas.height = alto;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, ancho, alto);
        resolve(canvas.toDataURL('image/jpeg', calidad));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(archivo);
  });
}

export function NuevaIncidenciaPage() {
  const { tema, agregarIncidencia, usuarioActual } = useOutletContext<LayoutContextType>();

  const [maquinaCodigo, setMaquinaCodigo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [fotos, setFotos] = useState<string[]>([]);
  const [procesandoFotos, setProcesandoFotos] = useState(false);
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [cargandoMaquinas, setCargandoMaquinas] = useState(true);
  const [errorMaquinas, setErrorMaquinas] = useState('');
  const [mostrarScannerMaquina, setMostrarScannerMaquina] = useState(false);

  useEffect(() => {
    let activa = true;
    fetchMaquinas()
      .then((lista) => {
        if (activa) {
          setMaquinas(lista);
          setErrorMaquinas('');
        }
      })
      .catch((error: unknown) => {
        if (activa) {
          setErrorMaquinas(
            error instanceof Error ? error.message : 'No se pudieron cargar las máquinas.'
          );
        }
      })
      .finally(() => {
        if (activa) setCargandoMaquinas(false);
      });
    return () => {
      activa = false;
    };
  }, []);

  const handleAdjuntarFotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivos = Array.from(e.target.files || []).slice(0, 3);
    if (!archivos.length) return;
    setProcesandoFotos(true);
    try {
      const comprimidas = await Promise.all(archivos.map((f) => comprimirImagen(f)));
      setFotos((prev) => [...prev, ...comprimidas].slice(0, 3));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'No se pudo procesar la foto.');
    } finally {
      setProcesandoFotos(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!maquinaCodigo || !descripcion || procesandoFotos) return;

    const maqSeleccionada = maquinas.find((m) => m.codigo === maquinaCodigo);
    const etiquetaMaquina = maqSeleccionada
      ? `${maqSeleccionada.codigo} (${maqSeleccionada.nombre})`
      : maquinaCodigo;

    const fechaActual = new Date();

    const nuevaIncidencia: Incidencia & { maquinaCodigo?: string; fotos?: string[] } = {
      id: Date.now(),
      timestampCreacion: Date.now(),
      repuestosUtilizados: [],
      // 👆 --------------------------------------------------------------- 👆
      fecha: fechaActual.toLocaleDateString('es-AR'),
      hora: fechaActual.toLocaleTimeString('es-AR', { hour12: false }),
      maquina: etiquetaMaquina,
      maquinaCodigo: maquinaCodigo,
      descripcion,
      fotos,
      operario: `${usuarioActual.nombre} (${usuarioActual.legajo})`,
      estado: 'pendiente',
    };

    agregarIncidencia(nuevaIncidencia);
    alert('✅ Incidencia reportada exitosamente. Se ha notificado a Mantenimiento.');

    setMaquinaCodigo('');
    setDescripcion('');
    setFotos([]);
  };

  return (
    <section
      style={{
        maxWidth: '600px',
        margin: '0 auto',
        background: tema.fondoTarjeta,
        padding: 'clamp(14px, 3vw, 24px)',
        borderRadius: '12px',
        border: `1px solid ${tema.borde}`,
        boxSizing: 'border-box',
      }}
    >
      <h2 style={{ color: tema.textoPrincipal, marginTop: 0 }}>
        🚨 Reportar Incidencia (Fallo de Máquina)
      </h2>
      <p style={{ color: tema.textoSecundario, fontSize: '0.9rem', marginBottom: '20px' }}>
        Escaneá el QR de la máquina o seleccionala de la lista para registrar la falla con trazabilidad.
      </p>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div>
          <label
            style={{
              display: 'block',
              marginBottom: '8px',
              fontWeight: 'bold',
              color: tema.textoPrincipal,
            }}
          >
            Máquina Afectada:
          </label>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select
              value={maquinaCodigo}
              onChange={(e) => setMaquinaCodigo(e.target.value)}
              style={{
                flex: '1 1 220px',
                padding: '10px',
                borderRadius: '8px',
                border: `1px solid ${tema.borde}`,
                background: tema.fondoInput,
                color: tema.textoPrincipal,
              }}
              required
              disabled={cargandoMaquinas || Boolean(errorMaquinas) || maquinas.length === 0}
            >
              <option value="">Seleccione una máquina...</option>
              {maquinas.map((m) => (
                <option key={m.codigo} value={m.codigo}>
                  {m.codigo} — {m.nombre} {m.sector ? `(${m.sector})` : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setMostrarScannerMaquina(true)}
              style={{
                padding: '10px 14px',
                borderRadius: '8px',
                border: `1px solid ${tema.acento}`,
                background: tema.fondoPagina,
                color: tema.acento,
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              📷 Escanear QR
            </button>
          </div>

          {cargandoMaquinas && (
            <p role="status" style={{ color: tema.textoSecundario, margin: '6px 0 0' }}>
              Cargando máquinas…
            </p>
          )}
          {errorMaquinas && (
            <p role="alert" style={{ color: '#dc2626', margin: '6px 0 0' }}>
              {errorMaquinas}
            </p>
          )}
        </div>

        <div>
          <label
            style={{
              display: 'block',
              marginBottom: '8px',
              fontWeight: 'bold',
              color: tema.textoPrincipal,
            }}
          >
            Descripción del Problema:
          </label>
          <textarea
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            rows={4}
            placeholder="Ej: El motor hace ruido metálico y recalienta..."
            style={{
              width: '100%',
              padding: '10px',
              borderRadius: '8px',
              border: `1px solid ${tema.borde}`,
              background: tema.fondoInput,
              color: tema.textoPrincipal,
              resize: 'vertical',
              boxSizing: 'border-box',
            }}
            required
          />
        </div>

        <div>
          <label
            style={{
              display: 'block',
              marginBottom: '8px',
              fontWeight: 'bold',
              color: tema.textoPrincipal,
            }}
          >
            📷 Fotos de Evidencia (opcional, máx. 3):
          </label>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={handleAdjuntarFotos}
            disabled={procesandoFotos}
            style={{ color: tema.textoPrincipal, fontSize: '0.88rem', maxWidth: '100%' }}
          />
          {procesandoFotos && (
            <p style={{ color: tema.acento, fontSize: '0.85rem', margin: '6px 0 0' }}>
              Optimizando imagen...
            </p>
          )}
          {fotos.length > 0 && (
            <div style={{ display: 'flex', gap: '10px', marginTop: '10px', flexWrap: 'wrap' }}>
              {fotos.map((src, idx) => (
                <div key={idx} style={{ position: 'relative' }}>
                  <img
                    src={src}
                    alt={`Evidencia ${idx + 1}`}
                    style={{
                      width: '84px',
                      height: '84px',
                      objectFit: 'cover',
                      borderRadius: '8px',
                      border: `1px solid ${tema.borde}`,
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setFotos((prev) => prev.filter((_, i) => i !== idx))}
                    style={{
                      position: 'absolute',
                      top: -6,
                      right: -6,
                      background: '#dc2626',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '999px',
                      width: '20px',
                      height: '20px',
                      cursor: 'pointer',
                      fontSize: '0.7rem',
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={procesandoFotos}
          style={{
            background: '#dc2626',
            color: 'white',
            padding: '12px',
            borderRadius: '8px',
            border: 'none',
            fontWeight: 'bold',
            cursor: 'pointer',
            marginTop: '10px',
          }}
        >
          Confirmar y Enviar a Mantenimiento
        </button>
      </form>

      {mostrarScannerMaquina && (
        <QrScannerModal
          titulo="Escanear QR de la Máquina"
          tema={tema}
          onScanSuccess={(codigoLeido: string) => {
            setMostrarScannerMaquina(false);
            const encontrada = maquinas.find(
              (m) => m.codigo.trim().toUpperCase() === codigoLeido
            );
            if (encontrada) {
              setMaquinaCodigo(encontrada.codigo);
            } else {
              alert(`No se encontró ninguna máquina registrada con el código "${codigoLeido}".`);
            }
          }}
          onCerrar={() => setMostrarScannerMaquina(false)}
        />
      )}
    </section>
  );
}