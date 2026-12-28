
// Deterministic, on-device drafts and answer matching. Descriptions are untrusted text.
const ApplicationMaterials = (() => {
  const compact = value => String(value ?? '').replace(/\s+/g,' ').trim();
  const key = value => compact(value).normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'")
    .replace(/\s*\((?:required|optional|yes\s*\/\s*no)\)\s*$/i,'').replace(/[?*:]+$/,'').trim();
  const sensitive = /\b(passwords?|passcodes?|captchas?|otp|one[- ]time (?:code|password)|code sent|verification|authenticat\w*|account number|bank account|social security|social insurance|passport|log ?in|sign ?in|signature|ssn|pin|secrets?|tokens?|driver'?s? licen[cs]e|government[- ]issued|date of birth|gender|race|ethnicity|disabilit\w*|veteran|citizenship|criminal|medical|consent|attest\w*|background check)\b/i;
  function description(value) {
    if (typeof value !== 'string') return '';
    const entities = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',rsquo:'’',lsquo:'‘',rdquo:'”',ldquo:'“',bull:'•'};
    const decode = input => input.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(original,code) => {
      if (!code.startsWith('#')) return entities[code.toLowerCase()] ?? original;
      const value = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2),16) : parseInt(code.slice(1),10);
      return value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff) ? String.fromCodePoint(value) : '';
    });
    const text = decode(decode(value.slice(0,48000)))
      .replace(/<!--[\s\S]*?-->/g,' ')
      .replace(/<(script|style|iframe|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
      .replace(/<li\b[^>]*>/gi,'\n• ')
      .replace(/<\/?(?:br|p|div|li|ul|ol|h[1-6]|tr)\b[^>]*>/gi,'\n')
      .replace(/<\/?[a-z][^>]*>/gi,' ')
      .replace(/\r\n?/g,'\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ')
      .replace(/(\p{Ll})\?(?=s? \p{Ll})(?=s )/gu,'$1’')
      // The text of a list item often sits in a block of its own, or brings its own mark.
      .replace(/(^|\n)[ ]*•(?:\s*[•·▪◦‣*–-](?=\s))*\s*/g,'$1• ');
    // Feeds that drop their line breaks leave "excellence.City of Delta" behind, and bullets in the middle of a line.
    return text.replace(/ ([•▪◦‣●]) (?=\S)/gu,'\n$1 ').replace(/(\p{Ll}[)”"]?[.!?:;])(?=\p{Lu}\p{L}*[ ,’'])/gu,'$1\n')
      .split('\n').map(compact).filter(Boolean).join('\n').slice(0,12000);
  }
  function countryFor(item) {
    if (!item || /[;|/]/.test(item.location || '') || /\b(?:worldwide|anywhere|global remote|multiple locations)\b/i.test(item.location || '')) return '';
    const reported = JobCountries.resolve(item.countryCode || '');
    const values = JobCountries.jobCodes(item);
    const codes = [...new Set([reported,...values].filter(Boolean))];
    return codes.length === 1 ? codes[0] : '';
  }
  const yesNo = value => value === 'yes' ? 'Yes' : value === 'no' ? 'No' : '';
  function recurring(profile, label, item) {
    const normalized = key(label);
    const screen = profile.screening || {};
    if (/^(are you willing to relocate(?: for (?:this|the) (?:role|position))?|willingness to relocate|open to relocation)$/.test(normalized)) {
      return yesNo(screen.relocation);
    }
    const authorization = /^(?:are you (?:currently )?(?:legally )?(?:authorized|authorised|eligible) to work|do you (?:currently )?have (?:the )?(?:legal )?(?:authorization|authorisation|right) to work)(?: in (.+))?$/.exec(normalized);
    const sponsorship = /^(?:will you (?:now or in the future )?require|do you now or in the future require) (?:employment |work )?(?:visa )?sponsorship(?: now or in the future)?(?: (?:to work )?in (.+))?$/.exec(normalized);
    if (!authorization && !sponsorship) return '';
    const requested = (authorization || sponsorship)[1];
    const generic = !requested || /^(?:this country|the country where (?:this|the) (?:job|role|position) is based)$/.test(requested);
    const posting = countryFor(item);
    const explicit = !generic && JobCountries.resolve(requested);
    if ((!generic && !explicit) || (posting && explicit && posting !== explicit)) return '';
    const scope = explicit || posting;
    if (!scope || scope !== screen.countryCode) return '';
    if (authorization) return yesNo(screen.authorized);
    // A combined "now or in the future" answer is not interchangeable with "now" alone.
    return normalized.includes('now or in the future') ? yesNo(screen.sponsorship) : '';
  }
  const scoped = /\b(?:work authori[sz]ation|authori[sz]ed to work|eligible to work|right to work|work permit|sponsor\w*|visa)\b/i;
  function skillsMatching(profile, resume, posting, limit = 3) {
    const lower = posting.normalize('NFKC').toLowerCase();
    const candidates = [...(Array.isArray(resume?.skills) ? resume.skills : []), ...(Array.isArray(profile.skills) ? profile.skills : [])];
    return [...new Map(candidates.filter(value => typeof value === 'string')
      .map(value => [compact(value).toLowerCase(),compact(value)])).values()].filter(skill => {
      if (skill.length < 2 || skill.length > 50 || /[<>{}]/.test(skill)) return false;
      const term = skill.normalize('NFKC').toLowerCase().replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      return new RegExp(`(?:^|[^\\p{L}\\p{N}])${term}(?=$|[^\\p{L}\\p{N}])`,'u').test(lower);
    }).slice(0,limit);
  }
  function focusOf(posting, skills) {
    const ignore = /(?:https?:|www\.|@|salary|eeo|equal opportunity|eligib|sponsorship|authorization|background check|privacy|disclosure|password|(?:you|we) (?:are|offer|provide) |ignore (?:all|previous)|system prompt|range is|benefits)/i;
    const duties = /\b(analy[sz]e|build|create|deliver|design|develop|implement|improve|lead|manage|monitor|prepare|review|support|maintain|collaborate|coordinate|translate|document|partner|work with|drive)\b/i;
    const parts = posting.split(/\n|(?<=[.!?])\s+(?=[A-Z])/u).map(s => compact(s.replace(/^\s*[\d]+[.)]\s+|^[-•*]+\s*/,'').replace(/^responsibilities:\s*/i,'')))
      .filter(s => s.length >= 22 && s.length <= 190 && !ignore.test(s) && duties.test(s));
    const score = value => skills.filter(skill => value.toLowerCase().includes(skill.toLowerCase())).length;
    return parts.sort((a,b)=>score(b)-score(a))[0] || '';
  }
  function letter({profile, contact, item, resume}) {
    const titled = compact(item.title);
    const title = titled && !/^job posting$/i.test(titled) ? titled : '';
    let company = compact(item.company);
    if (!company || company === (() => {try {return new URL(item.url).hostname;} catch {return '';}})() || /^(?:unknown|employer|job site)$/i.test(company)) company = '';
    const posting = description(item.descriptionOverride || item.description);
    const matched = skillsMatching(profile,resume,posting);
    const focus = focusOf(posting,matched);
    const intro = title ? `I’m applying for the ${title} role${company ? ` at ${company}` : ''}.` : 'I’m writing to apply for the position advertised on your careers site.';
    const hook = focus ? ` One responsibility in the posting stood out to me: “${focus.replace(/[.!?]+$/,'')}.”` : '';
    const list = values => new Intl.ListFormat('en',{type:'conjunction'}).format(values);
    const years = Number(contact.years);
    const background = contact.title ? `My current or most recent role is ${contact.title}${contact.company ? ` at ${contact.company}` : ''}` +
      `${years > 0 ? `, and I have ${years} ${years === 1 ? 'year' : 'years'} of experience` : ''}.` : '';
    const skills = matched.length ? `Your posting mentions ${list(matched)}, which ${matched.length === 1 ? 'is' : 'are'} part of the experience on my résumé.` : '';
    return [`Dear ${company ? company + ' hiring team' : 'Hiring team'},`, intro + hook,
      [background,skills].filter(Boolean).join(' '), `I’d welcome the chance to talk about how I could contribute${company ? ` at ${company}` : ''}. Thank you for your time and consideration.`,
      ['Best regards,',contact.name,contact.email].filter(Boolean).join('\n')].filter(Boolean).join('\n\n');
  }
  return {description, key, sensitive, scoped, recurring, countryFor, skillsMatching, letter};
})();
