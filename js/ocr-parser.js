const OCR = (() => {
  const PATIENT_GROUPS = ['مجاني', 'التأمين', 'نفقة الدولة'];
  const PATIENT_MEALS = ['فطار', 'غداء', 'عشاء'];
  const PATIENT_DEPTS = ['اعتيادي', 'درن و عالى', 'صدر', 'ضغط', 'سكرى', 'كبدى', 'ت سكرى', 'كلوي', 'سوائل', 'رايل', 'رايل ت', 'سهل البلع', 'كلوي سكرى', 'حمي', 'شهور', '١ : ٢', '٢ : ٤', '٤ : ٨', '٨ : ١٢', 'مراهق', 'أخرى'];
  const WORKER_MEALS = ['فطار', 'غداء', 'عشاء'];
  const WORKER_DEPTS = ['أطباء', 'تمريض', 'عمال', 'معمل', 'بنك الدم', 'كاتب استقبال', 'تخدير', 'ماكينة', 'طوارئ', 'صيدلي طوارئ', 'صيانة', 'أشعة', 'عمال غاز'];
  const DIALYSIS_ROWS = ['نفقة دولة', 'تأمين صحي'];
  const DIALYSIS_SHIFTS = ['الشفت الأول', 'الشفت الثاني', 'الشفت الثالث'];
  const CATEGORY_ROWS = ['العدد', 'صف2'];
  const CATEGORY_DEPTS = ['بلهارسيا', 'ناقلات', 'ملاريا', 'وحدات', 'أشعة'];
  const MILK_ROWS = ['صف1', 'صف2'];
  const MILK_COLS = ['مغسلة', 'تعقيم', 'الأشعة', 'الإجمالي'];
  const TOTAL_KEY = 'العدد الإجمالي';
  const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  function normalizeDigits(s) {
    return String(s ?? '')
      .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0));
  }

  function normalizeWord(s) {
    return normalizeDigits(s)
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/ء/g, '')
      .replace(/[^\p{L}\p{N}_]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const nw = normalizeWord;

  const SEC = {
    milk: [nw('لبن تعقيم'), nw('لبن')].filter(Boolean),
    dialysis: [nw('الغسيل الكلوي'), nw('الغسيل')].filter(Boolean),
    category: [nw('الفئة'), nw('بلهارسيا'), nw('ناقلات'), nw('ملاريا')].filter(Boolean),
    workers: [nw('العاملين'), nw('أطباء'), nw('تمريض')].filter(Boolean),
    patients: [nw('المرضى'), nw('المرضي'), nw('أنواع الوجبات المنصرفة'), nw('اعتيادي'), nw('درن')].filter(Boolean)
  };

  const GROUP_ALIASES = {
    'مجاني': [nw('مجاني'), nw('المجاني'), nw('مجانى')].filter(Boolean),
    'التأمين': [nw('التأمين'), nw('تأمين'), nw('التامين')].filter(Boolean),
    'نفقة الدولة': [nw('نفقة الدولة'), nw('نفقة دولة'), nw('نفقه الدولة'), nw('نفقة')].filter(Boolean)
  };

  const MEAL_ALIASES = {
    'فطار': [nw('فطار'), nw('الفطار'), nw('فطور')].filter(Boolean),
    'غداء': [nw('غداء'), nw('الغداء'), nw('غذاء'), nw('الغذاء'), nw('غدا')].filter(Boolean),
    'عشاء': [nw('عشاء'), nw('العشاء'), nw('عشا')].filter(Boolean)
  };

  const DIALYSIS_ALIASES = {
    'نفقة دولة': [nw('نفقة دولة'), nw('نفقه دولة'), nw('نفقة'), nw('دولة')].filter(Boolean),
    'تأمين صحي': [nw('تأمين صحي'), nw('تامين صحي'), nw('تأمين'), nw('تامين')].filter(Boolean)
  };

  const CATEGORY_ROW_ALIASES = {
    'العدد': [nw('العدد')].filter(Boolean),
    'صف2': [nw('صف2'), nw('صف 2'), nw('صف الثاني'), nw('صف الثانى'), nw('الصف الثاني'), nw('الصف الثانى'), nw('الثاني'), nw('الثانى'), nw('ثاني')].filter(Boolean)
  };

  const MILK_ROW_ALIASES = {
    'صف1': [nw('صف1'), nw('صف 1'), nw('صف الاول'), nw('صف الأول'), nw('الصف الاول'), nw('الصف الأول'), nw('الاول'), nw('الأول'), nw('اول'), nw('أول')].filter(Boolean),
    'صف2': [nw('صف2'), nw('صف 2'), nw('صف الثاني'), nw('صف الثانى'), nw('الصف الثاني'), nw('الصف الثانى'), nw('الثاني'), nw('الثانى'), nw('ثاني')].filter(Boolean)
  };

  const WEEKDAY_MAP = WEEKDAYS.map(d => [d, nw(d)]);
  const NOISE_PHRASES = ['محضر', 'استلام', 'اصناف', 'الاغذيه', 'المورده', 'لتجهيز', 'اللجنه', 'رئيس', 'المدير', 'الوزاره', 'المستشفي', 'التوقيع', 'ملاحظه', 'فاتوره'].map(nw);

  const BASE_NUM_WORDS = {
    'صفر': 0,
    'واحد': 1, 'واحده': 1, 'احد': 1, 'احدي': 1, 'واحدي': 1,
    'اثنان': 2, 'اثنين': 2, 'اتنين': 2, 'اثنتين': 2, 'اثنتا': 2, 'اثنتي': 2, 'اثنا': 2, 'اثني': 2,
    'ثلاثه': 3, 'ثلاث': 3,
    'اربعه': 4, 'اربع': 4,
    'خمسه': 5, 'خمس': 5,
    'سته': 6, 'ست': 6,
    'سبعه': 7, 'سبع': 7,
    'ثمانيه': 8, 'ثمان': 8,
    'تسعه': 9, 'تسع': 9,
    'عشره': 10, 'عشر': 10,
    'عشرون': 20, 'عشرين': 20,
    'ثلاثون': 30, 'ثلاثين': 30,
    'اربعون': 40, 'اربعين': 40,
    'خمسون': 50, 'خمسين': 50,
    'ستون': 60, 'ستين': 60,
    'سبعون': 70, 'سبعين': 70,
    'ثمانون': 80, 'ثمانين': 80,
    'تسعون': 90, 'تسعين': 90,
    'ميه': 100, 'مايه': 100,
    'ميتان': 200, 'ميتين': 200, 'مايتان': 200, 'مايتين': 200
  };

  const HUNDRED_PREFIXES = {
    'ثلاث': 300, 'اربعه': 400, 'اربع': 400, 'خمسه': 500, 'خمس': 500,
    'سته': 600, 'ست': 600, 'سبعه': 700, 'سبع': 700, 'ثمانيه': 800, 'ثمان': 800,
    'تسعه': 900, 'تسع': 900
  };

  function stripPrefix(token) {
    return token.startsWith('و') && token.length > 1 ? token.slice(1) : token;
  }

  function stripArticle(token) {
    return token.startsWith('ال') && token.length > 2 ? token.slice(2) : token;
  }

  function tokenMatches(t, b) {
    if (t === b) return true;
    const bCore = stripArticle(b);
    if (stripArticle(t) === bCore) return true;
    if (t.startsWith('و') && t.length > 2) {
      const rest = t.slice(1);
      if (t === 'واحد' && bCore === 'احد') return false;
      if (rest === b || stripArticle(rest) === bCore) return true;
    }
    return false;
  }

  function hasPhrase(norm, phrase) {
    if (!norm || !phrase) return false;
    const a = norm.split(' ');
    const b = phrase.split(' ');
    for (let i = 0; i <= a.length - b.length; i++) {
      let ok = true;
      for (let j = 0; j < b.length; j++) {
        if (!tokenMatches(a[i + j], b[j])) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    return false;
  }

  function hasAnyPhrase(norm, list) {
    return list.some(p => hasPhrase(norm, p));
  }

  function detectSection(norm) {
    if (!norm) return '';
    if ((norm.includes('المرضى') || norm.includes('المرضي')) && norm.includes('العاملين')) return '';
    if (hasPhrase(norm, nw('لبن')) || (hasPhrase(norm, nw('مغسلة')) && hasPhrase(norm, nw('تعقيم')))) return 'milk';
    if (hasAnyPhrase(norm, SEC.dialysis)) return 'dialysis';
    if (hasPhrase(norm, nw('الفئة')) || hasAnyPhrase(norm, [nw('بلهارسيا'), nw('ناقلات'), nw('ملاريا')])) return 'category';
    if (hasPhrase(norm, nw('العاملين')) || (hasPhrase(norm, nw('أطباء')) && hasPhrase(norm, nw('تمريض'))) || hasPhrase(norm, nw('بنك الدم'))) return 'workers';
    if (hasAnyPhrase(norm, SEC.patients)) return 'patients';
    return '';
  }

  function stripRowLabel(line, section) {
    if (section !== 'milk' && section !== 'category') return line;
    return String(line || '')
      .replace(/(?:^|\s)(?:ال)?صف\s*(?:[12]|الاول[ىي]?|الأول[ىي]?|اول[ىي]?|أول[ىي]?|الثاني[ةه]?|الثانى|ثاني[ةه]?)(?=\s|$)/gu, ' ')
      .replace(/(?:^|\s)العدد(?=\s|$)/gu, ' ');
  }

  function detectAlias(norm, table) {
    for (const [key, aliases] of Object.entries(table)) {
      if (hasAnyPhrase(norm, aliases)) return key;
    }
    return '';
  }

  function detectWeekday(norm) {
    for (const [canonical, normalized] of WEEKDAY_MAP) {
      if (hasPhrase(norm, normalized)) return canonical;
    }
    return '';
  }

  function isNoise(norm) {
    return hasAnyPhrase(norm, NOISE_PHRASES);
  }

  function lookupExactNumberWord(token) {
    if (!token) return undefined;
    if (Object.prototype.hasOwnProperty.call(BASE_NUM_WORDS, token)) return BASE_NUM_WORDS[token];
    for (const [prefix, value] of Object.entries(HUNDRED_PREFIXES)) {
      if (token === prefix || token === prefix + 'ه') continue;
      if (token.startsWith(prefix)) {
        const rest = token.slice(prefix.length);
        if (rest === 'مايه' || rest === 'ميه' || rest === 'مائه') return value;
      }
    }
    return undefined;
  }

  function lookupNumberToken(token) {
    if (!token) return undefined;
    if (token === '_') return null;
    if (/^\d+$/.test(token)) return String(Number(token));
    const exact = lookupExactNumberWord(token);
    if (exact !== undefined) return exact;
    const core = stripPrefix(token);
    if (core !== token) return lookupExactNumberWord(core);
    return undefined;
  }

  function lookupWordFlexible(token) {
    if (!token) return undefined;
    const exact = lookupExactNumberWord(token);
    if (exact !== undefined) return exact;
    const stripped = stripArticle(token);
    if (stripped !== token) return lookupExactNumberWord(stripped);
    return undefined;
  }

  function parseValueAtom(rawToken) {
    if (/^[_\/\-—–.]+$/.test(rawToken)) return { kind: 'placeholder' };
    const token = normalizeWord(rawToken);
    if (!token) return null;
    if (token === 'و') return { kind: 'conj' };
    if (/^\d+$/.test(token)) return { kind: 'digit', value: Number(token) };
    const exact = lookupWordFlexible(token);
    if (exact !== undefined) return { kind: 'word', value: exact, conjoined: false, teen: token === 'عشر' || stripArticle(token) === 'عشر' };
    if (token.startsWith('و') && token.length > 1) {
      const strippedToken = token.slice(1);
      const stripped = lookupWordFlexible(strippedToken);
      if (stripped !== undefined) {
        const core = stripArticle(strippedToken);
        return { kind: 'word', value: stripped, conjoined: true, teen: core === 'عشر' };
      }
    }
    return null;
  }

  function parseWordNumber(atoms, start) {
    const first = atoms[start];
    if (!first || first.kind !== 'word') return null;
    const value = first.value;
    const nextIndex = start + 1;
    const next = atoms[nextIndex];
    if (!next || next.kind !== 'word') return { value, next: nextIndex };
    const nv = next.value;

    if (value >= 1 && value <= 9) {
      if (nv === 10 && next.teen) return { value: value + 10, next: nextIndex + 1 };
      if (nv >= 20 && nv <= 90 && nv % 10 === 0 && next.conjoined) {
        return { value: value + nv, next: nextIndex + 1 };
      }
    } else if (value >= 20 && value <= 90 && value % 10 === 0) {
      if (nv >= 1 && nv <= 9 && next.conjoined) return { value: value + nv, next: nextIndex + 1 };
    } else if (value >= 100 && value % 100 === 0) {
      if (nv >= 1 && nv < 100 && next.conjoined) {
        const rest = parseWordNumber(atoms, nextIndex);
        if (rest && rest.value < 100) return { value: value + rest.value, next: rest.next };
      }
    }
    return { value, next: nextIndex };
  }

  function parseValueTokens(line) {
    const rawTokens = normalizeDigits(String(line || ''))
      .replace(/\d+\s*[:\-]\s*\d+/g, ' ')
      .trim().split(/\s+/).filter(Boolean);
    const atoms = [];
    let pendingConj = false;
    for (const raw of rawTokens) {
      const atom = parseValueAtom(raw);
      if (!atom) {
        pendingConj = false;
        continue;
      }
      if (atom.kind === 'conj') {
        pendingConj = true;
        continue;
      }
      if (atom.kind === 'word' && pendingConj) atom.conjoined = true;
      pendingConj = false;
      atoms.push(atom);
    }

    const values = [];
    for (let i = 0; i < atoms.length; i++) {
      const atom = atoms[i];
      if (atom.kind === 'placeholder') {
        values.push(null);
        continue;
      }
      if (atom.kind === 'digit') {
        values.push(String(atom.value));
        continue;
      }
      const parsed = parseWordNumber(atoms, i);
      values.push(String(parsed.value));
      i = parsed.next - 1;
    }
    return values;
  }

  function hasAnyValue(values) {
    return values.some(v => v !== null && v !== undefined && v !== '');
  }

  function mapValuesFrom(target, cols, values, start = 0) {
    let idx = start;
    for (let i = 0; i < values.length && idx < cols.length; i++, idx++) {
      const v = values[i];
      if (v !== null && v !== undefined && v !== '') target[cols[idx]] = v;
    }
    return idx;
  }

  function shouldContinueRow(target, consumed, values, colsLen) {
    if (!target || consumed <= 0) return false;
    if (consumed >= colsLen) return false;
    const remaining = colsLen - consumed;
    if (values.length > remaining) return false;
    if (colsLen <= 5) return true;
    if (consumed >= colsLen / 2 || values.length >= colsLen / 2) return true;
    return consumed + values.length === colsLen;
  }

  function nextUnfilledRow(dataMap, rows, cols) {
    for (const row of rows) {
      if (!hasRowValues(dataMap[row], cols)) return row;
    }
    return '';
  }

  function nextUnfilledMeal(dataMap, meals, cols, afterMeal) {
    const start = afterMeal ? meals.indexOf(afterMeal) + 1 : 0;
    for (let i = start; i < meals.length; i++) {
      if (!hasRowValues(dataMap[meals[i]], cols)) return meals[i];
    }
    if (afterMeal) {
      for (let i = 0; i < start - 1; i++) {
        if (!hasRowValues(dataMap[meals[i]], cols)) return meals[i];
      }
    }
    return '';
  }

  function groupForMeal(data, meal, afterGroup) {
    const start = afterGroup ? PATIENT_GROUPS.indexOf(afterGroup) + 1 : 0;
    for (let i = start; i < PATIENT_GROUPS.length; i++) {
      const group = PATIENT_GROUPS[i];
      if (!hasRowValues(data.patients[group]?.[meal], PATIENT_DEPTS)) return group;
    }
    return '';
  }

  function nextUnfilledPatientTarget(data, preferredGroup) {
    const groups = preferredGroup
      ? [preferredGroup, ...PATIENT_GROUPS.filter(g => g !== preferredGroup)]
      : PATIENT_GROUPS;
    for (const group of groups) {
      for (const meal of PATIENT_MEALS) {
        if (!hasRowValues(data.patients[group]?.[meal], PATIENT_DEPTS)) return { group, meal };
      }
    }
    return null;
  }

  function autoMilkTotal(obj) {
    if (!obj) return;
    const has = col => obj[col] !== undefined && obj[col] !== null && obj[col] !== '';
    if (!has(MILK_COLS[0]) || !has(MILK_COLS[1]) || !has(MILK_COLS[2]) || has(MILK_COLS[3])) return;
    const sum = MILK_COLS.slice(0, 3).reduce((s, col) => s + Number(obj[col]), 0);
    if (Number.isFinite(sum)) obj[MILK_COLS[3]] = String(sum);
  }

  function createData() {
    return {
      date: { day: '', month: '', year: '', weekday: '' },
      patients: {},
      workers: {},
      dialysis: {},
      category: {},
      milk: {}
    };
  }

  function parseLines(rawLines) {
    const data = createData();
    const lines = rawLines.map(l => String(l || '').trim()).filter(Boolean);
    let section = '';
    let patientGroup = '';
    let patientMeal = '';
    let patientTotal = false;
    let workerMeal = '';
    let categoryLabel = '';
    let dialysisRow = '';
    let milkRow = '';
    let active = null;

    const resetState = () => {
      patientGroup = '';
      patientMeal = '';
      patientTotal = false;
      workerMeal = '';
      categoryLabel = '';
      dialysisRow = '';
      milkRow = '';
      active = null;
    };

    const writeRow = (target, cols, values, key) => {
      const consumed = mapValuesFrom(target, cols, values, 0);
      if (section === 'milk') autoMilkTotal(target);
      active = consumed < cols.length ? { section, key, target, cols, consumed } : null;
    };

    for (const rawLine of lines) {
      let line = normalizeDigits(rawLine);
      const norm = normalizeWord(line);

      const weekday = detectWeekday(norm);
      if (weekday) data.date.weekday = weekday;

      const ymd = line.match(/(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})/);
      const dmy = line.match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2,4})/);
      if (ymd) {
        data.date.year = ymd[1];
        data.date.month = ymd[2];
        data.date.day = ymd[3];
        line = line.replace(ymd[0], ' ');
      } else if (dmy) {
        data.date.day = dmy[1];
        data.date.month = dmy[2];
        data.date.year = dmy[3].length === 2 ? '20' + dmy[3] : dmy[3];
        line = line.replace(dmy[0], ' ');
      }

      let newSection = detectSection(norm);
      if (!newSection && !section) {
        if (detectAlias(norm, GROUP_ALIASES) || detectAlias(norm, MEAL_ALIASES)) newSection = 'patients';
      }
      if (newSection) {
        if (newSection !== section) resetState();
        section = newSection;
      }

      if (isNoise(norm)) continue;

      let groupSeen = false;
      let mealSeen = false;
      let categorySeen = false;
      let dialysisSeen = false;
      let milkSeen = false;

      if (section === 'patients') {
        if (hasPhrase(norm, nw('العدد الإجمالي')) || hasPhrase(norm, nw('الاجمالي'))) {
          patientTotal = true;
          patientGroup = TOTAL_KEY;
          patientMeal = '';
          active = null;
        } else {
          const group = detectAlias(norm, GROUP_ALIASES);
          if (group) {
            patientGroup = group;
            patientMeal = '';
            patientTotal = false;
            groupSeen = true;
            active = null;
          }
          const meal = detectAlias(norm, MEAL_ALIASES);
          if (meal) {
            patientMeal = meal;
            patientTotal = false;
            mealSeen = true;
            active = null;
          }
        }
      } else if (section === 'workers') {
        const meal = detectAlias(norm, MEAL_ALIASES);
        if (meal) {
          workerMeal = meal;
          mealSeen = true;
          active = null;
        }
      } else if (section === 'category') {
        const row = detectAlias(norm, CATEGORY_ROW_ALIASES);
        if (row) {
          categoryLabel = row;
          categorySeen = true;
          active = null;
        }
      } else if (section === 'dialysis') {
        const row = detectAlias(norm, DIALYSIS_ALIASES);
        if (row) {
          dialysisRow = row;
          dialysisSeen = true;
          active = null;
        }
      } else if (section === 'milk') {
        const row = detectAlias(norm, MILK_ROW_ALIASES);
        if (row) {
          milkRow = row;
          milkSeen = true;
          active = null;
        }
      }

      const valueLine = (section === 'milk' || section === 'category') ? stripRowLabel(line, section) : line;
      const values = parseValueTokens(valueLine);
      if (!values.length || !hasAnyValue(values)) continue;

      const cols = section === 'patients' ? PATIENT_DEPTS
        : section === 'workers' ? WORKER_DEPTS
        : section === 'dialysis' ? DIALYSIS_SHIFTS
        : section === 'category' ? CATEGORY_DEPTS
        : section === 'milk' ? MILK_COLS
        : null;
      if (!cols) continue;

      if (active && active.section === section && active.consumed > 0 &&
          shouldContinueRow(active.target, active.consumed, values, cols.length)) {
        const consumed = mapValuesFrom(active.target, cols, values, active.consumed);
        if (section === 'milk') autoMilkTotal(active.target);
        active = consumed < cols.length ? { ...active, consumed } : null;
        continue;
      }
      if (active && active.section === section) active = null;

      if (section === 'patients') {
        if (patientTotal) {
          data.patients[TOTAL_KEY] = data.patients[TOTAL_KEY] || {};
          writeRow(data.patients[TOTAL_KEY], PATIENT_DEPTS, values, TOTAL_KEY);
          continue;
        }

        let group = patientGroup;
        let meal = patientMeal;

        if (group && meal) {
          if (!groupSeen && hasRowValues(data.patients[group]?.[meal], PATIENT_DEPTS)) {
            const alt = groupForMeal(data, meal, group) || groupForMeal(data, meal);
            if (!alt) continue;
            group = alt;
            patientGroup = alt;
          }
        } else if (group && !meal) {
          meal = nextUnfilledMeal(data.patients[group] || {}, PATIENT_MEALS, PATIENT_DEPTS);
          if (!meal) {
            const next = nextUnfilledPatientTarget(data, group);
            if (!next) continue;
            group = next.group;
            meal = next.meal;
            patientGroup = group;
          }
        } else if (!group && meal) {
          group = groupForMeal(data, meal) || '';
          if (!group) {
            const next = nextUnfilledPatientTarget(data);
            if (!next) continue;
            group = next.group;
            meal = next.meal;
            patientGroup = group;
          } else {
            patientGroup = group;
          }
        } else {
          const next = nextUnfilledPatientTarget(data);
          if (!next) continue;
          group = next.group;
          meal = next.meal;
          patientGroup = group;
        }

        data.patients[group] = data.patients[group] || {};
        data.patients[group][meal] = data.patients[group][meal] || {};
        writeRow(data.patients[group][meal], PATIENT_DEPTS, values, `${group}\u0000${meal}`);
        patientMeal = '';
      } else if (section === 'workers') {
        let meal = '';
        if (workerMeal && (mealSeen || !hasRowValues(data.workers[workerMeal], WORKER_DEPTS))) {
          meal = workerMeal;
        } else {
          meal = nextUnfilledMeal(data.workers, WORKER_MEALS, WORKER_DEPTS, workerMeal);
        }
        if (!meal) continue;
        data.workers[meal] = data.workers[meal] || {};
        writeRow(data.workers[meal], WORKER_DEPTS, values, meal);
        workerMeal = '';
      } else if (section === 'dialysis') {
        let row = '';
        if (dialysisSeen && dialysisRow) row = dialysisRow;
        else if (dialysisRow && !hasRowValues(data.dialysis[dialysisRow], DIALYSIS_SHIFTS)) row = dialysisRow;
        else row = nextUnfilledRow(data.dialysis, DIALYSIS_ROWS, DIALYSIS_SHIFTS);
        if (!row) continue;
        data.dialysis[row] = data.dialysis[row] || {};
        writeRow(data.dialysis[row], DIALYSIS_SHIFTS, values, row);
        dialysisRow = '';
      } else if (section === 'category') {
        let row = '';
        if (categorySeen && categoryLabel) row = categoryLabel;
        else if (categoryLabel && !hasRowValues(data.category[categoryLabel], CATEGORY_DEPTS)) row = categoryLabel;
        else row = nextUnfilledRow(data.category, CATEGORY_ROWS, CATEGORY_DEPTS);
        if (!row) continue;
        data.category[row] = data.category[row] || {};
        writeRow(data.category[row], CATEGORY_DEPTS, values, row);
        categoryLabel = '';
      } else if (section === 'milk') {
        let row = '';
        if (milkSeen && milkRow) row = milkRow;
        else if (milkRow && !hasRowValues(data.milk[milkRow], MILK_COLS)) row = milkRow;
        else row = nextUnfilledRow(data.milk, MILK_ROWS, MILK_COLS);
        if (!row) continue;
        data.milk[row] = data.milk[row] || {};
        writeRow(data.milk[row], MILK_COLS, values, row);
        milkRow = '';
      }
    }
    return data;
  }

  function parse(text) {
    return parseLines(String(text || '').split(/\r?\n/));
  }

  function hasRowValues(obj, cols) {
    return !!obj && cols.some(c => obj[c] !== undefined && obj[c] !== null && obj[c] !== '');
  }

  function rowLine(cols, obj) {
    return cols.map(c => {
      const v = obj && obj[c];
      return v === undefined || v === null || v === '' ? '_' : String(v);
    }).join(' ');
  }

  function serializeData(data) {
    const lines = [];
    const d = data.date || {};
    const dateText = [d.day, d.month, d.year].every(Boolean) ? `${d.day}/${d.month}/${d.year}` : '';
    const dateLine = [d.weekday, dateText].filter(Boolean).join(' ');
    if (dateLine) lines.push(dateLine);

    let anyPatients = false;
    for (const group of PATIENT_GROUPS) {
      for (const meal of PATIENT_MEALS) {
        if (hasRowValues(data.patients[group]?.[meal], PATIENT_DEPTS)) anyPatients = true;
      }
    }
    if (hasRowValues(data.patients[TOTAL_KEY], PATIENT_DEPTS)) anyPatients = true;
    if (anyPatients) lines.push('المرضى');
    for (const group of PATIENT_GROUPS) {
      const rows = [];
      for (const meal of PATIENT_MEALS) {
        const obj = data.patients[group]?.[meal];
        if (hasRowValues(obj, PATIENT_DEPTS)) rows.push([meal, obj]);
      }
      if (!rows.length) continue;
      lines.push(group);
      for (const [meal, obj] of rows) lines.push(meal, rowLine(PATIENT_DEPTS, obj));
    }
    if (hasRowValues(data.patients[TOTAL_KEY], PATIENT_DEPTS)) {
      lines.push(TOTAL_KEY, rowLine(PATIENT_DEPTS, data.patients[TOTAL_KEY]));
    }

    const anyWorkers = WORKER_MEALS.some(m => hasRowValues(data.workers[m], WORKER_DEPTS));
    if (anyWorkers) lines.push('العاملين');
    for (const meal of WORKER_MEALS) {
      const obj = data.workers[meal];
      if (!hasRowValues(obj, WORKER_DEPTS)) continue;
      lines.push(meal, rowLine(WORKER_DEPTS, obj));
    }

    if (DIALYSIS_ROWS.some(r => hasRowValues(data.dialysis[r], DIALYSIS_SHIFTS))) {
      lines.push('الغسيل الكلوي');
      for (const row of DIALYSIS_ROWS) {
        if (!hasRowValues(data.dialysis[row], DIALYSIS_SHIFTS)) continue;
        lines.push(row, rowLine(DIALYSIS_SHIFTS, data.dialysis[row]));
      }
    }

    if (CATEGORY_ROWS.some(r => hasRowValues(data.category[r], CATEGORY_DEPTS))) {
      lines.push('الفئة');
      for (const row of CATEGORY_ROWS) {
        if (!hasRowValues(data.category[row], CATEGORY_DEPTS)) continue;
        lines.push(row, rowLine(CATEGORY_DEPTS, data.category[row]));
      }
    }

    if (MILK_ROWS.some(r => hasRowValues(data.milk[r], MILK_COLS))) {
      lines.push('لبن تعقيم');
      for (const row of MILK_ROWS) {
        if (!hasRowValues(data.milk[row], MILK_COLS)) continue;
        lines.push(row, rowLine(MILK_COLS, data.milk[row]));
      }
    }

    return lines.join('\n');
  }

  function dataScore(data) {
    if (!data) return 0;
    let score = 0;
    const count = obj => obj ? Object.values(obj).filter(v => v !== undefined && v !== null && v !== '').length : 0;
    for (const group of PATIENT_GROUPS) for (const meal of PATIENT_MEALS) score += count(data.patients[group]?.[meal]);
    score += count(data.patients[TOTAL_KEY]);
    for (const meal of WORKER_MEALS) score += count(data.workers[meal]);
    for (const row of DIALYSIS_ROWS) score += count(data.dialysis[row]);
    for (const row of CATEGORY_ROWS) score += count(data.category[row]);
    for (const row of MILK_ROWS) score += count(data.milk[row]);
    const d = data.date || {};
    if (d.day) score++;
    if (d.month) score++;
    if (d.year) score++;
    if (d.weekday) score++;
    return score;
  }

  function hasData(data) {
    return dataScore(data) > 0;
  }

  function canonicalize(text) {
    const data = parseLines(String(text || '').split(/\r?\n/));
    if (!hasData(data)) {
      return String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).join('\n');
    }
    return serializeData(data);
  }

  function normalizeWordBox(w) {
    if (!w || !w.text) return null;
    const text = String(w.text).trim();
    if (!text) return null;
    const b = w.bbox || {};
    const rawX0 = w.x0 ?? b.x0;
    const rawY0 = w.y0 ?? b.y0;
    const rawX1 = w.x1 ?? b.x1;
    const rawY1 = w.y1 ?? b.y1;
    const hasBox = rawX0 !== undefined && rawY0 !== undefined;
    const x0 = Number(rawX0 ?? 0);
    const y0 = Number(rawY0 ?? 0);
    const x1 = Number(rawX1 ?? x0);
    const y1 = Number(rawY1 ?? y0);
    return { text, x0, y0, x1, y1, yc: (y0 + y1) / 2, h: Math.max(1, y1 - y0), hasBox };
  }

  function collectStructuredLines(data) {
    const out = [];
    function pushLine(line) {
      if (!line || !Array.isArray(line.words) || !line.words.length) return;
      const words = line.words.map(normalizeWordBox).filter(Boolean);
      if (!words.length) return;
      const b = line.bbox || {};
      const y0 = Number(line.y0 ?? b.y0 ?? Math.min(...words.map(w => w.y0)));
      const y1 = Number(line.y1 ?? b.y1 ?? Math.max(...words.map(w => w.y1)));
      out.push({ words, yc: (y0 + y1) / 2 });
    }
    function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node.lines)) {
        node.lines.forEach(pushLine);
        return;
      }
      if (Array.isArray(node.paragraphs)) {
        node.paragraphs.forEach(walk);
        return;
      }
      if (Array.isArray(node.blocks)) {
        node.blocks.forEach(walk);
        return;
      }
      if (Array.isArray(node.words) && node.words.length) pushLine(node);
    }
    if (data && Array.isArray(data.lines)) data.lines.forEach(pushLine);
    else if (data && Array.isArray(data.blocks)) data.blocks.forEach(walk);
    else if (data && Array.isArray(data.paragraphs)) data.paragraphs.forEach(walk);
    return out;
  }

  function collectStructuredWords(data) {
    const words = [];
    function add(list) {
      if (!Array.isArray(list)) return;
      list.forEach(w => {
        const box = normalizeWordBox(w);
        if (box) words.push(box);
      });
    }
    function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node.lines)) {
        node.lines.forEach(line => add(line && line.words));
        return;
      }
      if (Array.isArray(node.paragraphs)) {
        node.paragraphs.forEach(walk);
        return;
      }
      if (Array.isArray(node.blocks)) {
        node.blocks.forEach(walk);
        return;
      }
      if (Array.isArray(node.words)) add(node.words);
    }
    if (data && Array.isArray(data.lines)) data.lines.forEach(line => add(line && line.words));
    else if (data && Array.isArray(data.blocks)) data.blocks.forEach(walk);
    else if (data && Array.isArray(data.paragraphs)) data.paragraphs.forEach(walk);
    else if (data && Array.isArray(data.words)) add(data.words);
    return words;
  }

  function parseTsvWords(tsv) {
    const words = [];
    const lines = String(tsv || '').split(/\r?\n/).slice(1);
    for (const raw of lines) {
      if (!raw.trim()) continue;
      const cols = raw.split('\t');
      if (cols.length < 12) continue;
      const text = cols.slice(11).join('\t').trim();
      if (!text) continue;
      const left = Number(cols[6]), top = Number(cols[7]), width = Number(cols[8]), height = Number(cols[9]);
      const box = normalizeWordBox({ text, x0: left, y0: top, x1: left + width, y1: top + height });
      if (box) words.push(box);
    }
    return words;
  }

  function groupFlatWords(words) {
    const ws = words.map(normalizeWordBox).filter(Boolean);
    if (!ws.length) return [];
    const hs = ws.map(w => w.h).sort((a, b) => a - b);
    const med = hs[Math.floor(hs.length / 2)] || 20;
    const tol = Math.max(8, med * 0.6);
    ws.sort((a, b) => a.yc - b.yc || b.x0 - a.x0);
    const rows = [];
    for (const w of ws) {
      let row = rows.find(r => Math.abs(r.yc - w.yc) <= tol);
      if (!row) {
        row = { words: [], yc: w.yc };
        rows.push(row);
      }
      row.words.push(w);
    }
    rows.sort((a, b) => a.yc - b.yc);
    return rows;
  }

  function wordsToTextLines(data, fallbackWords) {
    let words = collectStructuredWords(data);
    if (!words.length && data && typeof data.tsv === 'string') words = parseTsvWords(data.tsv);
    if (!words.length && Array.isArray(fallbackWords)) words = fallbackWords.map(normalizeWordBox).filter(Boolean);
    let lineObjs;
    if (words.length && words.some(w => w.hasBox)) lineObjs = groupFlatWords(words);
    else lineObjs = collectStructuredLines(data);
    if (!lineObjs.length && words.length) lineObjs = groupFlatWords(words);
    return lineObjs.map(line => {
      const lineWords = line.words.slice().sort((a, b) => b.x0 - a.x0);
      return lineWords.map(w => w.text).join(' ');
    }).filter(Boolean);
  }

  function formatRecognizedResult(data, rawText) {
    const raw = rawText != null ? rawText : (data && data.text) || '';
    const structuredLines = wordsToTextLines(data, data && data.words);
    const structuredParsed = structuredLines.length ? parseLines(structuredLines) : null;
    const rawParsed = parseLines(String(raw || '').split(/\r?\n/));
    const best = dataScore(structuredParsed) >= dataScore(rawParsed) ? structuredParsed : rawParsed;
    if (best && hasData(best)) return serializeData(best);
    return String(raw || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).join('\n');
  }

  return {
    PATIENT_GROUPS, PATIENT_MEALS, PATIENT_DEPTS,
    WORKER_MEALS, WORKER_DEPTS,
    DIALYSIS_ROWS, DIALYSIS_SHIFTS,
    CATEGORY_ROWS, CATEGORY_DEPTS,
    MILK_ROWS, MILK_COLS,
    TOTAL_KEY, WEEKDAYS,
    normalizeDigits, normalizeWord,
    parse, parseLines, serializeData, canonicalize, formatRecognizedResult
  };
})();

globalThis.OCR = OCR;
