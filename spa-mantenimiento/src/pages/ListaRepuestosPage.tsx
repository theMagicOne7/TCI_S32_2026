import { type FormEvent, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { QrModal } from '../components/QrModal';
import { STOCK_MINIMO_GLOBAL } from '../data';
import { type LayoutContextType, type Repuesto } from '../types';

const vacio: Repuesto = {
  codigo: '',
  nombre: '',
  ubicacion: '',
  stock_disponible: 0,
  codigo_fabricante: '',
  proveedor_habitual: '',
};

export function ListaRepuestosPage() {
  const { tema, repuestos, guardarRepuesto } = useOutletContext<LayoutContextType>();
  const [form, setForm] = useState<Repuesto>(vacio);
  const [codigoOriginal, setCodigoOriginal] = useState<string>();
  const [busqueda, setBusqueda] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [repuestoQrActivo, setRepuestoQrActivo] = useState<Repuesto | null>(null);

  const lista = useMemo(
    () =>
      repuestos.filter((r) =>
        `${r.codigo} ${r.nombre} ${r.codigo_fabricante || ''} ${r.proveedor_habitual || ''} ${r.ubicacion}`
          .toLowerCase()
          .includes(busqueda.trim().toLowerCase())
      ),
    [repuestos, busqueda]
  );

  const proveedoresSugeridos = useMemo(
    () => Array.from(new Set(repuestos.map((r) => r.proveedor_habitual).filter(Boolean))) as string[],
    [repuestos]
  );

  const reset = () => {
    setForm(vacio);
    setCodigoOriginal(undefined);
    setError('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setGuardando(true);
    const esNuevo = !codigoOriginal;
    try {
      const guardado = await guardarRepuesto(
        {
          ...form,
          codigo: form.codigo.trim().toUpperCase(),
          nombre: form.nombre.trim(),
          ubicacion: form.ubicacion.trim(),
          codigo_fabricante: form.codigo_fabricante?.trim() || '',
          proveedor_habitual: form.proveedor_habitual?.trim() || '',
        },
        codigoOriginal
      );
      reset();
      if (esNuevo) {
        setRepuestoQrActivo(guardado);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el repuesto.');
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h2 style={{ margin: 0, color: tema.acento }}>📦 Lista de repuestos</h2>
        <span style={{ fontSize: '0.82rem', color: tema.textoSecundario }}>
          Umbral mínimo global de planta: <strong>{STOCK_MINIMO_GLOBAL} u.</strong>
        </span>
      </div>

      <form
        onSubmit={submit}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 12,
          padding: 18,
          border: `1px solid ${tema.borde}`,
          borderRadius: 12,
          background: tema.fondoTarjeta,
        }}
      >
        <label>
          Código interno *
          <input
            style={campo}
            value={form.codigo}
            disabled={Boolean(codigoOriginal)}
            required
            placeholder="FIL-001"
            onChange={(e) => setForm({ ...form, codigo: e.target.value })}
          />
        </label>

        <label>
          Descripción técnica *
          <input
            style={campo}
            value={form.nombre}
            required
            placeholder="Filtro de aire industrial"
            onChange={(e) => setForm({ ...form, nombre: e.target.value })}
          />
        </label>

        <label>
          Cód. Fabricante / OEM
          <input
            style={campo}
            value={form.codigo_fabricante || ''}
            placeholder="Ej: MANN-C14200 / SKF-6205"
            onChange={(e) => setForm({ ...form, codigo_fabricante: e.target.value })}
          />
        </label>

        <label>
          Proveedor habitual
          <input
            list="proveedores-repuesto-list"
            style={campo}
            value={form.proveedor_habitual || ''}
            placeholder="Ej: Filtros Sur S.A."
            onChange={(e) => setForm({ ...form, proveedor_habitual: e.target.value })}
          />
          <datalist id="proveedores-repuesto-list">
            {proveedoresSugeridos.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>

        <label>
          Ubicación en depósito *
          <input
            style={campo}
            value={form.ubicacion}
            required
            placeholder="Estante A-4"
            onChange={(e) => setForm({ ...form, ubicacion: e.target.value })}
          />
        </label>

        <label>
          Stock actual *
          <input
            style={campo}
            type="number"
            min={0}
            value={form.stock_disponible}
            required
            onChange={(e) => setForm({ ...form, stock_disponible: Number(e.target.value) })}
          />
        </label>

        <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
          <button style={{ ...boton, background: tema.acento, color: '#fff' }} disabled={guardando}>
            {guardando ? 'Guardando…' : codigoOriginal ? 'Guardar cambios' : 'Crear repuesto y generar QR'}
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

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>Repuestos registrados ({lista.length})</h3>
        <input
          style={{ ...campo, maxWidth: 360 }}
          value={busqueda}
          placeholder="Buscar por código, descripción, OEM o proveedor…"
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
          <thead>
            <tr>
              {['Código', 'Descripción / OEM', 'Proveedor Habitual', 'Ubicación', 'Stock', 'Acciones'].map((t) => (
                <th key={t} style={{ textAlign: 'left', padding: 10, borderBottom: `1px solid ${tema.borde}` }}>
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lista.map((r) => {
              const esBajo = r.stock_disponible <= STOCK_MINIMO_GLOBAL;
              return (
                <tr key={r.codigo}>
                  <td style={{ padding: 10, borderBottom: `1px solid ${tema.borde}`, fontWeight: 700, color: tema.acento }}>
                    {r.codigo}
                  </td>
                  <td style={{ padding: 10, borderBottom: `1px solid ${tema.borde}` }}>
                    <div><strong>{r.nombre}</strong></div>
                    {r.codigo_fabricante && (
                      <small style={{ color: tema.textoSecundario, fontFamily: 'monospace' }}>
                        OEM: {r.codigo_fabricante}
                      </small>
                    )}
                  </td>
                  <td style={{ padding: 10, borderBottom: `1px solid ${tema.borde}` }}>
                    {r.proveedor_habitual || '—'}
                  </td>
                  <td style={{ padding: 10, borderBottom: `1px solid ${tema.borde}` }}>{r.ubicacion}</td>
                  <td
                    style={{
                      padding: 10,
                      borderBottom: `1px solid ${tema.borde}`,
                      fontWeight: 700,
                      color: esBajo ? '#dc2626' : '#15803d',
                    }}
                  >
                    {r.stock_disponible} u. {esBajo ? '⚠️' : ''}
                  </td>
                  <td style={{ padding: 10, borderBottom: `1px solid ${tema.borde}` }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        style={boton}
                        onClick={() => {
                          setForm({
                            ...r,
                            codigo_fabricante: r.codigo_fabricante || '',
                            proveedor_habitual: r.proveedor_habitual || '',
                          });
                          setCodigoOriginal(r.codigo);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        style={{ ...boton, borderColor: tema.acento, color: tema.acento }}
                        title="Ver, descargar o imprimir el código QR del repuesto"
                        onClick={() => setRepuestoQrActivo(r)}
                      >
                        📱 QR
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!lista.length && (
              <tr>
                <td colSpan={6} style={{ padding: 20, textAlign: 'center' }}>
                  No hay repuestos que coincidan con la búsqueda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {repuestoQrActivo && (
        <QrModal
          codigo={repuestoQrActivo.codigo}
          titulo={repuestoQrActivo.nombre}
          subtitulo={`Ubicación: ${repuestoQrActivo.ubicacion}${
            repuestoQrActivo.codigo_fabricante ? ` • OEM: \${repuestoQrActivo.codigo_fabricante}` : ''
          }`}
          tema={tema}
          onCerrar={() => setRepuestoQrActivo(null)}
        />
      )}
    </section>
  );
}