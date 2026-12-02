import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { QrModal } from '../components/QrModal';
import { fetchMaquinas, guardarMaquinaAPI } from '../data';
import { type LayoutContextType, type Maquina } from '../types';

const vacio: Maquina = { codigo: '', nombre: '', descripcion: '', sector: '', estado: 'activa' };

export function ListaMaquinasPage() {
  const { tema } = useOutletContext<LayoutContextType>();
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [form, setForm] = useState<Maquina>(vacio);
  const [codigoOriginal, setCodigoOriginal] = useState<string>();
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [maquinaQr, setMaquinaQr] = useState<Maquina | null>(null);

  const cargar = async () => {
    try {
      setMaquinas(await fetchMaquinas());
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la lista.');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    void cargar();
  }, []);

  const lista = useMemo(
    () =>
      maquinas.filter((m) =>
        `${m.codigo} ${m.nombre}`.toLowerCase().includes(busqueda.trim().toLowerCase())
      ),
    [maquinas, busqueda]
  );

  const reset = () => {
    setForm(vacio);
    setCodigoOriginal(undefined);
    setError('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError('');
    const esAltaNueva = !codigoOriginal;

    try {
      const guardada = await guardarMaquinaAPI(
        { ...form, codigo: form.codigo.trim().toUpperCase(), nombre: form.nombre.trim() },
        codigoOriginal
      );
      setMaquinas((prev) =>
        [...prev.filter((m) => m.codigo !== (codigoOriginal || guardada.codigo)), guardada].sort(
          (a, b) => a.codigo.localeCompare(b.codigo)
        )
      );
      reset();

      // Si es una máquina nueva, abrimos automáticamente su QR generado
      if (esAltaNueva) {
        setMaquinaQr(guardada);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la máquina.');
    } finally {
      setGuardando(false);
    }
  };

  const campo = {
    width: '100%',
    padding: '10px 12px',
    border: `1px solid ${tema.borde}`,
    borderRadius: 8,
    background: tema.fondoInput,
    color: tema.textoPrincipal,
    boxSizing: 'border-box' as const,
  };

  const boton = {
    padding: '8px 12px',
    borderRadius: 7,
    border: `1px solid ${tema.borde}`,
    cursor: 'pointer',
    color: tema.textoPrincipal,
    background: tema.fondoTarjeta,
    fontWeight: 700,
  };

  return (
    <section style={{ color: tema.textoPrincipal, display: 'grid', gap: 20 }}>
      <h2 style={{ margin: 0, color: tema.acento }}>🏭 Lista de máquinas</h2>

      <form
        onSubmit={submit}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))',
          gap: 12,
          padding: 18,
          border: `1px solid ${tema.borde}`,
          borderRadius: 12,
        }}
      >
        <label>
          Código
          <input
            style={campo}
            value={form.codigo}
            disabled={Boolean(codigoOriginal)}
            required
            placeholder="CAL-01"
            onChange={(e) => setForm({ ...form, codigo: e.target.value })}
          />
        </label>
        <label>
          Nombre
          <input
            style={campo}
            value={form.nombre}
            required
            placeholder="Caldera Principal"
            onChange={(e) => setForm({ ...form, nombre: e.target.value })}
          />
        </label>
        <label>
          Descripción (opcional)
          <input
            style={campo}
            value={form.descripcion || ''}
            placeholder="Equipo principal"
            onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
          />
        </label>
        <label>
          Sector (opcional)
          <input
            style={campo}
            value={form.sector || ''}
            placeholder="Producción"
            onChange={(e) => setForm({ ...form, sector: e.target.value })}
          />
        </label>
        <label>
          Estado
          <select
            style={campo}
            value={form.estado}
            onChange={(e) => setForm({ ...form, estado: e.target.value as Maquina['estado'] })}
          >
            <option value="activa">Activa</option>
            <option value="en_reparacion">En reparación</option>
            <option value="fuera_de_servicio">Fuera de servicio</option>
          </select>
        </label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
          <button style={{ ...boton, background: tema.acento, color: '#fff' }} disabled={guardando}>
            {guardando ? 'Guardando…' : codigoOriginal ? 'Guardar cambios' : 'Crear máquina'}
          </button>
          {codigoOriginal && (
            <button type="button" style={boton} onClick={reset}>
              Cancelar
            </button>
          )}
        </div>
        {error && (
          <p role="alert" style={{ color: '#dc2626', gridColumn: '1/-1', margin: 0 }}>
            {error}
          </p>
        )}
      </form>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 12,
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <h3 style={{ margin: 0 }}>Máquinas registradas ({lista.length})</h3>
        <input
          style={{ ...campo, maxWidth: 360 }}
          value={busqueda}
          placeholder="Buscar por código o nombre…"
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </div>

      {cargando ? (
        <p>Cargando máquinas…</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {['Código', 'Nombre', 'Descripción', 'Sector', 'Estado', 'Acciones'].map((t) => (
                  <th
                    key={t}
                    style={{
                      textAlign: 'left',
                      padding: 10,
                      borderBottom: `1px solid ${tema.borde}`,
                    }}
                  >
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lista.map((m) => (
                <tr key={m.codigo}>
                  {[
                    m.codigo,
                    m.nombre,
                    m.descripcion || '—',
                    m.sector || '—',
                    m.estado.replace(/_/g, ' '),
                  ].map((v, i) => (
                    <td
                      key={i}
                      style={{ padding: 10, borderBottom: `1px solid ${tema.borde}` }}
                    >
                      {v}
                    </td>
                  ))}
                  <td
                    style={{
                      padding: 10,
                      borderBottom: `1px solid ${tema.borde}`,
                      display: 'flex',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      style={boton}
                      onClick={() => {
                        setForm({ ...m, descripcion: m.descripcion || '' });
                        setCodigoOriginal(m.codigo);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      style={{ ...boton, color: tema.acento, borderColor: tema.acento }}
                      onClick={() => setMaquinaQr(m)}
                      title="Ver / descargar QR de la máquina"
                    >
                      QR
                    </button>
                  </td>
                </tr>
              ))}
              {!lista.length && (
                <tr>
                  <td colSpan={6} style={{ padding: 20, textAlign: 'center' }}>
                    No hay máquinas que coincidan con la búsqueda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {maquinaQr && (
        <QrModal
          codigo={maquinaQr.codigo}
          titulo={maquinaQr.nombre}
          subtitulo={maquinaQr.sector ? `Sector: ${maquinaQr.sector}` : 'Equipo de planta'}
          tema={tema}
          onCerrar={() => setMaquinaQr(null)}
        />
      )}
    </section>
  );
}
