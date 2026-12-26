/**
 * Straight quotes to curly, in text or in a run of HTML. Tags, comments, and
 * anything inside code, pre, script, or style pass through untouched.
 */
export function curl(source: string): string {
  let before = ' '; // the last character a reader would see
  return source.replace(/<(pre|code|script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<\/?[a-z][^>]*>|[\s\S]/gi, (bit) => {
    if (bit.length > 1) return bit;
    const opens = /[\s([{\u2014\u2013\u2018\u201c]/.test(before);
    const out = bit === '"' ? (opens ? '“' : '”') : bit === "'" ? (opens ? '‘' : '’') : bit;
    before = out;
    return out;
  });
}

interface Node { type: string; value?: string; children?: Node[] }

/** The markdown pipeline curls its own prose; this does the same for essays written as HTML. */
export function rehypeCurl() {
  const visit = (node: Node): void => {
    if (node.type === 'raw' && node.value) node.value = curl(node.value);
    node.children?.forEach(visit);
  };
  return visit;
}
