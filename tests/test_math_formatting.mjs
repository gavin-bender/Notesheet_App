import assert from 'node:assert/strict';
import { formatStandaloneMath } from '../src/view/MathFormatting';

const formulaCard = [
  String.raw`$F_g = \frac{Gm_pm_e}{d^2}$`,
  String.raw`$dE=\frac{k\,dq}{r^2}\hat R $`,
  String.raw`$dq=\lambda ds=\lambda r_{ring} d\theta$`,
  'Electric field of a uniform arc:',
  String.raw`$\boxed{(E_x,E_y)}$`,
  String.raw`Charges in a $d\times d$ square:`,
  String.raw` \boxed{F_e=\frac{k|q|}{d^2}}`,
].join('\n');
const display = formatStandaloneMath(formulaCard);

assert.deepEqual([...display.matchAll(/^\$\$\n([^\n]+)\n\$\$$/gm)].map(match => match[1]), [
  String.raw`F_g = \frac{Gm_pm_e}{d^2}`,
  String.raw`dE=\frac{k\,dq}{r^2}\hat R`,
  String.raw`dq=\lambda ds=\lambda r_{ring} d\theta`,
  String.raw`\boxed{(E_x,E_y)}`,
  String.raw`\boxed{F_e=\frac{k|q|}{d^2}}`,
]);
assert.ok(display.includes('Electric field of a uniform arc:\n\n$$'));
assert.ok(display.includes(String.raw`Charges in a $d\times d$ square:` + '\n\n$$'));
assert.equal(formatStandaloneMath(display), display);

assert.match(formatStandaloneMath('$$x^2$$\n$$y^2$$'), /\$\$\nx\^2\n\$\$\n{2,}\$\$\ny\^2\n\$\$/);
assert.equal(formatStandaloneMath('$$\nx^2\n$$'), '$$\nx^2\n$$');
assert.equal(formatStandaloneMath(String.raw`$\text{\$5}$`), '\n$$\n' + String.raw`\text{\$5}` + '\n$$\n');

const otherMarkdown = [
  'Use $x$ and $y$.',
  '$x$ and $y$',
  String.raw`\boxed{example} text outside the braces`,
  String.raw`\boxed{unbalanced`,
  '```text\n$x$\n$$x$$\n```',
  '````\n```\n$x$\n````',
  '~~~text\n$x$\n~~~',
  '    $x$',
].join('\n\n');
assert.equal(formatStandaloneMath(otherMarkdown), otherMarkdown);

console.log('Math formatting regression checks passed.');
