import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const repo = join(import.meta.dirname, '..');
const minimum = 3;

function luminance(hex: string) {
  const channels = [0, 2, 4].map((index) => {
    const channel = Number.parseInt(hex.slice(index + 1, index + 3), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground: string, background: string) {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

function customProperties(css: string) {
  const values = new Map<string, string>();
  for (const match of css.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)) {
    values.set(match[1], match[2].toLowerCase());
  }
  return values;
}

function schemes(tokens: string) {
  const [lightCss, darkCss = ''] = tokens.split('@media (prefers-color-scheme: dark)');
  const light = customProperties(lightCss);
  const dark = new Map(light);
  for (const [name, value] of customProperties(darkCss)) dark.set(name, value);
  return { light, dark };
}

function fieldBorderToken(css: string) {
  const rule = css.match(/\.field-input\s*\{([^}]*)\}/);
  if (!rule) {
    throw new Error('contact fields use .field-input. Its border must be var(--field-line), at least 3:1 against --paper (WCAG 1.4.11)');
  }
  const border = rule[1].match(/(?:^|[;])\s*border\s*:\s*([^;]+)/);
  if (!border) {
    throw new Error('.field-input needs border: 1px solid var(--field-line), at least 3:1 against --paper (WCAG 1.4.11)');
  }
  const token = border[1].match(/var\(\s*(--[a-z0-9-]+)\s*\)/);
  if (!token) {
    throw new Error(`.field-input border is "${border[1].trim()}". Use var(--field-line), at least 3:1 against --paper (WCAG 1.4.11)`);
  }
  return token[1];
}

export function fieldContrastFailures(tokensCss: string, globalCss: string) {
  const token = fieldBorderToken(globalCss);
  const parsed = schemes(tokensCss);
  const failures: string[] = [];
  for (const mode of ['light', 'dark'] as const) {
    const paper = parsed[mode].get('--paper');
    const line = parsed[mode].get(token);
    if (!paper || !line) {
      failures.push(`contact field border var(${token}) has no ${mode} hex against --paper. Set --field-line to at least 3:1 (WCAG 1.4.11)`);
      continue;
    }
    const ratio = contrast(line, paper);
    if (ratio < minimum) {
      failures.push(
        `contact field border var(${token}) is ${ratio.toFixed(2)}:1 against --paper in ${mode} mode. Use --field-line at least 3:1 (WCAG 1.4.11)`,
      );
    }
  }
  return failures;
}

describe('contact field contrast', () => {
  const tokens = readFileSync(join(repo, 'src/styles/tokens.css'), 'utf8');
  const global = readFileSync(join(repo, 'src/styles/global.css'), 'utf8');

  it('keeps the field outline at least 3:1 against the paper in both modes', () => {
    expect(fieldContrastFailures(tokens, global)).toEqual([]);
  });

  it('rejects the field border #108 replaced', () => {
    const previous = global.replace('var(--field-line)', 'var(--line-strong)');
    expect(fieldContrastFailures(tokens, previous)).toEqual([
      'contact field border var(--line-strong) is 1.46:1 against --paper in light mode. Use --field-line at least 3:1 (WCAG 1.4.11)',
      'contact field border var(--line-strong) is 1.50:1 against --paper in dark mode. Use --field-line at least 3:1 (WCAG 1.4.11)',
    ]);
  });
});
