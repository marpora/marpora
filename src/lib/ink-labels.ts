import type { Language } from './i18n'
const keys = ['tools', 'pointer', 'pen', 'highlighter', 'eraser', 'undo', 'clear', 'color', 'width', 'fullscreen', 'red', 'blue', 'yellow', 'white', 'black'] as const
const labels: Record<Language, string[]> = {
  en: ['Drawing tools', 'Pointer (V)', 'Pen (P)', 'Highlighter (H)', 'Eraser (E)', 'Undo stroke', 'Clear this slide', 'Ink color', 'Stroke width', 'Toggle fullscreen', 'Red', 'Blue', 'Yellow', 'White', 'Black'],
  zh: ['涂写工具', '指针 (V)', '画笔 (P)', '荧光笔 (H)', '橡皮 (E)', '撤销笔迹', '清空本页', '笔迹颜色', '笔画粗细', '切换全屏', '红色', '蓝色', '黄色', '白色', '黑色'],
  'zh-TW': ['塗寫工具', '指標 (V)', '畫筆 (P)', '螢光筆 (H)', '橡皮擦 (E)', '復原筆跡', '清空本頁', '筆跡顏色', '筆畫粗細', '切換全螢幕', '紅色', '藍色', '黃色', '白色', '黑色'],
  ja: ['描画ツール', 'ポインター (V)', 'ペン (P)', '蛍光ペン (H)', '消しゴム (E)', '描画を元に戻す', 'このスライドを消去', 'インクの色', '線の太さ', '全画面切り替え', '赤', '青', '黄', '白', '黒'],
  de: ['Zeichenwerkzeuge', 'Zeiger (V)', 'Stift (P)', 'Textmarker (H)', 'Radierer (E)', 'Strich rückgängig', 'Diese Folie löschen', 'Stiftfarbe', 'Strichstärke', 'Vollbild umschalten', 'Rot', 'Blau', 'Gelb', 'Weiß', 'Schwarz'],
  ko: ['그리기 도구', '포인터 (V)', '펜 (P)', '형광펜 (H)', '지우개 (E)', '획 실행 취소', '현재 슬라이드 지우기', '잉크 색상', '선 굵기', '전체 화면 전환', '빨강', '파랑', '노랑', '흰색', '검정'],
  fr: ['Outils de dessin', 'Pointeur (V)', 'Stylo (P)', 'Surligneur (H)', 'Gomme (E)', 'Annuler le trait', 'Effacer cette diapositive', 'Couleur', 'Épaisseur du trait', 'Basculer en plein écran', 'Rouge', 'Bleu', 'Jaune', 'Blanc', 'Noir'],
  es: ['Herramientas de dibujo', 'Puntero (V)', 'Lápiz (P)', 'Resaltador (H)', 'Borrador (E)', 'Deshacer trazo', 'Borrar esta diapositiva', 'Color de tinta', 'Grosor del trazo', 'Alternar pantalla completa', 'Rojo', 'Azul', 'Amarillo', 'Blanco', 'Negro'],
  pt: ['Ferramentas de desenho', 'Ponteiro (V)', 'Caneta (P)', 'Marca-texto (H)', 'Borracha (E)', 'Desfazer traço', 'Limpar este slide', 'Cor da tinta', 'Espessura do traço', 'Alternar tela cheia', 'Vermelho', 'Azul', 'Amarelo', 'Branco', 'Preto'],
}
export const inkLabels = (language: Language) => Object.fromEntries(keys.map((key, i) => [key, labels[language][i]])) as Record<typeof keys[number], string>
