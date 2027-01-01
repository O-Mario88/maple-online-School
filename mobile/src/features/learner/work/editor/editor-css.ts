import { Maple, Radii, Space } from '@/constants/maple';

import { MATHS } from './solution-html';

const MONO = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const SERIF = '"Cambria Math", Cambria, "STIX Two Text", "Times New Roman", "Noto Serif", serif';
/** Letters are written slanted in maths and figures upright, by giving the letters alone a slanted face. */
const LETTERS = `@font-face{font-family:"Maple Letters";font-style:normal;src:local("Cambria Italic"),local("Cambria-Italic"),local("STIX Two Text Italic"),local("STIXTwoText-Italic"),local("Times New Roman Italic"),local("TimesNewRomanPS-ItalicMT"),local("Noto Serif Italic"),local("NotoSerif-Italic"),local("Liberation Serif Italic");unicode-range:U+41-5A,U+61-7A,U+370-3FF}`;

/** The typed page's stylesheet: its toolbar, symbols, and the document as it is drawn everywhere it is shown. */
export const EDITOR_CSS = `${LETTERS}
.mw{box-sizing:border-box;display:flex;flex-direction:column;font-family:${MONO};color:${Maple.navy};background:${Maple.surface};min-width:0}
.mw *{box-sizing:border-box}
.mw-frame{border:1px solid ${Maple.border};border-radius:${Radii.control}px}
.mw-full{height:100%;min-height:0}
.mw-bar{display:flex;flex-wrap:wrap;align-items:center;gap:2px;padding:5px 6px;border-bottom:1px solid ${Maple.border};border-radius:${Radii.control}px ${Radii.control}px 0 0;background:${Maple.surface}}
.mw-top{position:sticky;top:0;z-index:3;border-radius:inherit}
:where(.mw) button{font-family:inherit;color:inherit;cursor:pointer}
.mw button{position:relative}
.mw button::after{content:none}
.mw-tool{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:28px;height:30px;padding:0 5px;border:0;border-radius:6px;background:transparent;font-size:14px}
.mw-tool:hover{background:${Maple.blueSoft}}
.mw-tool[aria-pressed=true],.mw-tool[aria-expanded=true]{background:${Maple.blueSelected}}
.mw button:focus-visible,.mw input:focus-visible{outline:2px solid ${Maple.blue};outline-offset:1px}
.mw-kind{width:100px;white-space:nowrap;justify-content:space-between}
.mw-rule{width:1px;height:20px;margin:0 2px;background:${Maple.border}}
.mw-push{margin-left:auto}
.mw-out{border:1px solid ${Maple.border};padding:0 10px}
.mw-pen{display:inline-flex;flex-direction:column;align-items:center;line-height:1;font-weight:600}
.mw-pen i{display:block;width:15px;height:3px;margin-top:2px;border-radius:2px}
.mw-menu{position:absolute;z-index:4;margin-top:4px;padding:4px;display:flex;flex-direction:column;min-width:150px;border:1px solid ${Maple.border};border-radius:${Radii.control}px;background:${Maple.surface};box-shadow:0 8px 24px ${Maple.overlay.replace('0.45', '0.14')}}
.mw-menu .mw-tool{justify-content:flex-start;padding:0 10px}
.mw-swatch{width:14px;height:14px;border-radius:50%;border:1px solid ${Maple.border}}
.mw-holder{position:relative;display:inline-flex}
.mw-panel{border-bottom:1px solid ${Maple.border};background:${Maple.subtle};padding:${Space.xs}px ${Space.sm}px ${Space.sm}px;max-height:var(--mw-panel,min(290px,38vh));overflow-y:auto}
.mw-subjects{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:${Space.xs}px}
.mw-subject{height:30px;padding:0 12px;border:1px solid transparent;border-radius:6px;background:transparent;font-size:13px;font-weight:500}
.mw-subject[aria-selected=true]{background:${Maple.blue};color:${Maple.white}}
.mw-group{margin:${Space.xs}px 0 4px;font-size:12px;font-weight:500;color:${Maple.secondary}}
.mw-keys{display:flex;flex-wrap:wrap;gap:4px}
.mw-key{min-width:36px;height:36px;padding:0 8px;border:1px solid ${Maple.border};border-radius:6px;background:${Maple.surface};font-size:15px;line-height:1}
.mw-key:hover{border-color:${Maple.blue};background:${Maple.blueSoft}}
.mw-link{display:flex;flex-wrap:wrap;gap:${Space.xs}px;align-items:center;padding:${Space.xs}px ${Space.sm}px;border-bottom:1px solid ${Maple.border};background:${Maple.subtle};font-size:13px}
.mw-link input{flex:1;min-width:160px;height:34px;padding:0 10px;border:1px solid ${Maple.borderStrong};border-radius:6px;font:inherit}
.mw-problem{color:${Maple.errorText};width:100%}
.mw-scroll{flex:1;min-height:0;overflow-y:auto}
.mw-doc{padding:14px 16px 6px;font-size:14px;line-height:1.36;outline:none;white-space:pre-wrap;overflow-wrap:anywhere}
.mw-doc[contenteditable=true]{min-height:260px}
.mw-doc::after{content:"";display:block;clear:both}
.mw-doc h1,.mw-doc h2,.mw-doc p,.mw-doc pre,.mw-doc ul,.mw-doc ol{margin:0}
.mw-doc h1{font-size:17.5px;line-height:1.35;font-weight:700;margin-bottom:12px}
.mw-doc h2{font-size:15px;line-height:1.35;font-weight:700;margin:13px 0 5px}
.mw-doc h1:first-child,.mw-doc h2:first-child{margin-top:0}
.mw-doc p{margin-bottom:6px}
.mw-doc ul,.mw-doc ol{padding-left:24px;margin-bottom:6px}
.mw-doc pre{font-family:"Maple Letters",${SERIF};font-size:16.5px;line-height:1.35;text-align:center;white-space:pre-wrap;margin:5px 0 9px}
.mw font[face="${MATHS}"]{font-family:"Maple Letters",${SERIF};font-size:1.09em}
.mw sup,.mw sub{font-size:.7em;line-height:0}
.mw a{color:${Maple.blueText};text-decoration:underline}
.mw .frac{display:inline-flex;flex-direction:column;vertical-align:middle;text-align:center;margin:0 3px;line-height:1.2}
.mw .num,.mw .den{min-width:1em;padding:0 3px;outline:none}
.mw .num{border-bottom:1px solid currentColor;padding-bottom:1px}
.mw .num:focus,.mw .den:focus{background:${Maple.blueSoft}}
.mw-doc figure{float:right;width:50%;max-width:460px;margin:2px 0 4px 14px;color:${Maple.secondary};font-size:13px}
.mw-doc figure img{display:block;width:100%;height:auto}
.mw-answer{margin:6px 8px 10px;padding:10px 14px;border:1px solid ${Maple.blueLine};border-radius:${Radii.control}px;background:${Maple.blueSoft}}
.mw-answer strong{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700}
.mw-line{margin-top:4px;padding:2px 6px;min-height:26px;font-size:14px;line-height:1.5;outline:none;border-radius:4px;white-space:pre-wrap;overflow-wrap:anywhere}
.mw-line[contenteditable=true]:focus{background:${Maple.surface}}
.mw-empty::before{content:attr(data-hint);color:${Maple.muted};float:left;height:0;pointer-events:none}
.mw-note{padding:${Space.xs}px ${Space.md}px;border-bottom:1px solid ${Maple.border};background:${Maple.blueSoft};font-size:13px;color:${Maple.body}}
@media (max-width:600px){.mw-doc{padding:12px}.mw-doc figure{float:none;width:100%;margin:6px 0}.mw-push{margin-left:0}.mw-rule,.mw-word{display:none}.mw-tool{min-width:40px;height:40px}.mw-kind{width:92px}.mw-key{min-width:42px;height:42px}}
`;
