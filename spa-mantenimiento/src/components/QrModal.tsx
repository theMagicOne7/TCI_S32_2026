import { useRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { type TemaPaleta } from '../types';

interface QrModalProps {
  codigo: string;
  titulo: string;
  subtitulo?: string;
  tema: TemaPaleta;
  onCerrar: () => void;
}

export function QrModal({ codigo, titulo, subtitulo, tema, onCerrar }: QrModalProps) {
  const qrContainerRef = useRef<HTMLDivElement>(null);

  const handleDescargarPNG = () => {
    const canvas = qrContainerRef.current?.querySelector('canvas');
    if (!canvas) return;

    const url = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = url;
    link.download = `QR-${codigo}.png`;
    link.click();
  };

  const handleImprimirEtiqueta = () => {
    const canvas = qrContainerRef.current?.querySelector('canvas');
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');

    const ventana = window.open('', '_blank', 'width=420,height=520');
    if (!ventana) {
      alert('Habilitá las ventanas emergentes para imprimir la etiqueta.');
      return;
    }

    ventana.document.write(`
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <title>Etiqueta QR - ${codigo}</title>
        <style>
          body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; }
          .etiqueta { border: 2px solid #0f172a; border-radius: 10px; padding: 20px; text-align: center; width: 260px; }
          .empresa { font-size: 10px; font-weight: bold; color: #0f766e; letter-spacing: 1px; margin-bottom: 8px; }
          .codigo { font-size: 22px; font-weight: 800; margin: 10px 0 4px; font-family: monospace; }
          .titulo { font-size: 13px; color: #1e293b; margin: 0 0 4px; }
          .sub { font-size: 11px; color: #64748b; margin: 0; }
          @media print { body { height: auto; } }
        </style>
      </head>
      <body>
        <div class="etiqueta">
          <div class="empresa">CLG PLANTA FARMACÉUTICA</div>
          <img src="${dataUrl}" width="180" height="180" alt="QR ${codigo}" />
          <div class="codigo">${codigo}</div>
          <p class="titulo"><strong>${titulo}</strong></p>
          ${subtitulo ? `<p class="sub">${subtitulo}</p>` : ''}
        </div>
        <script>
          window.onload = function() { window.print(); };
        </script>
      </body>
      </html>
    `);
    ventana.document.close();
  };

  return (
    <div
      onClick={onCerrar}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.65)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 1000,
        padding: '16px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: tema.fondoTarjeta,
          color: tema.textoPrincipal,
          border: `1px solid ${tema.borde}`,
          borderRadius: '14px',
          padding: '24px',
          maxWidth: '360px',
          width: '100%',
          textAlign: 'center',
          boxShadow: '0 20px 40px rgba(0,0,0,0.35)',
        }}
      >
        <h3 style={{ margin: '0 0 4px', color: tema.acento }}>Código QR de Identificación</h3>
        <p style={{ margin: '0 0 16px', fontSize: '0.85rem', color: tema.textoSecundario }}>
          Etiqueta persistente vinculada al código único en sistema
        </p>

        <div
          ref={qrContainerRef}
          style={{
            background: '#ffffff',
            padding: '16px',
            borderRadius: '12px',
            display: 'inline-block',
            border: '1px solid #cbd5e1',
            marginBottom: '12px',
          }}
        >
          <QRCodeCanvas value={codigo} size={190} level="H" includeMargin={false} />
        </div>

        <div style={{ fontSize: '1.25rem', fontWeight: 800, fontFamily: 'monospace', marginBottom: '4px' }}>
          {codigo}
        </div>
        <div style={{ fontSize: '0.92rem', fontWeight: 600 }}>{titulo}</div>
        {subtitulo && (
          <div style={{ fontSize: '0.8rem', color: tema.textoSecundario, marginTop: '2px' }}>{subtitulo}</div>
        )}

        <div style={{ display: 'flex', gap: '8px', marginTop: '20px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleDescargarPNG}
            style={{
              flex: 1,
              padding: '10px 12px',
              borderRadius: '8px',
              border: 'none',
              background: tema.acento,
              color: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
              fontSize: '0.85rem',
            }}
          >
            ⬇️ Descargar PNG
          </button>
          <button
            type="button"
            onClick={handleImprimirEtiqueta}
            style={{
              flex: 1,
              padding: '10px 12px',
              borderRadius: '8px',
              border: `1px solid ${tema.borde}`,
              background: tema.fondoPagina,
              color: tema.textoPrincipal,
              fontWeight: 700,
              cursor: 'pointer',
              fontSize: '0.85rem',
            }}
          >
            🖨️ Imprimir
          </button>
        </div>

        <button
          type="button"
          onClick={onCerrar}
          style={{
            marginTop: '12px',
            width: '100%',
            padding: '8px',
            borderRadius: '8px',
            border: 'none',
            background: 'transparent',
            color: tema.textoSecundario,
            cursor: 'pointer',
            fontWeight: 600,
          }}
        >
          Cerrar
        </button>
      </div>
    </div>
  );
}