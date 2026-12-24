// 所有 area 字典的彙整點。每個 area 一個檔、各自獨立（避免單一字典檔膨脹）；key 跨 area 不可重複（重複會直接丟錯）。
import zh_base from './zh/base.js';
import en_base from './en/base.js';
import zh_home from './zh/home.js';
import en_home from './en/home.js';
import zh_setup from './zh/setup.js';
import en_setup from './en/setup.js';
import zh_quizview from './zh/quizview.js';
import en_quizview from './en/quizview.js';
import zh_master from './zh/master.js';
import en_master from './en/master.js';
import zh_builder from './zh/builder.js';
import en_builder from './en/builder.js';
import zh_dex from './zh/dex.js';
import en_dex from './en/dex.js';
import zh_speedline from './zh/speedline.js';
import en_speedline from './en/speedline.js';
import zh_chart from './zh/chart.js';
import en_chart from './en/chart.js';
import zh_coverage from './zh/coverage.js';
import en_coverage from './en/coverage.js';
import zh_doku from './zh/doku.js';
import en_doku from './en/doku.js';
import zh_color from './zh/color.js';
import en_color from './en/color.js';
import zh_shell from './zh/shell.js';
import en_shell from './en/shell.js';

export const AREAS = [
  { name: 'base', zh: zh_base, en: en_base },
  { name: 'home', zh: zh_home, en: en_home },
  { name: 'setup', zh: zh_setup, en: en_setup },
  { name: 'quizview', zh: zh_quizview, en: en_quizview },
  { name: 'master', zh: zh_master, en: en_master },
  { name: 'builder', zh: zh_builder, en: en_builder },
  { name: 'dex', zh: zh_dex, en: en_dex },
  { name: 'speedline', zh: zh_speedline, en: en_speedline },
  { name: 'chart', zh: zh_chart, en: en_chart },
  { name: 'coverage', zh: zh_coverage, en: en_coverage },
  { name: 'doku', zh: zh_doku, en: en_doku },
  { name: 'color', zh: zh_color, en: en_color },
  { name: 'shell', zh: zh_shell, en: en_shell },
];

function merge(lang) {
  const out = {};
  for (const area of AREAS) {
    for (const k of Object.keys(area[lang])) {
      if (k in out) throw new Error(`i18n duplicate key (${lang}): ${k} in area ${area.name}`);
      out[k] = area[lang][k];
    }
  }
  return out;
}

export const DICT = { zh: merge('zh'), en: merge('en') };
