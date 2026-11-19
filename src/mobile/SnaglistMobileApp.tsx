import React, { useMemo, useRef, useState } from 'react';
import { Camera, Check, ChevronLeft, ImagePlus, MapPin, Mic, MicOff, Plus, RefreshCw, Search, Square, Trash2, X } from 'lucide-react';
import type { DailyPhoto, Discipline, Observation, ObservationPriority, PhotoAnnotation, ProjectMetadata, SystemSettings } from '../types';
import { compressImage } from '../utils/imageCompressor';
import { generateNextSerial, getStatusLabel } from '../utils/helpers';
import { ImageMarkupModal } from '../components/ImageMarkupModal';

interface Props {
  project: ProjectMetadata;
  disciplines: Discipline[];
  observations: Observation[];
  systemSettings: SystemSettings;
  isOnline: boolean;
  pendingCount: number;
  onSave: (observation: Observation, galleryPhotos: DailyPhoto[]) => Promise<void>;
  onSelect: (observation: Observation) => void;
  onSignIn: () => Promise<void>;
}

interface DraftPhoto { id: string; originalUrl: string; annotatedUrl?: string; caption: string }
type Screen = 'home' | 'capture' | 'notes';

export function SnaglistMobileApp({ project, disciplines, observations, systemSettings, isOnline, pendingCount, onSave, onSelect, onSignIn }: Props) {
  const ar = systemSettings.language === 'ar';
  const today = new Date().toISOString().slice(0, 10);
  const [screen, setScreen] = useState<Screen>('home');
  const [text, setText] = useState('');
  const [disciplineId, setDisciplineId] = useState(disciplines[0]?.id || '');
  const [zone, setZone] = useState(systemSettings.customLocations[0] || 'Piazza');
  const [priority, setPriority] = useState<ObservationPriority>('high');
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [pin, setPin] = useState({ x: 50, y: 50 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [mapFullscreen, setMapFullscreen] = useState(false);
  const [markupId, setMarkupId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'today'>('all');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Observation | null>(null);

  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const mapImageRef = useRef<HTMLImageElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  const discipline = disciplines.find(d => d.id === disciplineId) || disciplines[0];
  const todayNotes = useMemo(() => observations.filter(o => o.createdAt === today || o.updatedAt?.startsWith(today)), [observations, today]);
  const openNotes = observations.filter(o => o.status === 'open' || o.status === 'in_progress' || o.status === 'reopened');
  const visibleNotes = observations.filter(o => {
    if (filter === 'today' && o.createdAt !== today && !o.updatedAt?.startsWith(today)) return false;
    const q = search.trim().toLowerCase();
    return !q || `${o.serialNumber} ${o.title} ${o.description} ${o.locationZone}`.toLowerCase().includes(q);
  });

  const nextSerial = generateNextSerial(discipline?.code || 'SN', observations);

  async function startVoice() {
    setVoiceMessage('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceMessage(ar ? 'المتصفح لا يدعم الميكروفون. يمكنك الكتابة الآن.' : 'Microphone is not supported. You can type instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mediaRecorder = new MediaRecorder(stream);
      mediaChunksRef.current = [];
      mediaRecorder.ondataavailable = event => { if (event.data.size) mediaChunksRef.current.push(event.data); };
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(500);

      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.lang = ar ? 'ar-EG' : 'en-US';
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onresult = (event: any) => {
          let finalText = '';
          for (let i = 0; i < event.results.length; i++) finalText += event.results[i][0]?.transcript || '';
          if (finalText.trim()) setText(finalText.trim());
        };
        recognition.onerror = () => setVoiceMessage(ar ? 'التعرف المباشر غير متاح؛ سيتم استخدام التفريغ الآمن عند الإيقاف.' : 'Live recognition unavailable; server transcription will be used.');
        recognition.start();
        recognitionRef.current = recognition;
      }
      setRecording(true);
    } catch {
      setVoiceMessage(ar ? 'تعذر تشغيل الميكروفون. اسمح بالميكروفون في إعدادات المتصفح.' : 'Could not start the microphone. Allow microphone access in browser settings.');
    }
  }

  async function stopVoice() {
    setRecording(false);
    try { recognitionRef.current?.stop(); } catch {}

    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    setTranscribing(true);

    const stopped = new Promise<Blob>(resolve => {
      recorder.onstop = () => resolve(new Blob(mediaChunksRef.current, { type: recorder.mimeType || 'audio/webm' }));
    });
    recorder.stop();
    recorder.stream?.getTracks().forEach(track => track.stop());

    try {
      const blob = await stopped;
      if (!blob.size) throw new Error(ar ? 'لم يتم تسجيل صوت واضح.' : 'No clear audio was recorded.');
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Unable to read recording'));
        reader.readAsDataURL(blob);
      });

      if (!isOnline) throw new Error(ar ? 'النص المباشر محفوظ؛ التفريغ السحابي يحتاج اتصالاً بالإنترنت.' : 'Live text is kept; server transcription requires internet.');
      const response = await fetch('/api/gemini/transcribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audioDataUrl: dataUrl, mimeType: blob.type }) });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message || (ar ? 'تعذر التفريغ الصوتي.' : 'Voice transcription failed.'));
      const transcript = String(result?.transcript || '').trim();
      if (!transcript) throw new Error(ar ? 'لم يظهر نص للتفريغ. حاول التحدث بصوت أوضح.' : 'No transcript was returned. Please speak more clearly.');
      setText(transcript);
      setVoiceMessage(ar ? 'تم التفريغ بنجاح؛ راجع النص قبل الحفظ.' : 'Transcription complete; review the text before saving.');
    } catch (error: any) {
      setVoiceMessage(error?.message || (ar ? 'تعذر التفريغ الصوتي.' : 'Voice transcription failed.'));
    } finally {
      setTranscribing(false);
      mediaRecorderRef.current = null;
    }
  }

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const selected = Array.from(files).slice(0, 8 - photos.length);
    const processed: DraftPhoto[] = [];
    for (const file of selected) {
      try {
        const dataUrl = await compressImage(file, 1400, 1400, 0.82);
        processed.push({ id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, originalUrl: dataUrl, caption: text.trim().slice(0, 80) || zone });
      } catch {}
    }
    setPhotos(current => [...current, ...processed].slice(0, 8));
  }

  function resetCapture() {
    setText('');
    setPhotos([]);
    setPin({ x: 50, y: 50 });
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setVoiceMessage('');
  }

  async function saveNote() {
    if (!text.trim() && photos.length === 0) {
      setVoiceMessage(ar ? 'اكتب وصفًا أو أضف صورة قبل الحفظ.' : 'Add a description or photo before saving.');
      return;
    }
    setSaving(true);
    try {
      const now = new Date();
      const date = now.toISOString().slice(0, 10);
      const time = now.toTimeString().slice(0, 5);
      const id = `snag-mobile-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const observationPhotos: PhotoAnnotation[] = photos.map(photo => ({
        id: photo.id,
        originalUrl: photo.originalUrl,
        annotatedUrl: photo.annotatedUrl,
        markedUpUrl: photo.annotatedUrl,
        caption: photo.caption,
        uploadedAt: `${date} ${time}`,
      }));
      const observation: Observation = {
        id,
        serialNumber: nextSerial,
        disciplineId,
        title: text.trim().slice(0, 65) || `${discipline?.nameAr || 'ملاحظة'} - ${zone}`,
        description: text.trim() || `${discipline?.nameAr || 'ملاحظة'} في ${zone}`,
        locationZone: zone,
        drawingReference: project.drawingNumber,
        pin,
        status: 'open',
        priority,
        photos: observationPhotos,
        createdAt: date,
        updatedAt: now.toISOString(),
        sourceDevice: 'mobile_field',
        syncStatus: isOnline ? 'pending_sync' : 'local_only',
      };
      const gallery: DailyPhoto[] = photos.map((photo, index) => ({
        id: `photo-gallery-${Date.now()}-${index}`,
        url: photo.annotatedUrl || photo.originalUrl,
        annotatedUrl: photo.annotatedUrl,
        date,
        time,
        zone,
        disciplineId,
        caption: photo.caption,
        source: 'site_camera',
        linkedObservationId: id,
        syncStatus: isOnline ? 'pending_sync' : 'local_only',
      }));
      await onSave(observation, gallery);
      setSaved(observation);
      resetCapture();
    } finally {
      setSaving(false);
    }
  }

  function placePin(event: React.PointerEvent<HTMLDivElement>) {
    const image = mapImageRef.current;
    if (!image) return;
    const rect = image.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    if (x >= 0 && x <= 100 && y >= 0 && y <= 100) setPin({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) });
  }

  const markupPhoto = photos.find(photo => photo.id === markupId);

  return (
    <div className="min-h-[100dvh] bg-slate-100 text-slate-900" dir={ar ? 'rtl' : 'ltr'}>
      <header className="sticky top-0 z-30 h-16 px-4 flex items-center justify-between bg-slate-900 text-white shadow">
        <div>
          <div className="font-black">{ar ? 'تسجيل الملاحظات' : 'Snag Notes'}</div>
          <div className="text-xs text-slate-300">{ar ? `${todayNotes.length} ملاحظة اليوم` : `${todayNotes.length} notes today`}</div>
        </div>
        <div className={`text-xs font-bold px-2.5 py-1 rounded-full ${isOnline ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
          {isOnline ? (ar ? 'متصل' : 'Online') : (ar ? 'محلي' : 'Local')}
        </div>
      </header>

      <main className="px-4 pb-24 pt-4 max-w-lg mx-auto">
        {saved && (
          <div className="mb-4 rounded-2xl bg-emerald-600 text-white p-4 shadow-lg">
            <div className="flex items-center gap-2 font-black"><Check className="w-5 h-5" />{ar ? 'تم حفظ الملاحظة' : 'Note saved'}</div>
            <div className="mt-1 text-sm">{saved.serialNumber}</div>
            <button onClick={() => { onSelect(saved); setSaved(null); }} className="mt-3 w-full rounded-xl bg-white/15 py-2 font-bold">{ar ? 'عرض التفاصيل' : 'View details'}</button>
          </div>
        )}

        {screen === 'home' && (
          <div className="space-y-4">
            <button onClick={() => setScreen('capture')} className="w-full min-h-28 rounded-3xl bg-amber-500 text-slate-950 shadow-lg flex items-center justify-center gap-3 text-xl font-black active:scale-[0.99]">
              <Plus className="w-8 h-8" />{ar ? 'تسجيل ملاحظة جديدة' : 'Add a new note'}
            </button>
            <div className="grid grid-cols-3 gap-3">
              <Stat value={todayNotes.length} label={ar ? 'اليوم' : 'Today'} />
              <Stat value={openNotes.length} label={ar ? 'مفتوحة' : 'Open'} />
              <Stat value={pendingCount} label={ar ? 'معلّقة' : 'Pending'} />
            </div>
            <section>
              <h2 className="mb-2 font-black">{ar ? 'آخر الملاحظات' : 'Recent notes'}</h2>
              <NotesList notes={observations.slice(0, 8)} disciplines={disciplines} ar={ar} onSelect={onSelect} />
            </section>
          </div>
        )}

        {screen === 'capture' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-black">{ar ? 'تفريغ الملاحظة' : 'Record note'}</h2>
                <span className="text-xs font-mono bg-slate-100 px-2 py-1 rounded">{nextSerial}</span>
              </div>
              <button onPointerDown={(e) => e.preventDefault()} onClick={recording ? stopVoice : startVoice} disabled={transcribing} className={`w-full h-16 rounded-2xl flex items-center justify-center gap-3 font-black ${recording ? 'bg-rose-600 text-white' : 'bg-indigo-600 text-white'}`}>
                {transcribing ? <RefreshCw className="w-6 h-6 animate-spin" /> : recording ? <Square className="w-6 h-6 fill-white" /> : <Mic className="w-7 h-7" />}
                {transcribing ? (ar ? 'جاري التفريغ...' : 'Transcribing...') : recording ? (ar ? 'اضغط لإيقاف التفريغ' : 'Stop recording') : (ar ? 'اضغط وتحدث بالعربية' : 'Tap and speak')}
              </button>
              {voiceMessage && <div className="mt-3 text-sm rounded-xl bg-slate-100 p-3">{voiceMessage}</div>}
              <textarea value={text} onChange={e => setText(e.target.value)} rows={5} className="mt-3 w-full resize-none rounded-xl border border-slate-300 p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500" placeholder={ar ? 'سيظهر النص هنا ويمكنك تعديله...' : 'Transcript appears here and is editable...'} />
            </div>

            <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between mb-3"><h2 className="font-black">{ar ? 'الصور' : 'Photos'}</h2><span className="text-xs text-slate-500">{photos.length}/8</span></div>
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={e => { void addPhotos(e.target.files); e.target.value = ''; }} />
              <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={e => { void addPhotos(e.target.files); e.target.value = ''; }} />
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => cameraRef.current?.click()} className="min-h-14 rounded-xl bg-slate-900 text-white flex items-center justify-center gap-2 font-bold"><Camera className="w-5 h-5" />{ar ? 'الكاميرا' : 'Camera'}</button>
                <button onClick={() => galleryRef.current?.click()} className="min-h-14 rounded-xl bg-slate-200 flex items-center justify-center gap-2 font-bold"><ImagePlus className="w-5 h-5" />{ar ? 'المعرض' : 'Gallery'}</button>
              </div>
              {photos.length > 0 && <div className="grid grid-cols-2 gap-2 mt-3">{photos.map(photo => (
                <div key={photo.id} className="relative rounded-xl overflow-hidden bg-slate-100">
                  <img src={photo.annotatedUrl || photo.originalUrl} className="w-full h-32 object-cover" alt="" />
                  <button onClick={() => setMarkupId(photo.id)} className="absolute bottom-2 left-2 right-2 rounded-lg bg-amber-500 text-slate-950 py-2 text-xs font-black">{ar ? 'تعليم الصورة' : 'Annotate'}</button>
                  <button onClick={() => setPhotos(current => current.filter(p => p.id !== photo.id))} className="absolute top-2 right-2 w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}</div>}
            </div>

            <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-black">{ar ? 'المكان والدبوس' : 'Location and pin'}</h2>
                <button onClick={() => setMapFullscreen(true)} className="text-sm font-bold text-indigo-700">{ar ? 'ملء الشاشة' : 'Full screen'}</button>
              </div>
              <select value={zone} onChange={e => setZone(e.target.value)} className="w-full h-12 rounded-xl border border-slate-300 px-3 mb-3">{Array.from(new Set([zone, ...systemSettings.customLocations])).map(value => <option key={value}>{value}</option>)}</select>
              <div className="flex gap-2 mb-3 overflow-x-auto">{disciplines.map(d => <button key={d.id} onClick={() => setDisciplineId(d.id)} className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${d.id === disciplineId ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}>{ar ? d.nameAr : d.nameEn}</button>)}</div>
              <div className="relative h-72 overflow-hidden rounded-xl bg-slate-900" onPointerUp={placePin}>
                <div className="w-full h-full flex items-center justify-center" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: 'center' }}>
                  <div className="relative">
                    <img ref={mapImageRef} src={project.blueprintUrl} alt="Plan" draggable={false} className="max-h-72 max-w-full object-contain block" />
                    <MapPin style={{ left: `${pin.x}%`, top: `${pin.y}%`, color: discipline?.color || '#ef4444' }} className="absolute w-9 h-9 -translate-x-1/2 -translate-y-full fill-amber-300 drop-shadow" />
                  </div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2"><button onClick={() => setZoom(z => Math.max(1, z - 1))} className="h-11 rounded-xl bg-slate-100 font-black">−</button><button onClick={() => setZoom(z => Math.min(8, z + 1))} className="h-11 rounded-xl bg-slate-100 font-black">+</button><button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} className="h-11 rounded-xl bg-slate-100 font-bold col-span-2">{ar ? 'إعادة الضبط' : 'Reset'}</button></div>
            </div>

            <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm">
              <label className="block text-sm font-bold mb-2">{ar ? 'الأولوية' : 'Priority'}</label>
              <select value={priority} onChange={e => setPriority(e.target.value as ObservationPriority)} className="w-full h-12 rounded-xl border border-slate-300 px-3"><option value="critical">{ar ? 'حرجة' : 'Critical'}</option><option value="high">{ar ? 'عالية' : 'High'}</option><option value="medium">{ar ? 'متوسطة' : 'Medium'}</option><option value="low">{ar ? 'منخفضة' : 'Low'}</option></select>
              <button onClick={saveNote} disabled={saving} className="mt-4 w-full h-14 rounded-2xl bg-amber-500 text-slate-950 font-black flex items-center justify-center gap-2">{saving ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}{ar ? 'حفظ الملاحظة' : 'Save note'}</button>
            </div>
          </div>
        )}

        {screen === 'notes' && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-white p-3 border border-slate-200">
              <div className="relative"><Search className="absolute top-3.5 right-3 w-5 h-5 text-slate-400" /><input value={search} onChange={e => setSearch(e.target.value)} className="w-full h-12 pr-10 pl-3 rounded-xl border border-slate-300" placeholder={ar ? 'بحث في الملاحظات' : 'Search notes'} /></div>
              <div className="mt-2 flex gap-2"><button onClick={() => setFilter('all')} className={`rounded-full px-3 py-2 text-sm font-bold ${filter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}>{ar ? 'الكل' : 'All'}</button><button onClick={() => setFilter('today')} className={`rounded-full px-3 py-2 text-sm font-bold ${filter === 'today' ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}>{ar ? 'اليوم' : 'Today'}</button></div>
            </div>
            <NotesList notes={visibleNotes} disciplines={disciplines} ar={ar} onSelect={onSelect} />
          </div>
        )}
      </main>

      {mapFullscreen && (
        <div className="fixed inset-0 z-50 bg-slate-950 p-3 flex flex-col">
          <div className="h-12 flex items-center justify-between text-white"><div className="font-black">{ar ? 'تحديد الدبوس بدقة' : 'Place pin precisely'}</div><button onClick={() => setMapFullscreen(false)} className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center"><X /></button></div>
          <div className="relative flex-1 overflow-hidden flex items-center justify-center rounded-xl bg-slate-900" onPointerUp={placePin}><div style={{ transform: `scale(${zoom})`, transformOrigin: 'center' }}><div className="relative"><img ref={mapImageRef} src={project.blueprintUrl} alt="Plan" draggable={false} className="max-h-[78dvh] max-w-[94vw] object-contain block" /><MapPin style={{ left: `${pin.x}%`, top: `${pin.y}%`, color: discipline?.color || '#ef4444' }} className="absolute w-10 h-10 -translate-x-1/2 -translate-y-full fill-amber-300" /></div></div></div>
          <div className="grid grid-cols-4 gap-2 pt-3"><button onClick={() => setZoom(z => Math.max(1, z - 1))} className="h-12 rounded-xl bg-slate-800 text-white font-black">−</button><button onClick={() => setZoom(z => Math.min(8, z + 1))} className="h-12 rounded-xl bg-slate-800 text-white font-black">+</button><button onClick={() => setZoom(1)} className="h-12 rounded-xl bg-slate-800 text-white">1x</button><button onClick={() => setMapFullscreen(false)} className="h-12 rounded-xl bg-amber-500 text-slate-950 font-black">{ar ? 'تثبيت' : 'Confirm'}</button></div>
        </div>
      )}

      {markupPhoto && <ImageMarkupModal isOpen onClose={() => setMarkupId(null)} imageUrl={markupPhoto.annotatedUrl || markupPhoto.originalUrl} photoId={markupPhoto.id} initialCaption={markupPhoto.caption} onSave={(url, caption) => { setPhotos(current => current.map(photo => photo.id === markupPhoto.id ? { ...photo, annotatedUrl: url, caption: caption || photo.caption } : photo)); setMarkupId(null); }} />}

      <nav className="fixed bottom-0 inset-x-0 z-40 h-20 grid grid-cols-3 border-t border-slate-200 bg-white/95 backdrop-blur">
        <MobileNav active={screen === 'home'} label={ar ? 'الرئيسية' : 'Home'} icon={<MapPin />} onClick={() => setScreen('home')} />
        <MobileNav active={screen === 'capture'} label={ar ? 'ملاحظة' : 'New'} icon={<Plus />} onClick={() => setScreen('capture')} />
        <MobileNav active={screen === 'notes'} label={ar ? `ملاحظاتي (${observations.length})` : `Notes (${observations.length})`} icon={<Search />} onClick={() => setScreen('notes')} />
      </nav>
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return <div className="rounded-2xl bg-white border border-slate-200 p-3 text-center"><div className="text-2xl font-black">{value}</div><div className="text-xs text-slate-500">{label}</div></div>;
}

function NotesList({ notes, disciplines, ar, onSelect }: { notes: Observation[]; disciplines: Discipline[]; ar: boolean; onSelect: (observation: Observation) => void }) {
  if (!notes.length) return <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-slate-500">{ar ? 'لا توجد ملاحظات.' : 'No notes found.'}</div>;
  return <div className="space-y-2">{notes.map(note => { const discipline = disciplines.find(d => d.id === note.disciplineId); const status = getStatusLabel(note.status); const photo = note.photos?.[0]?.markedUpUrl || note.photos?.[0]?.annotatedUrl || note.photos?.[0]?.originalUrl; return <button key={note.id} onClick={() => onSelect(note)} className="w-full rounded-2xl bg-white border border-slate-200 p-3 flex items-start gap-3 text-right">
    {photo ? <img src={photo} alt="" className="w-16 h-16 rounded-xl object-cover" /> : <div className="w-16 h-16 rounded-xl bg-slate-100 flex items-center justify-center"><MapPin className="w-6 h-6 text-slate-400" /></div>}
    <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-xs font-mono font-black" style={{ color: discipline?.color }}>{note.serialNumber}</span><span className="text-[10px] text-slate-500">{ar ? status.textAr : status.textEn}</span></div><div className="mt-1 font-black truncate">{note.title}</div><div class="text-xs text-slate-500 mt-1">{note.locationZone} • {note.photos?.length || 0} {ar ? 'صور' : 'photos'}</div></div><ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
  </button>; })}</div>;
}

function MobileNav({ active, label, icon, onClick }: { active: boolean; label: string; icon: React.ReactNode; onClick: () => void }) {
  return <button onClick={onClick} className={`flex flex-col items-center justify-center gap-1 text-xs font-bold ${active ? 'text-amber-600 bg-amber-50' : 'text-slate-500'}`}>{React.cloneElement(icon as React.ReactElement, { className: 'w-5 h-5' })}<span>{label}</span></button>;
}
