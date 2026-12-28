// Turns a PDF or Word résumé into jobs, schools, projects and certificates. It runs in this
// browser and only sorts what the file says. Whatever it cannot place is handed back, and
// nothing is used before the applicant has checked it.
const ResumeReader = (() => {
  const tidy = value => String(value ?? '').replace(/[\u00a0\u2000-\u200a\u202f]/g,' ').replace(/[\u200b-\u200f\ufeff\u00ad]/g,'').replace(/ *\t[ \t]*/g,'\t').replace(/ {2,}/g,' ').trim();
  const flat = value => tidy(value).replace(/\t/g,' ').replace(/ {2,}/g,' ');

  // ---- dates ----
  const month = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const year = "(?:19|20)\\d{2}";
  const date = `(?:(?:\\d{1,2}(?:st|nd|rd|th)?\\s+)?${month}\\.?,?\\s*(?:\\d{1,2}(?:st|nd|rd|th)?,\\s*)?(?:of\\s+)?(?:${year}|['’]\\d{2})|(?:spring|summer|fall|autumn|winter),?\\s+${year}|\\d{1,2}[/.]\\d{1,2}[/.]${year}|\\d{1,2}\\s?[/.-]\\s?${year}|${year}[/.-](?:0?[1-9]|1[0-2])(?!\\d)|${year})`;
  const open = '(?:present|current(?:ly)?|now|today|ongoing|till\\s*(?:date|now)|to\\s*date|date)';
  const dash = '\\s*(?:-|–|—|−|→|~|\\bto\\b|\\buntil\\b|\\btill\\b|\\bthrough\\b)+\\s*';
  const RANGE = new RegExp(`(?<![\\w/])(${date}|${month}\\.?)${dash}(${date}|${open})(?!\\w)|(?<![\\w/])since\\s+(${date})(?!\\w)`,'i');
  const DATE = new RegExp(`(?<![\\w/$])(${date})(?![\\w/%])`,'i');
  const names = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  const seasons = {spring:3,summer:6,fall:9,autumn:9,winter:1};
  /** "Jan 2020" → "2020-01", "2020" → "2020". Empty when it is no date. */
  function when(text, fallback = '') {
    const value = tidy(text).toLowerCase();
    const short = /['’](\d{2})\b/.exec(value)?.[1];
    const at = new RegExp(year).exec(value)?.[0] || (short ? String((Number(short) > 60 ? 1900 : 2000) + Number(short)) : fallback);
    if (!at) return '';
    const word = names.findIndex(name => new RegExp(`\\b${name}`).test(value));
    const season = Object.keys(seasons).find(name => value.includes(name));
    const parts = value.match(/\d+/g) || [];
    // 03/2020, 2020-03 and 15/03/2020. The middle number of a full date may be the day.
    const digits = parts.length === 2 ? parts.find(part => part.length < 3) : parts.length === 3 ? [parts[1],parts[0]].find(part => Number(part) >= 1 && Number(part) <= 12) : '';
    const number = word >= 0 ? word + 1 : season ? seasons[season] : Number(digits) || 0;
    return number >= 1 && number <= 12 ? `${at}-${String(number).padStart(2,'0')}` : at;
  }
  /** The span in a line, and the line without it. */
  function span(text) {
    const hit = RANGE.exec(text);
    if (!hit) return null;
    const current = !!hit[3] || new RegExp(`^${open}$`,'i').test(hit[2]);
    const to = current ? '' : when(hit[2]);
    const from = when(hit[3] || hit[1],to.slice(0,4) || String(new Date().getFullYear()));
    if (!from || to && to < from.slice(0,to.length)) return null;
    const after = text.slice(hit.index + hit[0].length);
    // "May – Aug 2022, May – Aug 2021" is one job with two stints.
    const other = span(after);
    if (other && !/\p{L}{4}/u.test(after.slice(0,after.length - other.rest.length).replace(RANGE,'')) && other.rest.length < 4) {
      const ends = [to,other.to].filter(Boolean).sort();
      return {from:[from,other.from].sort()[0],to:current || other.current ? '' : ends.at(-1) || '',current:current || other.current,rest:tidy(text.slice(0,hit.index)).replace(/^[\s|•·,–—:-]+|[\s|•·,–—:-]+$/g,'')};
    }
    const rest = tidy(`${text.slice(0,hit.index)}\t${after}`.replace(/\(\s*\t\s*\)|\[\s*\t\s*\]/g,'\t').replace(/\(\s*\)/g,'').replace(/[([]\s*\t/g,'\t').replace(/\t\s*[)\]]/g,'\t')
      .replace(/\(?\b\d{1,2}\s*(?:years?|yrs?|months?|mos?)\b\.?(?:\s*\d{1,2}\s*(?:months?|mos?)\b)?\)?\s*$/i,'')).replace(/^[\s|•·,–—:-]+|[\s|•·,–—:-]+$/g,'');
    return {from,to,current,rest};
  }

  // ---- headings ----
  const extra = '(?:\\s*(?:&|and|\\+|\\/|,|\\|)\\s*[\\w -]+)?';
  const heads = [
    ['work',new RegExp(`^(?:(?:professional|work(?:ing)?|relevant|related|employment|career|industry|additional|other|paid|corporate|teaching|clinical|retail|technical|co-op|internship)\\s+)*(?:experiences?|employment|work history|history|background|internships?)(?:\\s+(?:history|record|details|summary))?${extra}$`,'i')],
    ['schools',new RegExp(`^(?:academic\\s+|formal\\s+)?(?:education(?:al)?(?:\\s+(?:background|history|qualifications?|details))?|academics?|academic (?:background|history|qualifications?|credentials)|qualifications? (?:&|and) education)${extra}$`,'i')],
    ['skills',/^(?:(?:technical|core|key|professional|relevant|soft|hard|computer|it|main|transferable|other|additional|software|areas? of)\s+)*(?:skills?(?:\s*(?:set|summary|highlights|profile))?|competenc(?:ies|y)|expertise|proficienc(?:ies|y)|strengths|tools|technologies|capabilities|abilities|tech stack)(?:\s*(?:&|and|\/|,)\s*[\w\s&-]{3,40})?$/i],
    ['summary',/^(?:(?:professional|career|executive|personal|qualifications?)\s+)*(?:summary|profile|objective|overview|statement|about(?: me)?|introduction|highlights|bio)(?:\s+(?:of|&|and)\s+(?:qualifications?|skills|experience|objective))?(?:\s+statement)?$/i],
    ['projects',/^(?:(?:personal|academic|key|selected|relevant|side|notable|major|capstone|research|course|recent|technical)\s+)*projects?(?:\s+(?:experience|work|highlights))?$/i],
    ['certificates',/^(?:(?:professional|additional|relevant|industry)\s+)*(?:certifications?|certificates?|licen[cs]es?|credentials|training|courses|courses taken|professional development|continuing education|online courses|accreditations?)(?:\s*(?:&|and|\/|,)\s*[\w\s&-]{3,40})?$/i],
    ['languages',/^(?:foreign )?languages?(?:\s+(?:skills|proficiency|known|spoken))?$/i],
    ['extra',/^(?:(?:community|volunteer(?:ing)?|related|relevant|leadership|extra-?\s?curricular|co-curricular|professional|personal|academic|other)\s+)*(?:volunteer(?:ing|ism)?|volunteer (?:experience|work)|involvement|service|leadership|activities|awards?|honou?rs?|achievements?|accomplishments?|scholarships?|publications?|presentations?|patents?|memberships?|affiliations?|associations?|interests?|hobbies|recognition|conferences|research|additional information|personal (?:details|information))(?:\s*(?:&|and|\/|,)\s*[\w\s&-]{3,40})?$/i],
    ['skip',/^references?(?:\s+.*)?$|^(?:declaration|curriculum vitae|resume|résumé|cv)$/i]
  ];
  // These also appear as small labels inside one job.
  const loose = /^(?:key |main |major |core )?(?:projects?|skills?|tools|technologies|achievements?|accomplishments?|training|highlights|responsibilities|overview|courses|leadership|research|service|activities|awards?|honou?rs?|background|history|profile|abilities|summary)$/i;
  const label = /^(?:(?:key|main|major|primary|core|job|roles? (?:and|&))\s+)*(?:responsibilit(?:y|ies)|duties|achievements?|accomplishments?|contributions?|description|highlights|tasks|role|project)(?:\s+(?:and|&|include[sd]?)(?:\s+[a-z]+)?)?\s*:?$/i;
  // "E D U C A T I O N": some designs put spaces between letters, and the real word breaks are lost.
  const spread = text => {
    const parts = text.split(' ');
    return parts.length > 3 && parts.filter(part => part.length < 3).length > parts.length * .6;
  };
  const tight = heads.map(([type,test]) => [type,new RegExp(test.source.replace(/\\s[+*?]?/g,'').replace(/ \??/g,''),'i')]);
  const shouting = text => /\p{Lu}/u.test(text) && text === text.toUpperCase();
  function headingOf(line, body) {
    let text = flat(line.text);
    const airy = spread(text);
    if (airy) text = text.replace(/ /g,'').replace(/\(?(?:continued|cont['’]?d)\W*$/i,'');
    text = text.replace(/^[\d.)\s•▪■|–—-]+/,'').replace(/[\s:|–—_-]+$/,'').replace(/[\s(,–-]*\b(?:continued|cont['’]?d)\b[.)\s]*$/i,'').trim();
    if (!text || text.length > 60 || line.bullet && !shouting(text) || /[.!?;@]/.test(text) || text.split(' ').length > 7) return null;
    text = text.replace(/^[^\p{L}]+/u,'');
    const list = airy ? tight : heads;
    const type = (list.find(([,test]) => test.test(text)) || text.includes('/') && list.find(([,test]) => test.test(text.split('/')[0].trim())))?.[0];
    if (!type) return null;
    const strong = line.head || line.bold || shouting(text) || line.size > body * 1.09;
    if (!strong && (loose.test(text) || line.bullet || text !== text.replace(/^\p{Ll}/u,first => first.toUpperCase()))) return null;
    return {type,title:airy ? {summary:'Summary',extra:/volunteer|community/i.test(text) ? 'Volunteer experience' : /award|hono/i.test(text) ? 'Awards' : 'Activities'}[type] || text : text};
  }

  // ---- kinds of words ----
  const ROLE = /\b(?:engineer|developer|programmer|analyst|manager|consultant|specialist|co-?ordinator|administrator|admin|architect|scientist|designer|lead(?:er)?|director|associate|intern(?:ship)?|co-?op|officer|technician|technologist|assistant|representative|accountant|bookkeeper|advis[eo]r|tester|head|vp|president|clerk|agent|nurse|teacher|instructor|operator|owner|founder|strategist|writer|editor|researcher|supervisor|partner|executive|controller|auditor|recruiter|planner|buyer|coach|trainer|tutor|cashier|support|devops|sre|qa|staff|principal|driver|cook|chef|server|waiter|waitress|barista|bartender|host(?:ess)?|worker|labou?rer|helper|aide|caregiver|nanny|cleaner|housekeeper|janitor|receptionist|secretary|electrician|plumber|carpenter|welder|mechanic|machinist|painter|installer|assembler|packer|picker|merchandiser|stylist|therapist|physician|doctor|dentist|pharmacist|paramedic|psychologist|counsell?or|lawyer|attorney|paralegal|broker|realtor|underwriter|actuary|economist|librarian|professor|lecturer|fellow|volunteer|captain|foreman|drafts(?:man|person)|drafter|fitter|guard|attendant|crew|member|expert|professional|apprentice|journeyman|trainee|student|ambassador|salesperson|marketer|photographer|producer|animator|artist|translator|interpreter|chair|treasurer|chief|ceo|cto|cfo|coo|superintendent|inspector|surveyor|estimator|scheduler|dispatcher|handler|facilitator|mentor|scrum master|product owner|stocker|sales)\b/i;
  const FIRM = /\b(?:inc|incorporated|ltd|limited|llc|llp|corp|corporation|co|company|plc|gmbh|pvt|bank|group|hospital|clinic|university|college|school|academy|institute|solutions|technologies|systems|consulting|cent(?:re|er)|restaurant|hotel|store|agency|association|foundation|ministry|government|city of|town of|region of|council|society|pharmacy|labs?|studios?|industries|holdings|insurance|airlines?|logistics|services|enterprises|international|global|canada|india|district|department of|board)\b\.?/i;
  const DEGREE = /\b(?:ph\.?\s?d|doctor(?:ate)?|master(?:['’]?s)?|m\.?\s?sc|mba|m\.?\s?eng|m\.?\s?tech|m\.\s?s\.|m\.\s?a\.|bachelor(?:['’]?s)?|b\.?\s?sc|b\.?\s?eng|b\.?\s?tech|b\.\s?e\.|b\.\s?a\.|b\.?\s?com|bba|bca|mca|b\.\s?s\.|b\.?\s?ed|ll\.?b|j\.?d\.?|associate(?:['’]?s)? (?:degree|of)|(?:advanced |post-?graduate |graduate )?diploma|(?:graduate |post-?graduate |college |ontario college )?certificate|high school|secondary school|hons?|honou?rs|ged|red seal|apprenticeship)\b/i;
  const SCHOOL = /\b(?:university|college|institute|school|polytechnic|academy|iit|nit|cegep|université|collège|universidad|board of (?:education|secondary))\b/i;
  const region = '(?:ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|YT|NT|NU|A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]|UK|USA|US|UAE|CAN|IND|Ontario|Quebec|Québec|British Columbia|Alberta|Manitoba|Saskatchewan|Nova Scotia|New Brunswick|Canada|India|England|Scotland|United States|United Kingdom|Gujarat|Maharashtra|Karnataka|Punjab|Delhi|Tamil Nadu|Telangana|Haryana|Kerala|Rajasthan|PEI|California|Texas|New York|Florida|Illinois|Washington|Germany|France|Australia|Ireland|Singapore|Dubai|Pakistan|Bangladesh|Nepal|Philippines|Nigeria|Kenya|China|Mexico|Brazil|Netherlands|Spain|Italy|Poland)';
  const city = "\\p{Lu}[\\p{L}.'’-]+(?: (?:(?:de|do|da|del|la|las|los|of|the|upon|sur) )?\\p{Lu}[\\p{L}.'’-]+){0,2}";
  const WHERE = new RegExp(`^(?:\\(?(?:remote|hybrid|on-?site)\\)?(?:[ ,/-].{0,40})?|(?:(?:greater |downtown )?\\p{Lu}[\\p{L}.'’-]*(?: \\p{Lu}?[\\p{L}.'’-]+){0,3},\\s*)?${region}(?:,\\s*(?:Canada|USA|US|India|UK|United States))?(?:\\s*\\(?(?:remote|hybrid)\\)?)?|${city} (?:ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|PEI|NY|CA|TX|FL|IL|WA|MA|NJ|PA|OH|MI|GA|NC|VA))$`,'u');
  // "Momentum Solutions, UAE" is an employer, not a town.
  const PLACE = {test:text => WHERE.test(text) && !FIRM.test(text.split(',')[0])};
  const TAIL = new RegExp(`^(.{2,}?)\\s*[,|–—-]\\s*((?:${city},\\s*)${region}(?:,\\s*(?:Canada|USA|US|India|UK|United States))?|(?:remote|hybrid))$`,'u');
  // Only a space before the town. Its name is one word unless it starts like "New York".
  const LOOSE = new RegExp(`^(.{2,}?)\\s+((?:(?:New|San|Los|Las|Santa|Saint|St\\.?|Ste\\.?|Fort|Port|North|South|East|West|Grand|Mount|El|La|Le|Salt Lake|Kansas|Oklahoma|Jersey|Rio de|Richmond|Niagara|Thunder|Red|Medicine|Prince|Quebec|Mexico|Sault|Des|Baton|Little|Long|Palm|Virginia|Colorado|Cedar|Ann|Bowling|Sioux|Corpus|Boca|Cape|Coral|High|Green|White|Stoney|Round|Oak|Lake|Park|Elk|Hong|Tel|Abu|Cape|Navi|Greater|Upper|Lower|Big|Bay|Beverly|Santa) )?\\p{Lu}[\\p{L}.'’-]+,\\s*${region}(?:,\\s*(?:Canada|USA|US|India|UK|United States))?)$`,'u');
  const NEAR = new RegExp(`^(.{2,}?)\\s*[,|–—-]\\s*(${city} (?:ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|PEI|NY|CA|TX|FL|IL|WA|MA|NJ|PA|OH|MI|GA|NC|VA))$`,'u');
  const SURE = /\b(?:inc|ltd|limited|llc|corp|corporation|university|college|school|hospital|bank|ministry|government|city of|council)\b/i;
  const verbish = /^(?:led|managed|developed|created|built|designed|implemented|analy[sz]ed|assisted|supported|provided|prepared|performed|conducted|coordinated|maintained|collaborated|worked|responsible|ensured|helped|improved|increased|reduced|handled|processed|delivered|trained|supervised|organized|resolved|monitored|participated|established|achieved|executed|facilitated|gathered|documented|generated|identified|operated|oversaw|planned|reviewed|utilized|used|wrote|tested|configured|deployed|served|spearheaded|streamlined|automated|migrated|partnered|presented|researched|tracked|updated|drove|launched|negotiated|recruited|taught|mentored)\b/i;
  const isTitle = text => text.length <= 90 && ROLE.test(text) && !verbish.test(text) && !/[.!?]$/.test(text.replace(/\b(?:sr|jr|inc|ltd|co)\.$/i,'')) && text.split(' ').length <= 12;

  /** Headings set in the left margin, beside the text they belong to. */
  function sideHeading(line, next, body) {
    if (line.bullet || !line.text.includes('\t')) return null;
    const [first,...others] = line.text.split('\t');
    const name = first.replace(/\s*(?:&|and)\s*$/i,'');
    const inset = line.second != null && next?.x != null && !next.bullet && next.x > line.x + 30 && Math.abs(next.x - line.second) < 40;
    if (!inset && !shouting(name)) return null;
    const heading = headingOf({text:name,head:true},body);
    return heading && {...heading,rest:{...line,text:others.join('\t'),x:line.second ?? line.x,wide:line.wide && others.length < 2}};
  }

  // ---- one job header ----
  const cells = text => text.split(/\t|\s+[|•·]\s*|\s*[|•·]\s+|\s+[–—]\s+|\s+-\s+|\s+@\s+|\s+at\s+(?=\p{Lu})/u).map(part => part.replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g,'')).filter(Boolean);
  function split(parts) {
    const out = [];
    for (const part of parts) {
      const tail = !PLACE.test(part) && (NEAR.exec(part) || TAIL.exec(part) || LOOSE.exec(part));
      if (tail && !/\b(?:of|the|and|for|in)$/i.test(tail[1]) && !FIRM.test(tail[2].split(',')[0])) out.push(tail[1].replace(/[\s,;–—-]+$/,''),tail[2]);
      else out.push(part);
    }
    return out;
  }
  function header(lines) {
    const placed = new Set(lines.flatMap(line => {
      const own = split(cells(line));
      return own.some(part => PLACE.test(part)) ? own.filter(part => !PLACE.test(part)) : [];
    }));
    let parts = split(lines.flatMap(cells));
    const places = parts.filter(part => PLACE.test(part));
    parts = parts.filter(part => !PLACE.test(part));
    // "Business Analyst, Example Bank" in one piece.
    if (parts.length === 1 && parts[0].includes(',')) {
      const [first,...others] = parts[0].split(/,\s*/);
      const rest = others.join(', ');
      if (rest && isTitle(first) !== isTitle(rest) || rest && isTitle(first) && FIRM.test(rest)) parts = [first,rest];
    }
    const value = part => (isTitle(part) ? 3 : 0) - (FIRM.test(part) ? 2 : 0) + (/^(?:senior|junior|lead|assistant|sr|jr)\b/i.test(part) ? 1 : 0);
    const ranked = parts.map((part,i) => ({part,i,value:value(part)})).sort((a,b) => b.value - a.value || a.i - b.i);
    let title = '', company = '';
    if (ranked[0]?.value > 0) {
      title = ranked[0].part;
      const others = parts.filter((part,i) => i !== ranked[0].i);
      company = others.find(part => FIRM.test(part)) || others.find(part => !isTitle(part)) || others[0] || '';
      // "Analyst, Data Platform" keeps its team. Anything else unknown stays visible in the title.
      const more = others.filter(part => part !== company);
      if (more.length === 1 && !isTitle(more[0]) && more[0].length < 50 && !FIRM.test(more[0])) title += `, ${more[0]}`;
      else if (more.length) company = [company,...more].filter(Boolean).join(', ');
    } else if (parts.length > 1) [title,company] = SURE.test(parts[1]) && !SURE.test(parts[0]) ? parts : FIRM.test(parts[0]) || placed.has(parts[0]) && !placed.has(parts[1]) ? [parts[1],parts[0]] : parts;
    else company = parts[0] || '';
    return {title:title.trim(),company:company.trim(),location:(places[0] || '').replace(/[()]/g,'')};
  }

  // ---- lines to entries ----
  /** Puts wrapped lines back together. Each result is one bullet or one line of text. */
  function joined(lines) {
    const out = [];
    let last = null;
    for (const line of lines) {
      const text = flat(line.text);
      if (!text) continue;
      const lower = /^[\p{Ll}(&,]/u.test(text);
      const inside = last && !line.bullet && line.x != null && last.x != null && (last.bullet && line.x > last.x + 2 && !(line.space && !lower) ||
        last.wide && !last.raw.includes('\t') && !line.space && (lower || Math.abs(line.x - last.x) < 3 && !span(line.text) && (last.bullet || last.text.length > 60) && !/[.!?:]$/.test(last.text)));
      if (inside && !(span(line.text) && !lower && line.x <= last.x + 2)) {
        last.text += (last.text.endsWith('-') && lower ? '' : ' ') + text;
        last.wide = line.wide;
        continue;
      }
      last = {...line,text,raw:line.text};
      out.push(last);
    }
    return out;
  }
  function jobs(lines) {
    const rows = joined(lines);
    /** The span of a header line, or its single date: "Field Placement   March 2022". */
    const timeOf = row => {
      const time = row.raw.length < 170 && span(row.raw);
      if (time || row.bullet || row.raw.length > 110 || /[.;]$/.test(row.text) || verbish.test(row.text)) return time || null;
      const hit = DATE.exec(row.raw);
      if (!hit || !/^[\s|,–—()\t-]*$/.test(row.raw.slice(hit.index + hit[0].length)) && hit.index > 2) return null;
      const at = when(hit[0]);
      const rest = tidy(`${row.raw.slice(0,hit.index)}\t${row.raw.slice(hit.index + hit[0].length)}`).replace(/^[\s|•·,–—:()-]+|[\s|•·,–—:(-]+$/g,'');
      return at && (rest || hit[0].length === row.raw.trim().length) ? {from:at,to:at,current:false,rest} : null;
    };
    const dated = row => !row.bullet && timeOf(row);
    const bulleted = !rows.some(dated);
    const marks = rows.flatMap((row,i) => (bulleted ? timeOf(row) : dated(row)) ? [i] : []);
    const list = [];
    const short = row => row && (!row.bullet || bulleted) && row.text.length < 95 && !/[.;]$/.test(row.text.replace(/\b(?:inc|ltd|co|corp|jr|sr)\.$/i,'')) && !label.test(row.text) && !/^\p{Ll}/u.test(row.text) && !verbish.test(row.text);
    const starts = marks.map((at,n) => {
      const floor = n ? marks[n - 1] + 1 : 0;
      const own = timeOf(rows[at]).rest;
      let from = at;
      const pieces = cells(own).filter(part => !PLACE.test(part));
      const wanted = pieces.length > 1 ? 0 : pieces.length ? 1 : 2;
      while (from > floor && at - from < wanted + (short(rows[from - 1]) && PLACE.test(rows[from - 1].text) ? 1 : 0) && short(rows[from - 1])) {
        // The line right after the last date can be the rest of that header, not the start of this one.
        if (n && from - 1 === marks[n - 1] + 1 && cells(timeOf(rows[marks[n - 1]]).rest).filter(part => !PLACE.test(part)).length < 2 && !rows.slice(marks[n - 1] + 1,from - 1).some(row => row.bullet)) break;
        from--;
      }
      return {at,from,pieces};
    });
    starts.forEach(({at,from,pieces},n) => {
      const end = n + 1 < starts.length ? starts[n + 1].from : rows.length;
      const time = timeOf(rows[at]);
      const head = [...rows.slice(from,at).map(row => row.raw),time.rest].filter(Boolean);
      let next = at + 1;
      const enough = () => head.flatMap(cells).filter(part => !PLACE.test(part)).length > 1;
      while (next < end && next - at < 3 && !rows[next].bullet && short(rows[next]) && (!enough() || PLACE.test(rows[next].text))) head.push(rows[next++].raw);
      const {company,location,...found} = header(head);
      let title = found.title;
      const content = rows.slice(next,end);
      const late = title ? -1 : content.slice(0,3).findIndex(row => !row.bullet && (row.bold || row.head) && isTitle(row.text));
      if (late >= 0) title = content.splice(late,1)[0].text;
      const points = content.filter(row => !label.test(row.text)).map(row => row.text.replace(/^[•▪●*–-]\s*/,''));
      list.push({title,company,location,from:time.from,to:time.to,current:time.current,points});
    });
    // One employer, several roles: the employer's own line has dates but no work under it.
    for (let i = 0; i < list.length; i++) {
      const job = list[i], next = list[i + 1];
      if (!job.points.length && next && !next.company && (job.company || job.title) && (!job.title || !job.company)) {
        next.company = job.company || job.title;
        next.location ||= job.location;
        list.splice(i--,1);
      } else if (!job.company && i && list[i - 1].company) {
        const [first,...rest] = job.location.split(/,\s*/);
        // "Clerk, Example Town" under another employer: the place is more likely the employer.
        if (job.location && job.location !== list[i - 1].location && rest.length) Object.assign(job,{company:first,location:rest.join(', ')});
        else Object.assign(job,{company:list[i - 1].company,location:job.location || list[i - 1].location});
      }
    }
    return {list,spare:rows.slice(0,starts[0]?.from ?? rows.length).map(row => row.text)};
  }
  function studies(lines) {
    const rows = joined(lines);
    const list = [];
    let now = null;
    const fresh = () => list.push(now = {school:'',degree:'',field:'',location:'',from:'',to:'',notes:[]});
    for (const row of rows) {
      const time = span(row.raw);
      const single = !time && DATE.exec(row.raw);
      const rest = time ? time.rest : single ? tidy(row.raw.replace(single[0],'\t').replace(/\(\s*\t?\s*\)/g,'').replace(/\b(?:expected|graduated|graduation|completed|class of|anticipated|conferred)\b:?/gi,'')).replace(/^[\s|•·,–—:()-]+|[\s|•·,–—:(-]+$/g,'') : row.raw;
      // "Business – Marketing Diploma" is one name. "Diploma – Example College" is two.
      const pieces = cells(rest);
      const whole = rest.split(/\t|\s*[|•·]\s+/).map(part => part.trim()).filter(Boolean);
      const parts = split(pieces.some(part => SCHOOL.test(part) && !DEGREE.test(part)) ? pieces : whole).flatMap(part => DEGREE.test(part) && SCHOOL.test(part) ? part.split(/,\s+(?=[^,]*\b(?:university|college|institute|school|polytechnic|academy|iit|nit)\b)|\s+(?:from|at)\s+(?=\p{Lu})/iu) : [part]);
      const note = row.bullet || /^(?:c?gpa|grade|relevant|course ?work|honou?rs?|dean|thesis|activities|minor|specialization|awards?|scholarship|concentration|percentage|key|courses|achievements|member)\b/i.test(row.text) || /\bgpa\b|\d\.\d+\s*\/\s*\d/i.test(row.text) && !SCHOOL.test(row.text) && !DEGREE.test(row.text);
      const degree = !note && parts.find(part => DEGREE.test(part) && !(SCHOOL.test(part) && !/\b(?:high|secondary) school\b.*\b(?:diploma|certificate)\b|\bdiploma\b/i.test(part)));
      const school = !note && parts.find(part => part !== degree && (SCHOOL.test(part) || /^\p{Lu}{2,6}$/u.test(part) && !PLACE.test(part)));
      const place = parts.find(part => PLACE.test(part));
      if (note || row.text.length > 170) {
        if (!now) fresh();
        now.notes.push(row.text);
        continue;
      }
      const dated = (time || single) && (degree || school || rest);
      if (!now || degree && now.degree || school && now.school || dated && (now.from || now.to) || !degree && !school && !time && !single && row.space && now.degree && now.school && !place) fresh();
      if (degree) {
        now.degree = degree;
        const other = parts.filter(part => ![degree,school,place].includes(part));
        if (other[0] && other[0].length < 70) now.field = other[0];
      }
      if (school) now.school = school;
      if (place) now.location ||= place;
      if (time) Object.assign(now,{from:time.from,to:time.to});
      else if (single && !now.to) now.to = when(single[0]);
      if (!degree && !school && !place && rest) {
        const text = flat(rest);
        // Schools without "University" in their name, and fields of study on their own line.
        if (!now.degree && dated && text.length < 110) now.degree = text;
        else if (now.degree && !now.school && /^\p{Lu}/u.test(text) && text.length < 80) now.school = text;
        else if (!now.degree && now.school && text.length < 90) now.degree = text;
        else if (now.degree && !now.field && text.length < 60 && !/[.:]/.test(text)) now.field = text;
        else now.notes.push(text);
      }
    }
    for (const item of list) {
      const field = /\b(?:in|of)\s+([\p{Lu}][\p{L} ,&/()-]{2,60})$/u.exec(item.degree)?.[1];
      if (!item.field && field && !/^(?:Science|Arts|Engineering|Technology|Commerce|Business Administration|Applied Science|Laws?|Education|Philosophy)$/i.test(field)) {
        const inside = /\bin\s+(.+)$/i.exec(item.degree);
        if (inside) Object.assign(item,{field:inside[1].trim(),degree:item.degree.slice(0,inside.index).replace(/[\s,–—-]+$/,'')});
      }
    }
    return list.filter(item => item.school || item.degree);
  }
  function works(lines) {
    const list = [];
    let now = null;
    for (const row of joined(lines)) {
      if (row.bullet && now) { now.points.push(row.text); continue; }
      const time = span(row.raw);
      const single = !time && DATE.exec(row.raw);
      const rest = time ? time.rest : single && row.raw.length < 120 ? tidy(row.raw.replace(single[0],'\t')).replace(/^[\s|•·,–—:()-]+|[\s|•·,–—:(-]+$/g,'') : row.raw;
      const named = !row.bullet && row.text.length < 120 && !/[.]$/.test(row.text) && !verbish.test(row.text);
      const link = /(?:https?:\/\/|www\.|github\.com\/)[^\s|)]+/i.exec(rest)?.[0] || '';
      if (named && now && !now.points.length && !row.space && row.text.length < 90) {
        // A second line under the name: tools used, a role or a link.
        if (link) now.link ||= link;
        const text = flat(rest.replace(link,'')).replace(/^[\s|,–—:-]+|[\s|,–—:-]+$/g,'');
        if (text) now.points.push(text);
      } else if (named || !now) {
        list.push(now = {name:named ? flat(rest.replace(link,'')).replace(/\s*[|–—:-]\s*$/,'') : '',link,from:time?.from || '',to:time ? time.to : single ? when(single[0]) : '',points:named ? [] : [row.text]});
      } else now.points.push(row.text);
    }
    return list;
  }
  const outside = (text, mark) => {
    // Splits on the mark only outside brackets: "Excel (VLOOKUP, macros)" stays whole.
    const out = [''];
    let depth = 0;
    for (const letter of text) {
      if (letter === '(') depth++;
      if (letter === ')') depth = Math.max(0,depth - 1);
      if (!depth && mark.test(letter)) out.push('');
      else out[out.length - 1] += letter;
    }
    return out.map(part => part.replace(/^[\s•▪●*–—:-]+|[\s.;,:–—-]+$/g,'').trim()).filter(Boolean);
  };
  const TONGUE = /^(?:english|french|spanish|mandarin|cantonese|chinese|hindi|punjabi|gujarati|urdu|tamil|telugu|bengali|marathi|malayalam|kannada|arabic|farsi|persian|portuguese|german|italian|dutch|polish|ukrainian|russian|romanian|greek|turkish|hebrew|japanese|korean|vietnamese|tagalog|filipino|indonesian|thai|swahili|somali|yoruba|igbo|amharic|nepali|sinhala|hungarian|czech|serbian|croatian|bulgarian|swedish|norwegian|danish|finnish|creole)\b/i;
  function abilities(lines) {
    const skills = [];
    const spare = [];
    const languages = [];
    const groups = [];
    for (const row of joined(lines)) {
      if (/^(?:experience|proficient|proficiency|ability|able|strong|knowledge|familiar|skilled|excellent|demonstrated|extensive|effective|highly|proven|good|well|adept|comfortable|trained|capable)\b/i.test(row.text) && row.text.split(' ').length > 7 || row.text.split(' ').length > 5 && /[.]$/.test(row.text)) {
        spare.push(row.text);
        continue;
      }
      const named = /^([^:]{2,40}):\s*(.+)$/.exec(row.text);
      const text = named && named[1].split(' ').length < 6 ? named[2] : row.raw;
      // "Languages" can also be programming languages.
      if (named && /\blanguages?$/i.test(named[1]) && TONGUE.test(named[2])) {
        languages.push(...outside(named[2],/[,;|•·]/));
        continue;
      }
      const parts = outside(text,/[,;|•·●▪\t]/).flatMap(part => part.split(/\s+\/\s+/));
      const words = text.split(/\s+/).length, each = words / parts.length;
      if (words > 7 && (each > 6 || each > 3.4 && parts.length < 4)) {
        spare.push(row.text);
        continue;
      }
      const good = parts.filter(part => part.length > 1 && part.length <= 48 && part.split(' ').length <= 6 && !/[.!?]$/.test(part) && !label.test(part));
      if (good.length && good.length >= parts.length * .6) {
        const own = good.map(part => part.replace(/^(?:and|proficient in|knowledge of|experience with)\s+/i,''));
        skills.push(...own);
        // "Tools: Excel, SQL" stays together under its own name.
        if (text !== row.raw && !/^(?:key|core|other|technical|soft|hard|professional)?\s*skills?$/i.test(named[1])) groups.push({title:named[1].trim(),items:own});
        spare.push(...parts.filter(part => !good.includes(part) && part.length > 48));
      } else spare.push(row.text);
    }
    return {languages,groups,skills:[...new Map(skills.filter(Boolean).map(skill => [skill.toLowerCase(),skill])).values()].slice(0,80),spare};
  }

  /** "First Aid   May 2022" and the line under it, "St. John Ambulance, Ottawa", are one certificate. */
  function papers(lines) {
    const list = [];
    let last = null;
    for (const row of joined(lines)) {
      const time = span(row.raw);
      const single = !time && DATE.exec(row.raw);
      if (!time && !single) {
        if (last?.date && !last.by && !row.bullet && row.text.length < 90) last.by = row.text;
        else if (row.bullet || row.raw.length > 90 || row.raw.includes('\t')) list.push(last = {name:row.text});
        else list.push(...outside(row.raw,/[|•·]/).map(name => last = {name}));
        continue;
      }
      const text = time ? time.rest : tidy(row.raw.replace(single[0],'\t')).replace(/\(\s*\)/g,'').replace(/^[\s|•·,–—:()-]+|[\s|•·,–—:(-]+$/g,'');
      const said = time ? flat(RANGE.exec(row.raw)[0]) : single[0].trim();
      if (!text && last && !last.date) last.date = said;
      else list.push(last = {name:flat(text.replace(/\t/g,', ')) || said,date:text ? said : ''});
    }
    return list.map(({name,by,date}) => `${name}${by ? `, ${by}` : ''}${date ? ` (${date})` : ''}`);
  }
  // Name and contact details repeated at the top or bottom of later pages.
  const reach = /[\w.+-]+@[\w-]+\.[\w.]+|\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b|linkedin\.com|github\.com/i;
  function unrepeated(lines) {
    const pages = new Map();
    lines.forEach((line,i) => { if (line.page > 1) (pages.get(line.page) || pages.set(line.page,[]).get(line.page)).push(i); });
    const first = new Set(lines.filter(line => !line.page || line.page === 1).slice(0,4).flatMap(line => [flat(line.text),...line.text.split(/\t|\s[|•·I]\s/)]).map(text => flat(text).toLowerCase()).filter(text => text.length > 4));
    const drop = new Set();
    for (const list of pages.values()) for (const i of [...list.slice(0,4),...list.slice(-2)]) {
      const text = flat(lines[i].text);
      if (!lines[i].bullet && (reach.test(text) && text.length < 140 || first.has(text.toLowerCase()) || /^(?:page\s*|p\.?\s*)?\d{1,2}(?:\s*(?:of|\/)\s*\d{1,2})?$/i.test(text) || /^[\w .,'’-]{4,50}[\s|–-]+(?:page\s*|p\.?\s*)\d$/i.test(text))) drop.add(i);
    }
    return lines.filter((line,i) => !drop.has(i));
  }
  /** Sorts the lines of a résumé into sections. */
  function parse(all) {
    const lines = unrepeated(all);
    const sizes = lines.filter(line => line.size).map(line => line.size).sort((a,b) => a - b);
    const body = sizes[sizes.length >> 1] || 0;
    const sections = [{type:'top',title:'',lines:[]}];
    for (const [i,line] of lines.entries()) {
      const heading = headingOf(line,body);
      if (heading) {
        sections.push({...heading,lines:[]});
        continue;
      }
      const side = sideHeading(line,lines[i + 1],body);
      if (side) {
        sections.push({type:side.type,title:side.title,lines:[side.rest]});
        continue;
      }
      // "Languages: English, French" on one line of its own.
      const inline = /^\s*(technical skills|skills|languages|certifications?|tools|interests)\s*:\s*(\S.+)$/i.exec(line.text);
      const now = sections.at(-1);
      if (inline && !line.bullet && !['work','projects','skills'].includes(now.type)) {
        const type = headingOf({text:inline[1],head:true},body)?.type;
        if (type) {
          sections.push({type,title:inline[1],lines:[{...line,text:inline[2]}],inline:true},{type:now.type,title:now.title,lines:[]});
          continue;
        }
      }
      now.lines.push(line);
    }
    const history = {summary:'',work:[],schools:[],projects:[],certificates:[],languages:[],groups:[],extras:[]};
    let skills = [];
    const spare = [];
    const plain = list => joined(list).map(row => row.text.replace(/^[•▪●*–-]\s*/,''));
    for (const {type,title,lines:own} of sections) {
      if (!own.length) continue;
      switch (type) {
        case 'work': {
          const found = jobs(own);
          if (/volunteer|community/i.test(title) && found.list.length) history.extras.push({title,points:plain(own)});
          else history.work.push(...found.list);
          spare.push(...found.spare);
          break;
        }
        case 'schools': history.schools.push(...studies(own)); break;
        case 'skills': {
          const found = abilities(own);
          skills.push(...found.skills);
          history.languages.push(...found.languages);
          history.groups.push(...found.groups);
          if (found.spare.length) history.extras.push({title,points:found.spare});
          break;
        }
        case 'summary': history.summary = [history.summary,...plain(own)].filter(Boolean).join('\n'); break;
        case 'projects': history.projects.push(...works(own)); break;
        case 'certificates': history.certificates.push(...papers(own)); break;
        case 'languages': history.languages.push(...joined(own).flatMap(row => outside(row.raw,/[,;|•·\t]/))); break;
        case 'extra': history.extras.push({title,points:plain(own)}); break;
        case 'top': {
          const text = joined(own).filter(row => row.text.length > 70 && !/@|linkedin\.com|\d{3}[ .-]\d{4}/i.test(row.text)).map(row => row.text);
          if (text.length) history.summary = text.join('\n');
          break;
        }
        default: break;
      }
    }
    // A résumé without section names still lists jobs with dates.
    if (!history.work.length && sections.length < 3) history.work = jobs(lines).list.filter(job => job.title || job.company);
    history.work = history.work.filter(job => job.title || job.company || job.points.length);
    skills = [...new Map(skills.map(skill => [skill.toLowerCase(),skill])).values()];
    return {history,skills,spare:lost(sections,history,skills)};
  }
  /** Lines that ended up nowhere. The applicant is shown them instead of losing them quietly. */
  function lost(sections, history, skills) {
    const bare = text => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
    const {summary,work,schools,projects,certificates,languages,extras} = history;
    const kept = bare([summary,...work.flatMap(job => [job.title,job.company,job.location,...job.points]),
      ...schools.flatMap(item => [`${item.degree} in ${item.field}`,item.school,item.location,...item.notes,item.degree,item.field,item.degree,item.school]),
      ...projects.flatMap(item => [item.name,item.link,...item.points]),...certificates,...languages,...extras.flatMap(item => item.points),...skills].join(' '));
    const out = [];
    for (const {type,lines} of sections) {
      if (type === 'skip' || type === 'top') continue;
      for (const row of joined(lines)) {
        const parts = row.raw.replace(/^[^:]{2,40}:\s+/,'').split(/\t|\s[|•·]\s|,\s/).map(part => part.trim()).filter(part => bare(part).length > 9 && !span(part) && !DATE.test(part) && !label.test(part) && !reach.test(part) && !PLACE.test(part));
        const gone = parts.filter(part => !kept.includes(bare(part).slice(0,28)));
        if (gone.length && gone.join('').length > row.text.length * .4) out.push(row.text);
      }
    }
    return out;
  }

  // ---- files ----
  const BULLET = /^(?:[•●○◦▪▫■□▸▹►▶➢➤➔✓✔✦✧❖◆◇·∙‣⁃\uf000-\uf0ff]\s*|[*–—-]\s+|o\s+(?=\p{Lu}))/u;
  function finish(rows, right, left) {
    return rows.map(row => {
      const text = tidy(row.text);
      const mark = BULLET.exec(text);
      const bullet = row.bullet || !!mark;
      return {...row,text:mark ? text.slice(mark[0].length).trim() : text,bullet,...(right ? {wide:row.right > left + (right - left) * .82} : {})};
    }).filter(row => row.text && !/^[_=~*.\s–—-]{3,}$/.test(row.text));
  }
  /** Reads by position, so text boxes and columns come out in reading order. */
  async function pdf(file) {
    const reader = await import('./vendor/pdf.min.mjs');
    reader.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs',location.href).href;
    const task = reader.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:false,disableFontFace:true,verbosity:0});
    try {
      const doc = await task.promise;
      const pages = [];
      const links = [];
      for (let number = 1; number <= Math.min(doc.numPages,12); number++) {
        const page = await doc.getPage(number);
        const {items} = await page.getTextContent();
        const notes = await page.getAnnotations().catch(() => []);
        links.push(...notes.map(note => note.url).filter(Boolean));
        await page.getOperatorList().catch(() => null);
        const heavy = new Map();
        const bold = name => {
          if (!heavy.has(name)) {
            let font = null;
            try { font = page.commonObjs.has(name) && page.commonObjs.get(name); } catch { /* The font stays unknown. */ }
            heavy.set(name,!!font && (font.bold === true || /bold|black|heavy|semibold|demi/i.test(font.name || '')));
          }
          return heavy.get(name);
        };
        pages.push({bits:fragments(items,bold),width:page.view[2] - page.view[0]});
        page.cleanup();
      }
      return {lines:order(pages),links,pages:doc.numPages};
    } finally { await task.destroy(); }
  }
  /** Runs of text on one baseline without a wide gap. */
  function fragments(items, bold) {
    const out = [];
    let now = null;
    for (const item of items) {
      const [a,b,c,d,x,y] = item.transform || [];
      if (x == null || Math.abs(b) > Math.abs(a) * .2) continue;
      const size = Math.hypot(c,d) || item.height || 10;
      if (!item.str.trim()) {
        if (now && item.str && Math.abs(y - now.y) < size * .4 && x >= now.right - size) now.gap = Math.max(now.gap,x + item.width - now.right);
        continue;
      }
      const gap = now ? x - now.right : 0;
      if (now && Math.abs(y - now.y) < Math.max(size,now.size) * .42 && gap > -size * .6 && gap < Math.max(size,now.size) * 1.5) {
        now.text += (now.gap > 0 || gap > size * .14) && !/\s$/.test(now.text) && !/^\s/.test(item.str) ? ` ${item.str}` : item.str;
        now.right = Math.max(now.right,x + item.width);
        now.bold &&= bold(item.fontName);
        now.gap = 0;
        continue;
      }
      out.push(now = {text:item.str,x,right:x + item.width,y,size,bold:bold(item.fontName),gap:0});
    }
    return out;
  }
  /** The empty strip between two columns of text, if the page has one. */
  function gutter({bits,width}) {
    const weight = bit => bit.text.trim().length;
    const total = bits.reduce((sum,bit) => sum + weight(bit),0);
    let best = null;
    for (let at = width * .24; at < width * .76; at += 3) {
      const left = bits.filter(bit => bit.right < at + 1), right = bits.filter(bit => bit.x > at - 1);
      const across = bits.length - left.length - right.length;
      const [a,b] = [left,right].map(list => list.reduce((sum,bit) => sum + weight(bit),0));
      if (Math.min(a,b) < total * .16 || across > bits.length * .16) continue;
      // Dates at the right edge of a normal page are short. A real column has lines of its own.
      const rows = list => new Set(list.map(bit => Math.round(bit.y / 4))).size;
      const alone = right.filter(bit => !left.some(other => Math.abs(other.y - bit.y) < 3)).length;
      const short = right.filter(bit => weight(bit) < 26 && (span(bit.text) || DATE.test(bit.text) || PLACE.test(tidy(bit.text)))).length;
      if (rows(right) < 6 || rows(left) < 6 || short > right.length * .6 || alone < right.length * .25 && right.reduce((sum,bit) => sum + weight(bit),0) / right.length < 18) continue;
      const score = across * 40 + Math.abs(at - width / 2) / 10;
      if (!best || score < best.score) best = {at,score};
    }
    return best?.at || 0;
  }
  function rowsOf(bits) {
    const rows = [];
    for (const bit of [...bits].sort((a,b) => b.y - a.y || a.x - b.x)) {
      const row = rows.findLast(item => Math.abs(item.y - bit.y) < Math.max(item.size,bit.size) * .42);
      if (row) row.bits.push(bit);
      else rows.push({y:bit.y,size:bit.size,bits:[bit]});
    }
    let above = null;
    return rows.map(row => {
      const list = row.bits.sort((a,b) => a.x - b.x);
      let text = '', right = 0;
      for (const bit of list) {
        const mark = /^[^\p{L}\p{N}]$|^o$/u.test(text.trim());
        text += !text ? bit.text : mark || bit.x - right < bit.size * 1.5 ? ` ${bit.text}` : `\t${bit.text}`;
        right = Math.max(right,bit.right);
      }
      const first = list[0], next = list[1];
      // The position of the words, not of the bullet in front of them.
      const x = first.x;
      const line = {text,x,right,second:text.includes('\t') ? list.find((bit,i) => i && bit.x - list[i - 1].right >= bit.size * 1.5)?.x : undefined,size:Math.max(...list.map(bit => bit.size)),bold:list.every(bit => bit.bold),y:row.y,
        space:above != null && above - row.y > row.size * 1.75,inner:/^[^\p{L}\p{N}]$|^o$/u.test(first.text.trim()) && next ? next.x : x};
      above = row.y;
      return line;
    });
  }
  function order(pages) {
    const cuts = pages.map(gutter);
    // One page can look like two columns by accident. Several pages agree or the first decides.
    const cut = cuts.find(Boolean);
    const out = [];
    const column = (bits, page) => {
      const rows = rowsOf(bits).map(row => ({...row,page}));
      if (!rows.length) return;
      out.push(...finish(rows,Math.max(...rows.map(row => row.right)),Math.min(...rows.map(row => row.x))));
    };
    if (!cut) {
      pages.forEach((page,i) => column(page.bits,i + 1));
      return out;
    }
    const spread = pages.map((page,i) => {
      const at = cuts[i] || cut;
      const wide = page.bits.filter(bit => bit.x < at - 1 && bit.right > at + 1);
      return {at,wide,left:page.bits.filter(bit => bit.right <= at + 1),right:page.bits.filter(bit => bit.x >= at - 1 && !wide.includes(bit))};
    });
    // Full-width text at the top belongs to both. A narrow column of skills comes after the jobs.
    const top = spread[0].wide.length ? Math.min(...spread[0].wide.map(bit => bit.y)) : Infinity;
    const heads = spread[0].wide.length < 8 ? [...spread[0].wide,...[...spread[0].left,...spread[0].right].filter(bit => bit.y > top - 2)] : spread[0].wide;
    column(heads,1);
    for (const side of ['left','right']) spread.forEach((page,i) => {
      column(page[side].filter(bit => i || !heads.includes(bit)),i + 1);
      if (i && side === 'left') column(page.wide,i + 1);
    });
    return out;
  }
  async function word(file) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const read = async name => {
      const entry = zip.file(name);
      if (!entry) return null;
      if (!(entry._data?.uncompressedSize <= 8000000)) throw new Error('Invalid or too large document.');
      const xml = await entry.async('string');
      if (/<!DOCTYPE/i.test(xml)) throw new Error('Unsupported document.');
      return new DOMParser().parseFromString(xml,'application/xml');
    };
    const main = await read('word/document.xml');
    if (!main) throw new Error('Invalid or too large document.');
    const rels = await read('word/_rels/document.xml.rels').catch(() => null);
    const links = rels ? [...rels.getElementsByTagName('Relationship')].filter(item => /hyperlink$/.test(item.getAttribute('Type') || '')).map(item => item.getAttribute('Target')) : [];
    const styles = await read('word/styles.xml').catch(() => null);
    const listed = new Set(), headed = new Set();
    for (const style of styles?.getElementsByTagNameNS('*','style') || []) {
      const id = style.getAttribute('w:styleId') || '';
      if (style.getElementsByTagNameNS('*','numPr').length) listed.add(id);
      if (/heading|title/i.test(`${id} ${style.getElementsByTagNameNS('*','name')[0]?.getAttribute('w:val')}`)) headed.add(id);
    }
    const kid = (node, name) => [...(node?.children || [])].find(child => child.localName === name);
    const rows = [];
    let gap = false;
    function paragraph(node) {
      const props = kid(node,'pPr');
      const style = kid(props,'pStyle')?.getAttribute('w:val') || '';
      const titled = headed.has(style) || /^(?:heading|title)/i.test(style);
      const number = kid(props,'numPr');
      const bullet = number ? kid(number,'numId')?.getAttribute('w:val') !== '0' : listed.has(style);
      const texts = [''];
      let heavy = 0, light = 0, size = 0;
      const boxes = [];
      const walk = (item, strong) => {
        for (const child of item.children) switch (child.localName) {
          case 'r': {
            const looks = kid(child,'rPr');
            const flag = kid(looks,'b');
            size = Math.max(size,Number(kid(looks,'sz')?.getAttribute('w:val')) || 0);
            walk(child,flag ? !/^(?:0|false)$/.test(flag.getAttribute('w:val') || '') : titled);
            break;
          }
          case 't': {
            const text = child.textContent;
            texts[texts.length - 1] += text;
            if (text.trim()) strong ? heavy++ : light++;
            break;
          }
          case 'tab': case 'ptab': texts[texts.length - 1] += '\t'; break;
          case 'br': case 'cr': texts.push(''); break;
          case 'noBreakHyphen': texts[texts.length - 1] += '-'; break;
          case 'txbxContent': boxes.push(child); break;
          case 'pPr': case 'rPr': case 'instrText': case 'delText': case 'del': case 'Fallback': break;
          default: walk(child,strong);
        }
      };
      walk(node,false);
      const spacing = Number(kid(props,'spacing')?.getAttribute('w:before')) || 0;
      texts.forEach((text,i) => {
        // A run of spaces is how people push a date to the right edge.
        const clean = tidy(text.replace(/ {4,}/g,'\t'));
        if (!clean) { gap = true; return; }
        rows.push({text:clean,bullet:bullet && !i,head:titled,bold:heavy > 0 && !light,size:size / 2 || 0,space:gap || spacing > 100});
        gap = false;
      });
      boxes.forEach(block);
    }
    function table(node) {
      for (const row of [...node.children].filter(child => child.localName === 'tr')) {
        const boxes = [...row.children].filter(child => child.localName === 'tc');
        const counts = boxes.map(box => [...box.children].filter(child => child.localName === 'p' && child.textContent.trim()).length);
        const nested = boxes.some(box => [...box.children].some(child => child.localName === 'tbl'));
        if (!nested && boxes.length > 1 && boxes.length < 5 && Math.max(...counts) < 3) {
          // A row such as "Analyst | 2020 – 2022". Put its cells on the same lines.
          const start = rows.length;
          const lists = boxes.map(box => {
            block(box);
            return rows.splice(start);
          });
          for (let i = 0; i < Math.max(...lists.map(list => list.length)); i++) {
            const own = lists.map(list => list[i]).filter(Boolean);
            rows.push({...own[0],text:own.map(line => line.text).join('\t'),bold:own.every(line => line.bold)});
          }
        } else boxes.forEach(block);
      }
    }
    function block(node) {
      for (const child of node.children) {
        if (child.localName === 'p') paragraph(child);
        else if (child.localName === 'tbl') table(child);
        else if (['sdt','sdtContent','ins','smartTag','customXml'].includes(child.localName)) block(child);
      }
    }
    // Names and contact details often sit in the page header.
    for (const name of Object.keys(zip.files).filter(name => /^word\/header\d*\.xml$/.test(name)).sort().slice(0,3)) {
      const part = await read(name).catch(() => null);
      if (part) block(part.documentElement);
    }
    const seen = new Set(rows.map(row => row.text));
    if (seen.size < rows.length) rows.splice(0,rows.length,...rows.filter(row => seen.delete(row.text)));
    block(kid(main.documentElement,'body') || main.documentElement);
    return {lines:finish(rows),links,pages:0};
  }
  async function lines(file) {
    const isPdf = /\.pdf$/i.test(file.name);
    if (!file.size || file.size > 20 * 1024 * 1024 || !/\.(?:docx|pdf)$/i.test(file.name)) throw new Error('Select a PDF or Word résumé up to 20 MB.');
    const start = String.fromCharCode(...new Uint8Array(await file.slice(0,5).arrayBuffer()));
    if (isPdf ? start !== '%PDF-' : !start.startsWith('PK')) throw new Error('The file does not match its format. Choose another résumé.');
    return (isPdf ? pdf(file) : word(file)).catch(() => ({lines:[],links:[],pages:0}));
  }
  return {lines,parse,span,when,header,order,fragments,finish,ROLE};
})();
