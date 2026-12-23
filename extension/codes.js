// Finds a verification code in the list of unread Gmail messages. Only messages that
// arrived after the form asked, and that name the employer or its hiring system, count.
const Codes = (() => {
  const plain = value => String(value || '').replace(/<!\[CDATA\[|\]\]>/g,'').replace(/<[^>]+>/g,' ')
    .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>')
    .replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
  const tag = (xml,name) => plain(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(xml)?.[1]);
  const words = value => plain(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  /** Is this the inbox of the address used on the form? */
  const inboxOf = (xml,email) => !!email && tag(xml.split('<entry>')[0],'title').toLowerCase().includes(email.trim().toLowerCase());
  function read(text, length) {
    const size = length ? `{${length}}` : '{4,10}';
    const fits = token => /\d/.test(token) || length > 5 && /[a-z][A-Z]|^[A-Z]+$/.test(token);
    const near = [...text.matchAll(new RegExp(`\\b(?:code|passcode|pin)\\b[^.!?]{0,90}?\\b([A-Za-z0-9]${size})\\b`,'gi'))].map(hit=>hit[1]).filter(fits);
    const before = [...text.matchAll(new RegExp(`\\b([A-Za-z0-9]${size})\\b is your\\b[^.!?]{0,40}\\b(?:code|passcode|pin)\\b`,'gi'))].map(hit=>hit[1]).filter(fits);
    const found = [...new Set([...before,...near])];
    return found.length === 1 ? found[0] : '';
  }
  function find(xml, {email, company, hosts = [], since = 0, length = 0}) {
    if (!inboxOf(xml,email)) return '';
    const names = [words(company),...hosts.map(words)].filter(name => name.length > 2);
    for (const entry of xml.split('<entry>').slice(1)) {
      const at = Date.parse(tag(entry,'issued'));
      if (!(at >= since)) continue;
      const text = `${tag(entry,'title')} . ${tag(entry,'summary')}`;
      const from = ` ${words(`${text} ${tag(entry,'name')} ${tag(entry,'email')}`)} `;
      if (!names.some(name => from.includes(` ${name} `))) continue;
      const code = read(text,length);
      if (code) return code;
    }
    return '';
  }
  return {find,inboxOf,read};
})();
if (typeof module === 'object') module.exports = Codes;
