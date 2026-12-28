// Which words in a posting an applicant should have on the résumé, which of them are there
// and which are missing. Runs in this browser. It compares words. It does not judge anyone
// and does not predict what an employer decides.
const JobKeywords = (() => {
  const worth = {tool:1,cert:1,skill:.85,named:.7,language:.6,soft:.3};
  const vague = new Set(['compliance','automation','governance','scheduling','research']);
  const near = 70;
  // Words that are also ordinary English. Each counts only next to words that settle it.
  const guards = {
    Excel:{not:/^\s+(?:in|at|as|within|by|under|through|with|when|on|beyond|here|and (?:grow|thrive|succeed|learn|develop|lead))\b/i},
    Word:{by:/\b(?:excel|powerpoint|outlook|microsoft|ms|office)\b/i}, Outlook:{by:/\b(?:excel|word|powerpoint|microsoft|ms|calendar|e-?mails?|office|teams)\b/i},
    Go:{by:/\b(?:python|java|ruby|rust|golang|typescript|node|scala|kotlin|php|javascript)\b|c\+\+|c#/i,not:/^\s*(?:to|live|beyond|above|-)/i},
    R:{by:/\b(?:python|sas|sql|stata|spss|matlab|julia|statistic\w*|tableau)\b/i,not:/^\s*&/}, Swift:{by:/\b(?:ios|kotlin|objective|xcode|mobile|apple)\b/i},
    Rust:{by:/\b(?:go|python|java|programming|languages?|systems)\b|c\+\+/i}, Spark:{by:/\b(?:hadoop|kafka|databricks|python|scala|sql|data|apache|etl)\b/i},
    Sketch:{by:/\b(?:figma|adobe|xd|invision|photoshop|illustrator)\b/i}, Unity:{by:/\b(?:unreal|game|3d|engine|vr)\b|c#/i},
    Intercom:{by:/\b(?:zendesk|salesforce|hubspot|crm|support|chat)\b/i}, Greenhouse:{by:/\b(?:ats|applicant|lever|recruit\w*|ashby)\b/i},
    Workday:{by:/\b(?:hcm|erp|hris|sap|oracle|peoplesoft|payroll|financials|modules?|netsuite|configur\w*|integrat\w*)\b/i,not:/^\s+(?:account|profile|candidate|application|inbox)/i},
    Sage:{by:/\b(?:quickbooks|accounting|xero|erp|netsuite|intacct|software)\b/i}, Toast:{by:/\b(?:pos|square|aloha|micros|point of sale)\b/i}, Aloha:{by:/\b(?:pos|square|toast|micros|point of sale)\b/i},
    Epic:{by:/\b(?:ehr|emr|cerner|charting|electronic|medical|clinical|systems?|software|certif\w*)\b/i,not:/^\s+Games/},
    Concur:{by:/\b(?:expenses?|travel|sap|coupa|ariba)\b/i}, Cameo:{by:/\b(?:mbse|sysml|magicdraw|doors|model\w*)\b/i}, Notion:{by:/\b(?:slack|asana|jira|confluence|trello|google|airtable|tools)\b/i},
    Blender:{by:/\b(?:maya|3ds|3d|unity|unreal|cinema|render\w*)\b/i}, Maya:{by:/\b(?:blender|3ds|3d|unity|unreal|cinema|render\w*)\b/i},
    Airflow:{by:/\b(?:kafka|spark|python|dbt|etl|data|pipelines?|snowflake)\b/i}, Helm:{by:/\b(?:kubernetes|docker|terraform|k8s)\b/i}, Puppet:{by:/\b(?:ansible|chef|terraform)\b/i},
    Flask:{by:/\b(?:django|python|fastapi)\b/i}, Cypress:{by:/\b(?:selenium|playwright|jest|test\w*)\b/i}, Playwright:{by:/\b(?:selenium|cypress|jest|test\w*)\b/i}, Apex:{by:/\b(?:salesforce|lightning|visualforce|soql)\b/i},
    Postman:{by:/\b(?:apis?|rest|swagger)\b/i}, REST:{by:/\b(?:apis?|soap|json|graphql|web services?)\b/i}, SOAP:{by:/\b(?:apis?|rest|json|web services?)\b/i}, DOORS:{by:/\b(?:ibm|requirements|jama|cameo|mbse)\b/i},
    CSS:{by:/\b(?:html\d?|javascript|web|front|sass|react|css3)\b/i}, CMA:{by:/\b(?:account\w*|cpa|cga|financ\w*)\b/i}, translation:{by:/\b(?:languages?|french|spanish|english|interpret\w*|bilingual|fluen\w*|localization|documents? into)\b/i},
    schematics:{not:/^\s*(?:and merchandis|for (?:the )?display)/i,before:/(?:^|[^e])\s*$/}, hydraulics:{not:/^\s+tables?/i},
    AWS:{clear:/\bweld|\bgas metal|\bD1\.\d/i},
    ML:{before:/[^\d\s]\s*$|^$/}, HCA:{by:/\b(?:aide|psw|assistant)\b/i},
    CAD:{before:/(?:^|[^\d\s$kK])\s*$/,not:/^\s*(?:[\d$]|per\b|annual|an hour|\/ ?h|gross|base|salary|\+)/i,clear:/\b(?:usd|salary|annually|per (?:hour|year|annum)|bonus|pay range|\$\s?\d)/i},
    concrete:{not:/^\s+(?:examples?|results?|plans?|actions?|steps?|evidence|terms|solutions?|ideas?|feedback)/i},
    recruitment:{not:/^\s+(?:process|agenc|teams?|fraud|scam|privacy|purposes|partner|consultant|journey|activit|polic)/i}
  };
  const spoken = /\b(?:languages?|fluen\w*|bilingual|multilingual|speak\w*|spoken|written|proficien\w*|native|mother tongue|translat\w*|interpret\w*|communicat\w*|conversational)\b/i;
  const spelling = [[/licence/g,'license'],[/centre/g,'center'],[/behaviour/g,'behavior'],[/labour/g,'labor'],[/modelling/g,'modeling'],[/counsell/g,'counsel'],
    [/programme(?!r)/g,'program'],[/isation/g,'ization'],[/ising\b/g,'izing'],[/paediatric/g,'pediatric'],[/analys(?=e|ing)/g,'analyz'],[/moulding/g,'molding'],[/fulfil(?=ment)/g,'fulfill']];
  const straight = value => String(value ?? '').replace(/[’‘`´]/g,"'").replace(/[\u00a0\u200b]/g,' ').replace(/[–—]/g,'-');
  function stem(raw) {
    let word = raw.toLowerCase().replace(/'s?$/,'');
    for (const [from,to] of spelling) word = word.replace(from,to);
    if (/^[a-z]{4,}$/.test(word)) word = /[^aeiou]ies$/.test(word) ? word.slice(0,-3) + 'y' : /(?:ss|us|is)$/.test(word) ? word : word.replace(/s$/,'');
    return word;
  }
  const TOKEN = /\.net\b|[\p{L}\p{N}]+(?:[.&'][\p{L}\p{N}]+)*(?:\+\+|[#+](?![\p{L}\p{N}]))?/giu;
  const tokens = text => Array.from(straight(text).matchAll(TOKEN),hit => ({key:stem(hit[0]),raw:hit[0],at:hit.index,end:hit.index + hit[0].length}));

  // ---- the list, ready to search ----
  const entries = new Map();
  const starts = new Map();
  const shout = new Set(['Swift','Epic','Toast','Unity','Notion','Sage','Concur','Cameo','Word','Asana','Spark']);
  function add(name, kind, spellings) {
    const entry = {name,kind};
    entries.set(name,entry);
    for (const spelling of spellings) {
      const exact = spelling.startsWith('*') || kind === 'language' && /^[A-Z]/.test(spelling) && !/ language$/i.test(spelling);
      const parts = tokens(spelling.replace(/^\*/,''));
      if (!parts.length) continue;
      const list = starts.get(parts[0].key) || starts.set(parts[0].key,[]).get(parts[0].key);
      list.push({entry,keys:parts.map(part => part.key),exact:exact && parts.map(part => part.raw)});
    }
  }
  for (const [kind,list] of Object.entries(SkillList)) for (const line of list) {
    const spellings = line.split('=');
    const shown = spellings[0].replace(/^[*!]/,'');
    add(shown,kind,spellings[0].startsWith('!') ? spellings.slice(1) : spellings);
  }
  for (const list of starts.values()) list.sort((a,b) => b.keys.length - a.keys.length);
  const sameCase = (raw, wanted) => raw === wanted || wanted === wanted.toLowerCase() && raw.toLowerCase() === wanted || wanted.length > 3 && !shout.has(wanted) && raw === wanted.toUpperCase();
  function allowed(entry, text, from, to) {
    const guard = guards[entry.name];
    if (!guard) return true;
    const before = text.slice(Math.max(0,from - near),from), after = text.slice(to,to + near);
    return !(guard.by && !guard.by.test(`${before} | ${after}`) || guard.not?.test(after) || guard.before && !guard.before.test(before) || guard.clear?.test(`${before} ${after}`));
  }
  /** Every listed skill in one piece of text, with how often it appears. Quotes, a map, takes
      the first one of each the way it is written there. */
  function find(text, {loose = false, quotes = null} = {}) {
    const found = new Map();
    const plain = straight(text);
    const list = tokens(plain);
    for (let i = 0; i < list.length; i++) {
      const options = starts.get(list[i].key);
      const hit = options?.find(({entry,keys,exact}) => i + keys.length <= list.length && keys.every((key,j) => list[i + j].key === key) &&
        // The words of one term stand together. A comma or full stop between them ends it.
        keys.every((key,j) => !j || !/[,;:.!?()\n•|]/.test(plain.slice(list[i + j - 1].end,list[i + j].at))) &&
        (loose || (!exact || exact.every((word,j) => sameCase(list[i + j].raw,word)) && allowed(entry,plain,list[i].at,list[i + keys.length - 1].end)) &&
          (exact || !guards[entry.name] || allowed(entry,plain,list[i].at,list[i + keys.length - 1].end))));
      if (!hit) continue;
      const line = plain.slice(plain.lastIndexOf('\n',list[i].at) + 1,(plain.indexOf('\n',list[i].at) + 1 || plain.length + 1) - 1);
      if (!loose && hit.entry.kind === 'language' && /^[A-Z]/.test(hit.entry.name) && !spoken.test(line.length > 260 ? plain.slice(Math.max(0,list[i].at - 90),list[i].at + 90) : line)) continue;
      found.set(hit.entry.name,(found.get(hit.entry.name) || 0) + 1);
      if (quotes && !quotes.has(hit.entry.name)) quotes.set(hit.entry.name,plain.slice(list[i].at,list[i + hit.keys.length - 1].end).replace(/\s+/g,' '));
      i += hit.keys.length - 1;
    }
    return found;
  }

  // ---- reading a posting ----
  const zones = [
    ['skip',/\b(?:benefits?|perks|what we offer|we offer|what you(?:'ll| will) (?:get|receive|enjoy)|what's in it for you|about (?:us|the company|our company)|who we are|our (?:culture|values|story|mission|commitment)|equal (?:employment )?opportunity|eeo\b|compensation|salary|pay (?:range|transparency)|how to apply|application process|privacy|accommodations?|why (?:join|work)|total rewards|physical (?:demands|requirements)|work(?:ing)? conditions|disclaimer|recruitment (?:fraud|process)|covid|who can apply|employment groups|support for (?:newcomers|youths?|indigenous|mature|veterans|visible|persons)|weight handling|transportation\/travel|security and safety|on site$|work setting|location)/i],
    ['plus',/\b(?:nice to have|preferred|bonus points|assets?|pluses|desired|good to have)\b/i],
    ['need',/\b(?:requirements?|require|qualifications?|must[- ]haves?|you (?:have|bring|are)|you(?:'ll| will) (?:need|bring)|what we(?:'re| are) looking for|who you are|about you|ideal candidate|skills?|experience|competenc\w+|credentials|education|certificat\w+|licen[cs]es?|knowledge|specializ\w+|technolog\w+|tech stack|abilities|suitability|languages?)\b/i],
    ['duty',/\b(?:responsibilit\w+|what you(?:'ll| will) (?:do|be doing|work on)|duties|the role|your role|day[- ]to[- ]day|job (?:description|summary|duties)|accountabilit\w+|tasks|essential functions|overview|position summary|in this role)\b/i]
  ];
  const factor = {need:1.5,plus:1.15,duty:1.1,'':1,skip:0};
  const boilerplate = /\b(?:equal opportunity|regardless of|without regard to|protected (?:veteran|class|by law|status)|sexual orientation|reasonable accommodation|401\(?k|dental|vision insurance|paid (?:time off|holidays?|vacation)|health insurance|life insurance|tuition|parental leave|wellness program|employee (?:assistance|discount)|e-?verify|background (?:check|screen)|drug[- ](?:test|screen)|recruitment agenc\w+|unsolicited|privacy (?:policy|notice)|covid|pay range|base salary|compensation (?:range|package)|(?:commitment|committed) to (?:diversity|inclusion)|we (?:use|may use) (?:ai|artificial intelligence)|AI (?:tools|technology) (?:to|in) (?:assist|screen|review|support) )/i;
  const isHeading = line => line.length < 72 && !/[.!?;,]$/.test(line) && line.split(' ').length < 10 && !/^[-•*]/.test(line);
  /** Some feeds deliver a whole posting as one paragraph. Take it apart again. */
  const pieces = text => straight(text).replace(/_\*|\*_|\*\*/g,'\n').split('\n').flatMap(line => line.length < 200 ? [line] :
    line.split(/(?<=[.!?;)])\s+(?=[\p{Lu}\d•*-])|\s+[•·*▪●]\s+|\s+-\s+(?=\p{Lu})|(?<=\p{Ll})\s+(?=(?:Requirements?|Qualifications?|Responsibilities|Benefits|Skills|Experience|Education|Duties|About (?:us|you))(?:\s+(?:&|and)\s+\p{Lu}\p{Ll}+)?:)/u));
  /** The lines that describe the work or the person, each with how much it counts. */
  function relevant(text) {
    let zone = '', tongue = false;
    const out = [];
    for (const raw of pieces(text)) {
      const line = raw.replace(/\s+/g,' ').trim();
      if (!line) continue;
      const label = /^([^:]{3,60}):(?:\s+(.*))?$/.exec(line);
      const title = isHeading(line) ? line : label && isHeading(label[1]) ? label[1] : '';
      const kind = title && zones.find(([,test]) => test.test(title))?.[0];
      // "Benefits include: dental" is about that line. "Benefits" alone is about what follows.
      const here = kind === 'skip' && label?.[2];
      // "Experience with SQL and Excel" is a requirement, not the name of a section.
      const says = !!kind && kind !== 'skip' && !label && !/:$/.test(line) && find(line).size > 0;
      if (says) {
        if (!zone || zone === 'skip') zone = kind;
      }
      else if (kind && !here) {
        zone = kind;
        tongue = /^languages?(?: (?:skills|requirements?))?:?$/i.test(line);
        if (tongue) continue;
      }
      else if (title && /:$/.test(line) && zone === 'skip') zone = '';
      if (here || kind && !says && !label?.[2] || !factor[zone] || boilerplate.test(line)) continue;
      // "Languages" on one line, "English" on the next.
      out.push({text:tongue && line.length < 40 ? `Languages: ${line}` : line,weight:factor[zone],need:zone === 'need' || zone === 'plus'});
    }
    return out;
  }
  // Tools too new or too narrow for the list: capitals or mixed case right after "experience with".
  const lead = /\b(?:experience (?:with|in|using)|knowledge of|proficien\w+ (?:in|with)|familiar(?:ity)? with|expertise (?:in|with)|skilled in|certified in|tools (?:such as|like|including)|(?:software|platforms|systems|technologies) (?:such as|like|including))\s+([^.;:\n]{3,150})/gi;
  const odd = /^(?:[A-Z][a-z]+[A-Z][A-Za-z]*|[a-z]+[A-Z][A-Za-z]+|[A-Z]{3,6}\d{0,3}|[A-Z][A-Za-z]+\d{1,4})$/;
  const common = new Set('USA CEO CFO CTO COO CMO CIO VPS PTO LLC INC GED BSC MBA PHD DEI EST CST PST MST EDT GMT FAQ EOE LGBTQ LGBTQIA FTE TBD ASAP USD CAD EUR GBP AND THE FOR WITH NOT MUST YOU OUR ALL ANY NEW MAY ARE CAN HAS WILL EMEA APAC LATAM AMER GTA NYC SMB SMBS HIPAA OSHA ADA FMLA USPS WWW HTTP HTTPS PDF CV LinkedIn YouTube TikTok iPhone iPad McDonald McKinsey PowerPoint'.split(' '));
  function named(lines, company) {
    const found = new Map();
    const own = straight(company).toLowerCase();
    for (const line of lines) {
      if (!line.need || line.text === line.text.toUpperCase()) continue;
      for (const [,list] of line.text.matchAll(lead)) for (const part of list.split(/[,/()]|\band\b|\bor\b|\be\.g\./)) {
        const word = part.trim().replace(/^(?:the|a|an|like|as) /,'');
        if (!odd.test(word) || common.has(word) || own.includes(word.toLowerCase()) || find(word,{loose:true}).size) continue;
        found.set(word,(found.get(word) || 0) + 1);
      }
    }
    return [...found].slice(0,3);
  }
  const cache = new Map();
  /** The keywords of one posting, most important first. */
  function forPosting(item) {
    const text = String(item?.descriptionOverride || item?.description || '');
    const id = `${item?.title}|${item?.company}|${text.length}|${text.slice(0,200)}|${text.slice(-120)}`;
    if (cache.has(id)) return cache.get(id);
    const total = new Map();
    const note = (name, kind, value) => {
      const known = total.get(name) || {name,kind,weight:0,lines:0};
      known.weight = Math.max(known.weight,value) + (known.lines ? .12 : 0);
      known.lines++;
      total.set(name,known);
    };
    const lines = relevant(text);
    const own = straight(item?.company).toLowerCase();
    for (const line of lines) for (const name of find(line.text).keys()) {
      const {kind} = entries.get(name);
      if (own && kind === 'tool' && own.includes(name.toLowerCase())) continue;
      note(name,kind,(vague.has(name) ? .5 : worth[kind]) * line.weight);
    }
    // The title says what matters most, but it is not a skill by itself.
    if (lines.length) for (const name of find(item?.title || '').keys()) if (total.has(name)) total.get(name).weight += .7;
    for (const [word,count] of named(lines,item?.company)) note(word,'named',worth.named * 1.3 + (count - 1) * .1);
    const sorted = [...total.values()].map(({name,kind,weight}) => ({name,kind,weight:Math.min(weight,3)})).sort((a,b) => b.weight - a.weight);
    const hard = sorted.filter(word => word.kind !== 'soft').slice(0,14);
    const list = [...hard,...sorted.filter(word => word.kind === 'soft').slice(0,Math.max(2,Math.min(4,16 - hard.length)))];
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    cache.set(id,list);
    return list;
  }

  // ---- reading an applicant ----
  // What usually comes with something on the résumé. Offered first, never added by itself.
  const implied = {MySQL:['SQL'],PostgreSQL:['SQL'],'SQL Server':['SQL'],'PL/SQL':['SQL'],BigQuery:['SQL'],React:['JavaScript'],'Vue.js':['JavaScript'],Angular:['JavaScript'],'Node.js':['JavaScript'],'Next.js':['React','JavaScript'],
    TypeScript:['JavaScript'],Django:['Python'],Flask:['Python'],FastAPI:['Python'],Laravel:['PHP'],'Spring Boot':['Java'],Scrum:['Agile'],Kanban:['Agile'],'Six Sigma':['process improvement'],Kaizen:['process improvement'],
    AWS:['cloud computing'],Azure:['cloud computing'],'Google Cloud':['cloud computing'],SolidWorks:['CAD'],AutoCAD:['CAD'],CATIA:['CAD'],Revit:['CAD','BIM'],'Power BI':['data visualization'],Tableau:['data visualization'],
    Excel:['Microsoft Office'],Word:['Microsoft Office'],PowerPoint:['Microsoft Office'],Salesforce:['CRM'],HubSpot:['CRM'],'Microsoft Dynamics':['CRM'],SAP:['ERP'],NetSuite:['ERP'],RN:['nursing'],RPN:['nursing'],PSW:['personal care'],
    PMP:['project management'],'Scrum Master':['Scrum','Agile'],PyTorch:['deep learning','machine learning'],TensorFlow:['deep learning','machine learning'],'deep learning':['machine learning'],GitHub:['Git'],GitLab:['Git'],Jenkins:['CI/CD'],
    'accounts payable':['accounting'],'accounts receivable':['accounting'],'general ledger':['accounting'],CPA:['accounting'],GAAP:['accounting'],forklift:['material handling'],ITAM:['asset management']};
  /** Everything on the résumé or in the profile, as one text. */
  function ownText(person, resume) {
    const profile = person?.profile || {};
    const {summary = '',work = [],schools = [],projects = [],certificates = [],languages = [],extras = []} = profile.history || {};
    const lines = [summary,profile.currentTitle,...work.flatMap(job => [job.title,...(job.points || [])]),
      ...schools.flatMap(study => [study.degree,study.field,...(study.notes || [])]),...projects.flatMap(item => [item.name,...(item.points || [])]),
      ...certificates,...extras.flatMap(item => item.points || [])];
    if (languages.length) lines.push(`Languages: ${languages.join(', ')}`);
    // Before the work history has been checked, the résumé file speaks for itself.
    if (!work.length) lines.push(...(resume ? [resume] : person?.resumes || []).map(file => file.text || ''));
    return lines.filter(Boolean).join('\n');
  }
  const skillsOf = (person, resume) => [...(person?.profile?.skills || []),...(resume ? [resume] : person?.resumes || []).flatMap(file => file.skills || [])]
    .filter(value => typeof value === 'string' && value.trim());
  const flat = value => tokens(value).map(token => token.key).join(' ');
  let last = {};
  /** What the applicant can show: listed names, and the plain words of their own skills. */
  function known(person, resume) {
    const text = ownText(person,resume), skills = skillsOf(person,resume);
    const id = `${text}\u0000${skills.join('|')}`;
    if (last.id === id) return last.value;
    const quotes = new Map(), near = new Map();
    const names = new Set(find(text,{quotes}).keys());
    for (const skill of skills) for (const name of find(skill,{loose:true}).keys()) names.add(name);
    for (const name of [...names]) for (const extra of implied[name] || []) {
      // "SQL Server" says SQL. "Power BI" only suggests data visualization.
      if (` ${flat(name)} `.includes(` ${flat(extra)} `)) names.add(extra);
      else near.set(extra,name);
    }
    last = {id,value:{names,near,quotes,words:new Set(skills.map(flat)),text:` ${flat(text)} `}};
    return last.value;
  }
  function has(own, word) {
    if (own.names.has(word.name)) return true;
    const key = flat(word.name);
    return own.words.has(key) || word.kind === 'named' && own.text.includes(` ${key} `);
  }
  /** Compares one posting with one applicant. Null when the posting says too little. */
  function compare(person, item, resume) {
    const words = forPosting(item);
    if (words.filter(word => word.kind !== 'soft').length < 3) return null;
    const own = known(person,resume);
    const list = words.map(word => {
      const have = has(own,word);
      return {...word,have,...(!have && own.near.has(word.name) ? {near:own.near.get(word.name)} : {})};
    });
    const total = list.reduce((sum,word) => sum + word.weight,0);
    const hit = list.reduce((sum,word) => sum + (word.have ? word.weight : 0),0);
    return {list,have:list.filter(word => word.have),missing:list.filter(word => !word.have),percent:Math.round(hit / total * 100)};
  }
  /** Skills in the applicant's jobs, schools and projects, in the words they used there. */
  const quotes = person => known(person).quotes;
  return {find,forPosting,compare,quotes,relevant,tokens,stem,flat,entries};
})();
