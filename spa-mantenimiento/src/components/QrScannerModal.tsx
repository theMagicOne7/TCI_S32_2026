import { useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { type TemaPaleta } from '../types';

interface QrScannerModalProps {
  titulo?: string;
  tema: TemaPaleta;
  onScanSuccess: (codigoLeido: string) => void;
  onCerrar: () => void;
}

export function QrScannerModal({
  titulo = 'Escanear Código QR',
  tema,
  onScanSuccess,
  onCerrar,
}: QrScannerModalProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const regionId = 'qr-reader-container';

  useEffect(() => {
    const html5QrCode = new Html5Qrcode(regionId);
    scannerRef.current = html5QrCode;

    html5QrCode
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 230, height: 230 } },
        (decodedText) => {
          const limpio = decodedText.trim().toUpperCase();
          html5QrCode
            .stop()
            .catch(() => {})
            .finally(() => {
              onScanSuccess(limpio);
            });
        },
        () => {
          // Ignorar frames sin QR detectado
        }
      )
      .catch((err) => {
        console.warn('[QrScanner] No se pudo iniciar la cámara:', err);
      });

    return () => {
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, [onScanSuccess]);

  return (
    <div
      onClick={onCerrar}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.75)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 1050,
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
          padding: '20px',
          maxWidth: '380px',
          width: '100%',
          textAlign: 'center',
        }}
      >
        <h3 style={{ margin: '0 0 8px', color: tema.acento }}>📷 {titulo}</h3>
        <p style={{ margin: '0 0 14px', fontSize: '0.84rem', color: tema.textoSecundario }}>
          Apuntá la cámara hacia la etiqueta QR del equipo o repuesto
        </p>

        <div
          id={regionId}
          style={{
            width: '100%',
            minHeight: '260px',
            borderRadius: '10px',
            overflow: 'hidden',
            background: '#000',
          }}
        />

        <button
          type="button"
          onClick={onCerrar}
          style={{
            marginTop: '14px',
            width: '100%',
            padding: '10px',
            borderRadius: '8px',
            border: `1px solid ${tema.borde}`,
            background: tema.fondoPagina,
            color: tema.textoPrincipal,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Cancelar escaneo
        </button>
      </div>
    </div>
  );
}