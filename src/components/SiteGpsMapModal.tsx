import React, { useMemo, useState } from 'react';
import { ExternalLink, MapPin, Navigation, X } from 'lucide-react';
import type { Discipline, Observation } from '../types';

interface SiteGpsMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  observations: Observation[];
  disciplines: Discipline[];
  language: 'ar' | 'en';
  onOpenObservation?: (obs: Observation) => void;
}

const GEM_ANCHOR = { lat: 29.9957, lng: 31.1194 };

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export const SiteGpsMapModal: React.FC<SiteGpsMapModalProps> = ({
  isOpen,
  onClose,
  observations,
  disciplines,
  language,
  onOpenObservation,
}) => {
  const isAr = language === 'ar';
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const gpsItems = useMemo(
    () => observations.filter((o) => o.gpsCoords && Number.isFinite(o.gpsCoords.lat) && Number.isFinite(o.gpsCoords.lng)),
    [observations]
  );

  const plotted = useMemo(() => {
    if (gpsItems.length === 0) return [];
    const lats = gpsItems.map((o) => o.gpsCoords!.lat);
    const lngs = gpsItems.map((o) => o.gpsCoords!.lng);
    const minLat = Math.min(...lats, GEM_ANCHOR.lat - 0.002);
    const maxLat = Math.max(...lats, GEM_ANCHOR.lat + 0.002);
    const minLng = Math.min(...lngs, GEM_ANCHOR.lng - 0.002);
    const maxLng = Math.max(...lngs, GEM_ANCHOR.lng + 0.002);
    const latSpan = Math.max(0.001, maxLat - minLat);
    const lngSpan = Math.max(0.001, maxLng - minLng);

    return gpsItems.map((obs) => {
      const g = obs.gpsCoords!;
      const x = 10 + ((g.lng - minLng) / lngSpan) * 80;
      const y = 90 - ((g.lat - minLat) / latSpan) * 80;
      const dist = haversineMeters(GEM_ANCHOR.lat, GEM_ANCHOR.lng, g.lat, g.lng);
      return { obs, x, y, dist };
    });
  }, [gpsItems]);

  if (!isOpen) return null;

  const selected = plotted.find((p) => p.obs.id === selectedId) || plotted[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[1150] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-4xl bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[90vh] flex flex-col">
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Navigation className="w-4 h-4 text-[#D66926]" />
            <h3 className="text-sm font-semibold">
              {isAr ? 'خريطة الإحداثيات الجغرافية (GPS)' : 'Field GPS Coordinates Plot'}
            </h3>
            <span className="text-[11px] text-slate-500 font-code">
              ({gpsItems.length})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-4 overflow-y-auto text-xs flex-1">
          <div className="lg:col-span-2 relative min-h-[320px] rounded-xl border border-slate-200 dark:border-slate-800 bg-[#1B202A] overflow-hidden">
            <div
              className="absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
                backgroundSize: '36px 36px',
              }}
            />
            <div className="absolute top-3 start-3 px-2.5 py-1 rounded bg-slate-900/80 text-slate-200 font-code text-[11px]">
              GEM Anchor: {GEM_ANCHOR.lat.toFixed(4)}° N, {GEM_ANCHOR.lng.toFixed(4)}° E
            </div>

            {plotted.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 p-6 text-center gap-2">
                <MapPin className="w-8 h-8 text-[#D66926]" />
                <div className="font-semibold text-sm">
                  {isAr
                    ? 'لا توجد ملاحظات مسجلة بإحداثيات GPS حتى الآن'
                    : 'No GPS-tagged observations recorded yet'}
                </div>
                <p className="text-slate-400 max-w-sm">
                  {isAr
                    ? 'فعّل الموقع الجغرافي في الموبايل أو اضغط "التقاط GPS" داخل نموذج الملاحظة ليتم رسم النقاط هنا تلقائياً.'
                    : 'Allow GPS location or tap "Capture GPS" in the observation form to plot field snags here.'}
                </p>
              </div>
            ) : (
              plotted.map(({ obs, x, y }) => {
                const disc = disciplines.find((d) => d.id === obs.disciplineId);
                const isSel = selected?.obs.id === obs.id;
                return (
                  <button
                    key={obs.id}
                    type="button"
                    onClick={() => setSelectedId(obs.id)}
                    style={{ left: `${x}%`, top: `${y}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 px-2 py-1 rounded-md text-[10px] font-code font-bold shadow-lg transition-transform ${
                      isSel ? 'scale-115 ring-2 ring-white z-20' : 'z-10'
                    }`}
                  >
                    <span
                      className="px-2 py-1 rounded-md text-white inline-flex items-center gap-1"
                      style={{ backgroundColor: disc?.color || '#D66926' }}
                    >
                      <MapPin className="w-3 h-3" />
                      {obs.serialNumber}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="space-y-2.5 max-h-[360px] overflow-y-auto">
            {selected && (
              <div className="p-3 rounded-lg border border-[#D66926]/40 bg-orange-50/40 dark:bg-orange-950/20 space-y-2">
                <div className="font-code font-bold text-[#D66926]">{selected.obs.serialNumber}</div>
                <div className="font-semibold">{selected.obs.title}</div>
                <div className="text-[11px] text-slate-500 font-code" dir="ltr">
                  {selected.obs.gpsCoords!.lat.toFixed(6)}, {selected.obs.gpsCoords!.lng.toFixed(6)} · {selected.dist}m
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={`https://www.google.com/maps?q=${selected.obs.gpsCoords!.lat},${selected.obs.gpsCoords!.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded bg-[#D66926] text-white font-semibold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>{isAr ? 'فتح في خرائط جوجل' : 'Google Maps'}</span>
                  </a>
                  {onOpenObservation && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenObservation(selected.obs);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                    >
                      {isAr ? 'فتح الملاحظة' : 'Open Snag'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {plotted.map(({ obs, dist }) => (
              <button
                key={obs.id}
                type="button"
                onClick={() => setSelectedId(obs.id)}
                className={`w-full text-start p-2.5 rounded-lg border transition-colors ${
                  selected?.obs.id === obs.id
                    ? 'border-[#D66926] bg-slate-50 dark:bg-slate-800/70'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-code font-bold">{obs.serialNumber}</span>
                  <span className="font-code text-[11px] text-slate-500">{dist}m</span>
                </div>
                <div className="truncate text-[11px] mt-0.5">{obs.title}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
