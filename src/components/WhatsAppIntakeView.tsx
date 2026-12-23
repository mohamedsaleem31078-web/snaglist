import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import JSZip from 'jszip';
import {
  MessageSquare, Upload, FileArchive, Sparkles, Mic,
  CheckCircle2, Trash2, Link2, Camera, ChevronDown,
  RefreshCw, FolderOpen, FileCheck, Globe, AlertCircle, ExternalLink,
  ClipboardPaste, Eye, PlusCircle, Copy, Check, ShieldCheck
} from 'lucide-react';
import {
  DailyPhoto, Discipline, IRMaster, WhatsAppAttachment, WhatsAppPendingItem
} from '../types';
import { compressImage } from '../utils/imageCompressor';
import { WorkspaceSubBar } from './ui/WorkspaceSubBar';
import { useClickOutside, broadcastCloseOtherDropdowns } from '../hooks/useClickOutside';
import { authorizedFetch } from '../lib/apiClient';

interface WhatsAppIntakeViewProps {
  queue: WhatsAppPendingItem[];
  disciplines: Discipline[];
  irMasters: IRMaster[];
  dailyPhotosCount?: number;
  recentGalleryPhotos?: DailyPhoto[];
  onAddItems: (items: WhatsAppPendingItem[]) => void;
  onAutoSavePhotosToGallery: (newPhotos: DailyPhoto[], processedItems?: WhatsAppPendingItem[]) => void;
  onCreateSnagFromGalleryPhoto?: (photo: DailyPhoto) => void;
  onOpenGallery?: () => void;
  onUpdateItem: (item: WhatsAppPendingItem) => void;
  onRejectItem: (itemId: string) => void;
  onApproveToObservation: (item: WhatsAppPendingItem) => void;
  onApproveToGallery: (item: WhatsAppPendingItem) => void;
  onApproveToIR: (item: WhatsAppPendingItem, irId: string) => void;
  onBack?: () => void;
  language: 'ar' | 'en';
}

type IntakeTab = 'pending' | 'import' | 'history';

const DIR_HANDLE_DB = 'gem_wa_dir_handles';
const DIR_HANDLE_STORE = 'handles';
const DIR_HANDLE_KEY = 'downloads_dir';
const SYNCED_FILES_KEY = 'gem_wa_synced_files_v2';

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DIR_HANDLE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DIR_HANDLE_STORE)) {
        req.result.createObjectStore(DIR_HANDLE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function persistDirHandle(handle: any): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DIR_HANDLE_STORE, 'readwrite');
      tx.objectStore(DIR_HANDLE_STORE).put(handle, DIR_HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB restriction in private windows
  }
}

async function readSavedDirHandle(): Promise<any | null> {
  try {
    const db = await openHandleDb();
    const res = await new Promise<any>((resolve) => {
      const tx = db.transaction(DIR_HANDLE_STORE, 'readonly');
      const r = tx.objectStore(DIR_HANDLE_STORE).get(DIR_HANDLE_KEY);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => resolve(null);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

function getSyncedSet(): Set<string> {
  try {
    const raw = localStorage.getItem(SYNCED_FILES_KEY);
    return new Set<string>(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set<string>();
  }
}

function saveSyncedSet(set: Set<string>) {
  try {
    localStorage.setItem(SYNCED_FILES_KEY, JSON.stringify(Array.from(set).slice(-800)));
  } catch {
    // ignore storage quota errors
  }
}

export const WhatsAppIntakeView: React.FC<WhatsAppIntakeViewProps> = ({
  queue,
  disciplines,
  irMasters,
  dailyPhotosCount = 0,
  recentGalleryPhotos = [],
  onAddItems,
  onAutoSavePhotosToGallery,
  onCreateSnagFromGalleryPhoto,
  onOpenGallery,
  onUpdateItem,
  onRejectItem,
  onApproveToObservation,
  onApproveToGallery,
  onApproveToIR,
  onBack,
  language,
}) => {
  const isAr = language === 'ar';
  const [subTab, setSubTab] = useState<IntakeTab>('pending');
  const [selectedId, setSelectedId] = useState<string>(queue[0]?.id || '');
  const [isImporting, setIsImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [transcribingId, setTranscribingId] = useState<string | null>(null);
  const [classifyingId, setClassifyingId] = useState<string | null>(null);
  const [apiFeedback, setApiFeedback] = useState<string | null>(null);
  const [selectedLinkIrId, setSelectedLinkIrId] = useState<string>(irMasters[0]?.id || '');

  // Auto-save downloaded photos directly to Daily Photo Gallery (default ON as requested)
  const [autoSaveToGallery, setAutoSaveToGallery] = useState(true);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [localServerAvailable, setLocalServerAvailable] = useState<boolean | null>(null);
  const [localWatchFolder, setLocalWatchFolder] = useState<string | null>(null);
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);
  const [isWatchingFolder, setIsWatchingFolder] = useState<boolean>(true);
  const [sessionAutoImportedCount, setSessionAutoImportedCount] = useState(0);
  const [showSyncMenu, setShowSyncMenu] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState<{
    offlineDesktop?: boolean;
    webhookPath?: string;
    verifyTokenConfigured: boolean;
    appSecretConfigured: boolean;
    accessTokenConfigured: boolean;
    aiConfigured: boolean;
  } | null>(null);
  const [copiedWebhookUrl, setCopiedWebhookUrl] = useState(false);

  const dirHandleRef = useRef<any>(null);
  const fallbackFilesInputRef = useRef<HTMLInputElement | null>(null);
  const syncMenuRef = useRef<HTMLDivElement | null>(null);
  useClickOutside(syncMenuRef, showSyncMenu, () => setShowSyncMenu(false), 'wa-sync');
  const isPollingRef = useRef(false);

  const pendingItems = useMemo(() => queue.filter((q) => q.status === 'pending'), [queue]);
  const processedItems = useMemo(() => queue.filter((q) => q.status !== 'pending'), [queue]);

  const activeItem = useMemo(
    () => pendingItems.find((i) => i.id === selectedId) || pendingItems[0] || null,
    [pendingItems, selectedId]
  );

  const discMap = useMemo(() => new Map(disciplines.map((d) => [d.id, d])), [disciplines]);

  const guessDisciplineId = useCallback(
    (text: string): string => {
      const t = text.toLowerCase();
      if (t.includes('كابل') || t.includes('كهرب') || t.includes('إنارة') || t.includes('light')) {
        return disciplines.find((d) => d.code === 'ELEC')?.id || disciplines[0]?.id || 'arch';
      }
      if (t.includes('مواسير') || t.includes('ري') || t.includes('صرف') || t.includes('trench') || t.includes('pump')) {
        return disciplines.find((d) => d.code === 'MECH')?.id || disciplines[0]?.id || 'arch';
      }
      if (t.includes('نخل') || t.includes('شجر') || t.includes('زراع') || t.includes('palm')) {
        return disciplines.find((d) => d.code === 'LAND')?.id || disciplines[0]?.id || 'arch';
      }
      if (t.includes('أسفلت') || t.includes('خرسان') || t.includes('اساسات') || t.includes('grading')) {
        return disciplines.find((d) => d.code === 'CIV')?.id || disciplines[0]?.id || 'arch';
      }
      return disciplines.find((d) => d.code === 'ARCH')?.id || disciplines[0]?.id || 'arch';
    },
    [disciplines]
  );

  const existingSignatures = useMemo(() => {
    const s = new Set<string>();
    queue.forEach((q) => {
      s.add(`${q.senderName}|${q.receivedAt}|${q.rawText.slice(0, 60)}`);
    });
    return s;
  }, [queue]);

  // Helper: ingest raw File[] or DataURL entries straight into Daily Gallery and/or Pending Review
  const ingestIncomingFiles = useCallback(
    async (
      files: File[],
      sourceLabel: string,
      fromAutoWatch = false
    ) => {
      if (!files.length) return 0;

      const mediaEntries: {
        file: File;
        isImg: boolean;
        dataUrl: string;
        transcript?: string;
      }[] = [];

      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const lower = f.name.toLowerCase();
        const isImg = f.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|jfif)$/i.test(lower);
        const isAud = f.type.startsWith('audio/') || /\.(ogg|opus|m4a|mp3|wav|webm)$/i.test(lower);
        if (!isImg && !isAud) continue;

        let dataUrl = '';
        try {
          if (isImg) {
            dataUrl = await compressImage(f, 1280, 1280, 0.84);
          } else {
            dataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.readAsDataURL(f);
            });
          }
        } catch {
          continue;
        }

        let transcript: string | undefined;
        if (!isImg) {
          try {
            const res = await authorizedFetch('/api/gemini/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioDataUrl: dataUrl, mimeType: f.type || 'audio/ogg' }),
            });
            const d = await res.json();
            if (d?.success && d?.transcript) transcript = d.transcript;
          } catch {
            // proceed cleanly without transcript
          }
        }

        mediaEntries.push({ file: f, isImg, dataUrl, transcript });
      }

      if (mediaEntries.length === 0) return 0;

      const imgEntries = mediaEntries.filter((e) => e.isImg);
      const audioEntries = mediaEntries.filter((e) => !e.isImg);

      // A. Direct Auto-Save Images to Daily Photo Gallery (when autoSaveToGallery is ON)
      if (autoSaveToGallery && imgEntries.length > 0) {
        const now = new Date();
        const today = now.toISOString().slice(0, 10);
        const time = now.toTimeString().slice(0, 5);

        const newGalleryPhotos: DailyPhoto[] = imgEntries.map((entry, idx) => {
          const cleanCaption = entry.file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
          return {
            id: `ph-wa-auto-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            url: entry.dataUrl,
            date: today,
            time,
            zone: 'Piazza',
            disciplineId: guessDisciplineId(cleanCaption),
            caption: cleanCaption || (isAr ? 'صورة ميدانية من WhatsApp Web' : 'WhatsApp Web Photo'),
            source: 'whatsapp',
            keywords: ['whatsapp', 'auto-sync'],
          };
        });

        const logItems: WhatsAppPendingItem[] = [
          {
            id: `wa-auto-log-${Date.now()}`,
            senderName: sourceLabel,
            receivedAt: `${today} ${time}`,
            sourceMethod: 'manual_drop',
            rawText: isAr
              ? `تم تنزيل ${newGalleryPhotos.length} صورة من WhatsApp Web وحفظها تلقائياً في المعرض اليومي`
              : `Auto-saved ${newGalleryPhotos.length} WhatsApp Web photos directly into Daily Gallery`,
            attachments: imgEntries.map((entry, i) => ({
              id: `wa-att-${Date.now()}-${i}`,
              kind: 'image',
              name: entry.file.name,
              mimeType: entry.file.type || 'image/jpeg',
              dataUrl: entry.dataUrl,
            })),
            aiSuggestedDisciplineId: disciplines[0]?.id || 'arch',
            aiSuggestedTitle: isAr
              ? `استيراد تلقائي (${newGalleryPhotos.length} صور إلى المعرض)`
              : `Auto-Saved (${newGalleryPhotos.length} Gallery Photos)`,
            aiSuggestedSummary: '',
            aiSuggestedLocation: 'Piazza',
            aiSuggestedTarget: 'gallery',
            status: 'approved_gallery',
            convertedAt: now.toISOString(),
          },
        ];

        onAutoSavePhotosToGallery(newGalleryPhotos, logItems);
        setSessionAutoImportedCount((c) => c + newGalleryPhotos.length);
        setImportNotice(
          isAr
            ? `✅ تم إدخال ${newGalleryPhotos.length} صورة تلقائياً داخل معرض الصور اليومي بالبرنامج (بدون بقائها في قائمة الانتظار)!`
            : `✅ Automatically imported ${newGalleryPhotos.length} photos straight into the Project Gallery!`
        );
      }

      // B. If Auto-Save is OFF, or there are Voice Notes to review, queue them in Pending
      const queueEntries = autoSaveToGallery ? audioEntries : mediaEntries;
      if (queueEntries.length > 0) {
        const atts: WhatsAppAttachment[] = queueEntries.map((entry, i) => ({
          id: `wa-q-${Date.now()}-${i}`,
          kind: entry.isImg ? 'image' : 'audio',
          name: entry.file.name,
          mimeType: entry.file.type || (entry.isImg ? 'image/jpeg' : 'audio/ogg'),
          dataUrl: entry.dataUrl,
          transcript: entry.transcript,
        }));
        const notes = atts.map((a) => a.transcript).filter(Boolean).join(' — ');
        const item: WhatsAppPendingItem = {
          id: `wa-q-${Date.now()}`,
          senderName: sourceLabel,
          receivedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
          sourceMethod: 'manual_drop',
          rawText:
            notes ||
            (isAr
              ? `وسائط واردة من واتساب (${atts.length} ملف)`
              : `Incoming WhatsApp media (${atts.length} files)`),
          transcript: notes || undefined,
          attachments: atts,
          aiSuggestedDisciplineId: guessDisciplineId(notes),
          aiSuggestedTitle: notes ? notes.slice(0, 60) : atts[0]?.name.replace(/\.[^.]+$/, ''),
          aiSuggestedSummary: notes,
          aiSuggestedLocation: 'Piazza',
          aiSuggestedTarget: atts.some((a) => a.kind === 'image') ? 'gallery' : 'observation',
          status: 'pending',
        };
        onAddItems([item]);
        setSelectedId(item.id);
        if (!fromAutoWatch) setSubTab('pending');
      }

      return mediaEntries.length;
    },
    [autoSaveToGallery, disciplines, guessDisciplineId, isAr, onAddItems, onAutoSavePhotosToGallery]
  );

  // Poll Local PC Server (/api/whatsapp/local-downloads) + Saved FileSystemDirectoryHandle automatically every 2.5s
  const pollConnectedSources = useCallback(async (isInitialScan = false) => {
    if (isPollingRef.current) return;
    isPollingRef.current = true;
    try {
      // 1. Check Local PC Server Downloads (works seamlessly on Desktop ZIP & local npm run dev!)
      try {
        const res = await authorizedFetch('/api/whatsapp/local-downloads', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data?.available && Array.isArray(data.files)) {
            setLocalServerAvailable(true);
            setLocalWatchFolder(data.folder || 'Downloads');

            const synced = getSyncedSet();
            // On first mount, seed older pre-existing files so we don't flood old downloads, only import fresh/future downloads!
            const cutoffInitial = Date.now() - 120 * 1000;
            const newMetas: Array<{ name: string; size: number; mimeType: string }> = [];

            for (const f of data.files) {
              const sig = `local|${f.name}|${f.size}`;
              if (synced.has(sig)) continue;
              if (isInitialScan && f.mtimeMs < cutoffInitial) {
                synced.add(sig);
                continue;
              }
              newMetas.push(f);
            }

            if (isInitialScan) {
              saveSyncedSet(synced);
            }

            if (newMetas.length > 0) {
              const downloadedFiles: File[] = [];
              for (const meta of newMetas.slice(0, 12)) {
                try {
                  const fRes = await authorizedFetch(`/api/whatsapp/local-download-file?name=${encodeURIComponent(meta.name)}`, { cache: 'no-store' });
                  if (!fRes.ok) continue;
                  const fJson = await fRes.json();
                  if (!fJson?.dataUrl) continue;
                  const blob = await (await fetch(fJson.dataUrl)).blob();
                  downloadedFiles.push(new File([blob], meta.name, { type: meta.mimeType }));
                  synced.add(`local|${meta.name}|${meta.size}`);
                } catch {
                  // skip individual unread file
                }
              }
              saveSyncedSet(synced);
              if (downloadedFiles.length > 0) {
                await ingestIncomingFiles(
                  downloadedFiles,
                  isAr ? 'مزامنة تلقائية (WhatsApp Web)' : 'Auto-Sync (WhatsApp Web)',
                  true
                );
              }
            }
          } else {
            setLocalServerAvailable(false);
          }
        }
      } catch {
        setLocalServerAvailable(false);
      }

      // 2. Check Browser Linked Directory Handle (Chrome/Edge FileSystemDirectoryHandle)
      if (dirHandleRef.current) {
        try {
          const perm = await dirHandleRef.current.queryPermission?.({ mode: 'read' });
          if (perm === 'granted') {
            const synced = getSyncedSet();
            const freshFiles: File[] = [];
            for await (const entry of dirHandleRef.current.values()) {
              if (entry.kind !== 'file') continue;
              const f: File = await entry.getFile();
              const lower = f.name.toLowerCase();
              const isMedia =
                f.type.startsWith('image/') ||
                f.type.startsWith('audio/') ||
                /\.(jpg|jpeg|png|webp|jfif|ogg|opus|m4a|mp3|wav)$/i.test(lower);
              if (!isMedia) continue;
              const sig = `fs|${f.name}|${f.size}`;
              if (!synced.has(sig)) {
                synced.add(sig);
                freshFiles.push(f);
              }
            }
            if (freshFiles.length > 0) {
              saveSyncedSet(synced);
              await ingestIncomingFiles(
                freshFiles.sort((a, b) => a.lastModified - b.lastModified),
                isAr ? `مجلد ${linkedFolderName || 'التنزيلات'}` : `Folder ${linkedFolderName || 'Downloads'}`,
                true
              );
            }
          }
        } catch {
          // Handle permission revoked or unreadable
        }
      }
    } finally {
      isPollingRef.current = false;
    }
  }, [ingestIncomingFiles, isAr, linkedFolderName]);

  // Restore saved Directory Handle on mount & start 2.5s auto-watch interval
  useEffect(() => {
    let active = true;
    (async () => {
      const savedHandle = await readSavedDirHandle();
      if (active && savedHandle) {
        try {
          const perm = await savedHandle.queryPermission?.({ mode: 'read' });
          if (perm === 'granted') {
            dirHandleRef.current = savedHandle;
            setLinkedFolderName(savedHandle.name || 'Downloads');
          }
        } catch {
          // ignore
        }
      }
      if (active) {
        await pollConnectedSources(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [pollConnectedSources]);

  useEffect(() => {
    if (!isWatchingFolder) return;
    const timer = setInterval(() => {
      pollConnectedSources(false);
    }, 2500);
    return () => clearInterval(timer);
  }, [isWatchingFolder, pollConnectedSources]);

  // Global Clipboard Paste Listener (Ctrl+V from WhatsApp Web directly!)
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.kind === 'file') {
          const f = it.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        setIsImporting(true);
        await ingestIncomingFiles(
          pastedFiles,
          isAr ? 'لصق مباشر من WhatsApp Web' : 'Pasted from WhatsApp Web'
        );
        setIsImporting(false);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [ingestIncomingFiles, isAr]);

  // 1. Official WhatsApp Export Chat (.zip) Parser
  const handleImportChatZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    setImportNotice(null);

    try {
      const zip = await JSZip.loadAsync(file);
      const chatEntry = zip.file(/(?:^|\/)_?chat\.txt$/i)[0] || zip.file(/\.txt$/i)[0];
      if (!chatEntry) {
        setImportNotice(isAr ? 'لم يتم العثور على ملف المحادثة _chat.txt داخل الملف المضغوط' : 'No _chat.txt found inside archive.');
        setIsImporting(false);
        return;
      }

      const chatText = await chatEntry.async('string');
      const lines = chatText.split(/\r?\n/);

      const zipMediaMap = new Map<string, JSZip.JSZipObject>();
      zip.forEach((relPath, zipObj) => {
        if (!zipObj.dir && !relPath.toLowerCase().endsWith('.txt')) {
          const base = relPath.split('/').pop()?.toLowerCase() || '';
          if (base) zipMediaMap.set(base, zipObj);
        }
      });

      const extractAttachmentFromText = async (msgText: string): Promise<WhatsAppAttachment | null> => {
        const matchAttach =
          msgText.match(/<attached:\s*([^>]+)>/i) ||
          msgText.match(/([^\s<>]+\.(?:jpg|jpeg|png|webp|opus|ogg|m4a|mp3|wav|pdf))/i);
        if (!matchAttach) return null;
        const fname = matchAttach[1].trim();
        const entry = zipMediaMap.get(fname.toLowerCase());
        if (!entry) return null;

        const lower = fname.toLowerCase();
        const isImg = /\.(jpg|jpeg|png|webp)$/i.test(lower);
        const isAudio = /\.(opus|ogg|m4a|mp3|wav)$/i.test(lower);

        const mime = isImg
          ? lower.endsWith('.png') ? 'image/png' : 'image/jpeg'
          : isAudio
          ? lower.endsWith('.mp3') ? 'audio/mpeg' : lower.endsWith('.m4a') ? 'audio/mp4' : lower.endsWith('.wav') ? 'audio/wav' : 'audio/ogg'
          : 'application/pdf';

        const b64 = await entry.async('base64');
        return {
          id: `wa-att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: isImg ? 'image' : isAudio ? 'audio' : 'document',
          name: fname,
          mimeType: mime,
          dataUrl: `data:${mime};base64,${b64}`,
        };
      };

      const lineRegex =
        /^(?:\[(\d{1,4}[\/\-]\d{1,2}[\/\-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?)\]\s*|(\d{1,4}[\/\-]\d{1,2}[\/\-]\d{2,4},?\s+\d{1,2}:\d{2}(?:\s*[APap][Mm])?)\s*-\s*)([^:]+):\s*(.*)$/;

      const parsedItems: WhatsAppPendingItem[] = [];
      let currentDraft: WhatsAppPendingItem | null = null;

      for (const line of lines) {
        const cleaned = line.replace(/^[\u200e\u200f]+/, '');
        const m = cleaned.match(lineRegex);
        if (m) {
          if (currentDraft) parsedItems.push(currentDraft);
          const rawDate = (m[1] || m[2] || '').trim();
          const sender = (m[3] || 'Site Engineer').trim();
          const body = (m[4] || '').trim();
          const att = await extractAttachmentFromText(body);

          currentDraft = {
            id: `wa-${Date.now()}-${parsedItems.length}-${Math.random().toString(36).slice(2, 6)}`,
            senderName: sender,
            groupName: file.name.replace(/\.zip$/i, ''),
            receivedAt: rawDate || new Date().toISOString().slice(0, 16),
            sourceMethod: 'chat_zip',
            rawText: body,
            attachments: att ? [att] : [],
            aiSuggestedDisciplineId: guessDisciplineId(body),
            aiSuggestedTitle: body.replace(/<attached:[^>]+>/gi, '').trim().slice(0, 56) || 'رسالة واتساب ميدانية',
            aiSuggestedSummary: body,
            aiSuggestedLocation: 'Piazza',
            aiSuggestedTarget: 'observation',
            status: 'pending',
          };
        } else if (currentDraft && cleaned.trim()) {
          currentDraft.rawText = `${currentDraft.rawText}\n${cleaned.trim()}`;
          currentDraft.aiSuggestedSummary = currentDraft.rawText;
        }
      }
      if (currentDraft) parsedItems.push(currentDraft);

      const deduplicated = parsedItems.filter((item) => {
        if (!item.rawText.trim() && item.attachments.length === 0) return false;
        const sig = `${item.senderName}|${item.receivedAt}|${item.rawText.slice(0, 60)}`;
        return !existingSignatures.has(sig);
      });

      if (deduplicated.length > 0) {
        onAddItems(deduplicated);
        setSelectedId(deduplicated[0].id);
        setSubTab('pending');
        setImportNotice(
          isAr
            ? `تم استيراد ${deduplicated.length} رسالة/وسائط جديدة إلى قائمة الانتظار للمراجعة`
            : `Imported ${deduplicated.length} new messages into Pending Review queue`
        );
      } else {
        setImportNotice(
          isAr
            ? 'لم يتم العثور على رسائل جديدة (أو تم استيرادها مسبقاً)'
            : 'No new unimported messages found in archive'
        );
      }
    } catch {
      setImportNotice(isAr ? 'تعذر قراءة ملف ZIP الخاص بواتساب' : 'Failed to parse WhatsApp ZIP archive');
    } finally {
      setIsImporting(false);
      e.target.value = '';
    }
  };

  // 2. Folder / Multi-File Media Batch Intake (Auto-saves photos straight to Gallery when toggled ON)
  const handleImportMediaFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsImporting(true);
    setImportNotice(null);
    try {
      const files = Array.from(fileList);
      const count = await ingestIncomingFiles(
        files,
        isAr ? 'تنزيلات WhatsApp Web' : 'WhatsApp Web Downloads'
      );
      if (count === 0) {
        setImportNotice(isAr ? 'لم يتم العثور على صور أو تسجيلات صوتية صالحة' : 'No supported images or audio files found');
      }
    } finally {
      setIsImporting(false);
    }
  };

  // 2B. Link & Live-Watch Downloads Folder (with iframe SecurityError fallback!)
  const handleLinkAndSyncDownloadsFolder = async () => {
    setIsImporting(true);
    setImportNotice(null);

    // If running on Local Desktop/Node server where /api/whatsapp/local-downloads is available:
    if (localServerAvailable) {
      await pollConnectedSources(false);
      setIsWatchingFolder(true);
      setImportNotice(
        isAr
          ? `✅ المراقبة التلقائية متصلة بمجلد التنزيلات على جهازك (${localWatchFolder || 'Downloads'}). أي صورة تقوم بتنزيلها من واتساب ويب الآن ستدخل تلقائياً لمعرض الصور خلال ثانيتين!`
          : `✅ Live auto-watch connected to (${localWatchFolder || 'Downloads'}). Any image downloaded in WhatsApp Web enters your Gallery automatically!`
      );
      setIsImporting(false);
      return;
    }

    const win = window as unknown as {
      showDirectoryPicker?: (opts?: { id?: string; mode?: string }) => Promise<any>;
    };

    if (typeof win.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await win.showDirectoryPicker({ id: 'gem-wa-downloads', mode: 'read' });
        dirHandleRef.current = dirHandle;
        setLinkedFolderName(dirHandle.name || 'Downloads');
        setIsWatchingFolder(true);
        await persistDirHandle(dirHandle);

        const synced = getSyncedSet();
        const freshFiles: File[] = [];
        for await (const entry of dirHandle.values()) {
          if (entry.kind !== 'file') continue;
          const f: File = await entry.getFile();
          const lower = f.name.toLowerCase();
          const isImg = f.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|jfif)$/i.test(lower);
          const isAud = f.type.startsWith('audio/') || /\.(ogg|opus|m4a|mp3|wav)$/i.test(lower);
          if (!isImg && !isAud) continue;
          const sig = `fs|${f.name}|${f.size}`;
          if (!synced.has(sig)) {
            synced.add(sig);
            freshFiles.push(f);
          }
        }
        saveSyncedSet(synced);

        if (freshFiles.length > 0) {
          await ingestIncomingFiles(
            freshFiles.sort((a, b) => a.lastModified - b.lastModified),
            isAr ? `مجلد ${dirHandle.name || 'التنزيلات'}` : dirHandle.name || 'Downloads'
          );
        } else {
          setImportNotice(
            isAr
              ? `✅ تم ربط مجلد "${dirHandle.name}" للمراقبة التلقائية المباشرة! الآن كل صورة تقوم بتحميلها من WhatsApp Web ستنزل تلقائياً داخل المعرض اليومي.`
              : `✅ Linked "${dirHandle.name}" for live auto-watch! Any new download from WhatsApp Web will auto-import straight to Gallery.`
          );
        }
        setIsImporting(false);
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          setImportNotice(isAr ? 'تم إلغاء اختيار المجلد' : 'Folder selection cancelled');
          setIsImporting(false);
          return;
        }
        // Cross-origin iframe SecurityError falls through cleanly to file/folder input fallback!
      }
    }

    // Fallback when running inside embedded cloud preview iframe where Chrome blocks showDirectoryPicker:
    setIsImporting(false);
    setImportNotice(
      isAr
        ? 'نظراً لعمل المعاينة داخل نافذة مدمجة يمنع المتصفح اختيار المجلد التلقائي هنا؛ يمكنك اختيار الصور مباشرة من النافذة المفتوحة، أو نسخ الصورة من واتساب ويب والضغط (Ctrl+V) هنا، أو تشغيل نسخة سطح المكتب للمزامنة الأوتوماتيكية 100%.'
        : 'Embedded preview restricts automatic folder handles; pick images now, paste (Ctrl+V) straight from WhatsApp Web, or open in a standalone tab / Desktop App for zero-click auto-sync.'
    );
    fallbackFilesInputRef.current?.click();
  };

  // 3. Pull Webhook Messages from Express backend
  const handlePullWebhookInbox = async () => {
    setIsImporting(true);
    setApiFeedback(null);
    try {
      const res = await authorizedFetch('/api/whatsapp/inbox');
      const data = await res.json();
      if (Array.isArray(data?.items) && data.items.length > 0) {
        const mapped: WhatsAppPendingItem[] = data.items.map((x: any) => ({
          id: x.id,
          senderName: x.senderName,
          senderPhone: x.senderPhone,
          receivedAt: x.receivedAt,
          sourceMethod: 'webhook',
          rawText: x.rawText,
          attachments: Array.isArray(x.attachments)
            ? x.attachments.map((att: any, idx: number) => ({
                id: String(att.id || `wa-att-${idx}-${Date.now()}`),
                name: String(att.name || `attachment-${idx + 1}`),
                mimeType: String(att.mimeType || 'image/jpeg'),
                kind: (att.kind === 'audio' || att.kind === 'text' ? att.kind : 'image') as 'image' | 'audio' | 'text',
                dataUrl: String(att.dataUrl || ''),
              }))
            : [],
          aiSuggestedDisciplineId: guessDisciplineId(x.rawText || ''),
          aiSuggestedTitle: (x.rawText || '').slice(0, 56),
          aiSuggestedSummary: x.rawText,
          aiSuggestedLocation: 'Piazza',
          aiSuggestedTarget: 'observation',
          status: 'pending',
        }));
        onAddItems(mapped);
        await authorizedFetch('/api/whatsapp/inbox/ack', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: mapped.map((m) => m.id) }),
        }).catch(() => null);
        setSelectedId(mapped[0].id);
        setSubTab('pending');
        setApiFeedback(
          isAr ? `تم سحب ${mapped.length} رسائل جديدة من Webhook` : `Fetched ${mapped.length} webhook messages`
        );
      } else {
        setApiFeedback(
          isAr ? 'لا توجد رسائل جديدة في صندوق Webhook حالياً' : 'No pending webhook messages in queue'
        );
      }
    } catch {
      setApiFeedback(isAr ? 'تعذر الاتصال بنقطة نهاية Webhook' : 'Could not reach webhook endpoint');
    } finally {
      setIsImporting(false);
    }
  };

  const fetchWebhookStatus = useCallback(async () => {
    try {
      const resp = await authorizedFetch('/api/whatsapp/status');
      if (!resp.ok) return;
      const data = await resp.json();
      if (data?.success) {
        setWebhookStatus({
          offlineDesktop: Boolean(data.offlineDesktop),
          webhookPath: String(data.webhookPath || '/api/whatsapp/webhook'),
          verifyTokenConfigured: Boolean(data.verifyTokenConfigured),
          appSecretConfigured: Boolean(data.appSecretConfigured),
          accessTokenConfigured: Boolean(data.accessTokenConfigured),
          aiConfigured: Boolean(data.aiConfigured),
        });
      }
    } catch {
      // keep silent when offline
    }
  }, []);

  useEffect(() => {
    if (subTab === 'import') {
      void fetchWebhookStatus();
    }
  }, [subTab, fetchWebhookStatus]);

  const handleSimulateWebhookMessage = useCallback(async () => {
    setApiFeedback(null);
    try {
      const resp = await authorizedFetch('/api/whatsapp/webhook/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderName: isAr ? 'مراقب ميداني (تجربة)' : 'Site Inspector (Sim)',
          text: isAr
            ? 'تكسير في عراميس رخام التريستا بساحة البلازا قطاع D13'
            : 'Triesta marble joint defect at Piazza Sector D13',
        }),
      });
      if (!resp.ok) {
        setApiFeedback(
          isAr
            ? 'محاكاة Webhook متاحة عند التشغيل عبر الخادم المتصل فقط.'
            : 'Webhook simulation requires online server mode.'
        );
        return;
      }
      await handlePullWebhookInbox();
    } catch {
      setApiFeedback(isAr ? 'تعذر محاكاة رسالة Webhook' : 'Webhook simulation failed');
    }
  }, [isAr]);

  // 4. Transcribe Voice Note
  const handleTranscribeAudio = async (item: WhatsAppPendingItem, att: WhatsAppAttachment) => {
    setTranscribingId(att.id);
    setApiFeedback(null);
    try {
      const res = await authorizedFetch('/api/gemini/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioDataUrl: att.dataUrl,
          mimeType: att.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setApiFeedback(
          data?.message ||
            (isAr
              ? 'تعذر تفريغ التسجيل الصوتي: تأكد من تفعيل مفتاح GEMINI_API_KEY على الخادم'
              : 'Voice transcription requires a configured GEMINI_API_KEY')
        );
        return;
      }

      const transcriptText = data.transcript || '';
      const updatedAtts = item.attachments.map((a) =>
        a.id === att.id ? { ...a, transcript: transcriptText } : a
      );
      onUpdateItem({
        ...item,
        attachments: updatedAtts,
        transcript: transcriptText,
        aiSuggestedSummary: item.aiSuggestedSummary
          ? `${item.aiSuggestedSummary}\n[تفريغ صوتي]: ${transcriptText}`
          : transcriptText,
      });
    } catch {
      setApiFeedback(isAr ? 'حدث خطأ أثناء الاتصال بخدمة التفريغ الصوتي' : 'Network error during transcription');
    } finally {
      setTranscribingId(null);
    }
  };

  // 5. Smart Classification
  const handleSmartClassify = async (item: WhatsAppPendingItem) => {
    setClassifyingId(item.id);
    setApiFeedback(null);
    const combinedText = `${item.rawText || ''}\n${item.transcript || ''}`.trim();
    try {
      const res = await authorizedFetch('/api/gemini/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'whatsapp_classify',
          text: combinedText || 'رسالة ميدانية جديدة',
        }),
      });
      const data = await res.json();
      const rawOutput = String(data?.result || '');
      const jsonMatch = rawOutput.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const matchedDisc = disciplines.find(
          (d) => d.code.toUpperCase() === String(parsed.disciplineCode || '').toUpperCase()
        );
        onUpdateItem({
          ...item,
          aiSuggestedTitle: parsed.title || item.aiSuggestedTitle,
          aiSuggestedSummary: parsed.summary || item.aiSuggestedSummary,
          aiSuggestedDisciplineId: matchedDisc?.id || item.aiSuggestedDisciplineId,
          aiSuggestedLocation: parsed.locationZone || item.aiSuggestedLocation,
          aiSuggestedTarget: parsed.targetModule || item.aiSuggestedTarget,
        });
      }
      if (data?.fallback) {
        setApiFeedback(
          isAr
            ? 'تم التصنيف الهندسي التلقائي حسب كلمات الرسالة.'
            : 'Applied automatic engineering classification.'
        );
      }
    } catch {
      setApiFeedback(isAr ? 'تعذر تحليل التصنيف حالياً' : 'Classification request failed');
    } finally {
      setClassifyingId(null);
    }
  };

  const handleDropZoneDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await handleImportMediaFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 text-slate-800 dark:text-slate-100" dir={isAr ? 'rtl' : 'ltr'}>
      <input
        ref={fallbackFilesInputRef}
        type="file"
        multiple
        accept="image/*,audio/*,.ogg,.opus,.m4a"
        onChange={(e) => {
          handleImportMediaFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      <WorkspaceSubBar
        onBack={onBack}
        language={language}
        tabs={[
          { id: 'pending', label: isAr ? 'قائمة الانتظار' : 'Pending', count: pendingItems.length },
          { id: 'import', label: isAr ? 'أدوات الاستيراد' : 'Import Tools' },
          { id: 'history', label: isAr ? 'السجل' : 'Processed', count: processedItems.length },
        ]}
        activeTabId={subTab}
        onSelectTab={(id) => setSubTab(id as IntakeTab)}
        startExtra={
          <label className="hidden md:flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer ps-2">
            <input
              type="checkbox"
              checked={autoSaveToGallery}
              onChange={(e) => setAutoSaveToGallery(e.target.checked)}
              className="accent-blue-600"
            />
            <span>{isAr ? 'حفظ الصور تلقائياً بالمعرض' : 'Auto-Save to Gallery'}</span>
          </label>
        }
        endControls={
          <div className="flex items-center gap-1.5">
            <div className="relative" ref={syncMenuRef}>
              <button
                type="button"
                onClick={() => setShowSyncMenu(p => { if (!p) broadcastCloseOtherDropdowns('wa-sync'); return !p; })}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-blue-600 dark:text-blue-400 ${isImporting ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'ربط ومزامنة' : 'Sync & Files'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>
              {showSyncMenu && (
                <div
                  className="absolute end-0 top-full mt-1.5 w-60 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl p-1.5 z-50 text-xs space-y-1"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => { setShowSyncMenu(false); handleLinkAndSyncDownloadsFolder(); }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-700 dark:text-blue-400"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span>
                      {localServerAvailable
                        ? (isAr ? 'فحص تنزيلات الجهاز الآن' : 'Scan Local Downloads')
                        : linkedFolderName
                        ? (isAr ? `مزامنة (${linkedFolderName})` : `Sync (${linkedFolderName})`)
                        : (isAr ? 'ربط مجلد التنزيلات تلقائياً' : 'Link Downloads Folder')}
                    </span>
                  </button>
                  {onOpenGallery && (
                    <button
                      type="button"
                      onClick={() => { setShowSyncMenu(false); onOpenGallery(); }}
                      className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400"
                    >
                      <Camera className="w-4 h-4" />
                      <span>{isAr ? `عرض معرض الصور (${dailyPhotosCount})` : `Open Gallery (${dailyPhotosCount})`}</span>
                    </button>
                  )}
                  <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => { setShowSyncMenu(false); void handlePullWebhookInbox(); }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200"
                  >
                    <RefreshCw className="w-4 h-4 text-[#D66926]" />
                    <span>{isAr ? 'سحب رسائل Webhook الآن' : 'Pull Webhook Inbox'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => {
                      setShowSyncMenu(false);
                      void handleSimulateWebhookMessage();
                    }}
                    className="w-full text-start px-3 py-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-600 dark:text-slate-300"
                  >
                    <MessageSquare className="w-4 h-4 text-emerald-600" />
                    <span>{isAr ? 'محاكاة استقبال Webhook' : 'Simulate Webhook Message'}</span>
                  </button>
                </div>
              )}
            </div>

            <a
              href="https://web.whatsapp.com"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setIsWatchingFolder(true)}
              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isAr ? 'فتح WhatsApp Web' : 'WhatsApp Web'}</span>
            </a>
          </div>
        }
      />

      {/* Main Scroll Workspace */}
      <div className="flex-1 overflow-y-auto bg-[#f4f6f9] dark:bg-[#090D16] p-4 sm:p-6 space-y-4">
        {/* Quiet Drag/Drop & Paste Bar */}
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDraggingOver(true); }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDropZoneDrop}
          className={`rounded-xl border border-dashed px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 transition-colors ${
            isDraggingOver
              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F1623]'
          }`}
        >
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 font-medium">
            <ClipboardPaste className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              {localServerAvailable
                ? (isAr ? `مراقبة تلقائية نشطة (${localWatchFolder || 'Downloads'}) — اسحب الصور أو الصق بـ Ctrl+V` : `Auto-Watch Active (${localWatchFolder || 'Downloads'})`)
                : linkedFolderName
                ? (isAr ? `مراقبة المجلد (${linkedFolderName}) — اسحب الصور أو الصق بـ Ctrl+V` : `Watching (${linkedFolderName})`)
                : (isAr ? 'اسحب صور واتساب هنا أو انسخها واضغط Ctrl+V للاستيراد الفوري' : 'Drop WhatsApp photos or press Ctrl+V to import immediately')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => fallbackFilesInputRef.current?.click()}
            className="h-7 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>{isAr ? 'رفع صور' : 'Pick Photos'}</span>
          </button>
        </div>

        {(importNotice || apiFeedback) && (
          <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200 text-xs font-medium flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>{apiFeedback || importNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setImportNotice(null);
                setApiFeedback(null);
              }}
              className="text-[11px] underline shrink-0"
            >
              {isAr ? 'إخفاء' : 'Dismiss'}
            </button>
          </div>
        )}

        {/* Live Preview Strip of Photos Automatically Saved from WhatsApp Web into Daily Gallery */}
        {recentGalleryPhotos.length > 0 && (
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <div className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                <Camera className="w-4 h-4" />
                <span>
                  {isAr
                    ? `أحدث صور واتساب المحفوظة تلقائياً داخل المعرض اليومي (${recentGalleryPhotos.length}${sessionAutoImportedCount > 0 ? ` — +${sessionAutoImportedCount} الآن` : ''})`
                    : `Latest WhatsApp Photos Auto-Saved Inside Project Gallery (${recentGalleryPhotos.length})`}
                </span>
              </div>
              {onOpenGallery && (
                <button
                  type="button"
                  onClick={onOpenGallery}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isAr ? 'فتح المعرض بالكامل' : 'View Full Gallery'}</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2.5">
              {recentGalleryPhotos.map((ph) => {
                const phSrc = (ph.annotatedUrl || ph.url || '').trim();
                return (
                <div key={ph.id} className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-900 flex flex-col">
                  {phSrc ? <img src={phSrc} alt={ph.caption || ''} className="w-full h-20 object-cover" /> : <div className="w-full h-20 bg-slate-200 dark:bg-slate-800" />}
                  <div className="p-1.5 space-y-1">
                    <div className="text-[10px] font-medium text-slate-800 dark:text-slate-100 truncate">{ph.caption || ph.date}</div>
                    {onCreateSnagFromGalleryPhoto && (
                      <button
                        type="button"
                        onClick={() => onCreateSnagFromGalleryPhoto(ph)}
                        className="w-full py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-medium text-[10px] flex items-center justify-center gap-0.5"
                      >
                        <PlusCircle className="w-3 h-3" />
                        <span>{isAr ? 'تسجيل كملاحظة' : 'Log Snag'}</span>
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 1: PENDING REVIEW QUEUE (SPLIT PANEL) */}
        {subTab === 'pending' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2 max-h-[72vh] overflow-y-auto">
              <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-200 dark:border-slate-800 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {isAr ? 'رسائل وتسجيلات بانتظار المراجعة' : 'Items Awaiting Triage'}
                </span>
                <button
                  type="button"
                  onClick={() => setSubTab('import')}
                  className="text-blue-600 dark:text-blue-400 font-medium hover:underline flex items-center gap-1"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isAr ? 'استيراد' : 'Import'}</span>
                </button>
              </div>

              {pendingItems.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 dark:text-slate-500 space-y-2">
                  <MessageSquare className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700" />
                  <p>
                    {isAr
                      ? 'قائمة الانتظار فارغة — الصور المحمّلة تدخل تلقائياً لمعرض الصور أعلاه عند تفعيل الحفظ الفوري.'
                      : 'Queue is empty. Downloaded photos go straight to Project Gallery when auto-save is active.'}
                  </p>
                </div>
              ) : (
                pendingItems.map((item) => {
                  const isSelected = activeItem?.id === item.id;
                  const imgCount = item.attachments.filter((a) => a.kind === 'image').length;
                  const audCount = item.attachments.filter((a) => a.kind === 'audio').length;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full p-3 rounded-lg border transition-colors text-xs space-y-1 ${
                        isAr ? 'text-right' : 'text-left'
                      } ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500'
                          : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:bg-white dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white truncate">{item.senderName}</span>
                        <span className="text-[10px] font-code text-slate-400 shrink-0">{item.receivedAt}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 line-clamp-2">{item.aiSuggestedTitle || item.rawText}</p>
                      <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 font-code">
                        {imgCount > 0 && <span>{imgCount} IMG</span>}
                        {audCount > 0 && <span>{audCount} AUD</span>}
                        <span>{item.aiSuggestedLocation || 'Piazza'}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-8 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 text-xs">
              {!activeItem ? (
                <div className="py-20 text-center text-slate-400 dark:text-slate-500 text-sm">
                  {isAr ? 'اختر رسالة من القائمة للمراجعة والتحويل' : 'Select a message from the queue to review & route'}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <div className="font-semibold text-sm text-slate-900 dark:text-white">{activeItem.senderName}</div>
                      <div className="text-[11px] font-code text-slate-500 dark:text-slate-400">
                        {activeItem.receivedAt} · {activeItem.sourceMethod}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSmartClassify(activeItem)}
                        disabled={classifyingId === activeItem.id}
                        className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center gap-1.5 transition-colors"
                      >
                        <Sparkles className={`w-3.5 h-3.5 ${classifyingId === activeItem.id ? 'animate-spin' : ''}`} />
                        <span>{isAr ? 'تصنيف ذكي للملاحظة' : 'Smart Classify'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRejectItem(activeItem.id)}
                        className="h-8 px-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-medium flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isAr ? 'استبعاد (السلة)' : 'Reject'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1.5">
                    <div className="font-semibold text-slate-600 dark:text-slate-300">{isAr ? 'نص الرسالة الأصلي:' : 'Original Message:'}</div>
                    <p className="text-slate-900 dark:text-white whitespace-pre-wrap leading-relaxed">{activeItem.rawText || '-'}</p>
                  </div>

                  {activeItem.attachments.length > 0 && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {activeItem.attachments
                          .filter((a) => a.kind === 'image')
                          .map((att) => (
                            <div key={att.id} className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-900 p-1.5">
                              {att.dataUrl?.trim() ? (
                                <img src={att.dataUrl} alt={att.name} className="w-full h-36 object-contain bg-white rounded" />
                              ) : (
                                <div className="w-full h-36 bg-slate-100 dark:bg-slate-800 rounded flex items-center justify-center text-xs text-slate-400">
                                  {isAr ? 'الصورة غير متوفرة' : 'Unavailable'}
                                </div>
                              )}
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-1 px-1 font-code">{att.name}</div>
                            </div>
                          ))}
                      </div>

                      {activeItem.attachments
                        .filter((a) => a.kind === 'audio')
                        .map((att) => (
                          <div key={att.id} className="p-3 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                                <Mic className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                <span>{att.name}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleTranscribeAudio(activeItem, att)}
                                disabled={transcribingId === att.id}
                                className="h-7 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center gap-1.5"
                              >
                                {transcribingId === att.id ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Sparkles className="w-3.5 h-3.5" />
                                )}
                                <span>{isAr ? 'تفريغ الرسالة الصوتية' : 'Transcribe Audio'}</span>
                              </button>
                            </div>
                            {att.dataUrl?.trim() ? (
                              <audio controls src={att.dataUrl} className="w-full h-9" />
                            ) : (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {isAr ? 'الملف الصوتي غير متوفر محلياً' : 'Audio unavailable locally'}
                              </div>
                            )}
                            {att.transcript && (
                              <div className="p-2 bg-white dark:bg-[#0F1623] rounded border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100">
                                <span className="font-semibold text-blue-700 dark:text-blue-400 block text-[11px]">
                                  {isAr ? 'التفريغ النصي:' : 'Transcript:'}
                                </span>
                                {att.transcript}
                              </div>
                            )}
                          </div>
                        ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">{isAr ? 'عنوان الملاحظة / العمل:' : 'Suggested Title:'}</label>
                      <input
                        type="text"
                        value={activeItem.aiSuggestedTitle || ''}
                        onChange={(e) => onUpdateItem({ ...activeItem, aiSuggestedTitle: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-medium text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">{isAr ? 'التخصص المقترح:' : 'Discipline:'}</label>
                      <select
                        value={activeItem.aiSuggestedDisciplineId || disciplines[0]?.id}
                        onChange={(e) => onUpdateItem({ ...activeItem, aiSuggestedDisciplineId: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-medium text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                      >
                        {disciplines.map((d) => (
                          <option key={d.id} value={d.id}>
                            {isAr ? d.nameAr : d.nameEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">{isAr ? 'الموقع / القطاع:' : 'Location:'}</label>
                      <input
                        type="text"
                        value={activeItem.aiSuggestedLocation || 'Piazza'}
                        onChange={(e) => onUpdateItem({ ...activeItem, aiSuggestedLocation: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 font-medium text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">{isAr ? 'التفاصيل المصاغة هندسياً:' : 'Summary / Description:'}</label>
                    <textarea
                      rows={2}
                      value={activeItem.aiSuggestedSummary || activeItem.rawText}
                      onChange={(e) => onUpdateItem({ ...activeItem, aiSuggestedSummary: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div className="p-3 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onApproveToObservation(activeItem);
                          setApiFeedback(isAr ? 'تم تحويل الرسالة إلى ملاحظة موقع مفتوحة!' : 'Converted to open Site Observation');
                        }}
                        className="h-8 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center gap-1.5 transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{isAr ? 'اعتماد وتحويل لملاحظة موقع' : 'Approve as Observation'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onApproveToGallery(activeItem);
                          setApiFeedback(isAr ? 'تم إرسال الصور بنجاح إلى معرض الصور اليومي!' : 'Photos sent to Daily Gallery');
                        }}
                        className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center gap-1.5 transition-colors"
                      >
                        <Camera className="w-4 h-4" />
                        <span>{isAr ? 'إرسال لمعرض الصور اليومي' : 'Send to Gallery'}</span>
                      </button>
                    </div>

                    {irMasters.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={selectedLinkIrId}
                          onChange={(e) => setSelectedLinkIrId(e.target.value)}
                          className="h-8 bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 rounded-md px-2 font-code text-[11px] text-slate-800 dark:text-slate-100"
                        >
                          {irMasters.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.irReference} - {m.workTitle.slice(0, 20)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            onApproveToIR(activeItem, selectedLinkIrId);
                            setApiFeedback(isAr ? 'تم ربط المرفق بطلب الفحص المحدد!' : 'Linked item to selected IR');
                          }}
                          className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-medium flex items-center gap-1"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>{isAr ? 'ربط بالـ IR' : 'Link to IR'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: IMPORT & SYNC HUB */}
        {subTab === 'import' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                  <FileArchive className="w-4 h-4" />
                </div>
                <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                  {isAr ? 'استيراد تصدير محادثة واتساب (.zip)' : 'WhatsApp Chat Export (.zip)'}
                </h3>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isAr
                    ? 'ارفع ملف تصدير المحادثة مع الوسائط من واتساب؛ سيتم قراءة _chat.txt واستخراج الصور والتسجيلات الصوتية وربطها بالمرسل تلقائياً.'
                    : 'Parses official WhatsApp Export Chat ZIP archives (_chat.txt + attached images & voice notes) with deduplication.'}
                </p>
              </div>
              <label className="cursor-pointer w-full h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-center flex items-center justify-center gap-2 transition-colors">
                {isImporting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>{isAr ? 'اختيار ملف WhatsApp Chat .zip' : 'Select Chat .zip File'}</span>
                <input type="file" accept=".zip" onChange={handleImportChatZip} className="hidden" />
              </label>
            </div>

            <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-700 dark:text-blue-400">
                  <FolderOpen className="w-4 h-4" />
                </div>
                <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                  {isAr ? 'استيراد صور وتسجيلات صوتية مباشرة' : 'Site Folder / Batch Media Drop'}
                </h3>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isAr
                    ? 'اختر مجموعة صور أو رسائل صوتية (.ogg / .opus / .m4a / .mp3) ليتم حفظ الصور فوراً داخل المعرض وتفريغ الصوتيات.'
                    : 'Select multiple field photos or voice notes (.ogg, .opus, .m4a, .mp3) straight into Gallery & Intake.'}
                </p>
              </div>
              <label className="cursor-pointer w-full h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-center flex items-center justify-center gap-2 transition-colors">
                <Upload className="w-4 h-4" />
                <span>{isAr ? 'اختيار صور وتسجيلات صوتية' : 'Select Photos & Audio'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/*,audio/*,.ogg,.opus,.m4a"
                  onChange={(e) => handleImportMediaFiles(e.target.files)}
                  className="hidden"
                />
              </label>
            </div>

            <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300">
                    <Globe className="w-4 h-4" />
                  </div>
                  {webhookStatus && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      {webhookStatus.offlineDesktop
                        ? (isAr ? 'وضع أوفلاين محلي' : 'Offline Mode')
                        : webhookStatus.verifyTokenConfigured && webhookStatus.accessTokenConfigured
                        ? (isAr ? 'جاهز للربط المباشر' : 'Meta Keys Ready')
                        : (isAr ? 'مفاتيح Meta غير مضبوطة' : 'Meta Keys Pending')}
                    </span>
                  )}
                </div>
                <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                  {isAr ? 'ربط Webhook (WhatsApp Business API)' : 'Business Cloud API Webhook Sync'}
                </h3>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isAr
                    ? 'انسخ رابط الـ Callback وضعه في لوحة مطوري Meta Business، ثم اسحب الرسائل أو اختبر الاستقبال فورياً.'
                    : 'Copy the Callback URL into Meta Business App settings, then pull incoming payloads or test a simulated message.'}
                </p>

                <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md px-2.5 py-1.5">
                  <code className="flex-1 truncate text-[11px] font-code text-slate-700 dark:text-slate-200" dir="ltr">
                    {`${typeof window !== 'undefined' ? window.location.origin : ''}${webhookStatus?.webhookPath || '/api/whatsapp/webhook'}`}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      const fullUrl = `${window.location.origin}${webhookStatus?.webhookPath || '/api/whatsapp/webhook'}`;
                      void navigator.clipboard?.writeText(fullUrl);
                      setCopiedWebhookUrl(true);
                      setTimeout(() => setCopiedWebhookUrl(false), 1800);
                    }}
                    className="h-6 px-2 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedWebhookUrl ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedWebhookUrl ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ الرابط' : 'Copy')}</span>
                  </button>
                </div>

                {webhookStatus && !webhookStatus.offlineDesktop && (
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-0.5">
                    <div className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-slate-500">Verify Token</span>
                      <span className={webhookStatus.verifyTokenConfigured ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                        {webhookStatus.verifyTokenConfigured ? (isAr ? 'مفعل' : 'Set') : (isAr ? 'ناقص' : 'Missing')}
                      </span>
                    </div>
                    <div className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-slate-500">Access Token</span>
                      <span className={webhookStatus.accessTokenConfigured ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                        {webhookStatus.accessTokenConfigured ? (isAr ? 'مفعل' : 'Set') : (isAr ? 'ناقص' : 'Missing')}
                      </span>
                    </div>
                    <div className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-slate-500">App Secret</span>
                      <span className={webhookStatus.appSecretConfigured ? 'text-emerald-600 font-semibold' : 'text-slate-400 font-semibold'}>
                        {webhookStatus.appSecretConfigured ? (isAr ? 'مفعل' : 'Set') : (isAr ? 'اختياري' : 'Optional')}
                      </span>
                    </div>
                    <div className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-slate-500">Gemini AI</span>
                      <span className={webhookStatus.aiConfigured ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                        {webhookStatus.aiConfigured ? (isAr ? 'مفعل' : 'Ready') : (isAr ? 'بديل محلي' : 'Fallback')}
                      </span>
                    </div>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handlePullWebhookInbox}
                  disabled={isImporting}
                  className="h-9 px-3 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isImporting ? 'animate-spin' : ''}`} />
                  <span>{isAr ? 'سحب الوارد' : 'Pull Inbox'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSimulateWebhookMessage()}
                  disabled={isImporting}
                  className="h-9 px-3 rounded-lg border border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{isAr ? 'اختبار استقبال' : 'Test Webhook'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PROCESSED HISTORY */}
        {subTab === 'history' && (
          <div className="bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2 text-xs">
            {processedItems.length === 0 ? (
              <div className="py-12 text-center text-slate-400 dark:text-slate-500">
                {isAr ? 'لا توجد رسائل تمت معالجتها بعد' : 'No processed items yet'}
              </div>
            ) : (
              processedItems.map((item) => {
                const disc = item.aiSuggestedDisciplineId ? discMap.get(item.aiSuggestedDisciplineId) : undefined;
                return (
                  <div key={item.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <FileCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>{item.senderName}</span>
                        <span className="text-slate-400 font-code text-[11px]">{item.receivedAt}</span>
                        {disc && (
                          <span className="px-1.5 py-0.5 rounded text-white text-[10px] font-code" style={{ backgroundColor: disc.color }}>
                            {disc.code}
                          </span>
                        )}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">{item.aiSuggestedTitle || item.rawText}</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-white dark:bg-[#0F1623] border border-slate-200 dark:border-slate-700 font-code font-semibold text-slate-700 dark:text-slate-200">
                      {item.status}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
