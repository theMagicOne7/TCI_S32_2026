import { type OrdenCompra, type Repuesto } from '../types';

export function abrirPDFOrdenCompra(oc: OrdenCompra, repuestosCatalogo: Repuesto[] = []): void {
  const filasHtml = oc.items
    .map((item, idx) => {
      const repInfo = repuestosCatalogo.find(
        (r) => r.codigo.trim().toUpperCase() === item.codigoRepuesto.trim().toUpperCase()
      );
      const descripcion = item.nombreRepuesto || repInfo?.nombre || 'Repuesto industrial';
      const oem = item.codigoFabricante || repInfo?.codigo_fabricante || '—';

      return `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${item.codigoRepuesto}</strong></td>
          <td><code>${oem}</code></td>
          <td>${descripcion}</td>
          <td style="text-align:center;"><strong>${item.cantidadPedida}</strong></td>
          <td style="text-align:center;">${item.cantidadYaRecibida}</td>
        </tr>
      `;
    })
    .join('');

  const totalUnidades = oc.items.reduce((acc, it) => acc + it.cantidadPedida, 0);

  const ventana = window.open('', '_blank', 'width=840,height=900');
  if (!ventana) {
    alert('Habilitá las ventanas emergentes del navegador para generar el PDF de la Orden de Compra.');
    return;
  }

  ventana.document.write(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>${oc.numeroOC} - ${oc.proveedor}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; margin: 32px; }
        .header { display: flex; justify-content: space-between; border-bottom: 3px solid #0f766e; padding-bottom: 14px; margin-bottom: 20px; }
        .empresa h1 { margin: 0; font-size: 20px; color: #0f766e; }
        .empresa p { margin: 4px 0 0; font-size: 12px; color: #64748b; }
        .doc-box { text-align: right; }
        .doc-box h2 { margin: 0; font-size: 18px; color: #0f172a; }
        .doc-box p { margin: 4px 0 0; font-size: 12px; color: #475569; }
        .grid-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; margin-bottom: 20px; font-size: 13px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; }
        th { background: #0f766e; color: #fff; text-align: left; padding: 9px 10px; }
        td { border-bottom: 1px solid #e2e8f0; padding: 9px 10px; }
        .totales { text-align: right; font-size: 14px; margin-bottom: 24px; }
        .obs { background: #fefce8; border-left: 4px solid #eab308; padding: 10px 14px; font-size: 13px; margin-bottom: 32px; }
        .firmas { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 48px; font-size: 12px; text-align: center; color: #475569; }
        .linea-firma { border-top: 1px solid #64748b; padding-top: 6px; }
        @media print {
          body { margin: 16px; }
          .no-print { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="text-align:right; margin-bottom:14px;">
        <button onclick="window.print()" style="background:#0f766e; color:#fff; border:none; padding:10px 18px; border-radius:6px; font-weight:bold; cursor:pointer;">
          🖨️ Imprimir / Guardar como PDF
        </button>
      </div>

      <div class="header">
        <div class="empresa">
          <h1>CLG PLANTA FARMACÉUTICA</h1>
          <p>Departamento de Compras, Pañol y Mantenimiento Industrial</p>
        </div>
        <div class="doc-box">
          <h2>ORDEN DE COMPRA: ${oc.numeroOC}</h2>
          <p>Fecha emisión: <strong>${oc.fechaEmision}</strong> ${oc.horaEmision || ''}</p>
          <p>Estado: <strong>${oc.estado.toUpperCase()}</strong></p>
        </div>
      </div>

      <div class="grid-meta">
        <div>
          <strong>Proveedor:</strong> ${oc.proveedor}<br/>
          <strong>Solicitado por:</strong> ${oc.creadoPor || 'Área Mantenimiento / Compras'}
        </div>
        <div>
          <strong>Recepción en Depósito:</strong> ${oc.recibidoPor || 'Pendiente de ingreso'}<br/>
          <strong>Fecha recepción:</strong> ${oc.fechaRecepcion ? `${oc.fechaRecepcion} ${oc.horaRecepcion || ''}` : '—'}
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Cód. Interno</th>
            <th>Cód. Fabricante / OEM</th>
            <th>Descripción del Repuesto</th>
            <th style="text-align:center;">Cant. Pedida</th>
            <th style="text-align:center;">Cant. Recibida</th>
          </tr>
        </thead>
        <tbody>
          ${filasHtml}
        </tbody>
      </table>

      <div class="totales">
        Total de ítems: <strong>${oc.items.length}</strong> &nbsp;|&nbsp; Total de unidades solicitadas: <strong>${totalUnidades} u.</strong>
      </div>

      ${oc.observacion ? `<div class="obs"><strong>Observaciones:</strong> ${oc.observacion}</div>` : ''}

      <div class="firmas">
        <div class="linea-firma">Firma Responsable de Compras / Emisión</div>
        <div class="linea-firma">Firma Conformidad Recepción Depósito</div>
      </div>
    </body>
    </html>
  `);
  ventana.document.close();
}