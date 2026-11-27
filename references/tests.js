#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

// ─── Load canonical production core (single source of truth) ───────────────
const core = require('../scripts/lib/vacancy-core');
const window = { ...core };

// ─── Synthetic test profile fixture ────────────────────────────────────────
const PROFILE = {
  job_title: "системный аналитик",
  keywords: [
    "системный аналитик", "system analyst", "systems analyst",
    "product analyst", "продуктовый аналитик",
    "бизнес-системный аналитик", "fullstack analyst", "фулстек аналитик",
    "аналитик данных", "data analyst"
  ],
  experience_level: "senior",
  geo_exclusions: ["RU-only"],
  role_exclusions: ["QA", "тестировщик", "DevOps", "разработчик", "программист", "frontend", "backend"],
  user_blockers_global: ["1С", "1C", "SAP"],
  user_blockers_tech: [
    "1С", "1C", "SAP",
    "Oracle APEX", "Bitrix", "Битрикс",
    "геймдев", "game dev", "gamedev"
  ]
};

// ─── Helpers ─────────────────────────────────────────────────────────────────
const PASS = true, FAIL = false;

function makeVac(overrides = {}) {
  return {
    employment: { id: 'full' },
    ...overrides
  };
}

function run(id, scenario, name, desc, vacOverrides, expectedPass, expectedReasonPrefix, notes, extraCheck) {
  const vac = makeVac(vacOverrides);
  const result = window.filterFull(name, desc, vac, PROFILE);
  const passOk = result.pass === expectedPass;
  const reasonOk = expectedReasonPrefix
    ? (result.reason || '').startsWith(expectedReasonPrefix)
    : true;
  const extraOk = extraCheck ? extraCheck(result) : true;
  const ok = passOk && reasonOk && extraOk;
  const extraNote = (!extraOk && extraCheck) ? ' [extra-check failed]' : '';
  return { id, scenario, name, expected: expectedPass, got: result.pass, reason: result.reason || '', expectedReason: expectedReasonPrefix || '', ok, notes: notes + extraNote };
}

// ─── TEST CASES ──────────────────────────────────────────────────────────────
// Format: run(id, scenario, title, desc, vacOverrides, expectedPass, expectedReasonPrefix, notes)

const tests = [

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 1: Нормальная подходящая вакансия (должна пройти)
  // ══════════════════════════════════════════════════════════════════
  run('T-01', 'pass-normal',
    'Системный аналитик',
    `Требования:
Опыт работы системным аналитиком от 3 лет.
Знание UML, BPMN, REST API.
Опыт написания технических заданий.

Обязанности:
Анализ бизнес-требований, написание спецификаций.`,
    {}, PASS, '', 'Нормальная вакансия системного аналитика — должна пройти'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 2: Роль не совпадает (role-mismatch)
  // ══════════════════════════════════════════════════════════════════
  run('T-02', 'role-mismatch',
    'Frontend разработчик React',
    `Требования:
Опыт работы с React от 2 лет.
Знание TypeScript.`,
    {}, FAIL, 'role-excluded:разработчик', '"разработчик" в role_exclusions — отклоняется до role-match'),

  run('T-03', 'role-mismatch',
    'Менеджер по продажам',
    'Активные продажи, работа с клиентами.',
    {}, FAIL, 'role-mismatch', 'Менеджер по продажам — не аналитик'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 3: Junior/стажёр (должен отклониться)
  // ══════════════════════════════════════════════════════════════════
  run('T-04', 'junior-title',
    'Junior системный аналитик',
    `Требования:
Опыт от 0 лет. Готовы обучать.`,
    {}, FAIL, 'junior', 'Junior в заголовке — должен отклониться'),

  // FIX BUG-C: intern/junior/trainee checks now run BEFORE keyword-match
  run('T-05', 'intern-title',
    'Стажёр-аналитик',
    'Стажировка для студентов и выпускников.',
    {}, FAIL, 'intern', 'Стажёр в заголовке — должен отклониться по intern'),

  // FIX BUG-C: «Младший аналитик» теперь ловится junior-check до keyword-match
  run('T-06', 'junior-title-2',
    'Младший аналитик',
    `Требования: опыт от 1 года.`,
    {}, FAIL, 'junior', 'Младший аналитик — должен отклониться по junior'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 4: Probation (стажировка в hh.ru employment type)
  // ══════════════════════════════════════════════════════════════════
  run('T-07', 'probation-hh',
    'Системный аналитик',
    'Анализ требований, документация.',
    { employment: { id: 'probation' } }, FAIL, 'probation-hh',
    'employment.id=probation — специальный тип занятости hh.ru'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 5: Глобальный блокер 1С в заголовке
  // ══════════════════════════════════════════════════════════════════
  run('T-08', 'blocker-global-title',
    'Системный аналитик 1С',
    `Требования:
Опыт работы с 1С: Предприятие обязателен.`,
    {}, FAIL, 'blocker-global:', '1С в заголовке — глобальный блокер'),

  run('T-09', 'blocker-global-desc',
    'Системный аналитик',
    `Требования:
Знание конфигураций 1С: Предприятие.
Опыт написания ТЗ для 1С.`,
    {}, FAIL, 'blocker-global:', '1С в описании — глобальный блокер должен сработать'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 6: BUG #1 — 1С в описании должен блокировать,
  // НО только если это слово "1С", а не часть другого слова.
  // Проверяем wordRe-поведение на "1С".
  // ══════════════════════════════════════════════════════════════════
  // BUG-NOTE: T-10 был написан с ошибочным ожиданием.
  // «Р1С» в тексте не матчит, НО «не 1С-предприятие» — тоже в тексте,
  // и wordRe('1С') матчит там «1С» после пробела.
  // Таким образом, тест изначально некорректно составлен — надо убрать «не 1С» из текста.
  run('T-10', 'bug1-1c-boundary',
    'Системный аналитик',
    `Требования:
Опыт работы с системами класса ERP.
Знание: Р1С (ресурсное планирование). Работа с системами учёта.`,
    // «Р1С» без упоминания «1С» отдельно — wordRe('1С') не должен матчить
    // т.к. «Р» перед «1С» — буква/цифра, т.е. не граница слова
    {}, PASS, '', 'BUG#1 диагностика (исправлено): "Р1С" (только) не должно быть блокером'),

  run('T-11', 'bug1-1c-in-requirements',
    'Системный аналитик',
    `О компании:
Крупный ритейлер, 500+ сотрудников.

Требования:
Опыт работы с 1С: Управление торговлей обязателен.

Условия:
Удалённая работа, полный день.`,
    // 1С в блоке требований — ДОЛЖЕН быть заблокирован глобальным блокером
    {}, FAIL, 'blocker-global:', 'BUG#1: 1С в блоке требований — глобальный блокер'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 7: Технический блокер только в требованиях
  // ══════════════════════════════════════════════════════════════════
  run('T-12', 'blocker-tech-in-req',
    'Системный аналитик',
    `О компании:
Мы разрабатываем геймдев платформу.

Требования:
Опыт в геймдев проектах приветствуется.
Знание REST API, OpenAPI.

Условия:
Удалённо, конкурентная зарплата.`,
    // "геймдев" в требованиях — tech blocker
    {}, FAIL, 'blocker-tech:', 'геймдев в требованиях — tech blocker'),

  run('T-13', 'blocker-tech-only-in-company',
    'Системный аналитик',
    `О компании:
Наша компания работает в сфере геймдев и entertainment.

Требования:
Опыт работы системным аналитиком от 3 лет.
Знание REST API, Swagger.

Условия:
Полностью удалённо.`,
    // "геймдев" только в О компании, НЕ в требованиях
    // requirementsBlock должен выделить только блок требований
    // ОЖИДАНИЕ: PASS (геймдев не в req-блоке, а tech-blocker проверяется только в req)
    // НО: если requirementsBlock вернёт весь текст (fallback) — будет FAIL
    // Это кейс для проверки правильности requirementsBlock
    {}, PASS, '', 'T-13: геймдев только в О компании — tech blocker НЕ должен сработать'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 8: RU-only геофильтр
  // ══════════════════════════════════════════════════════════════════
  run('T-14', 'ru-only-explicit',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет.

Условия:
Удалённо по России. Работа на территории РФ обязательна.`,
    {}, FAIL, 'RU-only', 'Явное указание "удалённо по России" — должен отклониться'),

  run('T-15', 'ru-only-rf',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет.

Условия:
Удалённо по РФ. Гражданство РФ.`,
    {}, FAIL, 'RU-only', '"удалённо по РФ" — должен отклониться'),

  run('T-16', 'ru-only-residents',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет.

Условия:
Только для резидентов РФ. Полная занятость.`,
    {}, FAIL, 'RU-only', '"только для резидентов РФ" — должен отклониться'),

  run('T-17', 'ru-only-worldwide',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет. Знание REST API.

Условия:
Работаем со всем миром. Часовой пояс UTC+2..UTC+8.`,
    {}, PASS, '', 'Международная вакансия без RU-only — должна пройти'),

  // BUG #2 диагностика: неполный RU-only regex
  run('T-18', 'bug2-ru-only-territories',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет.

Условия:
Работа на территории России. Полная занятость, удалённо.`,
    // "на территории России" — есть ли в regex?
    // Проверяем: "на\s+территории\s+России" покрывается через "на\s+территории\s+РФ|на\s+территории\s+России"
    {}, FAIL, 'RU-only', 'BUG#2: "на территории России" — должен отклониться'),

  run('T-19', 'bug2-ru-only-citizens',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет.

Условия:
Только для граждан РФ. Удалённая работа.`,
    {}, FAIL, 'RU-only', 'BUG#2: "только для граждан РФ" — должен отклониться'),

  run('T-20', 'bug2-ru-only-propiska',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет.

Условия:
Необходима прописка в Москве или Санкт-Петербурге. Удалённо по России.`,
    {}, FAIL, 'RU-only', 'BUG#2: "удалённо по России" — должен отклониться'),

  run('T-21', 'bug2-ru-only-missed-variant',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет.

Условия:
Работа только в России. Удалённый формат.`,
    // "только в России" — есть ли в regex? Проверяем "только\s+в\s+России"
    {}, FAIL, 'RU-only', 'BUG#2 edge case: "работа только в России" — покрыто ли регексом?'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 9: role_exclusions
  // ══════════════════════════════════════════════════════════════════
  run('T-22', 'role-excluded-qa',
    'QA аналитик',
    `Требования:
Опыт тестирования ПО от 2 лет.`,
    {}, FAIL, 'role-excluded:QA', '"QA аналитик" — должен отклониться по role_exclusions'),

  run('T-23', 'role-excluded-devops',
    'DevOps/аналитик инфраструктуры',
    `Требования:
Знание Kubernetes, Terraform.`,
    {}, FAIL, 'role-excluded:DevOps', '"DevOps/аналитик инфраструктуры" — должен отклониться по role_exclusions'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 10: SAP глобальный блокер
  // ══════════════════════════════════════════════════════════════════
  run('T-24', 'blocker-sap',
    'Системный аналитик SAP',
    `Требования:
Опыт внедрения SAP S/4HANA обязателен.`,
    {}, FAIL, 'blocker-global:', 'SAP в заголовке — глобальный блокер'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 11: requirementsBlock fallback — нет заголовков
  // ══════════════════════════════════════════════════════════════════
  run('T-25', 'req-block-no-headings',
    'Системный аналитик',
    // Описание без каких-либо заголовков — сплошной текст
    `Мы ищем опытного системного аналитика для работы над enterprise-продуктом. Вам предстоит анализировать требования бизнеса, писать технические задания и работать с командой разработки. Опыт работы от 3 лет. Знание REST API, SQL. Геймдев опыт будет плюсом, но не обязателен.`,
    // "геймдев" в сплошном тексте без заголовков — requirementsBlock вернёт весь текст (fallback #1)
    // => tech blocker "геймдев" должен сработать, т.к. весь текст = req-блок
    // ОЖИДАНИЕ: FAIL с blocker-tech (потому что fallback возвращает весь текст)
    {}, FAIL, 'blocker-tech:', 'T-25: нет заголовков — fallback #1 возвращает весь текст, геймдев блокирует'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 12: requirementsBlock fallback — заголовки есть, но не "counts"
  // ══════════════════════════════════════════════════════════════════
  run('T-26', 'req-block-fallback2',
    'Системный аналитик',
    `Мы предлагаем:
Конкурентная зарплата, ДМС.

Бонусы:
13-я зарплата.

О компании:
Лидер рынка геймдев.`,
    // BUG-6 FIX: только "мы предлагаем", "бонусы", "о компании" — ни один не requirements-секция
    // requirementsBlock возвращает '' (пустую строку, не весь текст)
    // => tech blocker "геймдев" НЕ срабатывает
    // ОЖИДАНИЕ: PASS (правильное поведение после fix)
    {}, PASS, '', 'T-26: BUG-6 fix — только мы предлагаем/бонусы/о компании — геймдев там не блокирует'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 13: Вакансия data analyst — keyword match
  // ══════════════════════════════════════════════════════════════════
  run('T-27', 'pass-data-analyst',
    'Data Analyst (аналитик данных)',
    `Требования:
Опыт работы с SQL, Python от 2 лет.
Опыт построения дашбордов.`,
    {}, PASS, '', 'Data Analyst — должен пройти (в keywords)'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 14: Product analyst — keyword match
  // ══════════════════════════════════════════════════════════════════
  run('T-28', 'pass-product-analyst',
    'Product Analyst',
    `Requirements:
3+ years experience as Product or Systems Analyst.
SQL, Python, A/B testing.`,
    {}, PASS, '', 'Product Analyst — должен пройти (в keywords)'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 15: Английская вакансия с intern в заголовке
  // ══════════════════════════════════════════════════════════════════
  run('T-29', 'junior-intern-en',
    'Intern Systems Analyst',
    `Requirements:
0-1 year experience.`,
    {}, FAIL, 'junior', '"intern" в английском заголовке — должен отклониться'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 16: Нет описания вакансии (desc = null)
  // ══════════════════════════════════════════════════════════════════
  run('T-30', 'null-desc',
    'Системный аналитик',
    null,
    {}, PASS, '', 'Нет описания (null) — не должно падать, должно пройти'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 17: Пустое название (name = "")
  // ══════════════════════════════════════════════════════════════════
  run('T-31', 'empty-name',
    '',
    'Требования:\nОпыт работы системным аналитиком от 3 лет.',
    {}, FAIL, 'role-mismatch', 'Пустое название — keywords не найдены в пустой строке'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 18: Аналитик данных — 1С только в О компании (не в требованиях)
  // Глобальный блокер 1С должен блокировать независимо от раздела
  // ══════════════════════════════════════════════════════════════════
  run('T-32', 'global-blocker-company-section',
    'Системный аналитик',
    `О компании:
Мы автоматизируем учёт на базе 1С: Предприятие.

Требования:
Опыт работы от 3 лет. REST API, SQL.

Условия:
Полностью удалённо.`,
    // 1С в О компании — global blocker проверяется по full тексту => FAIL
    {}, FAIL, 'blocker-global:', 'T-32: 1С в О компании — global blocker должен сработать'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 19: Вакансия с нейтральной фразой "работа в России" (не RU-only)
  // ══════════════════════════════════════════════════════════════════
  run('T-33', 'ru-neutral-mention',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет.

О компании:
Мы работаем в России, Казахстане и Беларуси.

Условия:
Полностью удалённо из любой точки мира.`,
    // "работаем в России" — не должно матчить RU-only regex (нет "удалённо по России", "территории РФ" etc.)
    {}, PASS, '', 'T-33: "работаем в России" без RU-only формулировок — не должно блокировать'),

  // ══════════════════════════════════════════════════════════════════
  // SCENARIO 20: Trainee в заголовке (английский эквивалент)
  // ══════════════════════════════════════════════════════════════════
  run('T-34', 'trainee-title',
    'Trainee Analyst',
    'Requirements: no experience needed.',
    {}, FAIL, 'junior', '"Trainee Analyst" — должен отклониться по intern/trainee-check'),

  // ══════════════════════════════════════════════════════════════════
  // BONUS: Граничные случаи
  // ══════════════════════════════════════════════════════════════════

  // SAP в описании в разделе требований
  run('T-35', 'blocker-sap-desc',
    'Системный аналитик',
    `Требования:
Знание SAP ERP обязательно.
Опыт работы с модулями MM, SD.`,
    {}, FAIL, 'blocker-global:', 'SAP в описании — глобальный блокер'),

  // Битрикс (tech blocker) в требованиях
  run('T-36', 'blocker-tech-bitrix',
    'Системный аналитик',
    `Требования:
Опыт разработки модулей для Битрикс обязателен.`,
    {}, FAIL, 'blocker-tech:', 'Битрикс в требованиях — tech blocker'),

  // Нормальная вакансия с хорошим описанием на английском
  run('T-37', 'pass-english-vacancy',
    'Systems Analyst',
    `Requirements:
3+ years as Systems or Business Analyst.
Strong knowledge of REST API, OpenAPI, SQL.
Experience with Agile/Scrum teams.

Responsibilities:
Gather and document requirements.
Write technical specifications.

What we offer:
Remote-friendly, worldwide team.`,
    {}, PASS, '', 'Английская вакансия Systems Analyst — должна пройти'),

  // Вакансия "аналитик" без квалификатора — keyword match проверяем
  run('T-38', 'analyst-no-qualifier',
    'Аналитик',
    `Требования:
Опыт работы аналитиком от 2 лет.`,
    // "аналитик" без "системный/продуктовый/данных" — НЕТ в keywords
    // role_match: keywords = [..., "системный аналитик", "product analyst", ...]
    // "аналитик" само по себе не в keywords => role-mismatch
    {}, FAIL, 'role-mismatch', 'T-38: просто "аналитик" не в keywords — role-mismatch'),

  // Вакансия с "стажировка" в описании, не в заголовке
  run('T-39', 'intern-in-desc-not-title',
    'Системный аналитик',
    `О нас:
Мы предлагаем стажировки студентам, но эта позиция — для специалистов.

Требования:
Опыт работы от 3 лет.`,
    // "стажировка" в описании, не в заголовке
    // intern-check: /стажировк|стажер|стажёр/.test(titleOnly) — проверяет только заголовок
    {}, PASS, '', 'T-39: стажировки упомянуты в описании, но не в заголовке — должна пройти'),

  // Oracle APEX в требованиях (tech blocker)
  run('T-40', 'blocker-oracle-apex',
    'Системный аналитик',
    `Требования:
Знание Oracle APEX обязательно для данной позиции.`,
    {}, FAIL, 'blocker-tech:', 'Oracle APEX в требованиях — tech blocker'),

  // ══════════════════════════════════════════════════════════════════
  // STAGE 2 TESTS — проверка BUG-6 и поведения requirementsBlock
  // ══════════════════════════════════════════════════════════════════

  // BUG-6: tech blocker только в «Будет плюсом» — НЕ должен блокировать
  run('T-41', 'nice-to-have-no-block',
    'Системный аналитик',
    `Требования:
Опыт работы системным аналитиком от 3 лет.
Знание UML, REST API.

Будет плюсом:
Опыт работы с Oracle APEX.`,
    {}, PASS, '', 'T-41: Oracle APEX только в Будет плюсом — не должен блокировать (BUG-6 fix)'),

  // BUG-6: tech blocker только в «Условия» — НЕ должен блокировать
  run('T-42', 'conditions-no-block',
    'Системный аналитик',
    `Условия:
Удалённая работа.
Oracle APEX используется в отдельных проектах, но не обязателен.`,
    {}, PASS, '', 'T-42: Oracle APEX только в Условия — не должен блокировать (BUG-6 fix)'),

  // BUG-6: tech blocker только в «О компании» — НЕ должен блокировать
  run('T-43', 'about-company-no-block',
    'Системный аналитик',
    `О компании:
Мы разрабатываем решения на Oracle APEX для клиентов.

Задачи:
Анализ требований бизнеса.`,
    {}, PASS, '', 'T-43: Oracle APEX только в О компании — не должен блокировать (BUG-6 fix)'),

  // BUG-6: tech blocker В требованиях И в Будет плюсом — должен блокировать (по требованиям)
  // Note: не используем SAP здесь (global blocker сработает раньше); используем Oracle APEX в обоих местах
  run('T-44', 'blocker-in-req-and-nice-to-have',
    'Системный аналитик',
    `Требования:
Знание Oracle APEX обязательно.

Будет плюсом:
Опыт с Oracle APEX и другими BI инструментами.`,
    {}, FAIL, 'blocker-tech:', 'T-44: Oracle APEX в требованиях (и в Будет плюсом) — должен блокировать по требованиям'),

  // Нет заголовков совсем — весь текст как требования (safe default)
  run('T-45', 'no-headings-safe-default',
    'Системный аналитик',
    `Компания ищет аналитика. Oracle APEX обязателен для работы на проекте.`,
    {}, FAIL, 'blocker-tech:', 'T-45: нет заголовков, Oracle APEX в тексте — весь текст = требования, блокировать'),

  // Нет заголовков, нет tech blockers — должна пройти
  run('T-46', 'no-headings-pass',
    'Системный аналитик',
    `Компания ищет опытного системного аналитика для работы с REST API и UML.`,
    {}, PASS, '', 'T-46: нет заголовков, нет blockers — должна пройти'),

  // Только «Будет плюсом» и «Условия», нет requirements-секций — Bitrix не блокирует
  run('T-47', 'only-nontechnical-sections',
    'Системный аналитик',
    `Будет плюсом:
Знание Bitrix желательно.

Условия:
Удалённая работа, зарплата 200k.`,
    {}, PASS, '', 'T-47: только Будет плюсом+Условия, Bitrix там — не блокировать (BUG-6 fix)'),

  // global blocker (1С) в О компании — ДОЛЖЕН блокировать (global = весь текст)
  run('T-48', 'global-blocker-in-about-company',
    'Системный аналитик',
    `О компании:
Мы — крупный вендор 1С в России.

Требования:
Опыт системного анализа.`,
    {}, FAIL, 'blocker-global:', 'T-48: 1С в О компании — global blocker должен сработать'),

  // filterFull возвращает checks при pass: true
  run('T-49', 'pass-returns-checks',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет.`,
    {}, PASS, '', 'T-49: пройденная вакансия должна иметь checks в результате',
    r => Array.isArray(r.checks) && r.checks.length > 0),

  // Tech blocker «Битрикс» (кириллица) в требованиях — должен блокировать
  run('T-50', 'blocker-bitrix-cyrillic',
    'Системный аналитик',
    `Требования:
Опыт работы с Битрикс обязателен.`,
    {}, FAIL, 'blocker-tech:', 'T-50: Битрикс (кириллица) в требованиях — tech blocker'),

  // «Желательно» section — не должно блокировать tech blocker
  run('T-51', 'jelatelno-no-block',
    'Системный аналитик',
    `Требования:
Опыт работы от 3 лет.

Желательно:
Знание Битрикс приветствуется.`,
    {}, PASS, '', 'T-51: Битрикс только в Желательно — не должен блокировать'),

  // «Nice to have» (english) — не должно блокировать tech blocker
  run('T-52', 'nice-to-have-en-no-block',
    'Systems Analyst',
    `Requirements:
Experience with REST API, SQL.

Nice to have:
Bitrix experience is a plus.`,
    {}, PASS, '', 'T-52: Bitrix только в Nice to have (EN) — не должен блокировать'),

];

// ─── DEDUP TEST CASES (T-53–T-59) ────────────────────────────────────────────
// These test dedupVacancies() and vacancyFingerprint() directly.
// Format: { id, scenario, fn, expected (bool or value), notes }

function makeRaw(overrides = {}) {
  return {
    id: overrides.id || 'hh_100',
    platform: overrides.platform || 'hh.ru',
    title: overrides.title || 'Системный аналитик',
    company: overrides.company || 'Acme Ltd',
    url: overrides.url || 'https://hh.ru/vacancy/100',
    location: overrides.location || 'Удалённо',
    posted_date: overrides.posted_date || '2026-11-18T10:00:00Z',
    salary_min: overrides.salary_min ?? null,
    source_channel: overrides.source_channel || null,
    tg_message_link: overrides.tg_message_link || null,
    ...overrides
  };
}

const dedupTests = [];
let dPassed = 0, dFailed = 0;

function runDedup(id, scenario, fn, notes) {
  let ok = false, detail = '';
  try { const r = fn(); ok = r.ok !== false; detail = r.detail || ''; }
  catch (e) { ok = false; detail = e.message; }
  dedupTests.push({ id, scenario, ok, notes: notes + (detail ? ' | ' + detail : '') });
}

// T-53: Same vacancy on two platforms — confident merge
runDedup('T-53', 'dedup-two-platforms', () => {
  const a = makeRaw({ id: 'hh_200', platform: 'hh.ru', url: 'https://hh.ru/vacancy/200', title: 'Системный аналитик', company: 'Яндекс', location: 'Удалённо', posted_date: '2026-11-18T10:00:00Z' });
  const b = makeRaw({ id: 'gm_200', platform: 'getmatch', url: 'https://getmatch.ru/vacancies/200', title: 'Системный аналитик', company: 'Яндекс', location: 'Удалённо', posted_date: '2026-11-18T11:00:00Z' });
  const result = window.dedupVacancies([a, b], []);
  if (result.length !== 1) return { ok: false, detail: 'expected 1 merged, got ' + result.length };
  if (!result[0].seen_in || result[0].seen_in.length !== 2) return { ok: false, detail: 'seen_in should have 2 entries, got ' + (result[0].seen_in || []).length };
  if (result[0].dedup_confidence !== 'confident') return { ok: false, detail: 'confidence should be confident, got ' + result[0].dedup_confidence };
  return { ok: true };
}, 'T-53: same title+company on hh.ru+getmatch — должны слиться в одну запись с seen_in[2]');

// T-54: Same vacancy with different URLs (tracking params) — confident merge
runDedup('T-54', 'dedup-canonical-url', () => {
  const a = makeRaw({ id: 'hh_300', url: 'https://hh.ru/vacancy/300' });
  const b = makeRaw({ id: 'hh_300b', url: 'https://hh.ru/vacancy/300?from=recommend&hhtmFrom=main' });
  const fp = window.vacancyFingerprint(a, b);
  if (fp.score < 80) return { ok: false, detail: 'score=' + fp.score + ', expected >=80 (canonical URL match)' };
  return { ok: true };
}, 'T-54: одинаковый URL без query params — confident (canonical-url signal)');

// T-55: Same vacancy re-discovered in next run — seen_before: true
runDedup('T-55', 'dedup-seen-before', () => {
  const vac = makeRaw({ id: 'hh_400', url: 'https://hh.ru/vacancy/400', title: 'Системный аналитик', company: 'Mail.ru' });
  const history = [{ id: 'hh_400', url: 'https://hh.ru/vacancy/400', company: 'Mail.ru', title: 'Системный аналитик' }];
  const result = window.dedupVacancies([vac], history);
  if (!result[0].seen_before) return { ok: false, detail: 'seen_before should be true' };
  if (result[0].seen_before_id !== 'hh_400') return { ok: false, detail: 'seen_before_id mismatch' };
  if (result.length !== 1) return { ok: false, detail: 'vacancy should NOT be removed, length=' + result.length };
  return { ok: true };
}, 'T-55: вакансия уже была в истории — seen_before=true, но НЕ удаляется из результатов');

// T-56: Two similar vacancies from same company — probable duplicate
runDedup('T-56', 'dedup-probable-same-company', () => {
  const a = makeRaw({ id: 'hh_500', title: 'Системный аналитик (Финтех)', company: 'Тинькофф', url: 'https://hh.ru/vacancy/500', location: 'Москва' });
  const b = makeRaw({ id: 'hh_501', title: 'Системный аналитик в команду Финтех', company: 'Тинькофф', url: 'https://hh.ru/vacancy/501', location: 'Москва' });
  const result = window.dedupVacancies([a, b], []);
  // Both should be in result — either as merged probable or as distinct
  // The key: if merged, dedup_flag must be 'probable'; if distinct, length must be 2
  if (result.length === 1) {
    if (result[0].dedup_flag !== 'probable') return { ok: false, detail: 'merged but dedup_flag should be probable, got ' + result[0].dedup_flag };
  } else if (result.length !== 2) {
    return { ok: false, detail: 'expected 1 (probable) or 2 (distinct), got ' + result.length };
  }
  return { ok: true };
}, 'T-56: два похожих заголовка в одной компании — probable duplicate или distinct (не confident)');

// T-57: Same title in different cities — distinct vacancies
runDedup('T-57', 'dedup-different-cities', () => {
  const a = makeRaw({ id: 'hh_600', title: 'Системный аналитик', company: 'Сбер', url: 'https://hh.ru/vacancy/600', location: 'Москва', posted_date: '2026-11-18T10:00:00Z' });
  const b = makeRaw({ id: 'hh_601', title: 'Системный аналитик', company: 'Сбер', url: 'https://hh.ru/vacancy/601', location: 'Санкт-Петербург', posted_date: '2026-11-18T10:00:00Z' });
  const fp = window.vacancyFingerprint(a, b);
  // Different URLs, same company+title: score should be 60 (exact-company-title)
  // Different location: NO location-match bonus
  // Result: score = 60, falls in probable range (50-69)
  if (fp.score >= 70) return { ok: false, detail: 'score=' + fp.score + ' should be <70 (different cities = not confident)' };
  return { ok: true };
}, 'T-57: одинаковое название в разных городах — не confident (score<80)');

// T-58: Different vacancies with same title — distinct (different companies)
runDedup('T-58', 'dedup-different-companies', () => {
  const a = makeRaw({ id: 'hh_700', title: 'Системный аналитик', company: 'Газпром', url: 'https://hh.ru/vacancy/700' });
  const b = makeRaw({ id: 'hh_701', title: 'Системный аналитик', company: 'Лукойл', url: 'https://hh.ru/vacancy/701' });
  const fp = window.vacancyFingerprint(a, b);
  if (fp.score >= 50) return { ok: false, detail: 'different companies should be distinct (score<50), got ' + fp.score };
  const result = window.dedupVacancies([a, b], []);
  if (result.length !== 2) return { ok: false, detail: 'different companies must stay separate, got ' + result.length };
  return { ok: true };
}, 'T-58: одинаковое название, разные компании — distinct, обе вакансии сохраняются');

// T-59: Existing filterFull results not lost — dedup runs first, filter sees all deduped entries
runDedup('T-59', 'dedup-no-data-loss', () => {
  const vacancies = [
    makeRaw({ id: 'hh_800', title: 'Системный аналитик', company: 'Yandex', url: 'https://hh.ru/vacancy/800' }),
    makeRaw({ id: 'hh_801', title: 'Продуктовый аналитик', company: 'VK', url: 'https://hh.ru/vacancy/801' }),
    makeRaw({ id: 'hh_802', title: 'Аналитик данных', company: 'Ozon', url: 'https://hh.ru/vacancy/802' }),
  ];
  const result = window.dedupVacancies(vacancies, []);
  if (result.length !== 3) return { ok: false, detail: 'all 3 distinct vacancies must survive dedup, got ' + result.length };
  // Every item must have seen_in
  for (const v of result) {
    if (!v.seen_in || v.seen_in.length < 1) return { ok: false, detail: 'seen_in missing on ' + v.id };
  }
  return { ok: true };
}, 'T-59: 3 разные вакансии — все сохраняются после дедупликации, у каждой есть seen_in');

// ════════════════════════════════════════════════════════════════════════════
// FRESHNESS TESTS (T-60–T-67) — Stage 4 (loaded from scripts/lib/vacancy-core.js)
// ════════════════════════════════════════════════════════════════════════════

// Helper: build a date string N days ago from today
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
};

const freshnessTests = [];
let fPassed = 0, fFailed = 0;

const runFreshness = (id, scenario, fn, notes) => {
  let ok, detail;
  try {
    const r = fn();
    ok = r.ok;
    detail = r.detail || '';
  } catch (e) {
    ok = false;
    detail = 'threw: ' + e.message;
  }
  freshnessTests.push({ id, scenario, ok, notes, detail });
};

// T-60: Fresh vacancy — published 5 days ago, threshold 45 → актуальна
runFreshness('T-60', 'freshness-fresh', () => {
  const vac = { published_at: daysAgo(5) };
  const r = window.checkFreshness(vac, PROFILE);
  if (r.freshness !== 'актуальна') return { ok: false, detail: 'expected актуальна, got ' + r.freshness };
  return { ok: true };
}, 'T-60: свежая вакансия (5 дн.) → актуальна');

// T-61: Old vacancy — published 60 days ago, threshold 45 → вероятно устарела
runFreshness('T-61', 'freshness-old', () => {
  const vac = { published_at: daysAgo(60) };
  const r = window.checkFreshness(vac, PROFILE);
  if (r.freshness !== 'вероятно устарела') return { ok: false, detail: 'expected вероятно устарела, got ' + r.freshness };
  return { ok: true };
}, 'T-61: старая вакансия (60 дн.) → вероятно устарела');

// T-62: Unknown date — no published_at, updated_at, verified_at → неизвестно
runFreshness('T-62', 'freshness-unknown-date', () => {
  const vac = { discovered_at: daysAgo(3) }; // only discovered_at — must NOT be used as published_at
  const r = window.checkFreshness(vac, PROFILE);
  if (r.freshness !== 'неизвестно') return { ok: false, detail: 'expected неизвестно, got ' + r.freshness + ' — discovered_at must NOT substitute published_at' };
  return { ok: true };
}, 'T-62: нет дат (только discovered_at) → неизвестно; discovered_at не подменяет published_at');

// T-63: discovered_at later than published_at — published is still authoritative; vacancy is old
runFreshness('T-63', 'freshness-rediscovery', () => {
  const vac = {
    published_at: daysAgo(60),   // old
    discovered_at: daysAgo(2),   // re-discovered recently — must NOT make it fresh
  };
  const r = window.checkFreshness(vac, PROFILE);
  if (r.freshness !== 'вероятно устарела') return { ok: false, detail: 'expected вероятно устарела (published_at is authoritative), got ' + r.freshness };
  // Verify the reason mentions published_at as source
  if (!r.reason.includes('published_at')) return { ok: false, detail: 'reason must cite published_at, not discovered_at. Got: ' + r.reason };
  return { ok: true };
}, 'T-63: discovered_at позже published_at — published_at авторитетен; вакансия старая');

// T-64: updated_at later than published_at — updated_at is used only as fallback if published_at absent
runFreshness('T-64', 'freshness-updated-after-published', () => {
  const vac = {
    published_at: daysAgo(50),  // old
    updated_at: daysAgo(5),     // recently updated
  };
  const r = window.checkFreshness(vac, PROFILE);
  // published_at takes priority over updated_at → 50 days old → вероятно устарела
  if (r.freshness !== 'вероятно устарела') return { ok: false, detail: 'published_at must take priority over updated_at, expected вероятно устарела, got ' + r.freshness };
  if (!r.reason.includes('published_at')) return { ok: false, detail: 'reason must cite published_at as source. Got: ' + r.reason };
  return { ok: true };
}, 'T-64: published_at старый, updated_at свежий — published_at приоритетнее');

// T-65: Page unavailable — not proved closed → вероятно устарела (not закрыта)
runFreshness('T-65', 'freshness-page-unavailable', () => {
  const vac = { published_at: daysAgo(10), page_available: false };
  const r = window.checkFreshness(vac, PROFILE);
  if (r.freshness !== 'вероятно устарела') return { ok: false, detail: 'page unavailable alone → вероятно устарела (not закрыта), got ' + r.freshness };
  return { ok: true };
}, 'T-65: страница недоступна — не доказывает закрытие → вероятно устарела');

// T-66: Closed vacancy — employer explicitly closed it → закрыта
runFreshness('T-66', 'freshness-closed', () => {
  const vac = { published_at: daysAgo(10), closed: true };
  const r = window.checkFreshness(vac, PROFILE);
  if (r.freshness !== 'закрыта') return { ok: false, detail: 'explicit closed:true → закрыта, got ' + r.freshness };
  return { ok: true };
}, 'T-66: вакансия явно закрыта (closed:true) → закрыта');

// T-67: Re-discovery of old vacancy — discovered_at is recent but published_at is still authoritative
runFreshness('T-67', 'freshness-no-discovered-as-published', () => {
  const vac = {
    // No published_at! Only discovered_at. Must yield неизвестно, not актуальна.
    discovered_at: daysAgo(2),
    updated_at: null,
    verified_at: null,
  };
  const r = window.checkFreshness(vac, PROFILE);
  if (r.freshness === 'актуальна') return { ok: false, detail: 'discovered_at MUST NOT be used as published_at — freshness must not be актуальна, got ' + r.freshness };
  if (r.freshness !== 'неизвестно') return { ok: false, detail: 'without published_at/updated_at/verified_at → неизвестно, got ' + r.freshness };
  return { ok: true };
}, 'T-67: только discovered_at (нет published_at/updated_at/verified_at) → неизвестно; discovered_at не подменяет published_at');

// ─── Results output ──────────────────────────────────────────────────────────
let passed = 0, failed = 0;
const failures = [];
const unexpected_passes = [];

console.log('\n╔══════════════════════════════════════════════════════════════╗');
console.log('║   JOB HUNTER filterFull() + dedup + freshness — v4.0 TEST RUN║');
console.log('║   Stage 4: checkFreshness() — date separation & statuses    ║');
console.log('╚══════════════════════════════════════════════════════════════╝\n');

console.log(`${'ID'.padEnd(6)} ${'SCENARIO'.padEnd(32)} ${'EXP'.padEnd(5)} ${'GOT'.padEnd(5)} ${'REASON'.padEnd(30)} RESULT`);
console.log('─'.repeat(100));

for (const t of tests) {
  const expStr = t.expected ? 'PASS' : 'FAIL';
  const gotStr = t.got ? 'PASS' : 'FAIL';
  const mark = t.ok ? '✓' : '✗';
  const reasonStr = t.reason.substring(0, 29).padEnd(30);
  console.log(`${t.id.padEnd(6)} ${t.scenario.padEnd(32)} ${expStr.padEnd(5)} ${gotStr.padEnd(5)} ${reasonStr} ${mark}`);
  if (t.ok) passed++;
  else {
    failed++;
    failures.push(t);
  }
}

console.log('─'.repeat(100));
console.log(`\nИТОГО: ${tests.length} тестов | ✓ прошло: ${passed} | ✗ провалено: ${failed}\n`);

if (failures.length > 0) {
  console.log('══ ПРОВАЛЕНО ══════════════════════════════════════════════════');
  for (const t of failures) {
    console.log(`\n${t.id} [${t.scenario}]`);
    console.log(`  Название: "${t.name}"`);
    console.log(`  Ожидалось: ${t.expected ? 'PASS' : 'FAIL'} (reason prefix: "${t.expectedReason}")`);
    console.log(`  Получено:  ${t.got ? 'PASS' : 'FAIL'} reason="${t.reason}"`);
    console.log(`  Примечание: ${t.notes}`);
  }
  console.log('');
}

// ─── Grouped summary by scenario type ────────────────────────────────────────
const groups = {};
for (const t of tests) {
  const g = t.scenario.split('-').slice(0, 2).join('-');
  if (!groups[g]) groups[g] = { pass: 0, fail: 0, total: 0 };
  groups[g].total++;
  if (t.ok) groups[g].pass++; else groups[g].fail++;
}

console.log('══ ГРУППЫ СЦЕНАРИЕВ ═══════════════════════════════════════════');
for (const [g, s] of Object.entries(groups)) {
  const bar = '█'.repeat(s.pass) + '░'.repeat(s.fail);
  console.log(`  ${g.padEnd(20)} ${bar} ${s.pass}/${s.total}`);
}
console.log('');

// ─── Dedup tests results ──────────────────────────────────────────────────────
console.log('\n╔══════════════════════════════════════════════════════════════╗');
console.log('║          DEDUP TESTS (T-53–T-59) — Stage 3                  ║');
console.log('╚══════════════════════════════════════════════════════════════╝\n');

console.log(`${'ID'.padEnd(6)} ${'SCENARIO'.padEnd(32)} RESULT`);
console.log('─'.repeat(60));
for (const t of dedupTests) {
  const mark = t.ok ? '✓' : '✗';
  console.log(`${t.id.padEnd(6)} ${t.scenario.padEnd(32)} ${mark}  ${t.ok ? '' : t.notes}`);
  if (t.ok) dPassed++; else { dFailed++; }
}
console.log('─'.repeat(60));
console.log(`\nИТОГО (dedup): ${dedupTests.length} тестов | ✓ прошло: ${dPassed} | ✗ провалено: ${dFailed}\n`);

if (dFailed > 0) {
  console.log('══ ПРОВАЛЕНО (dedup) ═══════════════════════════════════════════');
  for (const t of dedupTests) {
    if (!t.ok) console.log(`\n${t.id} [${t.scenario}]\n  ${t.notes}`);
  }
  console.log('');
}

// ─── Freshness tests results ──────────────────────────────────────────────────
console.log('\n╔══════════════════════════════════════════════════════════════╗');
console.log('║          FRESHNESS TESTS (T-60–T-67) — Stage 4              ║');
console.log('╚══════════════════════════════════════════════════════════════╝\n');

console.log(`${'ID'.padEnd(6)} ${'SCENARIO'.padEnd(36)} RESULT`);
console.log('─'.repeat(64));
for (const t of freshnessTests) {
  const mark = t.ok ? '✓' : '✗';
  const detail = t.ok ? '' : '  ← ' + (t.detail || t.notes);
  console.log(`${t.id.padEnd(6)} ${t.scenario.padEnd(36)} ${mark}${detail}`);
  if (t.ok) fPassed++; else fFailed++;
}
console.log('─'.repeat(64));
console.log(`\nИТОГО (freshness): ${freshnessTests.length} тестов | ✓ прошло: ${fPassed} | ✗ провалено: ${fFailed}\n`);

if (fFailed > 0) {
  console.log('══ ПРОВАЛЕНО (freshness) ════════════════════════════════════════');
  for (const t of freshnessTests) {
    if (!t.ok) console.log(`\n${t.id} [${t.scenario}]\n  ${t.notes}\n  Детали: ${t.detail}`);
  }
  console.log('');
}

// ════════════════════════════════════════════════════════════════════════════
// ANTIGRAVITY PIPELINE & CLI TESTS (T-68–T-74)
// ════════════════════════════════════════════════════════════════════════════

const agyTests = [];
let aPassed = 0, aFailed = 0;

const runAgy = (id, scenario, fn, notes) => {
  let ok, detail;
  try {
    const r = fn();
    ok = r.ok !== false;
    detail = r.detail || '';
  } catch (e) {
    ok = false;
    detail = 'threw: ' + e.message;
  }
  agyTests.push({ id, scenario, ok, notes, detail });
};

runAgy('T-68', 'salary-check-currencies', () => {
  const prof = { salary_floor: 3000, salary_currency: 'USD', show_no_salary: true };
  if (!core.checkSalary({ salary_min: 3500, salary_currency: 'USD' }, prof).pass) return { ok: false, detail: '3500 USD should pass 3000 USD' };
  if (core.checkSalary({ salary_max: 2000, salary_currency: 'USD' }, prof).pass) return { ok: false, detail: '2000 USD should fail 3000 USD' };
  if (!core.checkSalary({ salary_min: 2900, salary_currency: 'EUR' }, prof).pass) return { ok: false, detail: '2900 EUR (~3045 USD) should pass 3000 USD' };
  if (!core.checkSalary({}, prof).pass) return { ok: false, detail: 'no salary should pass when show_no_salary=true' };
  if (core.checkSalary({}, { ...prof, show_no_salary: false }).pass) return { ok: false, detail: 'no salary should fail when show_no_salary=false' };
  return { ok: true };
}, 'T-68: checkSalary() — USD/EUR конвертация и show_no_salary');

runAgy('T-69', 'test-assignment-detection', () => {
  if (!core.hasTestAssignment({ has_test: true })) return { ok: false, detail: 'has_test:true missed' };
  if (!core.hasTestAssignment({ full_description: 'Для отклика нужно выполнить тестовое задание.' })) return { ok: false, detail: 'RU phrase missed' };
  if (!core.hasTestAssignment({ description: 'Short test task before interview' })) return { ok: false, detail: 'EN phrase missed' };
  if (core.hasTestAssignment({ full_description: 'Опыт написания автотестов приветствуется' })) return { ok: false, detail: 'false positive on автотесты' };
  return { ok: true };
}, 'T-69: hasTestAssignment() — детектирует тестовые задания без ложных срабатываний');

runAgy('T-70', 'platform-applied-key-mapping', () => {
  if (core.derivePlatformAppliedKey('hh.ru') !== 'applied_ids') return { ok: false, detail: 'hh.ru mismatch' };
  if (core.derivePlatformAppliedKey('career.habr.com') !== 'habr_applied_ids') return { ok: false, detail: 'habr mismatch' };
  if (core.derivePlatformAppliedKey('geekjob.ru') !== 'geekjob_applied_ids') return { ok: false, detail: 'geekjob mismatch' };
  if (core.derivePlatformAppliedKey('https://www.getmatch.ru/vacancies') !== 'getmatch_applied_ids') return { ok: false, detail: 'getmatch mismatch' };
  return { ok: true };
}, 'T-70: derivePlatformAppliedKey() — корректные ключи {platform}_applied_ids');

runAgy('T-71', 'pending-item-freshness', () => {
  if (core.checkPendingItemFreshness({ received_date: daysAgo(5) }, PROFILE).freshness !== 'актуально') return { ok: false, detail: '5d should be актуально' };
  if (core.checkPendingItemFreshness({ received_date: daysAgo(60) }, PROFILE).freshness !== 'вероятно устарело') return { ok: false, detail: '60d should be вероятно устарело' };
  if (core.checkPendingItemFreshness({}, PROFILE).freshness !== 'неизвестно') return { ok: false, detail: 'missing date should be неизвестно' };
  return { ok: true };
}, 'T-71: checkPendingItemFreshness() — актуально / вероятно устарело / неизвестно');

runAgy('T-72', 'cli-filter-pipeline-e2e', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-pipe-'));
  try {
    const profilePath = path.join(tmpDir, 'profile.json');
    const rawPath = path.join(tmpDir, 'raw.json');
    const dedupPath = path.join(tmpDir, 'deduped.json');
    const outPath = path.join(tmpDir, 'filtered.json');

    fs.writeFileSync(profilePath, JSON.stringify({
      ...PROFILE,
      max_vacancy_age_days: 30,
      salary_floor: 200000,
      salary_currency: 'RUR',
      show_no_salary: true,
      applied_ids: ['999'],
      platforms: [{ name: 'newboard', domains: ['newboard.io'], login_confirmed: false }],
    }));

    fs.writeFileSync(rawPath, JSON.stringify([
      { id: 'hh_999', platform: 'hh.ru', title: 'Системный аналитик', company: 'SkipMe', url: 'https://hh.ru/vacancy/999', posted_date: daysAgo(2), full_description: 'REST API' },
      { id: 'hh_1', platform: 'hh.ru', title: 'Системный аналитик', company: 'Acme', url: 'https://hh.ru/vacancy/1', location: 'Удалённо', posted_date: daysAgo(3), full_description: 'Требования:\nREST API, SQL\nБудет плюсом:\nOracle APEX' },
      { id: 'gm_1', platform: 'getmatch', title: 'Системный аналитик', company: 'ООО Acme', url: 'https://getmatch.ru/v/1', location: 'Удалённо', posted_date: daysAgo(3), full_description: 'Требования:\nREST API, SQL' },
      { id: 'hh_2', platform: 'hh.ru', title: 'Системный аналитик', company: 'TestCorp', url: 'https://hh.ru/vacancy/2', posted_date: daysAgo(2), full_description: 'Требования:\nREST API. Нужно выполнить тестовое задание.' },
      { id: 'hh_3', platform: 'hh.ru', title: 'Системный аналитик', company: 'OldCorp', url: 'https://hh.ru/vacancy/3', posted_date: daysAgo(60), full_description: 'Требования:\nREST API' },
      { id: 'nb_4', platform: 'newboard', title: 'Product Analyst', company: 'Nova', url: 'https://newboard.io/jobs/4', posted_date: null, full_description: 'Requirements:\nSQL, Python' },
    ]));

    const scriptPath = path.resolve(__dirname, '../scripts/filter-pipeline.js');
    execFileSync(process.execPath, [scriptPath, '--raw', rawPath, '--profile', profilePath, '--dedup-out', dedupPath, '--out', outPath], { stdio: 'pipe' });

    const out = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    if (out.summary.suppressed_already_applied_or_reviewed !== 1) return { ok: false, detail: 'expected 1 suppressed, got ' + out.summary.suppressed_already_applied_or_reviewed };
    if (out.summary.confident_merges !== 1) return { ok: false, detail: 'expected 1 confident merge, got ' + out.summary.confident_merges };
    if (out.summary.auto_apply_count !== 1) return { ok: false, detail: 'expected 1 auto_apply (hh_1), got ' + out.summary.auto_apply_count };
    if (out.summary.manual_count !== 2) return { ok: false, detail: 'expected 2 manual (hh_2 test + nb_4 reg), got ' + out.summary.manual_count };
    if (out.summary.blocked_count !== 1) return { ok: false, detail: 'expected 1 blocked (hh_3 stale), got ' + out.summary.blocked_count };
    const nb = out.vacancies.find(v => v.id === 'nb_4');
    if (nb.freshness_status !== 'неизвестно') return { ok: false, detail: 'nb_4 freshness should be неизвестно, got ' + nb.freshness_status };
    return { ok: true };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}, 'T-72: CLI filter-pipeline.js E2E (suppression + dedup + freshness + filter + manual routing)');

runAgy('T-73', 'cli-profile-store-e2e', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-prof-'));
  try {
    const profilePath = path.join(tmpDir, 'profile.json');
    const scriptPath = path.resolve(__dirname, '../scripts/profile-store.js');
    execFileSync(process.execPath, [scriptPath, 'init', '--profile', profilePath], { stdio: 'pipe' });
    execFileSync(process.execPath, [scriptPath, 'add-applied', '--platform', 'career.habr.com', '--id', '1000140395', '--profile', profilePath], { stdio: 'pipe' });
    execFileSync(process.execPath, [scriptPath, 'add-applied', '--platform', 'career.habr.com', '--id', '1000140395', '--profile', profilePath], { stdio: 'pipe' });
    execFileSync(process.execPath, [scriptPath, 'add-applied', '--platform', 'geekjob.ru', '--id', 'gj_42', '--profile', profilePath], { stdio: 'pipe' });
    execFileSync(process.execPath, [scriptPath, 'add-manual-reviewed', '--id', 'hh_777', '--profile', profilePath], { stdio: 'pipe' });
    execFileSync(process.execPath, [scriptPath, 'set-date', '--field', 'last_run_date', '--value', '2026-11-26', '--profile', profilePath], { stdio: 'pipe' });
    execFileSync(process.execPath, [scriptPath, 'show', '--profile', profilePath], { stdio: 'pipe' });

    const prof = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    if (prof.habr_applied_ids.length !== 1 || prof.habr_applied_ids[0] !== '1000140395') return { ok: false, detail: 'habr_applied_ids idempotency failed' };
    if (!prof.geekjob_applied_ids || prof.geekjob_applied_ids[0] !== 'gj_42') return { ok: false, detail: 'geekjob_applied_ids missing' };
    if (!prof.manual_reviewed.includes('hh_777')) return { ok: false, detail: 'manual_reviewed missing' };
    if (prof.last_run_date !== '2026-11-26') return { ok: false, detail: 'last_run_date mismatch' };
    return { ok: true };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}, 'T-73: CLI profile-store.js E2E (init, add-applied idempotency, manual-reviewed, set-date, show)');

runAgy('T-74', 'hh-helpers', () => {
  const ua = core.buildHhUserAgent({ hh_contact_email: 'dev@example.com' });
  if (ua !== 'JobHunterSkill/1.0 (dev@example.com)') return { ok: false, detail: 'UA mismatch: ' + ua };
  const url = core.buildHhSearchUrl({ keywords: ['system analyst', 'data analyst'], work_format: 'remote' }, 2);
  if (!url.includes('NAME%3A(') || !url.includes('work_format=REMOTE') || !url.includes('page=2')) {
    return { ok: false, detail: 'HH URL mismatch: ' + url };
  }
  return { ok: true };
}, 'T-74: buildHhUserAgent() и buildHhSearchUrl()');

runAgy('T-75', 'exclude-employers-stealth', () => {
  const stealthProf = { ...PROFILE, exclude_employers: ['Альфа-Банк', 'Acme Corp'] };
  const r1 = core.filterFull('Системный аналитик', 'REST API, SQL', { company: 'ООО Альфа-Банк' }, stealthProf);
  if (r1.pass || !r1.reason.startsWith('employer-excluded:')) return { ok: false, detail: 'company match failed: ' + JSON.stringify(r1) };
  const r2 = core.filterFull('Системный аналитик', 'Проект для компании Acme Corp, REST API', { company: 'HR Agency' }, stealthProf);
  if (r2.pass || !r2.reason.startsWith('employer-excluded:')) return { ok: false, detail: 'description mention failed: ' + JSON.stringify(r2) };
  const r3 = core.filterFull('Системный аналитик', 'REST API, SQL', { company: 'Ozon' }, stealthProf);
  if (!r3.pass) return { ok: false, detail: 'unrelated company should pass: ' + JSON.stringify(r3) };
  return { ok: true };
}, 'T-75: exclude_employers (стелс-защита по компании с ООО и по упоминанию в описании)');

runAgy('T-76', 'side-gig-exclude-full-time-only', () => {
  const gigProf = { ...PROFILE, engagement_type: ['part-time', 'project'], exclude_full_time_only: true };
  const r1 = core.filterFull('Системный аналитик', 'REST API, SQL', { employment: { id: 'full' } }, gigProf);
  if (r1.pass || r1.reason !== 'full-time-only') return { ok: false, detail: 'employment=full should block: ' + JSON.stringify(r1) };
  const r2 = core.filterFull('Системный аналитик', 'Условия: График работы 5/2, полный рабочий день.', {}, gigProf);
  if (r2.pass || r2.reason !== 'full-time-only') return { ok: false, detail: '5/2 full-day text should block: ' + JSON.stringify(r2) };
  const r3 = core.filterFull('Системный аналитик', 'Возможна частичная занятость / part-time, REST API', { employment: { id: 'full' } }, gigProf);
  if (!r3.pass) return { ok: false, detail: 'explicit part-time mention should pass: ' + JSON.stringify(r3) };
  const r4 = core.filterFull('Системный аналитик', 'Проектная работа на 3 месяца, SQL', { employment: { id: 'project' } }, gigProf);
  if (!r4.pass) return { ok: false, detail: 'project employment should pass: ' + JSON.stringify(r4) };
  return { ok: true };
}, 'T-76: exclude_full_time_only отсекает 5/2 full-time, но пропускает part-time/проектные роли');

runAgy('T-77', 'hh-search-url-side-gig', () => {
  const gigUrl = core.buildHhSearchUrl({
    keywords: ['system analyst'],
    work_format: 'remote',
    engagement_type: ['part-time', 'project'],
    flexible_schedule: true,
  });
  if (!gigUrl.includes('employment=part') || !gigUrl.includes('employment=project') || !gigUrl.includes('schedule=flexible')) {
    return { ok: false, detail: 'side-gig params missing in URL: ' + gigUrl };
  }
  const fullUrl = core.buildHhSearchUrl({ keywords: ['system analyst'], work_format: 'remote', engagement_type: ['full-time'] });
  if (fullUrl.includes('employment=part') || fullUrl.includes('schedule=flexible')) {
    return { ok: false, detail: 'full-time URL should not include part-time params: ' + fullUrl };
  }
  return { ok: true };
}, 'T-77: buildHhSearchUrl() добавляет employment=part/project и schedule=flexible для подработки');

runAgy('T-78', 'execution-mode-safety-lock', () => {
  // Even if execution_mode is wrongly set to 'autonomous', is_self=false MUST force search_only
  const forced = core.getEffectiveExecutionMode({ is_self: false, execution_mode: 'autonomous' });
  if (forced !== 'search_only') return { ok: false, detail: 'is_self=false must force search_only, got ' + forced };

  const { runPipeline } = require('../scripts/filter-pipeline');
  const raw = [{ id: 'hh_10', platform: 'hh.ru', title: 'Системный аналитик', company: 'Beta', url: 'https://hh.ru/vacancy/10', posted_date: daysAgo(1), full_description: 'REST API, SQL' }];

  const otherRes = runPipeline(raw, { ...PROFILE, is_self: false, execution_mode: 'autonomous' });
  if (otherRes.summary.execution_mode !== 'search_only' || otherRes.summary.auto_apply_count !== 0 || otherRes.summary.manual_count !== 1) {
    return { ok: false, detail: 'other-CV safety lock failed: ' + JSON.stringify(otherRes.summary) };
  }

  const draftRes = runPipeline(raw, { ...PROFILE, is_self: true, execution_mode: 'draft_and_confirm' });
  if (!draftRes.summary.requires_confirmation || !draftRes.filtered[0].awaiting_confirmation) {
    return { ok: false, detail: 'draft_and_confirm flags missing: ' + JSON.stringify(draftRes.summary) };
  }
  return { ok: true };
}, 'T-78: жёсткая блокировка авто-отклика для чужих CV (is_self=false -> search_only) и draft_and_confirm');

runAgy('T-79', 'multi-profile-cli-isolation', () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-multi-'));
  try {
    const storeScript = path.resolve(__dirname, '../scripts/profile-store.js');
    const pipeScript = path.resolve(__dirname, '../scripts/filter-pipeline.js');

    // Create 3 isolated profiles: main, side-gig, friend-anna
    execFileSync(process.execPath, [storeScript, 'create', 'main', '--owner', 'Mikhail', '--mode', 'autonomous', '--activate', '--data-dir', tmpData], { stdio: 'pipe' });
    execFileSync(process.execPath, [storeScript, 'create', 'side-gig', '--side-gig', '--owner', 'Mikhail', '--data-dir', tmpData], { stdio: 'pipe' });
    execFileSync(process.execPath, [storeScript, 'create', 'friend-anna', '--other', '--owner', 'Anna', '--data-dir', tmpData], { stdio: 'pipe' });

    // Record applied ID in main ONLY
    execFileSync(process.execPath, [storeScript, 'add-applied', '--profile-id', 'main', '--platform', 'hh.ru', '--id', '555', '--data-dir', tmpData], { stdio: 'pipe' });

    // Verify list & switch active profile
    const listOut = execFileSync(process.execPath, [storeScript, 'list', '--data-dir', tmpData], { encoding: 'utf8' });
    if (!listOut.includes('* main') || !listOut.includes('side-gig') || !listOut.includes('friend-anna')) {
      return { ok: false, detail: 'list output incomplete: ' + listOut };
    }
    execFileSync(process.execPath, [storeScript, 'use', 'side-gig', '--data-dir', tmpData], { stdio: 'pipe' });

    // Verify side-gig preset fields
    const gigPath = JSON.parse(execFileSync(process.execPath, [storeScript, 'path', '--profile-id', 'side-gig', '--data-dir', tmpData], { encoding: 'utf8' })).profile_path;
    const gigProf = JSON.parse(fs.readFileSync(gigPath, 'utf8'));
    if (gigProf.execution_mode !== 'draft_and_confirm' || !gigProf.exclude_full_time_only || !gigProf.engagement_type.includes('part-time')) {
      return { ok: false, detail: 'side-gig preset mismatch: ' + JSON.stringify(gigProf) };
    }

    // Run filter-pipeline for friend-anna with hh_555 (applied in main, NOT applied in friend-anna)
    const annaPaths = JSON.parse(execFileSync(process.execPath, [storeScript, 'path', '--profile-id', 'friend-anna', '--data-dir', tmpData], { encoding: 'utf8' }));
    const annaProf = JSON.parse(fs.readFileSync(annaPaths.profile_path, 'utf8'));
    annaProf.job_title = 'системный аналитик';
    annaProf.keywords = ['системный аналитик'];
    fs.writeFileSync(annaPaths.profile_path, JSON.stringify(annaProf, null, 2));

    const rawPath = path.join(annaPaths.runs_dir, '2026-11-26', 'raw.json');
    const outPath = path.join(annaPaths.runs_dir, '2026-11-26', 'filtered.json');
    fs.mkdirSync(path.dirname(rawPath), { recursive: true });
    fs.writeFileSync(rawPath, JSON.stringify([
      { id: 'hh_555', platform: 'hh.ru', title: 'Системный аналитик', company: 'Alpha', url: 'https://hh.ru/vacancy/555', posted_date: daysAgo(1), full_description: 'REST API' },
    ]));

    execFileSync(process.execPath, [pipeScript, '--raw', rawPath, '--profile-id', 'friend-anna', '--out', outPath, '--data-dir', tmpData], { stdio: 'pipe' });
    const out = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    if (out.summary.suppressed_already_applied_or_reviewed !== 0) {
      return { ok: false, detail: 'main applied_ids leaked into friend-anna!' };
    }
    if (out.summary.execution_mode !== 'search_only' || out.summary.auto_apply_count !== 0 || out.summary.manual_count !== 1) {
      return { ok: false, detail: 'friend-anna must stay search_only with 1 manual item: ' + JSON.stringify(out.summary) };
    }
    return { ok: true };
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
}, 'T-79: CLI мультипрофили E2E (изоляция applied_ids, пресеты --side-gig и --other, list/use/path)');

runAgy('T-80', 'cli-render-html-report', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-html-'));
  try {
    const mdPath = path.join(tmpDir, 'report.md');
    const htmlPath = path.join(tmpDir, 'report.html');
    fs.writeFileSync(mdPath, [
      '# Отчёт — тест',
      '',
      '## Требуют ручного отклика [1]',
      '| Платформа | Вакансия | Свежесть |',
      '|---|---|---|',
      '| hh.ru | [2D Artist](https://hh.ru/vacancy/1) **Match: High (9/10)** | актуальна |',
      '',
      '## Приложение 1: Письма',
      '> Добрый день, команда! Вот письмо.',
    ].join('\n'));
    const scriptPath = path.resolve(__dirname, '../scripts/render-html-report.js');
    execFileSync(process.execPath, [scriptPath, '--in', mdPath, '--out', htmlPath], { stdio: 'pipe' });
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (!html.includes('badge-high') || !html.includes('pill-fresh') || !html.includes('copy-btn') || !html.includes('https://hh.ru/vacancy/1')) {
      return { ok: false, detail: 'rendered HTML missing expected badges/copy button/link' };
    }
    return { ok: true };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}, 'T-80: CLI render-html-report.js (таблицы, бейджи Match/Свежесть, кнопки копирования писем)');

console.log('\n╔══════════════════════════════════════════════════════════════╗');
console.log('║        ANTIGRAVITY CORE & CLI TESTS (T-68–T-80)             ║');
console.log('╚══════════════════════════════════════════════════════════════╝\n');

console.log(`${'ID'.padEnd(6)} ${'SCENARIO'.padEnd(36)} RESULT`);
console.log('─'.repeat(64));
for (const t of agyTests) {
  const mark = t.ok ? '✓' : '✗';
  const detail = t.ok ? '' : '  ← ' + (t.detail || t.notes);
  console.log(`${t.id.padEnd(6)} ${t.scenario.padEnd(36)} ${mark}${detail}`);
  if (t.ok) aPassed++; else aFailed++;
}
console.log('─'.repeat(64));
console.log(`\nИТОГО (Antigravity CLI/Core): ${agyTests.length} тестов | ✓ прошло: ${aPassed} | ✗ провалено: ${aFailed}\n`);

// ─── Infrastructure requirements ─────────────────────────────────────────────
console.log('══ ИНФРАСТРУКТУРА ═══════════════════════════════════════════');
console.log('  T-01–T-52: filterFull() — scripts/lib/vacancy-core.js.');
console.log('  T-53–T-59: dedupVacancies() / vacancyFingerprint() — scripts/lib/vacancy-core.js.');
console.log('  T-60–T-67: checkFreshness() — scripts/lib/vacancy-core.js.');
console.log('  T-68–T-74: salary, test-task, platform keys, CLI filter-pipeline & profile-store.');
console.log('  Не требуют: hh.ru API, сетевые вызовы, внешние npm-пакеты.');
console.log('');

const totalFailed = failed + dFailed + fFailed + aFailed;
process.exit(totalFailed > 0 ? 1 : 0);
