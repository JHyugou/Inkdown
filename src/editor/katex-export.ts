import css from 'katex/dist/katex.min.css?raw';
import license from '../../node_modules/katex/LICENSE?raw';

// A separate lazy chunk keeps the font data out of normal editor startup.
const fonts = import.meta.glob<string>('../../node_modules/katex/dist/fonts/*.woff2', {
  query: '?inline', eager: true, import: 'default',
});

export function offlineMathStyles(): string {
  const inline = css.replace(/src:url\(fonts\/([^)]+\.woff2)\)[^;}]+/g, (_, name: string) => {
    const uri = fonts['../../node_modules/katex/dist/fonts/' + name];
    if (!uri?.startsWith('data:')) throw new Error('缺少公式字体 ' + name);
    return 'src:url("' + uri + '") format("woff2")';
  });
  return '/* ' + license + ' */\n' + inline;
}
