// Decides which saved detail answers a field on an employer's form. It runs in this
// browser and returns nothing when unsure. Identity and consent questions are left to
// the applicant unless they saved a standing answer for exactly that kind of question;
// security questions are never answered. Labels are untrusted text from employers.
const FormAnswers = (() => {
  const tidy = value => String(value ?? '').replace(/[\u200b\u00a0]/g,' ').replace(/[✱*]+/g,' ').replace(/\s+/g,' ').trim();
  const key = value => ApplicationMaterials.key(tidy(value).replace(/\((?:required|optional)\)/gi,' ')).replace(/\s+/g,' ').trim();
  const {sensitive,scoped} = ApplicationMaterials;
  const personal = /\b(transgender|sexual orientation|lgbt\w*|hispanic|latin[oax]|indigenous|aboriginal|visible minority|marital|religio\w*|age range|birth ?date|national(?:ity| origin)|protected veteran|military|equity|self[- ]?identif\w*|accommodations?|health|vaccin\w*|convict\w*|felon\w*|arrest\w*|i (?:agree|accept|acknowledge|certify|confirm)|terms|privacy|acknowledg\w*|certif(?:y|ication that)|credit check|drug|clearance)\b/i;
  const followUp = /\b(if (?:yes|so|no|not|applicable|you answered)|explain|describe|elaborate|please (?:list|specify|provide)|what type|which type|details)\b/i;
  const yes = value => value === 'yes' ? 'Yes' : value === 'no' ? 'No' : '';
  const aliases = [['US',/\b(?:u\.?\s?s\.?(?:\s?a\.?)?|united states(?: of america)?)(?=$|[^\w])/i],['GB',/\b(?:u\.?k\.?|united kingdom|great britain|england)(?=$|[^\w])/i]];
  function countriesIn(text) {
    const found = new Set();
    for (const [code,pattern] of aliases) if (pattern.test(text)) found.add(code);
    for (const [code,,label] of COUNTRY_INDEX.countries) {
      const name = label.toLowerCase();
      if (name.length < 4 || code === 'US' || code === 'GB') continue;
      const at = text.toLowerCase().indexOf(name);
      if (at >= 0 && !/\p{L}/u.test(text[at-1] || ' ') && !/\p{L}/u.test(text[at+name.length] || ' ')) found.add(code);
    }
    return [...found];
  }
  // Authorization and sponsorship are reused only for the country they were saved for.
  function eligibility(person, label, item) {
    const text = tidy(label);
    const screen = person.profile.screening || {};
    const question = /\b(?:are|do|will|would|can|have|is) (?:you|your|this)\b|\brequire (?:visa |work |employment |immigration )*sponsorship\b|\b(?:applicants?|candidates?|you) must be (?:currently |legally )*(?:entitled|eligible|authori[sz]ed|able) to (?:legally )?work\b/i;
    // One answer must not stand for two facts ("18 or over and allowed to work").
    if (/\b(?:18|eighteen|years of age|age of)\b/i.test(text)) return '';
    if (text.length > 420 || followUp.test(text) || !question.test(text) || !screen.countryCode) return '';
    const named = countriesIn(text);
    if (named.length > 1) return '';
    const posting = ApplicationMaterials.countryFor(item);
    if (named.length && posting && named[0] !== posting) return '';
    if (!named.length) {
      // "in Ontario" or "in the EU" is a place we did not recognize, not "here".
      const place = /\b(?:in|within) (?:the )?([A-Z][\w.-]*(?: [A-Z][\w.-]*)*)/.exec(text.replace(/\b(?:H-?1B|TN|E-?3|F-?1|OPT|CPT)\b/g,''));
      if (place) return '';
    }
    if ((named[0] || posting) !== screen.countryCode) return '';
    const authorizedAsk = /\b(?:authori[sz]ed|eligible|entitled|legal(?:ly)? (?:able|allowed|permitted|right|entitled)|right|authori[sz]ation|permit)\b/i.test(text) && /\bwork/i.test(text);
    const sponsorAsk = /\bsponsor/i.test(text);
    if (sponsorAsk && authorizedAsk && /\bwithout\b[^?.]{0,60}\bsponsor/i.test(text)) {
      if (screen.authorized === 'no' || screen.sponsorship === 'yes') return 'No';
      return screen.authorized === 'yes' && screen.sponsorship === 'no' ? 'Yes' : '';
    }
    if (/\b(?:not|never|don't|won't|without)\b/i.test(text)) return '';
    if (sponsorAsk) {
      if (!/\b(?:requir\w*|need\w*)\b/i.test(text)) return '';
      if (authorizedAsk && !/\bsponsor\w*[^?.]{0,80}\b(?:authori[sz]ation|permit|visa|work)|\b(?:visa|permit|authori[sz]ation)[^?.]{0,60}\bsponsor/i.test(text)) return '';
      if (authorizedAsk && /\b(?:are you|do you have)\b[^?.]*\b(?:authori[sz]ed|eligible|right)\b/i.test(text)) return '';
      if (/\bfuture\b/i.test(text)) return yes(screen.sponsorship);
      return screen.sponsorship === 'no' ? 'No' : '';
    }
    return authorizedAsk ? yes(screen.authorized) : '';
  }
  const words = value => new Set(key(value).replace(/[^\p{L}\p{N}' ]+/gu,' ').split(' ').filter(w=>w.length > 1 && !/^(?:the|a|an|of|to|for|in|on|at|and|or|you|your|do|are|is|please|this|with|our|we|us)$/.test(w)));
  const negative = value => /\b(?:not|never|without|no longer|except|don't|won't|under)\b/i.test(value);
  function saved(person, label) {
    const wanted = key(label);
    if (!wanted) return '';
    const answers = (person.answers || []).filter(entry=>entry?.question && entry.answer);
    const exact = answers.find(entry=>key(entry.question) === wanted);
    if (exact) return exact.answer.trim();
    const target = words(label);
    if (target.size < 4) return '';
    let best;
    for (const entry of answers) {
      if (negative(entry.question) !== negative(label)) continue;
      const other = words(entry.question);
      const digits = set => [...set].filter(w=>/\d/.test(w)).sort().join();
      if (other.size < 4 || digits(other) !== digits(target)) continue;
      const shared = [...target].filter(w=>other.has(w)).length;
      const score = shared/(target.size + other.size - shared);
      if (score >= .8 && score > (best?.score || 0)) best = {score,answer:entry.answer.trim()};
    }
    return best?.answer || '';
  }
  const byAutocomplete = {'given-name':'first','family-name':'last',name:'full',email:'email',tel:'phone','tel-national':'phone',
    'postal-code':'postal','street-address':'address','address-line1':'address','address-level2':'city','address-level1':'state',
    country:'country','country-name':'country',organization:'company','organization-title':'title'};
  const patterns = [
    ['preferred',/^(?:preferred|chosen)(?: first)? name$|^(?:nick ?name|name you go by|what name do you (?:prefer|go by).*|what (?:would|should) (?:you like us to|we) call you|(?:is there a |the )?name you(?:'d| would) prefer (?:us to use|to be called))$/],
    ['first',/^(?:legal |your |candidate )?(?:first|given|fore)[ -]?name(?:s|\(s\))?(?: \(legal\))?$/],
    ['last',/^(?:legal |your |candidate )?(?:last|family|sur)[ -]?name(?:s|\(s\))?(?: \(legal\))?$/],
    ['full',/^(?:your |candidate |applicant )?(?:full |legal |full legal |complete )?name$|^first (?:and|&) last name$|^name \(first (?:and|&) last\)$/],
    ['email',/^(?:your |confirm |verify |re-?enter |contact |primary |personal )*(?:your )?e-?mail(?: address)?(?: confirmation)?$/],
    ['phone',/^(?:your |primary |contact |mobile |cell |home |daytime |best )*(?:phone|telephone|mobile|cell)(?: ?phone)?(?: number| no)?$/],
    ['phoneType',/^(?:phone (?:device |number )?type|type of phone(?: number)?|phone device)$/],
    ['postal',/^(?:zip|postal|post)[ /]*(?:code)?(?: ?(?:\/|or) ?(?:zip|postal)(?: code)?)?$/],
    ['address',/^(?:street|home|mailing|current)? ?address(?: line)?(?: 1)?$|^street(?: name)?$/],
    ['state',/^(?:state|province|region)(?: ?(?:\/|or|,) ?(?:state|province|territory|region))*$|^(?:please )?(?:select |enter |provide |what is )?(?:your )?(?:current )?(?:state|province)(?: ?(?:\/|or) ?(?:state|province|territory|region))* (?:of residence|(?:do|are) you (?:currently )?(?:live|reside|based|located|living|residing)(?: in)?)$|^(?:what|which|in which) (?:state|province)(?: ?(?:\/|or) ?(?:state|province|territory|region))* (?:do|are) you (?:currently )?(?:live|reside|based|located|living|residing)(?: in)?$/],
    ['country',/^(?:please )?(?:select |enter |provide |what is )?(?:your )?(?:current |home )?country(?:\/region)?(?: of residence| name)?$|^(?:country phone code|phone country(?: code)?)$|^(?:what|which|in which) country (?:do|are) you (?:currently )?(?:live|reside|based|located|living|residing).*$/],
    ['city',/^(?:current |home )?(?:city|town)$/],
    ['place',/^(?:current |your |home )?location(?: \(city\))?$|^where are you (?:currently )?(?:located|based|living)$|^(?:current )?city(?:,| ?\/ ?| and ) ?(?:state|province|country).*$|^what (?:is your|city).*(?:current location|live in|based in|located in)$/],
    ['linkedin',/^(?:your )?linked ?in(?: ?(?:profile|url|link|page|account|username))*$/],
    ['github',/^(?:your )?git ?hub(?: ?(?:profile|url|link|page|account|username))*$/],
    ['site',/^(?:your )?(?:personal |portfolio )?(?:website|portfolio|web ?site|blog)(?: ?(?:url|link|address|site))*(?: ?(?:\/|or) ?(?:portfolio|website|blog))?$/],
    ['company',/^(?:current|most recent|present|latest)(?: ?(?:\/|or|and) ?(?:previous|most recent|last|past))? (?:company|employer|organi[sz]ation)(?: name)?$|^(?:org|company|employer|organi[sz]ation)(?: name)?$|^who is your current employer$/],
    ['title',/^(?:current|most recent|present|latest)(?: ?(?:\/|or|and) ?(?:previous|most recent|last|past))? (?:job |role |position )?(?:title|role|position)$|^job title$/],
    ['years',/^(?:total |number of )*years of (?:total |professional |work |relevant |overall )*experience$|^how many (?:total )?years of (?:total |professional |work |relevant |overall )*experience do you have$/],
    ['salary',/\b(?:salary|compensation|pay|remuneration)\b.*\b(?:expect\w*|requirement\w*|desired|target|range)\b|\b(?:expect\w*|desired|target|required)\b.*\b(?:salary|compensation|pay|remuneration)\b/],
    ['heard',/^(?:how|where) did you (?:first )?(?:hear|find|learn|come across|discover)\b|^(?:please )?(?:tell us|let us know|share|select) (?:how|where) you (?:first )?(?:heard|found|learned|came across|discovered)\b/],
    ['start',/\bnotice period\b|^(?:when|how soon) (?:can|could|would|are|will) you (?:be )?(?:available |able )?(?:to )?(?:start|join|begin).*$|^(?:earliest |available |desired |preferred |possible |expected )*start(?:ing)? date$|^(?:date available|availability|availability to start|when are you available(?: to start)?)$/],
    ['school',/^(?:school|university|college|institution)(?: ?(?:\/|or) ?(?:school|university|college|institution))*(?: name)?$|^(?:most recent )?(?:school|university|college)(?: attended)?$|^(?:what|which) (?:school|university|college)(?: ?(?:\/|or) ?(?:school|university|college))* (?:did you|have you|do you) (?:most recently )?(?:attend|attended|graduate from|go to)$/],
    ['degree',/^(?:degree|degree type|education level|highest (?:level of )?(?:education|degree)(?: (?:completed|obtained|attained|earned))?|what is your highest (?:level of )?(?:education|degree).*)$/],
    ['field',/^(?:field(?:\(s\))? of study|discipline|major|area of study|program)$/],
    ['graduated',/^(?:graduation year|year of graduation|end date year|expected graduation year)$/],
    ['pronouns',/^(?:your |preferred |what are your )?(?:preferred )?pronouns$/],
    ['skills',/^(?:key |top |your |relevant )?skills$/]
  ];
  function values(person) {
    const p = person.profile;
    const at = p.location || {};
    const study = p.education || {};
    const links = p.links || {};
    const text = value => value == null ? '' : tidy(value);
    const place = [at.city,at.state,at.country].filter(Boolean).join(', ');
    return {first:text(p.firstName),last:text(p.lastName),full:text([p.firstName,p.lastName].filter(Boolean).join(' ')),
      preferred:text(p.preferredName),email:text(p.email),phone:text(p.phone),phoneType:text(p.phone) && 'Mobile',postal:text(at.postalCode),address:text(at.address),
      city:text(at.city),state:text(at.state),country:text(at.country),place:text(at.display || place),
      linkedin:text(links.linkedin),github:text(links.github),site:text(links.portfolio),company:text(p.currentCompany),
      title:text(p.currentTitle),years:text(p.yearsExperience),salary:text(p.salaryExpectation),heard:text(p.howDidYouHear),
      start:text(p.availability),school:text(study.school),degree:text(study.degree),field:text(study.field),
      graduated:text(study.graduationYear),pronouns:text(p.pronouns),skills:(p.skills || []).join(', ')};
  }
  const link = value => value && !/^https?:\/\//i.test(value) ? `https://${value.replace(/^\/+/,'')}` : value;
  const regions = {AB:'Alberta',BC:'British Columbia',MB:'Manitoba',NB:'New Brunswick',NL:'Newfoundland and Labrador',NS:'Nova Scotia',NT:'Northwest Territories',NU:'Nunavut',ON:'Ontario',PE:'Prince Edward Island',QC:'Quebec',SK:'Saskatchewan',YT:'Yukon',
    CA:'California',NY:'New York',TX:'Texas',WA:'Washington',MA:'Massachusetts',IL:'Illinois',FL:'Florida',GA:'Georgia',NJ:'New Jersey',PA:'Pennsylvania',VA:'Virginia',CO:'Colorado',NC:'North Carolina',OH:'Ohio',MI:'Michigan',AZ:'Arizona',OR:'Oregon',MN:'Minnesota',MD:'Maryland'};
  // Other ways the same fact is written, so a list of options can still be matched.
  function wording(type, value, person) {
    const at = person.profile.location || {};
    const options = [value];
    if (type === 'state') {
      const code = value.toUpperCase();
      if (regions[code]) options.push(regions[code]);
      const short = Object.keys(regions).find(id=>regions[id].toLowerCase() === value.toLowerCase());
      if (short) options.push(short);
    }
    if (type === 'phoneType') options.push('Cell','Cellular','Mobile Phone','Cell Phone','Personal Cell','Personal Mobile');
    if (type === 'country') {
      const code = JobCountries.resolve(value);
      if (code) options.push(JobCountries.label(code));
      if (code === 'US') options.push('United States','United States of America','USA');
      if (code === 'GB') options.push('United Kingdom','UK');
    }
    const short = Object.keys(regions).find(id=>id === String(at.state || '').toUpperCase() || regions[id].toLowerCase() === String(at.state || '').toLowerCase());
    if (type === 'place' && at.city) options.push(...[[at.city,regions[short] || at.state,at.country],[at.city,at.state],[at.city],[at.city,short]].map(parts=>parts.filter(Boolean).join(', ')));
    if (type === 'degree') {
      const level = [['Bachelor',/\bbach|^b\.?(?:sc|a|eng|com)\b/i],['Master',/\bmaster|^m\.?(?:sc|a|eng|ba)\b/i],['Associate',/\bassociate/i],['Doctor',/\bph\.?d|\bdoctor/i],['High School',/\bhigh school|secondary/i],['Diploma',/\bdiploma/i]].find(([,test])=>test.test(value));
      if (level) options.push(`${level[0]}'s Degree`,`${level[0]}'s`,level[0]);
    }
    return [...new Set(options.filter(Boolean))].slice(0,8);
  }
  function screening(person, label, item) {
    const text = key(label);
    const screen = person.profile.screening || {};
    if (followUp.test(text) || negative(text)) return '';
    const ages = text.match(/\d+/g) || [];
    if (!/\b(?:work|authori[sz]\w*|eligible|entitled|licen[cs]e)\b/.test(text) && /\b(?:at least|over|above|older than)\b.*\b(?:18|eighteen)\b|\b(?:18|eighteen)(?: years)?(?: of age)?(?: old)? or (?:older|over|above)\b/.test(text) && ages.every(n=>n === '18')) return yes(screen.over18);
    if (/\brelocat/.test(text) && !/\brelocat\w* (?:to|from|within)\b/.test(text) && /\b(?:willing|open|able|willingness|consider)\b/.test(text)) return yes(screen.relocation);
    if (/\b(?:on-?site|in[- ]office|in[- ]person|hybrid|commut\w*)\b/.test(text) && !/\brelocat/.test(text) && /\b(?:are|can|would|will) you\b/.test(text) && /\b(?:able|willing|comfortable|open|available|commit|work|commute)\b/.test(text)) {
      const city = tidy(person.profile.location?.city).toLowerCase();
      return city && tidy(item?.location).toLowerCase().includes(city) ? yes(screen.onsite) : '';
    }
    return '';
  }
  // ---- choosing from a list, dates and numbers ----
  const plain = value => tidy(value).toLowerCase().replace(/[’‘]/g,"'").replace(/[^\p{L}\p{N}+' ]+/gu,' ').replace(/\s+/g,' ').trim();
  /** Index of the one option that says the same thing, or -1. Mirrors the bookmark's own matching. */
  function pick(options, wants) {
    const list = options.map(plain);
    const less = /\b(?:some|high school|(?<!post )secondary|incomplete)\b/;
    const only = (test,wanted) => {
      const hits = list.flatMap((text,i)=>text && test(text) ? [i] : []);
      const text = list[hits[0]];
      return hits.length === 1 && !/\b(?:not|other than|except|excluding|without)\b/.test(text) && (less.test(wanted) || !less.test(text)) ? hits[0] : -1;
    };
    for (const wanted of wants.map(plain).filter(Boolean)) {
      const exact = list.indexOf(wanted);
      if (exact >= 0) return exact;
      if (/^(?:yes|no)$/.test(wanted)) {
        const hits = list.flatMap((text,i)=>text.split(' ')[0] === wanted ? [i] : []);
        if (hits.length === 1) return hits[0];
        continue;
      }
      const start = only(text=>text.startsWith(`${wanted} `),wanted);
      if (start >= 0) return start;
      const inside = wanted.length > 3 ? only(text=>` ${text} `.includes(` ${wanted} `),wanted) : -1;
      if (inside >= 0) return inside;
    }
    return -1;
  }
  const counted = {one:1,two:2,three:3,four:4,five:5,six:6,eight:8,ten:10,twelve:12,a:1};
  const isoDay = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  /** "2 weeks notice" or "Immediately" as a calendar date. Empty when it is not one. */
  function dateFrom(text) {
    const value = tidy(text).toLowerCase().replace(/[.,]+$/,'');
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return Number.isNaN(Date.parse(value)) ? '' : value;
    const day = new Date();
    if (/^(?:available )?(?:immediate(?:ly)?|now|today|asap|as soon as possible|right away|available now)(?: available)?$/.test(value)) return isoDay(day);
    const span = /^(?:in |within |after )?(\d{1,2}|one|two|three|four|five|six|eight|ten|twelve|a)[ -]?(day|week|month)s?'?(?: (?:of )?notice(?: period)?| from (?:now|offer)| after (?:an )?offer)?$/.exec(value);
    if (!span) return '';
    const count = Number(span[1]) || counted[span[1]];
    if (span[2] === 'month') day.setMonth(day.getMonth() + count);
    else day.setDate(day.getDate() + count * (span[2] === 'week' ? 7 : 1));
    return isoDay(day);
  }
  /** The single number in a saved answer ("$90k" → 90000), or null. */
  function numberFrom(text) {
    const found = [...tidy(text).replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1').matchAll(/(\d+(?:\.\d+)?)\s?(k\b)?/gi)];
    if (found.length !== 1) return null;
    return Number(found[0][1]) * (found[0][2] ? 1000 : 1);
  }

  // ---- standing answers the applicant chose in Profile & setup ----
  const consentVerb = /\b(?:agree|accept|consent|acknowledge|confirm|read|understand|einverstanden|akkoord|accepte)\b/i;
  const consentTopic = /\b(?:privacy|gdpr|avg|datenschutz\w*|confidentialité|privacyverklaring|personal (?:data|information)|data (?:protection|processing)|terms (?:of (?:use|service)|and conditions|& conditions)|(?:information|application|answers)[^.]{0,60}(?:true|accurate|correct|complete))\b/i;
  const consentOther = /\b(?:marketing|newsletter|promotion\w*|talent (?:pool|community|network|bank)|future (?:jobs?|roles?|opportunit\w*|positions?|vacanc\w*)|keep\w*[^.]{0,30}on file|retain\w*|background|credit|arbitrat\w*|drug|medical|criminal|sms|text messages?|third[- ]part\w*|waiv\w*|signature|sign\b|record(?:ed|ing)|interview|salary|relocat\w*|non-?compete|artificial intelligence|\bai\b)/i;
  const eeoTopic = /\b(?:gender|sex|transgender|sexual orientation|lgbt\w*|race|racial|ethnic\w*|hispanic|latin[oax]|veteran|disabilit\w*|disabled|visible minority|indigenous|aboriginal|pronouns|marital status|religion|age range|equity[- ]deserving)\b/i;
  const declines = /\b(?:prefer not|rather not|decline|(?:do not|don't) (?:wish|want)|not (?:to )?disclose|not to (?:say|answer|self)|choose not|not specified)\b/i;
  const listKinds = ['select','combo','radio','buttons','list','agree'];
  const employerName = value => plain(value).replace(/ (?:before|previously|in the past)$/,'').replace(/^the /,'')
    .replace(/(?: (?:inc|incorporated|ltd|llc|corp|corporation|limited|company|co|gmbh|bv|b v|group))+$/,'');
  function pastEmployer(person, label, item) {
    const screen = person.profile.screening || {};
    if (!item?.company) return null;
    const text = key(label).replace(/\?.*$/,'');
    const ask = /^(?:have you|were you|are you) (?:(?:ever|previously|been|currently|formerly|a|an) )*(?:worked|employed|employee|work)(?: (?:for|at|by|with|of|here))? ?(.*)$/.exec(text);
    if (!ask) return null;
    const company = employerName(item.company);
    const target = employerName(ask[1]);
    const here = /^(?:us|here|(?:this|our|the) (?:company|organi[sz]ation|group))(?: before| previously| in the past)?$/.test(plain(ask[1]));
    if (target && !here && target !== company) return null;
    const same = name => name.length > 1 && (` ${name} `.includes(` ${company} `) || ` ${company} `.includes(` ${name} `));
    // A job in the work history is a sure yes. That none is there proves nothing.
    const {history} = person.profile;
    if (history?.at && (history.work || []).some(job=>same(employerName(job.company)))) return 'Yes';
    if (typeof screen.pastEmployers !== 'string' || !screen.pastEmployers.trim()) return null;
    const listed = screen.pastEmployers.split(/[,;\n]+/).map(employerName).filter(Boolean);
    if (/^(?:none|no|n a|never)$/.test(listed.join(' '))) return 'No';
    return listed.some(same) ? 'Yes' : 'No';
  }
  function standing(person, field, label, item) {
    const screen = person.profile.screening || {};
    const options = field.options || [];
    const choice = listKinds.includes(field.kind);
    if (choice && screen.consent === 'agree' && consentTopic.test(label) && !consentOther.test(label) &&
        (consentVerb.test(label) || options.length === 1 && consentVerb.test(options[0]))) {
      return {value:'Yes',wants:['I agree','Agree','I accept','Accept','I consent','I confirm','I acknowledge','I have read and agree','Yes'],type:'consent'};
    }
    if (choice && screen.eeo === 'decline' && (eeoTopic.test(label) || options.filter(option=>eeoTopic.test(option)).length > 1) && !/\baccommodat\w*/i.test(label)) {
      const hits = options.filter(option=>declines.test(option));
      if (hits.length === 1) return {value:hits[0],wants:[hits[0]],type:'eeo'};
      if (!options.length && field.kind === 'combo') return {value:'Prefer not to say',type:'eeo',wants:['I don\'t wish to answer','I do not wish to answer','I do not want to answer','Decline to self-identify','Decline To Self Identify','Prefer not to say','I prefer not to say','I prefer not to answer']};
    }
    const past = pastEmployer(person,label,item);
    return past ? {value:past,wants:[past],type:'past'} : null;
  }
  const periods = [[/\b(?:hour(?:ly)?|per hour|\/ ?h(?:r|our)?)\b|\/ ?h(?:r|our)\b/i,'hour'],[/\b(?:month(?:ly)?)\b|\/ ?mo(?:nth)?\b/i,'month'],[/\b(?:annual(?:ly)?|year(?:ly)?|per annum)\b|\/ ?y(?:r|ear)\b/i,'year']];
  const currencies = [[/\bCAD\b|C\$/i,'CAD'],[/\bUSD\b|US\$/i,'USD'],[/€|\bEUR\b/i,'EUR'],[/£|\bGBP\b/i,'GBP']];
  /** A saved salary is reused only where it means the same money. */
  function salaryFits(person, label, value, item) {
    const posting = ApplicationMaterials.countryFor(item);
    const home = JobCountries.resolve(person.profile.location?.country || '') || person.profile.screening?.countryCode;
    if (posting && home && posting !== home) return false;
    const tell = (list,text) => list.find(([test])=>test.test(text))?.[1];
    for (const list of [periods,currencies]) {
      const asked = tell(list,label), have = tell(list,value);
      if (asked && have && asked !== have) return false;
    }
    const amount = numberFrom(value);
    const asked = tell(periods,label);
    return !(amount != null && !tell(periods,value) && (asked === 'hour' && amount > 400 || asked === 'month' && amount > 25000 || asked === 'year' && amount < 1000));
  }
  /** One field → {value, wants, type}, or {skip:'yours'|'unknown'}. */
  function answer(person, field, item = {}) {
    const label = tidy(field.label).slice(0,600);
    const about = `${label} ${tidy(field.hint)}`;
    if (field.kind === 'file') {
      if (/\bcover\b|motivation letter/i.test(about)) return {type:'letterFile'};
      if (/\b(?:resume|résumé|resumé|cv|curriculum vitae)\b/i.test(about.replace(/[_-]/g,' '))) return {type:'resume'};
      return {skip:'unknown'};
    }
    if (!label) return {skip:'unknown'};
    const settled = standing(person,field,label,item);
    if (settled) return settled;
    // The date beside a signature is the day the form is filled in.
    if (field.type === 'date' && /^(?:date|today(?:['’]?s)? date|date signed|signature date|date of signature)$/i.test(label.replace(/[.:]+$/,''))) {
      const today = isoDay(new Date());
      return {value:today,wants:[today],type:'today'};
    }
    if (sensitive.test(label) || personal.test(label)) return {skip:'yours'};
    if (scoped.test(label) || /\b(?:authori[sz]ed|entitled|right) to work|\bwork (?:authori[sz]ation|permit)|\b(?:entitled|eligible|able|authori[sz]ed) to (?:legally )?work\b/i.test(label)) {
      const value = eligibility(person,label,item);
      return value ? {value,wants:[value],type:'eligibility'} : {skip:'unknown'};
    }
    const reply = saved(person,label);
    if (reply) return {value:reply,wants:[reply],type:'saved'};
    const screened = screening(person,label,item);
    if (screened) return {value:screened,wants:[screened],type:'screening'};
    if (field.kind === 'textarea' && (/\bcover letter\b/i.test(label) || /\bcover letter\b/i.test(field.placeholder || ''))) return {type:'letter'};
    const auto = String(field.autocomplete || '').toLowerCase().split(' ').pop();
    const normalized = key(label);
    // "Select your province. Choose Other if you live abroad." asks what its first sentence asks.
    const lead = key(label.split(/(?<=[a-z)][.?!])\s+(?=[A-Z])/)[0]).replace(/[.:]+$/,'');
    const known = text => text.length <= 140 && patterns.find(([,test])=>test.test(text))?.[0];
    let type = known(normalized) || known(lead);
    if (!type && Object.hasOwn(byAutocomplete,auto)) type = byAutocomplete[auto];
    if (!type && field.kind === 'text' && field.type === 'email') type = 'email';
    if (!type) return {skip:'unknown'};
    let value = values(person)[type];
    if (!value) return {skip:'unknown',type};
    if (type === 'salary' && !salaryFits(person,label,value,item)) return {skip:'unknown',type};
    if (['linkedin','github','site'].includes(type)) value = link(value);
    const choice = ['select','combo','radio','buttons','list'].includes(field.kind);
    if (field.type === 'number') {
      const number = numberFrom(value);
      if (number == null) return {skip:'unknown',type};
      value = String(number);
    }
    if (field.type === 'date') {
      value = dateFrom(value);
      if (!value) return {skip:'unknown',type};
    }
    if (field.max && value.length > field.max) return {skip:'unknown',type};
    const wants = choice || type === 'place' ? wording(type,value,person) : [value];
    // "Where are you located?" sometimes lists only countries.
    if (type === 'place' && field.options?.length) wants.push(...wording('country',person.profile.location?.country || '',person));
    return {value,type,wants};
  }
  // Worth asking the applicant once: a real, reusable question we could not answer.
  function reusable(field) {
    const label = tidy(field.label);
    if (field.kind === 'file' || label.length < 8 || label.length > 280 || sensitive.test(label) || personal.test(label)) return false;
    if (scoped.test(label) || followUp.test(label)) return false;
    if (/\b(?:why|tell us|cover letter|motivat\w*|interests? you|excite\w*|this (?:role|position|job|company|team))\b/i.test(label)) return false;
    return label.includes('?') || label.split(' ').length >= 3;
  }
  return {answer,reusable,tidy,key,eligibility,saved,pick,dateFrom,numberFrom};
})();
