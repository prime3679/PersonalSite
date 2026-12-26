import { describe, expect, it } from 'vitest';
import { curl } from './curl';

describe('curl', () => {
  it('curls apostrophes and pairs', () => {
    expect(curl(`It isn't. "And then what?" is 'the' question.`)).toBe('It isn’t. “And then what?” is ‘the’ question.');
  });
  it('sees through tags to the character before', () => {
    expect(curl(`<p class="a">\n  to "<em>and then</em>" it's</p>`)).toBe(`<p class="a">\n  to “<em>and then</em>” it’s</p>`);
  });
  it('leaves attributes, comments and code alone', () => {
    const html = `<a href="/x" title='y'>x</a><!-- don't --><code>a = "b"</code><pre>it's</pre>`;
    expect(curl(html)).toBe(html);
  });
  it('is settled once applied', () => {
    const once = curl(`PMs I've "worked" with`);
    expect(curl(once)).toBe(once);
  });
});
