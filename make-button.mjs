// Makes autofill-button.js: the form engine as the bookmark carries it. The site itself has no build
// step. This is needed only after a change in autofill-engine.js:
//   npm install --no-save terser
//   node make-button.mjs
// Safari and Firefox do nothing with a bookmark of more than 65,536 characters, so besides taking out
// comments and spaces it gives short names to what the engine says again and again. A test checks that
// the result belongs to the current engine and still fits.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'acorn';
import { minify } from 'terser';

const at = name => new URL(`./${name}`, import.meta.url);
/** Characters in an address. Browsers also write a quotation mark as three. */
const long = text => encodeURI(text).replace(/['#]/g, 'xxx').length;
const START = 'const kit = null;';
function change(text, old, next) {
  if (!text.includes(old)) throw new Error(`The engine no longer contains: ${old}`);
  return text.replace(old, () => next);
}
const define = (source, line) => change(source, START, `${START} ${line}`);
/** Goes through the program and lets find() note replacements: {from, to, text}. */
function rewrite(source, find) {
  const edits = [];
  const walk = (node, parent, key) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(item => walk(item, parent, key));
    if (typeof node.type === 'string') {
      edits.push(...find(node, parent, key) || []);
      parent = node;
    }
    for (const [name, value] of Object.entries(node)) walk(value, parent, name);
  };
  walk(parse(source, { ecmaVersion: 2023 }));
  edits.sort((a, b) => b.from - a.from || b.to - a.to);
  for (const { from, to, text } of edits) source = source.slice(0, from) + text + source.slice(to);
  return source;
}
/** a?.b.c ends early when a is missing. A call around it would not. */
const breaks = node => !!node && (node.optional || breaks(node.type === 'CallExpression' ? node.callee : node.type === 'MemberExpression' ? node.object : null));
/** What closes the object of a.b before its dot: nothing, or the brackets in (a || c).b */
const closing = (source, node) => source.slice(node.object.end, source.lastIndexOf('.', node.property.start));

/** function a() {…} becomes const a = () => {…}, which joins the constants around it. */
const arrows = source => rewrite(source, node => node.type === 'FunctionDeclaration' && node.id.name === 'AutoApplyEngine' ? node.body.body.filter(item => item.type === 'FunctionDeclaration' && !item.generator).flatMap(item => {
  const given = item.params.length ? source.slice(item.params[0].start, item.params.at(-1).end) : '';
  return [{ from: item.start, to: item.body.start, text: `const ${item.id.name} = ${item.async ? 'async ' : ''}(${given}) => ` }, { from: item.end, to: item.end, text: ';' }];
}) : null);
/** list.filter(x) becomes $filter(list,x). */
const calls = (source, method) => define(rewrite(source, node => {
  const { callee } = node;
  if (node.type !== 'CallExpression' || callee.type !== 'MemberExpression' || callee.computed || callee.property.name !== method) return null;
  if (node.arguments.length !== 1 || node.arguments[0].type === 'SpreadElement' || breaks(node)) return null;
  return [{ from: node.start, to: node.start, text: `$${method}(` }, { from: callee.object.end, to: source.indexOf('(', callee.property.end) + 1, text: `${closing(source, callee)},` }];
}), `const $${method} = (it, given) => it.${method}(given);`);
const texts = source => define(rewrite(source, (node, parent, key) => node.type === 'MemberExpression' && !node.computed && node.property.name === 'textContent' && !breaks(node) && !(parent.type === 'AssignmentExpression' && key === 'left')
  ? [{ from: node.start, to: node.start, text: '$text(' }, { from: node.object.end, to: node.end, text: `${closing(source, node)})` }] : null), 'const $text = it => it.textContent;');
const codes = source => define(rewrite(source, node => {
  const [, sign, name] = node.type === 'Literal' && /^\[data-automation-id([$^]?)=([\w-]+)\]$/.exec(node.value) || [];
  return name ? [{ from: node.start, to: node.end, text: sign ? `$code('${name}','${sign}')` : `$code('${name}')` }] : null;
}), "const $code = (name, sign = '') => `[data-automation-id${sign}=${name}]`;");
/** Words that come back often enough to be worth a name. */
function words(source) {
  const word = (node, parent, key) => node.type === 'Literal' && typeof node.value === 'string' && !node.value.includes(';') && !(parent?.type === 'Property' && key === 'key');
  const counts = new Map();
  rewrite(source, (node, parent, key) => { if (word(node, parent, key)) counts.set(node.value, (counts.get(node.value) || 0) + 1); });
  const names = new Map([...counts].filter(([text, count]) => count * (long(text) + 4) > long(text) + 6).map(([text], i) => [text, `$word${i}`]));
  return define(rewrite(source, (node, parent, key) => word(node, parent, key) && names.has(node.value) ? [{ from: node.start, to: node.end, text: names.get(node.value) }] : null),
    `const [${[...names.values()].join(', ')}] = ${JSON.stringify([...names.keys()].join(';'))}.split(';');`);
}

const engine = readFileSync(at('autofill-engine.js'), 'utf8').replaceAll('\r\n', '\n');
rewrite(engine, node => { if (node.type === 'Identifier' && node.name.startsWith('$')) throw new Error(`${node.name}: names with $ are used here.`); });
// The bookmark never gets the extension's kit, so what is only for it can go.
let source = change(engine, 'function AutoApplyEngine(bridge, kit) {', `function AutoApplyEngine(bridge) {\n  ${START}`);
source = change(source, 'async function fillPast(history, help, {patient = false} = {}) {', 'async function fillPast(history) {\n    const help = null, patient = false;');
source = source.replace(/replaceSync\(`([\s\S]*?)`\)/, (all, css) => `replaceSync(\`${css.replace(/\s*\n\s*/g, '')}\`)`);
source = arrows(source);
for (const method of ['getAttribute', 'querySelectorAll', 'querySelector', 'closest', 'matches', 'contains', 'dispatchEvent', 'startsWith', 'includes', 'filter', 'map', 'some', 'every', 'find', 'test', 'exec']) source = calls(source, method);
source = words(codes(texts(source)));

const { code } = await minify(source, { ecma: 2022, mangle: true, compress: { ecma: 2022, passes: 6, keep_fargs: false, unsafe_arrows: true, unsafe_methods: true }, format: { ecma: 2022, comments: false, quote_style: 1 } });
const small = code.replace(/^function AutoApplyEngine\(/, 'function(').replace(/;$/, '');
if (!small.startsWith('function(')) throw new Error('Unexpected result.');
writeFileSync(at('autofill-button.js'), `// Made from autofill-engine.js by make-button.mjs, for the bookmark. Do not edit it here.
// engine ${createHash('sha256').update(engine).digest('hex')}
const AutoApplyButton = ${small};
`);
console.log(`${small.length} characters, ${long(small)} in an address`);
