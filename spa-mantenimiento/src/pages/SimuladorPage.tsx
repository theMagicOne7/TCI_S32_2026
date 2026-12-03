import { useMemo, useState } from 'react';
import { useLocation, useOutletContext } from 'react-router-dom';
import { abrirPDFOrdenCompra } from '../utils/pdfOrdenCompra';
import { type LayoutContextType, type OrdenCompra, type ItemOrden } from '../types';

const PROVEEDOR_POR_DEFECTO = 'Proveedor Simulado S.A.';

export function SimuladorPage() {
  const { tema, agregarOrdenCompra, usuarioActual, repuestos } =
    useOutletContext<LayoutContextType>();
  const location = useLocation();
  const itemsIniciales: ItemOrden[] = location.state?.itemsPreseleccionados || [];

  const [nuevoRepuesto, setNuevoRepuesto] = useState('');
  const [nuevaCantidad, setNuevaCantidad] = useState('');
  const [itemsTemporales, setItemsTemporales] = useState<ItemOrden[]>(itemsIniciales);
  const [ordenesGeneradasRecientes, setOrdenesGeneradasRecientes] = useState<OrdenCompra[]>([]);

  const rolNorm = (usuarioActual.rol || '').toLowerCase();
  const esSoloConsulta = usuarioActual.area === 'direccion' && rolNorm !== 'supervisor';

  const proveedoresSugeridos = useMemo(
    () =>
      Array.from(
        new Set([
          PROVEEDOR_POR_DEFECTO,
          ...(repuestos.map((r) => r.proveedor_habitual).filter(Boolean) as string[]),
        ])
      ),
    [repuestos]
  );

  // Función 1: Agrega o acumula ítem autocompletando proveedor y código OEM desde catálogo
  const handleAgregarItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoRepuesto || !nuevaCantidad) return;

    const codigoNormalizado = nuevoRepuesto.trim().toUpperCase();
    const cantidadNum = Math.max(1, Number(nuevaCantidad));
    const repCatalogo = repuestos.find(
      (r) => r.codigo.trim().toUpperCase() === codigoNormalizado
    );

    setItemsTemporales((prev) => {
      const existente = prev.find((item) => item.codigoRepuesto === codigoNormalizado);
      if (existente) {
        return prev.map((item) =>
          item.codigoRepuesto === codigoNormalizado
            ? { ...item, cantidadPedida: item.cantidadPedida + cantidadNum }
            : item
        );
      }
      return [
        ...prev,
        {
          codigoRepuesto: codigoNormalizado,
          cantidadPedida: cantidadNum,
          cantidadYaRecibida: 0,
          proveedor: repCatalogo?.proveedor_habitual || PROVEEDOR_POR_DEFECTO,
          codigoFabricante: repCatalogo?.codigo_fabricante || undefined,
          nombreRepuesto: repCatalogo?.nombre || undefined,
        },
      ];
    });

    setNuevoRepuesto('');
    setNuevaCantidad('');
  };

  // Función 2: Quita ítem del carrito
  const handleQuitarItem = (indexABorrar: number) => {
    setItemsTemporales(itemsTemporales.filter((_, index) => index !== indexABorrar));
  };

  // Edita la cantidad pedida de un ítem ya agregado
  const handleActualizarCantidad = (indexAEditar: number, nuevaCant: number) => {
    const cantidadValida = Math.max(1, nuevaCant);
    setItemsTemporales((prev) =>
      prev.map((item, index) =>
        index === indexAEditar ? { ...item, cantidadPedida: cantidadValida } : item
      )
    );
  };

  // Edita el proveedor de un ítem específico
  const handleActualizarProveedor = (indexAEditar: number, nuevoProv: string) => {
    setItemsTemporales((prev) =>
      prev.map((item, index) =>
        index === indexAEditar ? { ...item, proveedor: nuevoProv } : item
      )
    );
  };

  // Agrupa los ítems por proveedor para anticipar cuántas OC se van a emitir
  const gruposPorProveedor = useMemo(() => {
    const mapa = new Map<string, ItemOrden[]>();
    for (const item of itemsTemporales) {
      const repCatalogo = repuestos.find(
        (r) => r.codigo.trim().toUpperCase() === item.codigoRepuesto.trim().toUpperCase()
      );
      const provNombre =
        (item.proveedor || repCatalogo?.proveedor_habitual || PROVEEDOR_POR_DEFECTO).trim() ||
        PROVEEDOR_POR_DEFECTO;

      const listaActual = mapa.get(provNombre) || [];
      listaActual.push({
        ...item,
        proveedor: provNombre,
        codigoFabricante: item.codigoFabricante || repCatalogo?.codigo_fabricante || undefined,
        nombreRepuesto: item.nombreRepuesto || repCatalogo?.nombre || undefined,
      });
      mapa.set(provNombre, listaActual);
    }
    return mapa;
  }, [itemsTemporales, repuestos]);

  // Función 3: Genera una OC por cada proveedor distinto y la persiste en PostgreSQL
  const handleGenerarOC = () => {
    if (esSoloConsulta) return;
    if (itemsTemporales.length === 0) {
      alert('Debes agregar al menos un repuesto a la orden.');
      return;
    }

    const ahora = new Date();
    const fechaEmision = ahora.toLocaleDateString('es-AR');
    const horaEmision = ahora.toLocaleTimeString('es-AR', { hour12: false });
    const nuevasEmitidas: OrdenCompra[] = [];
    let indice = 0;

    gruposPorProveedor.forEach((itemsDelProveedor, proveedorNombre) => {
      indice += 1;
      const baseTs = Date.now() + indice;
      const nuevaOC: OrdenCompra = {
        id: `oc-${baseTs}`,
        numeroOC: `OC-${Math.floor(1000 + Math.random() * 9000)}`,
        proveedor: proveedorNombre,
        fechaEmision,
        horaEmision,
        creadoPor: `${usuarioActual.nombre} (${usuarioActual.rol})`,
        estado: 'pendiente',
        items: itemsDelProveedor,
      };
      agregarOrdenCompra(nuevaOC);
      nuevasEmitidas.push(nuevaOC);
    });

    setOrdenesGeneradasRecientes((prev) => [...nuevasEmitidas, ...prev]);
    setItemsTemporales([]);

    if (nuevasEmitidas.length === 1) {
      alert(
        `✅ Orden ${nuevasEmitidas[0].numeroOC} generada para "${nuevasEmitidas[0].proveedor}" (${nuevasEmitidas[0].items.length} ítems) y enviada a depósito.`
      );
    } else {
      const resumen = nuevasEmitidas
        .map((o) => `• ${o.numeroOC} → ${o.proveedor} (${o.items.length} ítems)`)
        .join('\n');
      alert(
        `✅ Se generaron ${nuevasEmitidas.length} Órdenes de Compra separadas por proveedor:\n\n${resumen}`
      );
    }
  };

  if (esSoloConsulta) {
    return (
      <div
        style={{
          maxWidth: '600px',
          margin: '40px auto',
          padding: '24px',
          background: tema.fondoTarjeta,
          border: `1px solid ${tema.borde}`,
          borderRadius: '12px',
          textAlign: 'center',
          color: tema.textoPrincipal,
        }}
      >
        <h2 style={{ marginTop: 0, color: tema.acento }}>👁️ Perfil de Solo Consulta</h2>
        <p style={{ color: tema.textoSecundario, marginBottom: 0 }}>
          El rol de Gerencia puede auditar las Órdenes de Compra en <strong>Recepción</strong> o{' '}
          <strong>Auditorías</strong>, pero no emitir nuevas solicitudes.
        </p>
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', maxWidth: '680px', margin: '0 auto' }}>
      <h2 style={{ color: tema.textoPrincipal, borderBottom: `2px solid ${tema.acento}`, paddingBottom: '10px' }}>
        🛒 Solicitud y Generación de Órdenes de Compra
      </h2>
      <p style={{ color: tema.textoSecundario, marginBottom: '20px', fontSize: '0.9rem' }}>
        Agregá los repuestos necesarios. Si pertenecen a distintos proveedores, el sistema desdobla
        automáticamente una Orden de Compra por cada proveedor.
      </p>

      <div style={{ background: tema.fondoTarjeta, padding: '20px', borderRadius: '8px', border: `1px solid ${tema.borde}` }}>
        <form
          onSubmit={handleAgregarItem}
          style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', marginBottom: '20px', flexWrap: 'wrap' }}
        >
          <div style={{ flex: '1 1 200px' }}>
            <label style={{ display: 'block', fontSize: '0.9rem', color: tema.textoSecundario, marginBottom: '5px' }}>
              Código (Ej: FIL-001)
            </label>
            <input
              list="repuestos-oc-list"
              value={nuevoRepuesto}
              onChange={(e) => setNuevoRepuesto(e.target.value)}
              placeholder="Buscar o escribir código..."
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '10px',
                borderRadius: '4px',
                border: `1px solid ${tema.borde}`,
                background: tema.fondoPagina,
                color: tema.textoPrincipal,
              }}
            />
            <datalist id="repuestos-oc-list">
              {repuestos.map((r) => (
                <option key={r.codigo} value={r.codigo}>
                  {r.nombre} {r.proveedor_habitual ? `— ${r.proveedor_habitual}` : ''}
                </option>
              ))}
            </datalist>
          </div>

          <div style={{ width: '110px' }}>
            <label style={{ display: 'block', fontSize: '0.9rem', color: tema.textoSecundario, marginBottom: '5px' }}>
              Cantidad
            </label>
            <input
              type="number"
              min="1"
              value={nuevaCantidad}
              onChange={(e) => setNuevaCantidad(e.target.value)}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '10px',
                borderRadius: '4px',
                border: `1px solid ${tema.borde}`,
                background: tema.fondoPagina,
                color: tema.textoPrincipal,
              }}
            />
          </div>

          <button
            type="submit"
            style={{
              padding: '10px 15px',
              background: tema.fondoPagina,
              color: tema.textoPrincipal,
              border: `1px solid ${tema.borde}`,
              borderRadius: '6px',
              cursor: 'pointer',
              fontWeight: 'bold',
            }}
          >
            + Agregar
          </button>
        </form>

        <datalist id="proveedores-oc-list">
          {proveedoresSugeridos.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>

        {itemsTemporales.length > 0 && (
          <div style={{ marginBottom: '20px', padding: '15px', background: tema.fondoPagina, borderRadius: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
              <h4 style={{ margin: 0, color: tema.textoPrincipal }}>
                Ítems a solicitar ({itemsTemporales.length}):
              </h4>
              <span style={{ fontSize: '0.8rem', color: tema.acento, fontWeight: 700 }}>
                {gruposPorProveedor.size === 1
                  ? '1 Orden de Compra a emitir'
                  : `Se emitirán ${gruposPorProveedor.size} Órdenes separadas por proveedor`}
              </span>
            </div>

            <ul style={{ margin: 0, paddingLeft: '0', listStyle: 'none', color: tema.textoSecundario }}>
              {itemsTemporales.map((item, index) => {
                const repCat = repuestos.find(
                  (r) => r.codigo.trim().toUpperCase() === item.codigoRepuesto.trim().toUpperCase()
                );
                const proveedorActual =
                  item.proveedor || repCat?.proveedor_habitual || PROVEEDOR_POR_DEFECTO;

                return (
                  <li
                    key={index}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      padding: '10px 8px',
                      borderBottom: `1px solid ${tema.borde}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <div>
                        <strong style={{ color: tema.acento }}>{item.codigoRepuesto}</strong>
                        {(item.nombreRepuesto || repCat?.nombre) && (
                          <span> — {item.nombreRepuesto || repCat?.nombre}</span>
                        )}
                        {(item.codigoFabricante || repCat?.codigo_fabricante) && (
                          <small style={{ display: 'block', fontFamily: 'monospace', fontSize: '0.75rem' }}>
                            OEM: {item.codigoFabricante || repCat?.codigo_fabricante}
                          </small>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => handleActualizarCantidad(index, item.cantidadPedida - 1)}
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '4px',
                            border: `1px solid ${tema.borde}`,
                            background: tema.fondoTarjeta,
                            color: tema.textoPrincipal,
                            cursor: 'pointer',
                            fontWeight: 'bold',
                          }}
                        >
                          -
                        </button>

                        <input
                          type="number"
                          min="1"
                          value={item.cantidadPedida}
                          onChange={(e) => handleActualizarCantidad(index, Number(e.target.value))}
                          style={{
                            width: '60px',
                            textAlign: 'center',
                            padding: '4px',
                            borderRadius: '4px',
                            border: `1px solid ${tema.borde}`,
                            background: tema.fondoTarjeta,
                            color: tema.textoPrincipal,
                            fontWeight: 'bold',
                          }}
                        />

                        <button
                          type="button"
                          onClick={() => handleActualizarCantidad(index, item.cantidadPedida + 1)}
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '4px',
                            border: `1px solid ${tema.borde}`,
                            background: tema.fondoTarjeta,
                            color: tema.textoPrincipal,
                            cursor: 'pointer',
                            fontWeight: 'bold',
                          }}
                        >
                          +
                        </button>
                        <span style={{ fontSize: '0.85rem' }}>u.</span>

                        <button
                          type="button"
                          onClick={() => handleQuitarItem(index)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#dc3545',
                            cursor: 'pointer',
                            fontWeight: 'bold',
                            marginLeft: '6px',
                          }}
                          title="Quitar este repuesto"
                        >
                          ❌ Quitar
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem' }}>
                      <label style={{ fontWeight: 600 }}>Proveedor:</label>
                      <input
                        list="proveedores-oc-list"
                        type="text"
                        value={proveedorActual}
                        onChange={(e) => handleActualizarProveedor(index, e.target.value)}
                        style={{
                          flex: 1,
                          padding: '5px 8px',
                          borderRadius: '4px',
                          border: `1px solid ${tema.borde}`,
                          background: tema.fondoTarjeta,
                          color: tema.textoPrincipal,
                          fontSize: '0.82rem',
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <button
          onClick={handleGenerarOC}
          disabled={itemsTemporales.length === 0}
          style={{
            width: '100%',
            padding: '12px',
            background: tema.acento,
            color: '#fff',
            border: 'none',
            borderRadius: '6px',
            cursor: 'pointer',
            fontWeight: 'bold',
            opacity: itemsTemporales.length === 0 ? 0.5 : 1,
          }}
        >
          {gruposPorProveedor.size > 1
            ? `Generar ${gruposPorProveedor.size} Órdenes de Compra y Enviar a Depósito`
            : 'Generar Orden de Compra y Enviar a Depósito'}
        </button>
      </div>

      {/* Órdenes emitidas en esta sesión con acceso directo a PDF */}
      {ordenesGeneradasRecientes.length > 0 && (
        <div
          style={{
            marginTop: '20px',
            background: tema.fondoTarjeta,
            padding: '16px',
            borderRadius: '8px',
            border: `1px solid ${tema.borde}`,
          }}
        >
          <h4 style={{ margin: '0 0 10px 0', color: tema.textoPrincipal }}>
            📄 Órdenes recién emitidas (listo para imprimir / PDF):
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {ordenesGeneradasRecientes.map((oc) => (
              <div
                key={oc.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 12px',
                  borderRadius: '6px',
                  background: tema.fondoPagina,
                  border: `1px solid ${tema.borde}`,
                }}
              >
                <span style={{ fontSize: '0.88rem', color: tema.textoPrincipal }}>
                  <strong style={{ color: tema.acento }}>{oc.numeroOC}</strong> — {oc.proveedor} ({oc.items.length} ítems)
                </span>
                <button
                  type="button"
                  onClick={() => abrirPDFOrdenCompra(oc, repuestos)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: `1px solid ${tema.acento}`,
                    background: tema.fondoTarjeta,
                    color: tema.acento,
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  📄 Ver / Descargar PDF
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}