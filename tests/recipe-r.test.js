// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The R of a recipe counts as the steps do (P-3214): each operation runs on a small table in the app, its R runs on the same table in the
 * app's own R, and the two tables are the same: columns, rows, their order and every value. An operation with R of its own is here, or is
 * named with why it cannot be compared.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const ops = D.require('data/operations');
  const codeSteps = D.require('data/code-steps');

  // Ties, gaps, a group that is empty, Swedish letters, and an order that is not the rows' own.
  const TABLE = {
    columns: [['id', 'integer'], ['region', 'text'], ['yta', 'number'], ['antal', 'integer'], ['namn', 'text'], ['start', 'date'], ['slut', 'date'], ['ordning', 'integer'], ['datumtext', 'text']],
    rows: [
      [1, 'Norr', 10.5, 5, '  Åsa   Öberg ', '2024-01-31', '2024-02-29', 4, '2024-03-05'],
      [2, 'Söder', 2.5, null, 'eva-lena EK', '2023-12-31', '2024-01-01', 1, '2024-01-15'],
      [3, 'Norr', null, 7, null, null, '2024-05-05', 3, 'okänt'],
      [4, null, 40, 7, 'eva-lena EK', '2020-02-29', '2024-02-28', 2, null],
      [5, 'Söder', -2.5, 0, '', '2024-06-15', '2022-06-16', 7, '2024-02-01'],
      [6, 'Norr', 30.25, 12, 'Per 12, 3 tr.', '2024-12-30', '2025-01-05', 6, '2023-11-30'],
      [7, null, 0, 5, 'Örjan', '2021-01-03', null, null, '2024-01-02'],
      [8, 'Söder', 30.25, -3, 'ÅSA', '2024-07-04', '2024-07-04', 5, '2024-12-24'],
    ],
  };
  const SERIES = {
    columns: [['serie', 'text'], ['period', 'text'], ['varde', 'number'], ['antal', 'integer']],
    // Not in the order of time; one month is missing, one is there twice, one value is empty and one period is no period.
    rows: [].concat(...['B', 'A'].map((s, k) => Array.from({ length: 27 }, (_, i) => { const m = 26 - i; return [s, `${2022 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`, m === 9 ? null : Math.round((k * 50 + 100 + m * 2 + 10 * Math.sin(m)) * 100) / 100, m]; }).filter((r) => !(k && r[1] === '2022-05'))), [['A', '2022-03', 7, 1], ['A', 'okänt', 3, 2], [null, '2022-01', 4, 3]]),
  };
  // Long enough for a season; C is two years and no more, which is too little.
  const FULL = { columns: SERIES.columns, rows: [].concat(...['A', 'B', 'C'].map((s, k) => Array.from({ length: k === 2 ? 24 : 36 }, (_, m) => [s, `${2022 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`, k * 5 + m + (m % 12), m]))) };
  const TEXTS = {
    columns: [['a', 'text']],
    rows: [['12,5'], ['1 234'], ['3.5'], ['-2,5'], ['2,5'], ['abc'], [''], [null], ['100000'], ['1.234,5']],
  };
  const DATES = { columns: [['a', 'text']], rows: [['2024-01-31'], ['31.12.2023'], ['5/2/2024'], ['20240229'], ['x'], [''], [null], ['2024-03-01 10:30'], ['2024-03-01T10:30:15']] };
  // One instant in three zones, one time without a zone, and an offset that comes before the first UTC (P-3231).
  const ZONES = { columns: [['a', 'text']], rows: [['2024-03-01T10:30:15'], ['2024-03-01T23:30:00+02:00'], ['2024-03-01T21:30:00Z'], ['2024-03-01 16:30-05:00'], ['2024-02-29T23:59:59.5+00:00'], ['x'], [null]] };
  const YES = { columns: [['a', 'text']], rows: [['ja'], ['NEJ'], ['x'], ['kanske'], [''], [null], ['1'], ['0']] };
  const SPLIT = { columns: [['a', 'text']], rows: [['x;y;z'], ['x'], ['x;'], [''], [null], ['x;;z;q']] };
  const WIDE = { columns: [['ort', 'text'], ['ar', 'text'], ['varde', 'integer'], ['not', 'text']].slice(0, 3), rows: [['Umeå', '2024', 1], ['Bor', '2023', 2], ['Umeå', '2024', 4], ['Bor', '2025', null], [null, '2023', 9], ['Umeå', '2023', null]] };
  const BROKEN = { columns: [['a', 'text']], rows: [['Ã–rebro'], ['Örebro'], ['Ã…re – Ã¤r'], ['â‚¬ 5'], [null], ['Malmo']] };

  /** The operation, its choices, and the table when it is another than TABLE; `label` tells two of an operation apart. */
  const CASES = [
    ['rename_column', { column: 'yta', name: 'area m²' }], ['set_label', { column: 'yta', label: 'Yta', description: 'Mätt', unit: 'm²' }], ['set_label', { column: 'yta', label: '', description: '', unit: '' }], ['drop_columns', { columns: ['yta', 'namn'] }],
    ['reorder_columns', { order: ['namn', 'id'] }], ['duplicate_column', { column: 'yta', name: 'kopia' }], ['clean_names', {}, { columns: [['Årets yta (m²)', 'number'], ['arets yta m', 'text'], ['2024', 'integer']], rows: [[1.5, 'a', 3]] }],
    ['set_type', { column: 'a', type: 'number' }, TEXTS], ['set_type', { column: 'a', type: 'number', decimal: 'comma' }, TEXTS], ['set_type', { column: 'a', type: 'integer' }, TEXTS],
    ['set_type', { column: 'a', type: 'date' }, DATES], ['set_type', { column: 'a', type: 'date', dateFormat: 'DD/MM/YYYY' }, DATES], ['set_type', { column: 'a', type: 'datetime' }, DATES], ['set_type', { column: 'a', type: 'boolean' }, YES],
    ['set_type', { column: 'antal', type: 'text' }], ['set_type', { column: 'start', type: 'text' }], ['set_type', { column: 'yta', type: 'integer' }], ['set_type', { column: 'antal', type: 'boolean' }],
    ['replace_text', { columns: ['namn'], find: 'a', replace: '$1\\', caseInsensitive: true }], ['replace_text', { columns: ['namn'], find: '(\\w+)-(\\w+)', replace: '$2 $1', regex: true }], ['replace_text', { columns: ['namn'], find: '.', replace: '' }],
    ['trim', { columns: ['namn'], squish: true }], ['trim', { columns: ['namn'], squish: false }],
    ['change_case', { columns: ['namn', 'region'], mode: 'upper' }], ['change_case', { columns: ['namn'], mode: 'lower' }], ['change_case', { columns: ['namn'], mode: 'title' }], ['fix_encoding', { columns: ['a'] }, BROKEN],
    ['replace_value', { column: 'region', from: 'Norr', to: 'Norra' }], ['replace_value', { column: 'antal', from: '7', to: '8' }], ['replace_value', { column: 'namn', fromEmpty: true, to: 'okänd' }], ['replace_value', { column: 'antal', from: '5', toEmpty: true }], ['replace_value', { column: 'start', from: '2024-06-15', to: '2024-06-16' }],
    ['fill_missing', { column: 'antal', mode: 'constant', value: '9' }], ['fill_missing', { column: 'region', mode: 'constant', value: 'Väst' }], ...['previous', 'next', 'mostcommon'].flatMap((mode) => ['region', 'namn', 'antal'].map((column) => ['fill_missing', { column, mode }])), ['fill_missing', { column: 'start', mode: 'previous' }],
    ...['mean', 'median'].flatMap((mode) => ['yta', 'antal'].map((column) => ['fill_missing', { column, mode }])),
    ['pseudonymize', { columns: ['namn', 'region'], method: 'mask', keepStart: 1, keepEnd: 1 }], ['pseudonymize', { columns: ['namn', 'antal'], method: 'sequence', prefix: 'P', length: 4 }],
    ['edit_cell', { rowid: 3, column: 'yta', value: '12,5' }], ['edit_cell', { rowid: 3, column: 'antal', value: '' }], ['edit_cell', { rowid: 1, column: 'start', value: '2024-02-01' }],
    ['add_row', { values: '{"region":"Väst","yta":"3.5","antal":4,"start":"2024-01-01"}' }], ['add_row', { values: '{}' }], ['delete_row', { rowid: 3 }],
    ...["yta >= 10 and region = 'Norr'", 'region is null', "antal <> 7 or namn like 'eva%'"].flatMap((where) => [false, true].map((keep) => ['delete_rows', { where, keep }])), ['delete_rows', { where: 'a = \'x\'' }, SPLIT],
    ['remove_duplicates', { columns: ['namn'], leaveBlank: true }], ['remove_duplicates', { columns: ['region'], leaveBlank: false }], ['remove_duplicates', { columns: [] }, { columns: [['a', 'text']], rows: [['x'], ['x'], [null], [null]] }],
    ['add_column', { name: 'ny', type: 'number', expression: 'round(yta / 4.0, 1)' }], ['add_column', { name: 'ny', type: 'text', expression: "coalesce(region, 'ingen') || '-' || id" }], ['add_column', { name: 'ny', type: 'boolean', expression: 'yta > 10' }], ['add_column', { name: 'ny', type: 'integer', expression: 'antal / 2' }], ['add_column', { name: 'ny', type: 'date', expression: 'max(start, slut)' }],
    ['combine_columns', { columns: ['region', 'antal', 'start'], separator: ' / ', name: 'ihop' }], ['split_column', { column: 'a', delimiter: ';', parts: 2 }, SPLIT], ['split_column', { column: 'a', delimiter: ';', parts: 3 }, SPLIT],
    ['pivot_longer', { columns: ['yta', 'antal'], namesTo: 'matt', valuesTo: 'v' }], ['pivot_longer', { columns: ['yta', 'region'], namesTo: 'matt', valuesTo: 'v' }], ['pivot_wider', { names: 'ar', values: 'varde' }, WIDE],
    ['round_numbers', { columns: ['yta', 'antal'], decimals: 0 }], ...['floor', 'ceil', 'trunc'].map((mode) => ['round_numbers', { columns: ['yta'], decimals: 1, mode }]), ['round_numbers', { columns: ['a'], decimals: 2 }, { columns: [['a', 'number']], rows: [[1.005], [-1.005], [2.675], [null], [123.455]] }],
    ['pad_text', { columns: ['antal', 'region'], length: 6, fill: '0' }], ['pad_text', { columns: ['namn'], length: 6, fill: '*', side: 'right' }], ...['digits', 'letters', 'punct', 'spaces'].map((mode) => ['clean_chars', { columns: ['namn'], mode }]),
    ['recode_values', { column: 'region', mapping: 'Norr = N\nSöder =' }], ['recode_values', { column: 'region', mapping: 'Norr = N', others: 'empty' }], ['recode_values', { column: 'antal', mapping: '5 = 50\n7 = 70' }], ['recode_values', { column: 'antal', mapping: '5 = fem' }],
    ...['asc', 'desc'].flatMap((direction) => ['yta', 'namn', 'region'].map((column) => ['sort_rows', { column, direction }])),
    ...['largest', 'smallest'].flatMap((which) => [undefined, 'region'].flatMap((group) => [['keep_top', { column: 'yta', count: 2, which, group }], ['keep_top', { column: 'namn', count: 3, which, group }]])),
    ['remove_empty', { emptyRows: true, emptyColumns: true }, { columns: [['a', 'text'], ['b', 'integer'], ['c', 'text']], rows: [['x', 1, null], [' ', null, ''], [null, 2, null]] }],
    ['substring', { column: 'namn', from: 'start', start: 3, length: 4, name: 'del' }], ['substring', { column: 'namn', from: 'end', length: 3, name: 'del' }], ['substring', { column: 'antal', from: 'start', start: 1, length: 1, name: 'del' }],
    ...['year', 'quarter', 'month', 'week', 'weekday', 'day', 'dayofyear', 'yearmonth'].map((part) => ['date_part', { column: 'start', part, name: 'del' }]), ['date_part', { column: 'datumtext', part: 'month', name: 'del' }],
    ['date_part', { column: 'a', part: 'hour', name: 'del' }, { columns: [['a', 'datetime']], rows: [['2024-01-01 13:05:00'], [null]] }],
    ...['days', 'weeks', 'months', 'years'].map((unit) => ['date_diff', { start: 'start', end: 'slut', unit, name: 'tid' }]), ['date_diff', { start: 'datumtext', end: 'slut', unit: 'days', name: 'tid' }], ['date_diff', { start: 'start', unit: 'years', name: 'tid' }],
    ['bin_numeric', { column: 'yta', method: 'breaks', breaks: '0; 10,5; 30', name: 'klass' }], ['bin_numeric', { column: 'antal', method: 'breaks', breaks: '0, 5, 10', name: 'klass' }], ['bin_numeric', { column: 'yta', method: 'equal', count: 4, name: 'klass' }], ['bin_numeric', { column: 'antal', method: 'equal', count: 3, name: 'klass' }], ['bin_numeric', { column: 'yta', method: 'quantiles', count: 3, name: 'klass' }],
    ...[undefined, 'region'].flatMap((group) => [
      ['share_of_total', { column: 'yta', group, name: 'ny' }], ['share_of_total', { column: 'antal', group, percent: false, name: 'ny' }],
      ...['min', 'dense', 'row'].flatMap((method) => ['largest', 'smallest'].map((which) => ['rank_values', { column: 'yta', which, method, group, name: 'ny' }])), ['rank_values', { column: 'namn', which: 'largest', method: 'min', group, name: 'ny' }],
      ['running_total', { column: 'antal', order: 'ordning', group, name: 'ny' }], ['running_total', { column: 'yta', order: 'namn', group, name: 'ny' }],
      ['change_previous', { column: 'yta', order: 'ordning', group, name: 'ny' }], ['change_previous', { column: 'antal', order: 'ordning', group, mode: 'percent', name: 'ny' }],
    ]),
    ['share_of_total', { column: 'a', name: 'ny' }, { columns: [['a', 'number']], rows: [[1], [-1]] }],
    ['standardize', { column: 'yta', method: 'zscore', name: 'ny' }], ['standardize', { column: 'antal', method: 'minmax', name: 'ny' }], ...['zscore', 'minmax'].map((method) => ['standardize', { column: 'a', method, name: 'ny' }, { columns: [['a', 'number']], rows: [[3], [3], [null]] }]),
    ['set_value_labels', { column: 'antal', labels: '5 = Fem\n7 = Sju' }], ['set_value_labels', { column: 'region', labels: 'Norr = Norra\nSöder = Södra' }],
    ['apply_value_labels', { column: 'antal', direction: 'labels' }, TABLE, [['set_value_labels', { column: 'antal', labels: '5 = Fem\n7 = Sju' }]]], ['apply_value_labels', { column: 'region', direction: 'codes' }, TABLE, [['set_value_labels', { column: 'region', labels: 'N = Norr\nS = Söder' }]]],
    ['set_on_rows', { column: 'yta', value: '99,5', where: "region = 'Norr'" }], ['set_on_rows', { column: 'namn', value: '', where: 'antal > 5' }],
    ['regex_filter', { column: 'namn', pattern: '^eva', keep: 'matching' }], ['regex_filter', { column: 'namn', pattern: 'å', caseInsensitive: true, keep: 'other' }],
    ['regex_extract', { column: 'namn', pattern: '(\\p{L}+)-(\\p{L}+)', names: 'a, b' }], ['regex_extract', { column: 'namn', pattern: '\\d+', which: 'all', names: 'tal' }], ['regex_extract', { column: 'namn', pattern: '\\d+', names: 'tal' }],
    ['regex_flag', { column: 'namn', pattern: '\\d', name: 'ny' }], ['regex_count', { column: 'namn', pattern: '[ae]', caseInsensitive: true, name: 'ny' }], ['regex_split', { column: 'a', pattern: ';', parts: 3, name: 'd' }, SPLIT],
    ['ts_period', { column: 'period', frequency: 'quarter', name: 'kv' }, SERIES], ['ts_period', { column: 'period', frequency: 'auto', name: 'p' }, { columns: [['period', 'text']], rows: [['2024M03'], ['2024K1'], ['Q2 2023'], ['2021'], ['202403'], ['x'], [null], ['2024-13']] }],
    ...['sum', 'mean', 'min', 'max', 'last'].map((how) => ['ts_aggregate', { period: 'period', to: 'year', columns: ['varde', 'antal'], how, groups: ['serie'] }, SERIES]), ['ts_aggregate', { period: 'period', to: 'quarter', columns: ['varde'], how: 'sum', groups: [] }, SERIES],
    ...['previous', 'year'].flatMap((compare) => ['percent', 'absolute'].flatMap((mode) => [['serie'], []].map((groups) => ['ts_change', { column: 'varde', period: 'period', groups, compare, mode, name: 'ny' }, SERIES]))),
    ['ts_index', { column: 'varde', period: 'period', groups: ['serie'], base: '2022', name: 'ny' }, SERIES], ['ts_index', { column: 'varde', period: 'period', groups: [], base: '2022-03', name: 'ny' }, SERIES],
    ...[[3, false], [3, true], [4, true]].map(([window, centered]) => ['ts_moving', { column: 'varde', period: 'period', groups: ['serie'], window, centered, name: 'ny' }, SERIES]),
    ['ts_seasonal', { column: 'varde', period: 'period', groups: ['serie'], frequency: '12', name: 'rensad' }, FULL],
    ['predict_model', { name: 'ny', model: { kind: 'linear', intercept: 1.5, terms: [{ column: 'id', level: null, coefficient: 2 }, { column: 'antal', level: null, coefficient: -0.5 }] } }],
  ];
  CASES.push(['set_type', { column: 'a', type: 'datetime' }, ZONES], ['set_type', { column: 'a', type: 'datetime' }, { columns: ZONES.columns, rows: ZONES.rows.filter((r) => !/[+-]0[25]:/.test(String(r[0]))) }],
    ...['trim', 'sort_rows'].map((op) => [op, op === 'trim' ? { columns: ['region'], squish: true } : { column: 'yta', direction: 'asc' }, TABLE, [['set_value_labels', { column: 'region', labels: 'Norr = Norra\nSöder = Södra' }], ['set_value_labels', { column: 'antal', labels: '5 = Fem\n7 = Sju' }]]]),
    ['set_type', { column: 'antal', type: 'text' }, TABLE, [['set_value_labels', { column: 'antal', labels: '5 = Fem\n7 = Sju' }]]]);

  // The app's own functions in an expression (P-3230), on a column whose texts give each something to do.
  const OWN = {
    columns: [['a', 'text'], ['n', 'number'], ['i', 'integer'], ['d', 'date'], ['p', 'text'], ['t', 'text']],
    rows: [['  Åsa   ÖBERG-ek ', 12.345, 7, '2024-02-29', '2024-03', '2024-03-01T23:30:00+02:00'], ['1 234,5', -2.5, -3, '2023-12-31', '2024K1', '2024-03-01 10:30'], ['2.5', 40, 0, '2021-01-03', 'Q2 2023', '31.12.2023 08:05'],
      ['Ã–rebro (väst)', null, null, null, '2021', 'x'], ["it's dm_upper(a), ja", 0.5, 12, '2024-07-01', 'x', null], [null, 1e6, 100000, '2020-02-29', null, '20240229'], ['ja', 3, 1, '2024-01-31', '2024-1', '2024-01-31T10:00Z']],
  };
  const TEXT_OF = ["dm_upper(a)", "dm_lower(a)", "dm_title(a)", "dm_squish(a)", "dm_fix_encoding(a)", "dm_mask(a, 1, 2, '#')", "dm_mask(i, 1, 0, NULL)", "dm_pad(i, 5, '0', 'left')", "dm_pad(n, 7, NULL, 'right')", "dm_replace(a, 'a', '$1\\', 1)", "dm_replace(a, '.', '!', 0)",
    "dm_shape(a, 1)", "dm_shape(a, 0)", "dm_parse_date(t, NULL)", "dm_parse_date(t, 'DD.MM.YYYY HH:mm')", "dm_parse_datetime(t, NULL)", "dm_zone(t)", "dm_in_zone(t, 'UTC')", "dm_in_zone(t, '-03:30')", "dm_period(p, 'auto')", "dm_period(p, 'quarter')", "dm_period_date(p)", "dm_period_shift(p, -1)",
    "dm_date_part(d, 'yearmonth')", "dm_regex_extract(a, '(\\p{L}+)-(?<b>\\p{L}+)', 'b', '')", "dm_regex_extract(a, 'öb', 0, 'i')", "dm_regex_all(a, '\\p{L}+', 0, '/', '')", "dm_regex_all(a, '\\d', NULL, NULL, NULL)", "dm_regex_split(a, '\\s+', 2, 2, '')", "dm_regex_split(a, '[, ]', i, 0, '')",
    // Inside each other, within SQL's own, with their names in a text, and in a query of their own.
    "dm_upper(dm_squish(a)) || ' ' || coalesce(DM_PAD ( i , 3 , '0' , 'left' ), 'dm_lower(a)')", "case when dm_regex_test(a, 'ek', '') = 1 then dm_title(a) else 'it''s dm_upper(a)' end", "(select max(dm_lower(a)) from data) -- dm_upper(\n"];
  TEXT_OF.push("dm_round(a, 1, 'round')", "dm_round('  ', 0, 'round')", "typeof(dm_round(a, 0, 'round'))", "regexp_replace(a, '(\\p{L})(\\p{L})', '$2$1$$$&$3', NULL)", "regexp_replace(a, '(?<x>ö)', '<$<x>>\\1', 'i')", "regexp_replace(a, '[', 'x', 'g')", "regexp_replace(a, '\\s+', NULL, 'g')", "regexp_replace(n, '0', '$1', '')",
    "case when a regexp '^[1-9]' then 'tal' when not a regexp 'ek' and a not regexp 'ja' then 'annat' else 'regexp ''a''' end");
  const NUMBER_OF = ["regexp('Ö', a)", "regexp('[', a)", "a regexp '^\\s+Å' or a REGEXP ('ja' || '$') and i > 0", "(a || 'x') not regexp 'jax$' = 1", "coalesce(a, '') regexp case when i > 5 then 'Å' else '\\d' end", "2 + (dm_lower(a) regexp 'öb')", "(select sum(a regexp 'a') from data)", "dm_round(n, 1, 'round')", "dm_round(n, 0, 'floor')", "dm_round(n, -1, NULL)", "dm_parse_number(a, NULL)", "dm_parse_number(a, 'comma')", "dm_parse_number(n, NULL) + 1", "dm_parse_bool(a)", "dm_logistic(n / 100)", ...['year', 'quarter', 'month', 'week', 'weekday', 'day', 'dayofyear', 'hour'].map((x) => `dm_date_part(t, '${x}')`),
    "dm_date_part(d, 'week')", ...['days', 'weeks', 'months', 'years'].map((x) => `dm_date_diff(d, '2024-02-28', '${x}')`), "dm_date_diff(d, t, 'days')", "dm_regex_test(a, '^[A-ZÅÄÖ]', '')", "dm_regex_count(a, 'e', 'i')", "(select sum(dm_round(n, 0, 'round')) from data where i > 0)"];
  CASES.push(...TEXT_OF.map((expression) => ['add_column', { name: 'ny', type: 'text', expression }, OWN]), ...NUMBER_OF.map((expression) => ['add_column', { name: 'ny', type: 'number', expression }, OWN]),
    ...[true, false].map((keep) => ['delete_rows', { where: "dm_lower(a) like '%ö%' or dm_date_part(d, 'month') = 1", keep }, OWN]), ['set_on_rows', { column: 'i', value: '9', where: "dm_regex_test(a, 'ja$', '')" }, OWN]);
  /** The app's functions that R has no twin of, and why: an expression with one says so instead of the R's own error. */
  const APP_ONLY = {
    dm_hash: 'digest is not in the app\'s R', dm_valid_id: 'the identity numbers of six countries', dm_has_personal: 'the review before sharing', dm_personal_guess: 'the review', dm_mask_personal: 'the review', dm_personal_matches: 'the review', dm_fingerprint: 'the search for values that are nearly the same',
    dm_geo_lon: 'geometry', dm_geo_lat: 'geometry', dm_geo_area: 'geometry', dm_geo_length: 'geometry', dm_to_lon: 'geometry', dm_to_lat: 'geometry', dm_to_east: 'geometry', dm_to_north: 'geometry', dm_region: 'the app\'s boundaries',
  };
  /** Operations whose R is not compared, and why. */
  const NOT_COMPARED = {
    sample_rows: 'R draws other rows from the same seed; how many is tried below', geo_centroid: 'sf is not in the app\'s R', geo_area: 'sf', geo_length: 'sf', geo_reproject: 'sf', geo_region: 'sf',
    geo_from_system: 'sf', plan_changeset: 'only a comment, as every step of a plan', plan_facts_set: 'only a comment', map_changeset: 'only a comment', r_step: 'the code is the person\'s own (tests/code-steps)',
  };

  const same = (a, b) => {
    if (a === null || b === null || a === undefined || b === undefined) return (a === null || a === undefined) && (b === null || b === undefined);
    if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    return String(a) === String(b);
  };
  const names = (columns) => columns.map((c) => ops.q(c.name)).join(', ');
  const valuesOf = async (engine, columns) => { const r = await engine.exec(`select ${names(columns)} from data order by rowid`); return r[0] ? r[0].values : []; };

  /** What a column says of itself: its label, description and unit, and what its codes stand for (P-3231). */
  const said = (columns) => columns.map((c) => [c.label || c.name, c.description || null, c.unit || null, c.valueLabels ? c.valueLabels.labels.map((x) => x.map(String)) : null]);
  /** What the steps give in the app and what their R gives, as [columns, rows, what the columns say]. @returns {Promise<{code: string, app: any[], r: any[]}>} */
  async function both(steps, table, before = []) {
    const meta = await datasets.create({ name: 'R och steget', columns: table.columns.map(([name, type]) => ({ name, type, label: 'Etikett ' + name, description: 'Om ' + name, unit: 'enhet ' + name })), rows: table.rows });
    try {
      for (const [id, p] of before) await recipes.apply(meta.id, id, p);
      const first = await datasets.ensureOpen(meta.id); const ctx = ops.makeContext(first.engine, first.columns);
      const code = steps.map(([op, params]) => ops.get(op).toR(params, ctx)).join('\n');
      let r; try {
        // A run as of another day (?datum=, tests/setup.js) moves the page's clock and not R's: R is told the page's day.
        const as = /** @type {any} */ (Date).movedDays ? code.replace(/Sys\.Date\(\)/g, `as.Date('${new Date().toISOString().slice(0, 10)}')`) : code;
        const got = await codeSteps.runCode('r', ctx, `function(df) {\n${as}\ndf\n}`, {});
        try { r = [got.columns.map((c) => c.name), await valuesOf(got.tmp, got.columns), said(got.columns)]; } finally { got.tmp.terminate(); }
      } catch (err) { r = [['R: ' + String((err && err.message) || err).slice(0, 300)], [], []]; }
      for (const [op, params] of steps) await recipes.apply(meta.id, op, JSON.parse(JSON.stringify(params)));
      const after = await datasets.ensureOpen(meta.id); const columns = await datasets.columns(meta.id);
      return { code, app: [columns.map((c) => c.name), await valuesOf(after.engine, columns), said(columns)], r };
    } finally { await datasets.remove(meta.id); }
  }

  test('recipe R: every operation has its R tried here, or a reason why not', (assert) => {
    const tried = new Set(CASES.map((c) => c[0]));
    const unread = ops.list().filter((op) => {
      if (tried.has(op.id) || NOT_COMPARED[op.id]) return false;
      // One that only says what it did, as a comment, counts nothing that could be wrong.
      let text; try { text = String(op.toR(Object.fromEntries((op.params || []).map((p) => [p.name, p.type === 'columns' ? ['a'] : 'a'])), ops.makeContext(null, []))); } catch (_err) { return true; }
      return text.split('\n').some((l) => l.trim() && !/^\s*#/.test(l)) && !/<- NA_real_$/.test(text);
    });
    assert.deepEqual(unread.map((op) => op.id), []);
    return `${tried.size} operations, ${CASES.length} cases`;
  });

  test('recipe R: every function of the app is tried in an expression here, or a reason why not, and R says which it lacks (P-3230)', async (assert) => {
    const all = [...new Set([...D.require('engines/sqlite/worker-source').toString().matchAll(/create_function\('(\w+)'/g)].map((m) => m[1]))];
    const tried = [...TEXT_OF, ...NUMBER_OF].join(' ').toLowerCase();
    assert.deepEqual(all.filter((f) => !APP_ONLY[f] && !tried.includes(f + '(')), []); assert.ok(all.length > 40, String(all.length));
    const { r } = await both([['add_column', { name: 'ny', type: 'integer', expression: "dm_valid_id(a, 'se_pnr')" }]], OWN);
    assert.ok(/dm_valid_id\(\)/.test(r[0][0]) && !/no such function/.test(r[0][0]), r[0][0]);
    const packages = await D.ensure(['engines'], () => D.require('engines/r/packages'));
    assert.ok(Array.from(packages.referenced('dm_sql(df, "DM_regex_test(a, \'b\', \'\')")')).includes('stringr'), 'what the twin needs comes with the code');
    return `${all.length} functions`;
  }, 60000);

  const PART = 40;
  for (let at = 0; at < CASES.length; at += PART) {
    test(`recipe R: the R of a step gives the table the step gives (${at / PART + 1})`, async (assert) => {
      const wrong = [];
      for (const [op, params, table, before] of CASES.slice(at, at + PART)) {
        const { code, app, r } = await both([[op, params]], table || TABLE, before);
        let what = '';
        if (JSON.stringify(app[0]) !== JSON.stringify(r[0])) what = `columns ${JSON.stringify(app[0])}, in R ${JSON.stringify(r[0])}`;
        else if (app[1].length !== r[1].length) what = `${app[1].length} rows, in R ${r[1].length}`;
        else app[1].some((row, i) => row.some((v, k) => { if (same(v, r[1][i][k])) return false; what = `row ${i + 1} ${app[0][k]}: ${JSON.stringify(v)}, in R ${JSON.stringify(r[1][i][k])}`; return true; }));
        if (!what) app[2].some((x, k) => { if (JSON.stringify(x) === JSON.stringify(r[2][k])) return false; what = `${app[0][k]} says ${JSON.stringify(x)}, in R ${JSON.stringify(r[2][k])}`; return true; });
        if (what) wrong.push(`${op} ${JSON.stringify(params)}: ${what} [${code.slice(0, 240)}]`);
      }
      for (const w of wrong) console.log('RECIPE-R ' + w);
      assert.equal(wrong.length, 0, wrong.length + ' differ: ' + wrong.join(' || ').slice(0, 6000));
      return 'ok';
    }, 420000);
  }

  test('recipe SQL: the SQL of a time series step gives the table the step gives (P-3228)', async (assert) => {
    const wrong = [];
    for (const [op, params, table] of CASES.filter((c) => /^ts_/.test(c[0]) && c[0] !== 'ts_seasonal' && !c[3])) {
      const make = async () => { const meta = await datasets.create({ name: 'SQL och steget', columns: (table || TABLE).columns.map(([name, type]) => ({ name, type, label: name })), rows: (table || TABLE).rows }); return meta.id; };
      const a = await make(); const b = await make();
      try {
        const own = await datasets.ensureOpen(b); await own.engine.execMany(ops.get(op).toSQL(params, ops.makeContext(own.engine, own.columns))); await recipes.apply(a, op, JSON.parse(JSON.stringify(params)));
        const read = async (id) => { const h = await datasets.ensureOpen(id); const r = await h.engine.exec('select * from data order by rowid'); return r[0] ? [r[0].columns, r[0].values] : []; };
        const [step, sql] = [await read(a), await read(b)]; if (JSON.stringify(step) !== JSON.stringify(sql)) wrong.push(`${op} ${JSON.stringify(params)}: ${JSON.stringify(step).slice(0, 300)}, in SQL ${JSON.stringify(sql).slice(0, 300)}`);
      } catch (err) { wrong.push(`${op} ${JSON.stringify(params)}: ${/** @type {any} */ (err).message}`); } finally { await datasets.remove(a); await datasets.remove(b); }
    }
    assert.equal(wrong.length, 0, wrong.length + ' differ: ' + wrong.join(' || ').slice(0, 4000));
    return 'ok';
  }, 120000);

  test('recipe R: a change by hand reaches the same row in R as in the app after rows have gone, moved and come', async (assert) => {
    const edit = (rowid, value) => ['edit_cell', { rowid, column: 'namn', value }];
    const { app, r, code } = await both([
      ['delete_row', { rowid: 2 }], edit(5, 'fem'), ['share_of_total', { column: 'yta', group: 'region', name: 'andel' }], ['delete_rows', { where: 'antal = 12' }], edit(7, 'sju'), ['rename_column', { column: 'antal', name: 'n' }],
      ['add_row', { values: '{"namn":"ny"}' }], edit(9, 'nio'), ['keep_top', { column: 'yta', count: 5 }], edit(8, 'åtta'), ['sort_rows', { column: 'yta', direction: 'asc' }], edit(1, 'ett'), ['remove_empty', { emptyRows: true }], ['delete_row', { rowid: 3 }],
    ], TABLE);
    assert.deepEqual(r, app, code); assert.deepEqual(app[1].map((row) => row[4]), ['ett', 'sju', 'åtta', 'eva-lena EK']);
    return 'ok';
  }, 120000);

  test('recipe R: the whole script runs as it is in a new R session, and gives the app a dataset like the one it came from', async (assert) => {
    const { bridge } = await D.ensure(['engines'], () => D.require('data/r-bridge'));
    const meta = await datasets.create({ name: 'R-skriptet', columns: TABLE.columns.map(([name, type]) => ({ name, type, label: name })), rows: TABLE.rows }); let made = null;
    try {
      await bridge.restart(); await recipes.apply(meta.id, 'trim', { columns: ['namn'], squish: true }); await recipes.apply(meta.id, 'rank_values', { column: 'yta', which: 'largest', method: 'min', group: 'region', name: 'plats' }); await recipes.apply(meta.id, 'date_part', { column: 'start', part: 'month', name: 'manad' });
      const script = await recipes.toR(meta.id); const { entries } = await bridge.run(script);
      made = (entries.find((e) => e.kind === 'dataset') || {}).meta; assert.ok(made, JSON.stringify(entries.slice(1)).slice(0, 800));
      const of = async (id) => { const h = await datasets.ensureOpen(id); return (await valuesOf(h.engine, h.columns)); };
      const [app, r] = [await of(meta.id), await of(made.id)]; assert.ok(app.length === r.length && app.every((row, i) => row.length === r[i].length && row.every((v, k) => same(v, r[i][k]))), JSON.stringify([app, r]).slice(0, 1500));
    } finally { await datasets.remove(meta.id); if (made) await datasets.remove(made.id); }
    return 'ok';
  }, 240000);

  test('recipe R: a sample has as many rows in R as in the app', async (assert) => {
    for (const p of [{ count: 3, unit: 'rows', seed: 2 }, { count: 45, unit: 'percent', seed: 1 }, { count: 100, unit: 'rows' }]) {
      const { app, r } = await both([['sample_rows', p]], TABLE); assert.deepEqual([r[0], r[1].length, r[2]], [app[0], app[1].length, app[2]], JSON.stringify(p) + ' ' + r[0][0]);
    }
    return 'ok';
  }, 120000);
})();
