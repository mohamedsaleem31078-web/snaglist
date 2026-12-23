import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface ObservationQRCodeProps {
  observationId: string;
  serialNumber?: string;
  size?: number;
  baseUrl?: string;
}

export const ObservationQRCode: React.FC<ObservationQRCodeProps> = ({
  observationId,
  serialNumber,
  size = 112,
  baseUrl,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const origin =
    baseUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://gem-site.app');
  const targetUrl = `${origin}/?obsId=${encodeURIComponent(observationId)}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(targetUrl, {
      width: size * 2,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [targetUrl, size]);

  return (
    <div className="inline-flex flex-col items-center gap-1.5">
      <div
        className="p-1.5 bg-white border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs flex items-center justify-center"
        style={{ width: size + 12, height: size + 12 }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`QR ${serialNumber || observationId}`}
            width={size}
            height={size}
            className="block rounded-xs"
          />
        ) : (
          <span className="text-[10px] font-code text-slate-400">QR...</span>
        )}
      </div>
      <code className="text-[10px] font-code tabular-nums text-slate-500 dark:text-slate-400">
        {serialNumber || observationId}
      </code>
    </div>
  );
};

export const PrintableQRCode: React.FC<ObservationQRCodeProps & { label?: string }> = ({
  label,
  ...rest
}) => (
  <div className="inline-flex flex-col items-center p-3 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0B0F17] text-center">
    {label && (
      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
        {label}
      </div>
    )}
    <ObservationQRCode {...rest} />
  </div>
);
