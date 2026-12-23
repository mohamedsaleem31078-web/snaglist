export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] =
        a[i - 1] === b[j - 1]
          ? prev
          : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n];
}

export function normalizeArabic(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SearchResult<T = unknown> {
  item: T;
  score: number;
}

export function fuzzySearch<T>(
  query: string,
  items: Array<{ id: string; text: string; data: T }>,
  threshold = 0.55
): SearchResult<T>[] {
  const q = normalizeArabic(query);
  if (!q) return items.map((it) => ({ item: it.data, score: 1 }));
  const qWords = q.split(' ').filter(Boolean);
  const res: SearchResult<T>[] = [];

  for (const it of items) {
    const hay = normalizeArabic(it.text);
    if (!hay) continue;
    if (hay.includes(q)) {
      res.push({ item: it.data, score: 1 });
      continue;
    }
    const words = hay.split(' ').filter(Boolean);
    let total = 0;
    let matched = 0;
    for (const qw of qWords) {
      let best = 0;
      for (const w of words) {
        if (w.includes(qw)) {
          best = 0.95;
          break;
        }
        const maxL = Math.max(qw.length, w.length);
        const sim = maxL === 0 ? 1 : 1 - levenshtein(qw, w) / maxL;
        if (sim > best) best = sim;
      }
      if (best >= threshold) {
        total += best;
        matched++;
      }
    }
    if (matched === qWords.length && qWords.length > 0) {
      res.push({ item: it.data, score: total / qWords.length });
    }
  }

  return res.sort((a, b) => b.score - a.score);
}

export function matchesFuzzyArabic(query: string, ...fields: Array<string | undefined | null>): boolean {
  const q = normalizeArabic(query);
  if (!q) return true;
  const hay = normalizeArabic(fields.filter(Boolean).join(' '));
  if (!hay) return false;
  if (hay.includes(q)) return true;
  const qWords = q.split(' ').filter(Boolean);
  const words = hay.split(' ').filter(Boolean);
  return qWords.every((qw) =>
    words.some((w) => {
      if (w.includes(qw)) return true;
      const maxL = Math.max(qw.length, w.length);
      if (maxL <= 2) return w === qw;
      return 1 - levenshtein(qw, w) / maxL >= 0.65;
    })
  );
}

export interface SmartSearchDisciplineInput {
  id: string;
  code?: string;
  nameAr?: string;
  nameEn?: string;
}

export interface SmartSearchParseResult {
  keywords: string[];
  disciplineId?: string;
  disciplineFilter?: string;
  statusFilter?: 'open' | 'in_progress' | 'verified' | 'reopened' | 'closed' | 'disputed';
  zone?: string;
  olderThanDays?: number;
  onlyOverdue?: boolean;
}

const STOP_WORDS_NORMALIZED = new Set(
  [
    'اوجد',
    'اعرض',
    'هات',
    'ابحث',
    'بحث',
    'عن',
    'كل',
    'جميع',
    'ملاحظات',
    'الملاحظات',
    'ملاحظه',
    'الملاحظه',
    'بنود',
    'البنود',
    'بند',
    'البند',
    'التي',
    'اللي',
    'الذى',
    'الذي',
    'لم',
    'ما',
    'لا',
    'تغلق',
    'يغلق',
    'تتقفل',
    'مغلق',
    'المغلق',
    'مغلقه',
    'المغلقه',
    'مفتوح',
    'المفتوح',
    'مفتوحه',
    'المفتوحه',
    'متاخر',
    'المتاخر',
    'متاخره',
    'المتاخره',
    'تجاوز',
    'تجاوزت',
    'تعدي',
    'منذ',
    'اكثر',
    'من',
    'في',
    'على',
    'بمنطقه',
    'منطقه',
    'المنطقه',
    'قطاع',
    'بقطاع',
    'القطاع',
    'اسبوع',
    'الاسبوع',
    'اسبوعين',
    'الاسبوعين',
    'اسابيع',
    'شهر',
    'الشهر',
    'شهرين',
    'شهور',
    'ايام',
    'الايام',
    'يوم',
    'اليوم',
    'يومين',
    'الوقت',
    'المهله',
    'find',
    'show',
    'get',
    'list',
    'all',
    'the',
    'that',
    'are',
    'were',
    'not',
    'open',
    'opened',
    'closed',
    'overdue',
    'late',
    'snag',
    'snags',
    'observation',
    'observations',
    'older',
    'than',
    'days',
    'day',
    'week',
    'weeks',
    'month',
    'months',
    'since',
    'in',
    'at',
    'for',
    'with',
    'zone',
    'area',
    'sla',
  ].map(normalizeArabic)
);

const ZONE_ALIASES: Array<{ pattern: RegExp; candidates: string[]; stopTokens: string[] }> = [
  {
    pattern: /(بيازا|بياتزا|بيتاز|بلازا|ساحه|piazza|plaza)/i,
    candidates: ['piazza', 'ticketing piazza'],
    stopTokens: ['بيازا', 'البيازا', 'بياتزا', 'بيتاز', 'بلازا', 'البلازا', 'ساحه', 'الساحه', 'piazza', 'plaza'],
  },
  {
    pattern: /(اتريوم|البهو|atrium)/i,
    candidates: ['atrium'],
    stopTokens: ['اتريوم', 'الاتريوم', 'بهو', 'البهو', 'atrium'],
  },
  {
    pattern: /(منحوتات|sculpture)/i,
    candidates: ['sculpture garden', 'sculpture'],
    stopTokens: ['منحوتات', 'المنحوتات', 'حديقه', 'الحديقه', 'sculpture', 'garden'],
  },
  {
    pattern: /(ترفيهي|recreation)/i,
    candidates: ['recreation garden', 'recreation'],
    stopTokens: ['ترفيهي', 'ترفيهيه', 'الترفيهيه', 'حديقه', 'الحديقه', 'recreation', 'garden'],
  },
  {
    pattern: /(تذاكر|d13|ticketing)/i,
    candidates: ['ticketing piazza d13', 'ticketing', 'd13'],
    stopTokens: ['تذاكر', 'التذاكر', 'd13', 'ticketing'],
  },
  {
    pattern: /(باركنج|جراج|موقف|parking)/i,
    candidates: ['parking'],
    stopTokens: ['باركنج', 'الباركنج', 'جراج', 'الجراج', 'موقف', 'الموقف', 'parking'],
  },
  {
    pattern: /(ممشى|اسبلاناد|esplanade|promenade)/i,
    candidates: ['esplanade', 'promenade'],
    stopTokens: ['ممشي', 'الممشي', 'اسبلاناد', 'esplanade', 'promenade'],
  },
];

const DISCIPLINE_CUES: Array<{ id: string; pattern: RegExp }> = [
  {
    id: 'arch',
    pattern: /(معمار|تشطيب|رخام|جرانيت|تريستا|ترافرتين|دهان|طلاء|الومنيوم|زجاج|ستانلس|درابزين|فاصل|تمدد|بلاط|arch|marble|paint|glass|aluminum|tile|finishing)/i,
  },
  {
    id: 'civ',
    pattern: /(مدني|طرق|اسفلت|خرسان|بنيه|بردور|انترلوك|ارصفه|تربه|دمك|civ|civil|road|asphalt|concrete|paving|interlock|curb)/i,
  },
  {
    id: 'mech',
    pattern: /(ميكانيك|سباك|تكييف|ري|حريق|مضخ|نافور|صرف|مياه|مواسير|محبس|mech|mep|plumb|hvac|irrigation|pipe|fountain|fire)/i,
  },
  {
    id: 'elec',
    pattern: /(كهرب|اناره|كشاف|كابل|لوح|تاريض|اضاءه|عمود اناره|elec|electrical|light|cable|panel|lighting)/i,
  },
  {
    id: 'land',
    pattern: /(زراع|لاندسكيب|نخيل|شجر|نجيل|مسطحات خضراء|تربه زراعيه|land|landscape|plant|palm|tree|turf)/i,
  },
  {
    id: 'struct',
    pattern: /(انشائ|حديد|مظل|ستيل|هيكل|كمر|قواعد|تسليح|لحام|struct|structural|steel|rebar|beam|canopy|weld)/i,
  },
];

export function parseSmartArabicQuery(
  queryText: string,
  disciplines: Array<SmartSearchDisciplineInput | string> = [],
  zones: string[] = []
): SmartSearchParseResult {
  const raw = String(queryText || '').trim();
  if (!raw) return { keywords: [] };

  const norm = normalizeArabic(raw);
  const discItems: SmartSearchDisciplineInput[] = disciplines.map((d) =>
    typeof d === 'string' ? { id: d } : d
  );

  let disciplineId: string | undefined;
  for (const d of discItems) {
    const ar = d.nameAr ? normalizeArabic(d.nameAr) : '';
    const en = d.nameEn ? normalizeArabic(d.nameEn) : '';
    const code = d.code ? normalizeArabic(d.code) : '';
    if ((ar && norm.includes(ar)) || (en && norm.includes(en)) || (code && new RegExp(`\\b${code}\\b`, 'i').test(norm))) {
      disciplineId = d.id;
      break;
    }
  }
  if (!disciplineId) {
    for (const cue of DISCIPLINE_CUES) {
      if (cue.pattern.test(norm)) {
        const matched = discItems.find((d) => d.id === cue.id || normalizeArabic(d.code || '') === cue.id);
        disciplineId = matched ? matched.id : discItems.length === 0 ? cue.id : undefined;
        if (disciplineId) break;
      }
    }
  }

  let statusFilter: SmartSearchParseResult['statusFilter'];
  if (/(مغلق|منتهي|مقفول|تم الاغلاق|closed)/i.test(norm)) {
    statusFilter = 'closed';
  } else if (/(معاد فتح|اعاده فتح|reopen)/i.test(norm)) {
    statusFilter = 'reopened';
  } else if (/(قيد التنفيذ|قيد المعالجه|جاري|in[_\s-]?progress)/i.test(norm)) {
    statusFilter = 'in_progress';
  } else if (/(تم التحقق|تم الفحص|متحقق|verified)/i.test(norm)) {
    statusFilter = 'verified';
  } else if (/(متنازع|مرفوض|disputed)/i.test(norm)) {
    statusFilter = 'disputed';
  } else if (/(مفتوح|لم يغلق|لم تغلق|غير مغلق|مازال مفتوح|open)/i.test(norm)) {
    statusFilter = 'open';
  }

  const onlyOverdue = /(متاخر|تجاوز|تعدي|overdue|sla|\blate\b)/i.test(norm);

  let olderThanDays: number | undefined;
  const numericWeeks = norm.match(/(\d+)\s*(اسبوع|اسابيع|weeks?)/i);
  const numericMonths = norm.match(/(\d+)\s*(شهر|شهور|months?)/i);
  const numericDays = norm.match(/(\d+)\s*(يوم|ايام|days?)/i);
  if (/(اسبوعين|two weeks)/i.test(norm)) {
    olderThanDays = 14;
  } else if (numericWeeks) {
    olderThanDays = Number(numericWeeks[1]) * 7;
  } else if (/(اسبوع|\bweek\b)/i.test(norm)) {
    olderThanDays = 7;
  } else if (/(شهرين|two months)/i.test(norm)) {
    olderThanDays = 60;
  } else if (numericMonths) {
    olderThanDays = Number(numericMonths[1]) * 30;
  } else if (/(شهر|\bmonth\b)/i.test(norm)) {
    olderThanDays = 30;
  } else if (/(يومين|two days)/i.test(norm)) {
    olderThanDays = 2;
  } else if (numericDays) {
    olderThanDays = Number(numericDays[1]);
  }

  let zone: string | undefined;
  const matchedZoneStopTokens = new Set<string>();
  const cleanZones = zones.map((z) => String(z || '').trim()).filter(Boolean);

  for (const z of cleanZones) {
    const zn = normalizeArabic(z);
    if (zn && norm.includes(zn)) {
      zone = z;
      for (const tok of zn.split(/\s+/)) matchedZoneStopTokens.add(tok);
      break;
    }
  }
  if (!zone) {
    for (const alias of ZONE_ALIASES) {
      if (alias.pattern.test(norm)) {
        const found = cleanZones.find((z) => {
          const zn = normalizeArabic(z);
          return alias.candidates.some((cand) => zn.includes(cand));
        });
        zone = found || alias.candidates[0].replace(/\b\w/g, (c) => c.toUpperCase());
        for (const tok of alias.stopTokens) matchedZoneStopTokens.add(normalizeArabic(tok));
        break;
      }
    }
  }

  const keywords = raw
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s_-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => {
      if (w.length < 2) return false;
      if (/^\d+$/.test(w)) return false;
      const nw = normalizeArabic(w);
      if (STOP_WORDS_NORMALIZED.has(nw)) return false;
      if (matchedZoneStopTokens.has(nw)) return false;
      return true;
    });

  return {
    keywords,
    ...(disciplineId ? { disciplineId, disciplineFilter: disciplineId } : {}),
    ...(zone ? { zone } : {}),
    ...(statusFilter ? { statusFilter } : {}),
    ...(olderThanDays ? { olderThanDays } : {}),
    ...(onlyOverdue ? { onlyOverdue: true } : {}),
  };
}

