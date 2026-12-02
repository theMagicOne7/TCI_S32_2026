import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { QrModal } from '../components/QrModal';
import { fetchMaquinas, guardarMaquinaAPI } from '../data';
import { type LayoutContextType, type Maquina } from '../types';

const vacio: Maquina = {
  codigo: '',
  nombre: '',
  descripcion: '',
  sector: '',
  tipo: '',
  marca_modelo: '',
  numero_serie: '',
  criticidad: 'Media',
  estado: 'activa',
};

function sugerirSiguienteCodigo(codigoBase: string, existentes: Maquina[]): string {
  const codigosSet = new Set(existentes.map((m) => m.codigo.toUpperCase()));
  const match = codigoBase.trim().toUpperCase().match(/^(.*?)(\d+)$/);

  if (match) {
    const prefijo = match[1];
    const numStr = match[2];
    const largo = numStr.length;
    let siguiente = parseInt(numStr, 10) + 1;

    while (codigosSet.has(`${prefijo}${String(siguiente).padStart(largo, '0')}`)) {
      siguiente++;
    }
    return `${prefijo}${String(siguiente).padStart(largo, '0')}`;
  }

  let sufijo = 2;
  while (codigosSet.has(`${codigoBase.trim().toUpperCase()}-${sufijo}`)) {
    sufijo++;
  }
  return `${codigoBase.trim().toUpperCase()}-${sufijo}`;
}

export function ListaMaquinasPage() {
  const { tema } = useOutletContext<LayoutContextType>();
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [form, setForm] = useState<Maquina>(vacio);
  const [codigoOriginal, setCodigoOriginal] = useState<string>();
  const [duplicandoDe, setDuplicandoDe] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [maquinaQr, setMaquinaQr] = useState<Maquina | null>(null);

  const serieInputRef = useRef<HTMLInputElement>(null);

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
        `${m.codigo} ${m.nombre} ${m.tipo || ''} ${m.marca_modelo || ''} ${m.numero_serie || ''} ${m.sector || ''}`
          .toLowerCase()
          .includes(busqueda.trim().toLowerCase())
      ),
    [maquinas, busqueda]
  );

  const reset = () => {
    setForm(vacio);
    setCodigoOriginal(undefined);
    setDuplicandoDe(null);
    setError('');
  };

  const iniciarDuplicado = (m: Maquina) => {
    const codigoSugerido = sugerirSiguienteCodigo(m.codigo, maquinas);
    setCodigoOriginal(undefined);
    setDuplicandoDe(m.codigo);
    setError('');
    setForm({
      codigo: codigoSugerido,
      nombre: m.nombre,
      descripcion: m.descripcion || '',
      sector: m.sector || '',
      tipo: m.tipo || '',
      marca_modelo: m.marca_modelo || '',
      numero_serie: '',
      criticidad: m.criticidad || 'Media',
      estado: 'activa',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => {
      serieInputRef.current?.focus();
    }, 150);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError('');
    const esAltaNueva = !codigoOriginal;

    try {
      const guardada = await guardarMaquinaAPI(
        {
          ...form,
          codigo: form.codigo.trim().toUpperCase(),
          nombre: form.nombre.trim(),
        },
        codigoOriginal
      );
      setMaquinas((prev) =>
        [...prev.filter((m) => m.codigo !== (codigoOriginal || guardada.codigo)), guardada].sort(
          (a, b) => a.codigo.localeCompare(b.codigo)
        )
      );
      reset();

      // Si es una máquina nueva (o duplicada), abrimos automáticamente su QR generado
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
    whiteSpace: 'nowrap' as const,
  };

  const colorCriticidad = (crit?: string | null) => {
    const val = (crit || 'Media').toLowerCase();
    if (val === 'alta') return { bg: '#fee2e2', fg: '#991b1b' };
    if (val === 'baja') return { bg: '#e0f2fe', fg: '#075985' };
    return { bg: '#fef3c7', fg: '#92400e' };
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
        {duplicandoDe && (
          <div
            style={{
              gridColumn: '1 / -1',
              padding: '10px 12px',
              borderRadius: 8,
              background: '#fef3c7',
              color: '#92400e',
              fontSize: '0.88rem',
              fontWeight: 700,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <span>
              📋 Duplicando ficha base de <strong>{duplicandoDe}</strong> — completá el N° de serie y verificá el código antes de crear.
            </span>
            <button
              type="button"
              onClick={reset}
              style={{
                background: 'transparent',
                border: '1px solid #92400e',
                color: '#92400e',
                borderRadius: 6,
                padding: '4px 8px',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.8rem',
              }}
            >
              Cancelar duplicado
            </button>
          </div>
        )}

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
          Tipo de equipo
          <input
            style={campo}
            value={form.tipo || ''}
            placeholder="Ej: Caldera / Fraccionadora"
            onChange={(e) => setForm({ ...form, tipo: e.target.value })}
          />
        </label>

        <label>
          Marca / Modelo
          <input
            style={campo}
            value={form.marca_modelo || ''}
            placeholder="Ej: Bosch UL-S 2000"
            onChange={(e) => setForm({ ...form, marca_modelo: e.target.value })}
          />
        </label>

        <label>
          N° de Serie
          <input
            ref={serieInputRef}
            style={campo}
            value={form.numero_serie || ''}
            placeholder="Ej: SN-2026-8841"
            onChange={(e) => setForm({ ...form, numero_serie: e.target.value })}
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
          Criticidad
          <select
            style={campo}
            value={form.criticidad || 'Media'}
            onChange={(e) => setForm({ ...form, criticidad: e.target.value })}
          >
            <option value="Alta">Alta</option>
            <option value="Media">Media</option>
            <option value="Baja">Baja</option>
          </select>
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

        <label style={{ gridColumn: '1 / -1' }}>
          Descripción (opcional)
          <input
            style={campo}
            value={form.descripcion || ''}
            placeholder="Equipo principal"
            onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
          />
        </label>

        <div style={{ display: 'flex', gap: 8, alignItems: 'end', gridColumn: '1 / -1' }}>
          <button style={{ ...boton, background: tema.acento, color: '#fff' }} disabled={guardando}>
            {guardando
              ? 'Guardando…'
              : codigoOriginal
              ? 'Guardar cambios'
              : duplicandoDe
              ? 'Crear máquina duplicada'
              : 'Crear máquina'}
          </button>
          {(codigoOriginal || duplicandoDe) && (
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
          placeholder="Buscar por código, nombre, marca, serie o sector…"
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
                {[
                  'Código',
                  'Nombre / Tipo',
                  'Marca / Modelo',
                  'N° Serie',
                  'Sector',
                  'Criticidad',
                  'Estado',
                  'Acciones',
                ].map((t) => (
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
              {lista.map((m) => {
                const badgeCrit = colorCriticidad(m.criticidad);
                return (
                  <tr key={m.codigo}>
                    <td
                      style={{
                        padding: 10,
                        borderBottom: `1px solid ${tema.borde}`,
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {m.codigo}
                    </td>
                    <td style={{ padding: 10, borderBottom: `1px solid ${tema.borde}` }}>
                      <div style={{ fontWeight: 700 }}>{m.nombre}</div>
                      {m.tipo && (
                        <div style={{ fontSize: '0.8rem', color: tema.textoSecundario }}>
                          {m.tipo}
                        </div>
                      )}
                      {m.descripcion && (
                        <div style={{ fontSize: '0.78rem', color: tema.textoSecundario }}>
                          {m.descripcion}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: 10, borderBottom: `1px solid ${tema.borde}` }}>
                      {m.marca_modelo || '—'}
                    </td>
                    <td
                      style={{
                        padding: 10,
                        borderBottom: `1px solid ${tema.borde}`,
                        fontFamily: 'monospace',
                      }}
                    >
                      {m.numero_serie || '—'}
                    </td>
                    <td style={{ padding: 10, borderBottom: `1px solid ${tema.borde}` }}>
                      {m.sector || '—'}
                    </td>
                    <td style={{ padding: 10, borderBottom: `1px solid ${tema.borde}` }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '3px 8px',
                          borderRadius: 999,
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          background: badgeCrit.bg,
                          color: badgeCrit.fg,
                        }}
                      >
                        {m.criticidad || 'Media'}
                      </span>
                    </td>
                    <td
                      style={{
                        padding: 10,
                        borderBottom: `1px solid ${tema.borde}`,
                        textTransform: 'capitalize',
                      }}
                    >
                      {m.estado.replace(/_/g, ' ')}
                    </td>
                    <td
                      style={{
                        padding: 10,
                        borderBottom: `1px solid ${tema.borde}`,
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button
                          type="button"
                          style={boton}
                          onClick={() => {
                            setDuplicandoDe(null);
                            setForm({
                              ...m,
                              descripcion: m.descripcion || '',
                              tipo: m.tipo || '',
                              marca_modelo: m.marca_modelo || '',
                              numero_serie: m.numero_serie || '',
                              criticidad: m.criticidad || 'Media',
                            });
                            setCodigoOriginal(m.codigo);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          style={{
                            ...boton,
                            background: '#fef3c7',
                            color: '#92400e',
                            borderColor: '#fde68a',
                          }}
                          onClick={() => iniciarDuplicado(m)}
                          title="Copiar datos de esta máquina para dar de alta una igual"
                        >
                          📋 Duplicar
                        </button>
                        <button
                          type="button"
                          style={{ ...boton, color: tema.acento, borderColor: tema.acento }}
                          onClick={() => setMaquinaQr(m)}
                          title="Ver / descargar QR de la máquina"
                        >
                          QR
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!lista.length && (
                <tr>
                  <td colSpan={8} style={{ padding: 20, textAlign: 'center' }}>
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
          subtitulo={
            [
              maquinaQr.marca_modelo,
              maquinaQr.numero_serie ? `S/N: ${maquinaQr.numero_serie}` : null,
              maquinaQr.sector ? `Sector: ${maquinaQr.sector}` : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Equipo de planta'
          }
          tema={tema}
          onCerrar={() => setMaquinaQr(null)}
        />
      )}
    </section>
  );
}
