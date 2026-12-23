import { levenshtein, normalizeArabic } from './search.ts';

export interface DictationDisciplineHint {
  id: string;
  code: string;
  nameAr?: string;
  nameEn?: string;
}

export interface ParsedSiteDictation {
  title: string;
  formalDescription: string;
  rawDefectText: string;
  disciplineCode: string;
  disciplineId: string;
  subDiscipline: string;
  locationZone: string;
  hasExplicitCues: boolean;
}

const DEFAULT_SUB_BY_ID: Record<string, string[]> = {
  arch: ['رخام وتريستا', 'ستانلس ستيل', 'ألومنيوم وزجاج', 'تكسيات حجرية', 'دهانات', 'فواصل تمدد'],
  civ: ['خرسانة وميول', 'إنترلوك وبردورات', 'أسفلت وطرق', 'عزل مائي', 'مطابق وصرف أمطار'],
  mech: ['شبكات ري', 'صرف ومطابق', 'نوافير ومضخات', 'تكييف وتهوية', 'شبكات حريق'],
  elec: ['إنارة ديكورية', 'كابلات مسارات', 'لوحات توزيع', 'تأريض', 'كشافات غاطسة'],
  land: ['نخيل وأشجار', 'زلط وحصى', 'نجيل ومغطيات تربة', 'جيوجريد', 'أحواض زراعية', 'فواصل تريم'],
  struct: ['منشآت معدنية', 'مظلات وبرجولات', 'لحامات وعزم ربط', 'أساسات وقواعد'],
};

const DEFAULT_ZONES = [
  'Piazza',
  'Recreation Garden',
  'Sculpture Garden',
  'Ticketing Piazza D13',
  'Main Esplanade',
  'Fountain WF-P19A',
  'Fountain WF-P19B',
  'Obelisk Stone Finish Area',
  'Gate 1 Main Canopy',
  'Palm Trees Sector T16',
  'Logistics Yard South',
];

export function formatColloquialToFormalArabic(rawText: string): string {
  let out = String(rawText || '').trim();
  if (!out) return '';

  // Strip leading filler connectors after spoken label extraction
  out = out.replace(/^(?:هي|هو|ان|إن|انه|إنه|انها|إنها|عبارة عن|عن|:|-|،|\s)+/i, '').trim();

  const replacements: Array<[RegExp, string]> = [
    [/عايز(?:ين|ة)?\s+(?:نغير(?:ها)?|يتغير|تتغير|نبدل(?:ها)?|تتبدل|نستبدل(?:ها)?)/gi, 'يلزم استبدالها بأخرى سليمة مطابقة للمواصفات'],
    [/محتاج(?:ة|ين)?\s+(?:يتغير|تتغير|تغيير|تعديل|تصليح|صيانة|استبدال)/gi, 'تحتاج إلى معالجة واستبدال وفقاً للمواصفات المعتمدة'],
    [/تحتاج\s+الى\s+تغي+ر/gi, 'تحتاج إلى استبدال وفقاً للمواصفات المعتمدة'],
    [/مكسور(?:ة)?|مكسو(?:ة)?|متكسر(?:ة)?/gi, 'متصدعة / مكسورة'],
    [/مشروخ(?:ة)?|فيها\s+شرخ/gi, 'بها شروخ وتصدعات'],
    [/مش\s+مظبوط(?:ة)?|مش\s+را[كق]ب(?:ة)?\s+صح|مش\s+متساو[يى](?:ة)?/gi, 'غير مطابقة للمناسيب والوزنات الهندسية'],
    [/بايظ(?:ة)?|خربان(?:ة)?/gi, 'تالفة وتستوجب المعالجة الفورية'],
    [/عشان|علشان/gi, 'وذلك'],
    [/زا[يى]|زي/gi, 'مثل'],
    [/كدة|كدا/gi, 'ذلك'],
    [/لسه|لسة/gi, 'ما زال'],
    [/فيه\s+/gi, 'يوجد '],
    [/فيها\s+/gi, 'بها '],
  ];

  for (const [pattern, rep] of replacements) {
    out = out.replace(pattern, rep);
  }
  out = out.replace(/\s+/g, ' ').trim();
  if (out && !/[.!؟]$/.test(out)) {
    out = `${out}.`;
  }
  return out;
}

const DISC_SYNONYMS: Array<{ id: string; code: string; patterns: RegExp }> = [
  {
    id: 'arch',
    code: 'ARC',
    patterns: /(?:معمار|تشطيب|رخام|تريستا|بلاط|جرانيت|دهان|جراوت|واجه|ستانلس|استانلس|ترابزين|زجاج|ألومنيوم|الومنيوم|حجر|تكسيات|فواصل\s+تمدد|\barch?\b)/i,
  },
  {
    id: 'elec',
    code: 'ELE',
    patterns: /(?:كهرب|كابل|إنارة|انارة|كشاف|عمود\s+إنارة|لوح[ةه]\s*توزيع|تأريض|تاي?ريض|غاطس|\belec?\b)/i,
  },
  {
    id: 'mech',
    code: 'MEC',
    patterns: /(?:ميكانيك|مواسير|ماسورة|صرف|شبك[ةه]\s*ري|نوافير|نافورة|مضخ|مياه|محبس|تكييف|حريق|\bmech?\b|hvac)/i,
  },
  {
    id: 'land',
    code: 'LAN',
    patterns: /(?:زراع|لاند\s*سكيب|نخل|نخيل|شجر|أشجار|اشجار|نجيل|زلط|حصى|جيوجريد|أحواض|احواض|تريم|\bland?\b)/i,
  },
  {
    id: 'struct',
    code: 'STR',
    patterns: /(?:إنشائي|انشائي|هيكل|حديد|مظل|برجول|لحام|عزم\s+ربط|منشآت\s+معدن|قواعد|أساسات|\bstr(?:uct)?\b)/i,
  },
  {
    id: 'civ',
    code: 'CIV',
    patterns: /(?:مدن[يى]|اسفلت|أسفلت|ردم|صب|خرسان|ميول|إنترلوك|انترلوك|بردور|عزل\s+مائ|مطابق|\bciv\b)/i,
  },
];

export function matchDisciplineFromText(
  text: string,
  disciplines?: DictationDisciplineHint[]
): { disciplineId: string; disciplineCode: string } {
  const norm = normalizeArabic(text);
  for (const entry of DISC_SYNONYMS) {
    if (entry.patterns.test(norm) || entry.patterns.test(text)) {
      if (disciplines && disciplines.length > 0) {
        const hit = disciplines.find(
          (d) =>
            d.id === entry.id ||
            d.code.toUpperCase() === entry.code ||
            d.code.toUpperCase().startsWith(entry.code.slice(0, 3))
        );
        if (hit) return { disciplineId: hit.id, disciplineCode: hit.code };
      }
      return { disciplineId: entry.id, disciplineCode: entry.code };
    }
  }
  const fallback = disciplines?.[0];
  return {
    disciplineId: fallback?.id || 'arch',
    disciplineCode: fallback?.code || 'ARC',
  };
}

const ZONE_ALIASES: Array<{ canonical: string; patterns: RegExp }> = [
  {
    canonical: 'Ticketing Piazza D13',
    patterns: /(?:تذاكر|شباك\s+التذاكر|d13|ticketing)/i,
  },
  {
    canonical: 'Recreation Garden',
    patterns: /(?:recreation|ترفيهي|حديق[ةه]\s*الترفيه)/i,
  },
  {
    canonical: 'Sculpture Garden',
    patterns: /(?:sculpture|تماثيل|نحت|حديق[ةه]\s*التماثيل)/i,
  },
  {
    canonical: 'Palm Trees Sector T16',
    patterns: /(?:نخل|نخيل|t16|palm)/i,
  },
  {
    canonical: 'Fountain WF-P19A',
    patterns: /(?:p19a|نافور[ةه]\s*(?:a|أ|1)|fountain\s*wf-?p19a)/i,
  },
  {
    canonical: 'Fountain WF-P19B',
    patterns: /(?:p19b|نافور[ةه]\s*(?:b|ب|2)|fountain\s*wf-?p19b)/i,
  },
  {
    canonical: 'Main Esplanade',
    patterns: /(?:esplanade|مشا[ية]ه|ممش[ىي]\s*رئيس)/i,
  },
  {
    canonical: 'Obelisk Stone Finish Area',
    patterns: /(?:obelisk|مسل[ةه])/i,
  },
  {
    canonical: 'Gate 1 Main Canopy',
    patterns: /(?:gate\s*1|بواب[ةه]\s*1|canopy|مظل[ةه]\s*البواب)/i,
  },
  {
    canonical: 'Logistics Yard South',
    patterns: /(?:logistics|لوجست|ساح[ةه]\s*جنوب)/i,
  },
  {
    canonical: 'Piazza',
    patterns: /(?:بيتاز[ةه]|بياتز[ةه]|بياز[ةه]|بياتس[ةه]|بلاز[ةه]|ساح[ةه]|piazza|plaza)/i,
  },
  {
    canonical: 'Atrium',
    patterns: /(?:بهو|atrium)/i,
  },
  {
    canonical: 'Parking',
    patterns: /(?:جراج|بارك|موقف|parking)/i,
  },
  {
    canonical: 'Perimeter',
    patterns: /(?:محيط|سور|perimeter)/i,
  },
];

export function matchZoneFromText(text: string, availableZones?: string[]): string {
  const zones = availableZones && availableZones.length > 0 ? availableZones : DEFAULT_ZONES;
  const raw = String(text || '').trim();
  const norm = normalizeArabic(raw);
  if (!norm) return zones[0] || 'Piazza';

  // 1. Direct normalized substring match against configured zones
  for (const z of zones) {
    const zn = normalizeArabic(z);
    if (zn && (norm === zn || norm.includes(zn) || zn.includes(norm))) {
      return z;
    }
  }

  // 2. Phonetic & Arabic-to-English GEM zone alias mapping (handles بيتازة / بياتزا / بيازا -> Piazza)
  for (const alias of ZONE_ALIASES) {
    if (alias.patterns.test(norm) || alias.patterns.test(raw)) {
      const matchInZones = zones.find(
        (z) => normalizeArabic(z) === normalizeArabic(alias.canonical) || normalizeArabic(z).includes(normalizeArabic(alias.canonical))
      );
      return matchInZones || alias.canonical;
    }
  }

  // 3. Fuzzy Levenshtein similarity against zone list words (handles minor English/Arabic typos)
  let bestZone = '';
  let bestScore = 0;
  const tokens = norm.split(' ').filter((w) => w.length >= 3);
  for (const z of zones) {
    const zn = normalizeArabic(z);
    const zWords = zn.split(' ').filter((w) => w.length >= 3);
    for (const t of tokens) {
      for (const zw of zWords) {
        const maxL = Math.max(t.length, zw.length);
        const sim = maxL === 0 ? 0 : 1 - levenshtein(t, zw) / maxL;
        if (sim > bestScore) {
          bestScore = sim;
          bestZone = z;
        }
      }
    }
  }
  if (bestScore >= 0.72 && bestZone) {
    return bestZone;
  }

  return zones[0] || 'Piazza';
}

export function matchSubDisciplineFromText(
  text: string,
  disciplineId: string,
  subDisciplinesMap?: Record<string, string[]>,
  spokenValue?: string
): string {
  const options =
    subDisciplinesMap?.[disciplineId] ||
    DEFAULT_SUB_DISCIPLINES[disciplineId] ||
    DEFAULT_SUB_BY_ID[disciplineId] ||
    DEFAULT_SUB_BY_ID.arch;

  const target = normalizeArabic(spokenValue || text);
  if (!target) return options[0] || '';

  // 1. Exact or substring match against user's configured trade list (e.g. "رخام" -> "رخام وتريستا")
  for (const opt of options) {
    const on = normalizeArabic(opt);
    if (!on) continue;
    if (on === target || on.includes(target) || target.includes(on)) {
      return opt;
    }
  }

  // 2. Word-level fuzzy match against trade list
  const tWords = target.split(' ').filter((w) => w.length >= 2);
  let bestOpt = '';
  let bestScore = 0;
  for (const opt of options) {
    const oWords = normalizeArabic(opt).split(' ').filter((w) => w.length >= 2);
    for (const tw of tWords) {
      for (const ow of oWords) {
        if (ow.includes(tw) || tw.includes(ow)) {
          return opt;
        }
        const maxL = Math.max(tw.length, ow.length);
        const sim = maxL === 0 ? 0 : 1 - levenshtein(tw, ow) / maxL;
        if (sim > bestScore) {
          bestScore = sim;
          bestOpt = opt;
        }
      }
    }
  }
  if (bestScore >= 0.72 && bestOpt) {
    return bestOpt;
  }

  // 3. Keyword heuristic fallback
  const full = normalizeArabic(text);
  const keywordMap: Array<[RegExp, string]> = [
    [/رخام|تريست|جرانيت|بلاط/, 'رخام وتريستا'],
    [/ستانلس|استانلس|ترابزين/, 'ستانلس ستيل'],
    [/الومنيوم|ألومنيوم|زجاج/, 'ألومنيوم وزجاج'],
    [/حجر|تكسي/, 'تكسيات حجرية'],
    [/دهان|طلاء/, 'دهانات'],
    [/فاصل|فواصل|تمدد/, 'فواصل تمدد'],
    [/خرسان|ميول/, 'خرسانة وميول'],
    [/انترلوك|إنترلوك|بردور/, 'إنترلوك وبردورات'],
    [/اسفلت|أسفلت|طرق/, 'أسفلت وطرق'],
    [/عزل/, 'عزل مائي'],
    [/زلط|حص[يى]|بحص/, 'زلط وحصى'],
    [/نخل|نخيل|شجر/, 'نخيل وأشجار'],
    [/نجيل|مغطي/, 'نجيل ومغطيات تربة'],
    [/انار|إنار|كشاف/, 'إنارة ديكورية'],
    [/كابل|مسار/, 'كابلات مسارات'],
    [/ري/, 'شبكات ري'],
    [/صرف|مطابق|مواسير/, 'صرف ومطابق'],
    [/نافور|نوافير|مضخ/, 'نوافير ومضخات'],
    [/معدن|هيكل/, 'منشآت معدنية'],
    [/مظل|برجول/, 'مظلات وبرجولات'],
    [/لحام|ربط/, 'لحامات وعزم ربط'],
  ];
  for (const [rx, fallbackLabel] of keywordMap) {
    if (rx.test(full)) {
      const hit = options.find((o) => normalizeArabic(o).includes(normalizeArabic(fallbackLabel.split(' ')[0])));
      return hit || fallbackLabel;
    }
  }

  if (spokenValue && spokenValue.trim().length > 0 && spokenValue.trim().length <= 60) {
    return spokenValue.trim();
  }

  return options[0] || '';
}

const DEFAULT_SUB_DISCIPLINES = DEFAULT_SUB_BY_ID;

/**
 * Strips spoken structural label prefixes ("البند ... والبند الفرعي ... والمنطقة ... وشرح الملاحظة ...")
 * and extracts discipline, sub-discipline, zone, clean defect text, and concise title.
 */
export function parseStructuredSiteDictation(
  rawText: string,
  options?: {
    disciplines?: DictationDisciplineHint[];
    subDisciplinesMap?: Record<string, string[]>;
    zones?: string[];
  }
): ParsedSiteDictation {
  const input = String(rawText || '').replace(/\s+/g, ' ').trim();
  const disciplines = options?.disciplines;
  const subDisciplinesMap = options?.subDisciplinesMap;
  const zones = options?.zones;

  // Match structured Arabic spoken segments gracefully (avoiding ASCII-only \b on Arabic words)
  const boundaryEnd = '(?=\\s+(?:و\\s*)?(?:ال)?(?:بند\\s+الفرع[يى]|فرع[يى]|نوع\\s+البند|منطق[ةه]|قطاع|موقع|مكان|شرح(?:\\s+(?:الملاحظ[ةه]|المشكل[ةه]|العيب))?|تفاصيل(?:\\s+الملاحظ[ةه])?|وصف(?:\\s+الملاحظ[ةه])?|ملاحظ[ةه])(?:\\s|$|[،,.])|$)';

  const discMatch = input.match(
    new RegExp(`(?:^|[\\s،,.])(?:و\\s*)?(?:ال)?(?:بند(?!\\s+الفرع[يى])(?:\\s+الرئيس[يى])?|تخصص|قسم)\\s*(?:هو|هي|:|-)?\\s*(.+?)${boundaryEnd}`, 'i')
  );
  const subMatch = input.match(
    new RegExp(`(?:^|[\\s،,.])(?:و\\s*)?(?:ال)?(?:بند\\s+الفرع[يى]|فرع[يى]|نوع\\s+البند)\\s*(?:هو|هي|:|-)?\\s*(.+?)${boundaryEnd}`, 'i')
  );
  const zoneMatch = input.match(
    new RegExp(`(?:^|[\\s،,.])(?:و\\s*)?(?:ال)?(?:منطق[ةه]|قطاع|موقع|مكان)\\s*(?:هو|هي|:|-)?\\s*(.+?)${boundaryEnd}`, 'i')
  );
  const descMatch = input.match(
    /(?:^|[\s،,.])(?:و\s*)?(?:(?:شرح|تفاصيل|وصف)\s+(?:الملاحظ[ةه]|المشكل[ةه]|العيب)|(?:ال)?وصف|(?:ال)?ملاحظ[ةه])\s*(?:هو|هي|:|-)?\s*(.+)$/i
  );

  const discCue = discMatch?.[1]?.trim() || '';
  const subCue = subMatch?.[1]?.trim() || '';
  const zoneCue = zoneMatch?.[1]?.trim() || '';
  const descCue = descMatch?.[1]?.trim() || '';
  const hasExplicitCues = Boolean(discCue || subCue || zoneCue || descCue);

  // Determine discipline from explicit cue first, then whole text
  const { disciplineId, disciplineCode } = matchDisciplineFromText(
    `${discCue} ${subCue} ${descCue || input}`,
    disciplines
  );

  // Determine zone from explicit zone cue first (if present), else whole text
  const locationZone = matchZoneFromText(zoneCue || input, zones);

  // Determine sub-discipline from explicit sub cue first (if present), else whole text
  const subDiscipline = matchSubDisciplineFromText(
    subCue || descCue || input,
    disciplineId,
    subDisciplinesMap,
    subCue || undefined
  );

  // Clean raw defect text by stripping structured prefixes if descCue wasn't matched directly
  let rawDefectText = descCue;
  if (!rawDefectText) {
    rawDefectText = input
      .replace(/(?:^|[\s،,.])(?:و\s*)?(?:ال)?(?:بند(?!\s+الفرع[يى])(?:\s+الرئيس[يى])?|تخصص|قسم)\s*(?:هو|هي|:|-)?\s*[^\s،,.]+/i, '')
      .replace(/(?:^|[\s،,.])(?:و\s*)?(?:ال)?(?:بند\s+الفرع[يى]|فرع[يى]|نوع\s+البند)\s*(?:هو|هي|:|-)?\s*[^\s،,.]+/i, '')
      .replace(/(?:^|[\s،,.])(?:و\s*)?(?:ال)?(?:منطق[ةه]|قطاع|موقع|مكان)\s*(?:هو|هي|:|-)?\s*[^\s،,.]+/i, '')
      .replace(/^(?:و|\s|،|,|\.)+/, '')
      .trim();
  }
  if (!rawDefectText) {
    rawDefectText = input;
  }

  const formalDescription =
    formatColloquialToFormalArabic(rawDefectText) ||
    'ملاحظة موقعية تستلزم المعاينة والمعالجة طبقاً للمواصفات الهندسية المعتمدة.';

  const cleanTitleBase = formalDescription.replace(/[.!?؟]+$/, '').trim();
  const title =
    cleanTitleBase.length <= 58
      ? cleanTitleBase
      : `${cleanTitleBase.slice(0, 55).trim()}...`;

  return {
    title,
    formalDescription,
    rawDefectText,
    disciplineCode,
    disciplineId,
    subDiscipline,
    locationZone,
    hasExplicitCues,
  };
}
