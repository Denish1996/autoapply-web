// What a posting says about itself: level, kind of work, pay, schooling, dates and benefits.
// Read by fixed rules from its title, the index's own columns and its text, on this device.
// Shared by the pages and the search worker. A fact that isn't stated is left out, not guessed.
const JobFacts = (() => {
  const plain = value => JobSearch.clean(value);
  const tidy = value => String(value ?? '').replace(/[’‘]/g,"'").replace(/[\u200b-\u200d\ufeff]/g,'').replace(/\s+/g,' ').trim();

  // ---- level ----
  const LEVELS = [
    ['intern','Internship','Internship'],
    ['entry','Entry level & new grad','Entry level'],
    ['junior','Junior (1 to 2 years)','Junior'],
    ['mid','Mid-level (3 to 4 years)','Mid-level'],
    ['senior','Senior (5 to 8 years)','Senior'],
    ['lead','Expert & leadership (9+ years)','Expert or leadership']
  ];
  const levelName = key => LEVELS.find(([id]) => id === key)?.[2] || '';
  const MARKS = [
    [/\b(?:interns?|internships?|co op|coop|stagiaires?|student|apprentice(?:ship)?|praktik\w*|werkstudent\w*|summer analyst|placement year)\b/,['intern']],
    [/\b(?:director|directeur|directrice|s?vp|evp|avp|vice president|head of|chief|c[etfoim]o|president|distinguished|general manager|managing|(?:senior|sr|group) (?:product |project |program )?manager)\b|(?<!business |channel |people |talent |sales )\bpartner\b(?! (?:manager|success|marketing|sales|engineer|development|account|relations|specialist))|\bprincipal\b(?! teacher)|\bstaff (?:[a-z]+ ){0,4}(?:engineer|scientist|designer|developer|architect|manager|researcher|sre)\b/,['lead']],
    [/\b(?:senior|sr|expert|iii|iv|architect|superintendent|supervisor|principale?)\b|\blead\b(?! gen)/,['senior']],
    [/\b(?:entry level|new grads?|new graduates?|graduate|grad|trainee|early career|campus)\b/,['entry','junior']],
    [/\b(?:junior|jr|associate|assistant|clerk|i|helper|cashier|attendant)\b/,['entry','junior']],
    [/\b(?:ii|intermediate|mid level|midlevel)\b/,['mid']],
    [/\bmanager\b/,['mid','senior']]
  ];
  /** Levels a title can stand for. Most plain titles are open to people with a few years. */
  const levels = title => {
    const text = plain(title);
    return MARKS.find(([test]) => test.test(text))?.[1] || ['junior','mid'];
  };
  const levelFor = years => years == null ? '' : years < 1 ? 'entry' : years < 3 ? 'junior' : years < 5 ? 'mid' : years < 9 ? 'senior' : 'lead';

  // ---- kind of work ----
  const CATEGORIES = [
    ['ai','AI & machine learning',/\b(?:machine learning|ml|ai|artificial intelligence|deep learning|nlp|computer vision|llms?|mlops|generative)\b/],
    ['security','Cybersecurity',/\b(?:cyber\w*|information security|infosec|security (?:engineer|analyst|architect|operations|consultant|specialist|researcher|administrator)|penetration|soc analyst|iam|threat)\b/],
    ['data','Data & analytics',/\b(?:data(?! (?:entry|cent(?:er|re)|collector))|analytics|business intelligence|bi|statistic\w*|biostat\w*|quantitative|reporting analyst|insights?|etl|tableau|power bi|sas)\b/],
    ['product','Product management',/\b(?:product (?:manager|owner|management|lead|director|operations|strategist|analyst)|head of product|director product)\b/],
    ['project','Project & program management',/\b(?:project (?:manager|coordinator|lead|director|administrator|officer|management|controls?|planner|analyst)|program(?:me)? (?:manager|coordinator|lead|director|officer|management|analyst)|scrum master|pmo|delivery (?:manager|lead)|release manager|agile coach)\b/],
    ['software','Software engineering',/\b(?:software|developers?|programmers?|full ?stack|front ?end|back ?end|web|mobile|ios|android|devops|sre|site reliability|platform engineer|cloud|qa|test automation|sdet|embedded|firmware|java|python|react|nodejs|dotnet|csharp|cplusplus|golang|api|blockchain|swe|member of technical staff|solutions architect)\b/],
    ['it','IT & technical support',/\b(?:it|information technology|information systems?|help ?desk|service desk|desktop support|technical support|system administrat\w*|systems administrat\w*|network\w*|infrastructure|sysadmin|servicenow|salesforce|erp|sap|workday|enterprise applications?|applications? (?:support|analyst|specialist)|technical account|implementation|solutions? (?:engineer|architect|consultant)|computer|telecom\w*|data cent(?:er|re))\b/],
    ['business','Business analysis & consulting',/\b(?:business (?:systems? |process |operations |technology |solutions? |development )?analyst|business analysis|strateg\w*|consult\w*|chief of staff|transformation|corporate development|operations analyst|policy|process improvement|configuration analyst|functional analyst|systems? analyst|change management|business architect)\b/],
    ['design','Design & creative',/\b(?:(?:ux|ui|graphic|product|visual|web|interior|fashion|motion|brand|instructional|game|interaction|industrial|creative|service|content) design\w*|ux|ui|creative|illustrator|animator|art director|graphic|photograph\w*|video\w*|designer|multimedia|3d artist)\b/],
    ['marketing','Marketing & communications',/\b(?:market\w*|seo|sem|brand|social media|communications?|public relations|growth|copywriter|campaign|demand generation|community manager|events?|content|writer|editor|journalist|translator)\b/],
    ['sales','Sales & business development',/\b(?:sales|account (?:executive|manager|director|representative|coordinator)|business development|bdr|sdr|partnerships?|pre ?sales|territory|relationship manager|inside sales|key account|seller|telemarket\w*|real estate|leasing|account management|commercial (?:manager|director|lead)|channel|(?:bid|proposal|category) (?:manager|management|lead|writer)|gtm)\b/],
    ['support','Customer service',/\b(?:customer|client (?:service|services|success|support|experience|care|relations)|call cent(?:re|er)|contact cent(?:re|er)|support (?:agent|specialist|representative|associate)|member services?|guest (?:service|services|experience|relations|advocate)|clientele)\b/],
    ['finance','Finance, banking & insurance',/\b(?:financ\w*|account(?:ant|ants|ing)|accounts? (?:payable|receivable)|comptable|bookkeep\w*|payroll|audit\w*|tax|treasury|controller|actuar\w*|invest\w*|bank\w*|credit|loans?|lending|mortgage|underwrit\w*|risk|economist|fp a|billing|insurance|claims?|portfolio|wealth|trad(?:er|ing)|broker|teller|fraud|aml)\b/],
    ['hr','People & recruiting',/\b(?:human resources?|hr|recruit\w*|talent|people (?:operations|partner|ops|team|business)|compensation|benefits (?:analyst|specialist|manager|administrator|coordinator)|learning (?:and|development)|labou?r relations|hrbp)\b/],
    ['legal','Legal & compliance',/\b(?:lawyer|attorney|counsel|paralegal|legal|law clerk|compliance|regulatory|notary|contracts? (?:manager|administrator|specialist|analyst)|privacy|governance)\b/],
    ['health','Healthcare',/\b(?:nurs\w*|infirmi\w*|rn|rpn|lpn|physicians?|doctor|medical|clinical|clinic|clinician|pharmac\w*|therap\w*|dent(?:al|ist)|health\w*|care (?:aide|giver|worker|assistant|coordinator|provider|manager)|caregiver|psw|personal support|paramedic|radiolog\w*|sonograph\w*|surg\w*|patient|optom\w*|optic\w*|veterinar\w*|hygienist|midwife|psycholog\w*|psychiatr\w*|dietitian|phlebotom\w*|home support|massage|chiropract\w*|hospital|physio\w*|acupunct\w*|rehab\w*|orderly|cna|crna|np|slp|speech language|occupational health|medication|med tech|emergency (?:department|medicine)|anesthes\w*|kinesiolog\w*|dietary aide)\b/],
    ['science','Science & research',/\b(?:scientist|scientific|research\w*|biolog\w*|chemist\w*|laborator\w*|lab|physicist|geolog\w*|geoscien\w*|environmental|ecolog\w*|microbio\w*|biotech\w*|genom\w*|postdoc\w*)\b/],
    ['supply','Operations & supply chain',/\b(?:supply chain|logisti\w*|procurement|purchasing|buyer|sourcing|warehouse|inventory|fulfil\w*|distribution|operations|planner|scheduler|shipping|receiving|shipper|receiver|material handler|picker|packer|forklift|import|export|customs|quality (?:manager|assurance|control|specialist|lead)|supply manager|warehouseperson|handler|baggage)\b/],
    ['admin','Administration & office',/\b(?:administrat\w*|admin|office|receptionist|secretary|executive assistant|data entry|clerk|personal assistant|coordinator|records|front desk)\b/],
    ['engineering','Engineering',/\b(?:mechanical|electrical|civil|structural|chemical|industrial|process|manufacturing engineer|hardware|controls|automation|robotics|aerospace|cad|autocad|solidworks|drafter|drafting|geotechnical|mining|petroleum|quality engineer|field engineer|project engineer|design engineer|validation|instrumentation|estimator|surveyor|engineer\w*|ingenieur\w*|architect\w*|aerodynamic\w*|propulsion|integrator)\b/],
    ['trades','Skilled trades & manufacturing',/\b(?:weld\w*|machinist|cnc|electrician|plumb\w*|carpent\w*|cabinetmaker|mechanic|millwright|technician|assembl\w*|production|operator|fabricat\w*|manufacturing|paint\w*|roof\w*|hvac|labou?rers?|construction|foreman|install\w*|maintenance|mason\w*|bricklayer|drywall\w*|tile|heavy equipment|helper|refrigeration|sheet metal|glazier|landscap\w*|farm\w*|grower|harvest\w*|livestock|ranch|greenhouse|finisher|tilesetter|ironworker|plater|cladder|tinsmith|jewell?er|pipefitter|steamfitter|scaffold\w*|logger|detailer)\b/],
    ['transport','Driving & transport',/\b(?:driver|driving|truck\w*|courier|dispatcher|pilot|flight|chauffeur|transport\w*|bus|fleet|cdl|mover)\b/],
    ['hospitality','Food & hospitality',/\b(?:cook|chef|kitchen|restaurant|food|barista|bartender|server|waiter|waitress|dishwasher|baker\w*|butcher|hotel|housekeep\w*|hospitality|catering|hostess|concierge|clean(?:er|ing)|janitor\w*|custodian|hairstyl\w*|barber|esthetician|nail technician|busser|to go|crew|team member|bar (?:manager|attendant)|banquet|room attendant|laundry|dining)\b/],
    ['retail','Retail',/\b(?:retail\w*|store|cashier|merchandis\w*|stocker|stock associate|shop|key ?holder|beauty advisor|grocery|deli|stocking|inbound|visual display|warehouse club)\b/],
    ['education','Education & training',/\b(?:teach\w*|tutor|instructor|professor|lecturer|educat\w*|school|early childhood|ece|curriculum|faculty|academic|train(?:er|ing)|librarian|daycare|child ?care|nanny|coach)\b/],
    ['public','Social & public services',/\b(?:social (?:work\w*|services?)|community|counsell?or|case (?:manager|worker)|outreach|public safety|police|fire ?fighter|security guard|guard|security officer|correctional|settlement|non ?profit|volunteer|fundrais\w*|government|loss prevention)\b/]
  ];
  const categoryName = key => CATEGORIES.find(([id]) => id === key)?.[1] || '';
  /** Up to three kinds of work a title belongs to, the most specific first. */
  const categories = title => {
    const text = plain(title);
    return CATEGORIES.filter(([,,test]) => test.test(text)).slice(0,3).map(([id]) => id);
  };

  // ---- pay ----
  const PER = {HOUR:['hr',2080],DAY:['day',260],WEEK:['wk',52],MONTH:['mo',12],YEAR:['yr',1]};
  const SIGN = {USD:'$',CAD:'CA$',AUD:'A$',NZD:'NZ$',GBP:'£',EUR:'€',INR:'₹',JPY:'¥',CHF:'CHF ',SGD:'S$',HKD:'HK$',PLN:'PLN ',SEK:'SEK ',NOK:'NOK ',DKK:'DKK ',MXN:'MX$',BRL:'R$',ZAR:'R '};
  const amount = value => {
    const hit = /([\d][\d,. ]*)\s*([km])?/i.exec(String(value ?? ''));
    if (!hit) return 0;
    const digits = hit[1].replace(/[ ,](?=\d{3}\b)/g,'').replace(/,(\d{1,2})$/,'.$1').replace(/[ ,.]+$/,'');
    return (Number(digits) || 0) * (/k/i.test(hit[2] || '') ? 1000 : /m/i.test(hit[2] || '') ? 1e6 : 1);
  };
  /** Boards that leave the period out still pay by the hour, month or year. The size tells. */
  const guess = value => value < 250 ? 'HOUR' : value < 15000 ? 'MONTH' : 'YEAR';
  function make(min, max, currency, period) {
    const low = Number(min) || Number(max) || 0, high = Number(max) || low;
    if (!(low > 0) || high < low || high > 5e6 || high > low * 12) return null;
    const per = PER[period] ? period : guess(high);
    const yearly = high * PER[per][1];
    if (yearly < 5000 || yearly > 5e6) return null;
    return {min:low,max:high,currency:/^[A-Z]{3}$/.test(currency || '') ? currency : '',per};
  }
  const periodOf = text => /\b(?:hour|hourly|hr|\/ ?h)\b/i.test(text) ? 'HOUR' : /\b(?:week|weekly)\b/i.test(text) ? 'WEEK' : /\b(?:bi-?weekly)\b/i.test(text) ? '' :
    /\b(?:month|monthly)\b/i.test(text) ? 'MONTH' : /\b(?:day|daily)\b/i.test(text) ? 'DAY' : /\b(?:year|yearly|annual\w*|annum|salary|yr)\b/i.test(text) ? 'YEAR' : '';
  const MONEY = /(CA\$|C\$|A\$|AU\$|NZ\$|US\$|HK\$|S\$|\$|£|€|₹|CAD|USD|EUR|GBP|AUD)\s?(\d{1,3}(?:[, ]\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s?(k)?\b(?:\s*(?:CAD|USD|EUR|GBP|AUD))?(?:\s*(?:\/|per |an? )\s?(?:hour|hr|h|year|yr|annum|month|week|day))?\s*(?:-|–|—|to|and|et)\s*(?:CA\$|C\$|A\$|AU\$|NZ\$|US\$|HK\$|S\$|\$|£|€|₹|CAD|USD|EUR|GBP|AUD)?\s?(\d{1,3}(?:[, ]\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s?(k)?\b/i;
  const ONE = /(CA\$|C\$|US\$|\$|£|€)\s?(\d{1,3}(?:[, ]\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s?(k)?\s*(?:CAD |USD )?(?:\/ ?|per |an? )?(hourly|hour|hr|yearly|year|annually|annum|monthly|month|weekly|week|daily|day)\b/i;
  const CODES = {'CA$':'CAD','C$':'CAD','A$':'AUD','AU$':'AUD','NZ$':'NZD','US$':'USD','HK$':'HKD','S$':'SGD','£':'GBP','€':'EUR','₹':'INR'};
  const HOME = {CA:'CAD',US:'USD',AU:'AUD',NZ:'NZD',GB:'GBP',SG:'SGD',HK:'HKD',IE:'EUR',DE:'EUR',FR:'EUR',NL:'EUR',ES:'EUR',IT:'EUR',BE:'EUR',AT:'EUR',FI:'EUR',PT:'EUR'};
  const currencyOf = (sign, country, text) => CODES[sign?.toUpperCase()] || (/^[A-Z]{3}$/i.test(sign || '') ? sign.toUpperCase() : '') ||
    (/\bCAD\b/.test(text) ? 'CAD' : /\bUSD\b/.test(text) ? 'USD' : /\bAUD\b/.test(text) ? 'AUD' : '') || (country ? HOME[country] || '' : '') || (sign === '$' ? 'USD' : '');
  function fromText(text, country = '', period = '') {
    const range = MONEY.exec(text);
    if (range) {
      const thousands = range[3] || range[5];
      let low = amount(range[2]) * (range[3] || thousands && amount(range[2]) < 1000 ? 1000 : 1);
      const high = amount(range[4]) * (range[5] || thousands && amount(range[4]) < 1000 ? 1000 : 1);
      if (low && low < 1000 && high >= 20000) low *= 1000;
      return make(low,high,currencyOf(range[1],country,text),periodOf(text.slice(range.index,range.index + range[0].length + 40)) || period);
    }
    const one = ONE.exec(text);
    if (one) return make(amount(one[2]) * (one[3] ? 1000 : 1),0,currencyOf(one[1],country,text),periodOf(one[4]) || period);
    return null;
  }
  /** From the index's columns: numbers when it has them, otherwise its one-line summary. */
  function pay(raw, country = '') {
    const period = String(raw.salary_period || '').toUpperCase();
    return make(raw.salary_min,raw.salary_max,String(raw.salary_currency || '').toUpperCase(),period) ||
      (raw.salary_summary ? fromText(String(raw.salary_summary).split('•')[0],country,period) : null);
  }
  /** From the posting's own words. Only amounts that stand next to pay words count. */
  function payIn(description, country = '') {
    for (const line of String(description || '').split('\n')) {
      if (!/\b(?:salar\w*|compensation|pay|wages?|remuneration|rate|base|range|hourly|annual\w*|per (?:hour|year|annum|month)|OTE|earn\w*|\/ ?(?:hr|hour|yr|year))\b/i.test(line) || /\b(?:revenue|funding|raised|assets|million|billion|bonus of|sign[- ]?on|budget|portfolio|coverage|reimburse\w*|stipend)\b/i.test(line)) continue;
      const found = fromText(line,country);
      if (found) return found;
    }
    return null;
  }
  const short = value => value >= 10000 ? `${(value / 1000).toFixed(1).replace(/\.0$/,'')}k` : value >= 1000 ? Math.round(value).toLocaleString('en') : value.toFixed(value % 1 ? 2 : 0);
  function payText(found) {
    if (!found) return '';
    const sign = found.currency ? SIGN[found.currency] ?? `${found.currency} ` : '$';
    const one = value => `${sign}${short(value)}`;
    return `${one(found.min)}${found.max > found.min ? ` – ${one(found.max)}` : ''}/${PER[found.per][0]}`;
  }
  const yearly = found => found ? found.max * PER[found.per][1] : 0;
  /** At least this much, in the same period of time. Currencies are not converted. */
  const paysEnough = (found, least, per = 'YEAR') => !!found && yearly(found) >= least * (PER[per]?.[1] || 1);

  // ---- the text of a posting ----
  // How employers name the parts. The first list with a match wins.
  const HEADS = [
    ['nice',/^(?:nice[- ]to[- ]haves?|(?:preferred|desired|additional|ideal|bonus|optional)(?: job)?(?: skills?| qualifications?| experience| requirements| points| criteria)+|(?:preferred|desired|desirable|bonus)(?:$|\s*[/&(])|ideally,? you|what (?:will|would) (?:set you apart|make you stand out)|(?:it'?s )?(?:a )?(?:plus|bonus)(?: if.*)?|assets?|extra credit|even better(?: if.*)?|you might also have|preferences?)\b/i],
    ['must',/^(?:(?:(?:minimum|basic|required|key|essential|core|job|position|technical|mandatory|general) )*(?:requirements?|qualifications?)|(?:required|essential|minimum)$|required (?:skills?|experience|education)|must[- ]haves?|(?:so,? )?if you(?:'re| are) someone who|success factors|who (?:you are|we'?re looking|we are looking)|you(?:'ll| will| may| might| could)? (?:also )?be (?:a )?(?:great |good |strong )?(?:fit|match)|what (?:we'?re|we are) looking for|what can you bring|what (?:we|you)'?(?:ll)? ?(?:need(?! to know)|require|bring)|what do you need to succeed|your (?:profile|background|experience|skills?|qualifications?|expertise)|you (?:have|bring|are|will have)|about you|skills? (?:and|&) (?:experience|qualifications?|abilities|requirements|attributes)|(?:the )?ideal candidate|experience(?: and (?:specialization|skills|education|qualifications))?|education(?: (?:and|&) experience| requirements?)?|knowledge(?:,? skills?.*)?|competenc(?:y|ies)|what you(?:'ll| will) (?:need(?! to know)|bring)|we(?:'re| are) looking for|eligibility|to be successful|skills?|credentials|certificat\w*|languages?|personal suitability|computer and technology knowledge|to qualify|profile)\b/i],
    ['duties',/^(?:(?:(?:key|main|primary|essential|core|major|job|position|principal|general|specific) )*(?:responsibilit\w*|accountabilit\w*|duties|functions|tasks)|what (?:success looks like|impact you)|what(?:'s| is) the (?:opportunity|role|job)|what you(?:'ll| will) (?:actually |really )?(?:do|be doing|work on|own|deliver|be responsible for)|what will you do|your (?:key |main |core |primary )?(?:role|responsibilities|tasks|impact|mission|day|job|work)|the (?:role|job|opportunity|position|work|impact you(?:'ll| will| can)? (?:have|make))|about the (?:role|job|position|opportunity)|(?:job|position|role) (?:description|summary|overview|purpose|duties)|day[- ]to[- ]day|in this role|how you(?:'ll| will) (?:make an impact|contribute|succeed|spend your time)|overview|summary|purpose|you will|a day in the life|what you'?ll do|work setting)\b/i],
    ['benefits',/^(?:(?:employee |our |additional |company )?(?:benefits?|perks?)|what we (?:can )?offer|what [\w&.' -]{2,30} offers|what you can expect|why (?:join|work|you(?:'ll| will) love|us)|reasons (?:why|to join)|compensation|we offer|our offer|(?:our )?total rewards|what(?:'s| is) in it for you|what you(?:'ll| will)? (?:get|receive|love|enjoy)|what comes with|you(?:'ll| will)? get|(?:base )?(?:pay|salary)|rewards|health benefits|financial benefits|long term benefits|other benefits|we've got you covered|how we(?:'ll| will)? support you|focus on you|total package|when you join (?:us|our team))\b/i],
    ['about',/^(?:about (?!you|the (?:role|job|position|opportunity))|who we are|our (?:company|story|mission|purpose|team|vision)|company (?:overview|description|profile)|(?:the )?company|a (?:bit|little) about|join (?:us|our team))\b/i],
    ['skip',/^(?:equal (?:opportunity|employment)|eeo|diversity|inclusion|accommodat\w*|how to apply|privacy|disclaimer|additional (?:information|job details)|job details|next steps|the (?:interview )?process|interview process|application (?:process|instructions|deadline)|our (?:values|culture|commitment|locations?)|notices?|please note|notes?|what you need to know|job (?:number|id|type|category|location|family)|location|address|schedule|your schedule|hours|important|legal|recruitment|closing date|posting (?:date|end)|work(?:ing)? (?:location|arrangement|conditions|hours)|primary location|role location|travel|physical (?:demands|requirements)|(?:this is )?not (?:the right|a (?:good )?) ?fit|what this role is not|potential challenges|time type|(?:anticipated )?weekly hours|shift|where (?:(?:&|and) how )?you(?:'ll| will) work|apply now|employment type|line of business|who can apply)\b/i]
  ];
  /** "As a valued member of our team, you will:" opens a part without being its heading. */
  const LEADS = [
    ['duties',/\b(?:responsibilit\w*|accountabilit\w*|duties)\b|\byou(?:'ll| will)(?: have the opportunity to| get to| be)?:$|\bresponsible for:$/i],
    ['must',/\b(?:you|candidates?|applicants?|someone who)\b[^:]{0,40}\b(?:ha(?:ve|s)|needs?|brings?|possess(?:es)?)(?: the following)?:$/i],
    ['benefits',/\b(?:we(?:'ll| will| also)? offer|you(?:'ll| will| can) (?:receive|enjoy|expect))\b[^:]{0,40}:$/i]
  ];
  // A line made of nothing but these words is a heading, however it is written.
  const SUBJECT = 'knowledge|skills?|abilit(?:y|ies)|experiences?|education|qualifications?|requirements?|certifi(?:cations?|cates?)|licen[cs](?:es?|ure)|registrations?|competenc(?:y|ies)|behaviou?rs?|attributes|capabilities|expertise|credentials|accreditations?|designations?';
  const TITLE = new RegExp(`^(?=.*\\b(?:${SUBJECT})\\b)(?:(?:${SUBJECT}|training|technical|core|key|soft|hard|functional|professional|specific|educational|essential|required|minimum|mandatory|job|position|role|work|preferred|desired|optional|additional|and|or)(?:\\s*[/,&+]\\s*|\\s+|$))+$`,'i');
  /** "Requirements Gathering" is work, not what the employer asks for. */
  const REQUIREMENTS = /^(?:[a-z]+ )?requirements? (?:(?:&|and|\/) )?(?:analysis|gathering|elicitation|management|documentation|definition|engineering|design|development|traceability|specifications?|validation)\b/i;
  const MARK = /^(?:[•·▪◦‣●○■►➤➢✓✔–—-]|\*(?!\S.*\*$)|\d{1,2}[.)]\s)/;
  const bullet = line => line.replace(/^\s*(?:#{1,6}\s|[•·▪◦‣●○■►➤➢✓✔*–—-]|\d{1,2}[.)]|[oO](?=\s\p{Lu}))\s*/u,'').trim();
  /** The part of the posting a line opens, 'other' for a heading of none of them, or '' for a line that belongs to the part before it. */
  function headOf(line) {
    const text = tidy(line).replace(/^[^\p{L}\p{N}]+/u,'').replace(/[:.?!…\s*_-]+$/,'');
    const marked = /(?::|…\.?|\.{3,})\s*$/.test(line), count = text.split(' ').length;
    if (!text) return '';
    if (text.length > 70 || count > 9) return text.length < 220 && /:\s*$/.test(line) ? LEADS.find(([,test]) => test.test(tidy(line)))?.[0] || '' : '';
    if (/^(?:About|ABOUT) \p{Lu}/u.test(text) && count < 7 && !/^about (?:you|the (?:role|job|position|opportunity|work))\b/i.test(text)) return 'about';
    if (!marked && /[.;,]$/.test(line.trim())) return '';
    if (REQUIREMENTS.test(text)) return marked || count < 6 ? 'other' : '';
    // "Certification preferred" says something by itself. "Preferred skills" does not.
    if (TITLE.test(text)) return /^(?:certif|licen[cs]|registr).*\bpreferred$/i.test(text) ? '' : /\b(?:preferred|desired|optional|additional)\b/i.test(text) && !/\brequired\b/i.test(text) ? 'nice' : 'must';
    const hit = HEADS.find(([,test]) => test.test(text))?.[0] || '';
    const loud = text.length > 6 && /\p{Lu}/u.test(text) && !/\p{Ll}/u.test(text);
    // An unknown heading in capitals or marked up with # still ends the part before it.
    if (!hit && (/^\s*#{1,6}\s/.test(line) || loud || /^why\b/i.test(text) && count < 7)) return 'skip';
    // "Experience with SQL" is a requirement, not a heading.
    if (hit === 'must' && !marked && /^\S+ (?:with|in|of|using|as|on|for|to|working|managing|building|leading)\b/i.test(text) && !/^(?:to|what|who)\b/i.test(text)) return '';
    if (hit && !marked && count > (loud ? 6 : 4) && !/^(?:what|who|about|why|how|where|the|your|you|we|our|a day|a bit|a little|in this|if|so|bonus|nice|ideally|benefits?|perks?|reasons)\b|\b(?:for success|required|needed)$/i.test(text)) return '';
    return hit || marked && (LEADS.find(([,test]) => test.test(tidy(line)))?.[0] || (count <= 6 ? 'other' : '')) || '';
  }
  const cut = (text, max) => text.length <= max ? text : `${text.slice(0,text.lastIndexOf(' ',max))}…`;
  const noise = /\b(?:equal opportunity|regardless of|without regard|protected (?:veteran|status|characteristic|class)|accommodation|cookies?|privacy policy|e-?verify|https?:|www\.|reasonable accommodat|click (?:here|apply)|agency|unsolicited|to learn more|to find out more|(?:existing|current) vacancy)\b|^opportunity: /i;
  /** Lines that would be a point without saying anything. */
  const HOLLOW = /^(?:[^:]{3,30}:\s*)?(?:none|n\/?a|not applicable|full[- ]time|part[- ]time|and (?:much )?more|\d+)(?: required)?[.!…]*$/i;
  const TAGS = /^(?:#[\p{L}\p{N}_-]*\s*)+$/u;
  const SMALL = /^(?:and|or|of|the|in|to|for|with|on|at|by|a|an|&|\/|–|-)$/i;
  const PAPER = /\b(?:degree|diploma|licen[cs]es?|licensure|certif\w+|designation|accreditation|bachelor'?s?|master'?s|ged|cpa|cfa|pmp|exam)\b/i;
  const TOPIC = / (?:&|and) |\b(?:management|development|leadership|collaboration|communications?|delivery|governance|operations|analysis|planning|support|improvement|engagement|strategy|compliance|growth|reporting|environment|expertise|mindset|orientation|partnerships?)$/i;
  /** "Stakeholder Management" above longer lines names a group of points and is not one of them. */
  function topic(line, next, part) {
    const text = line.replace(/ ?\(\d+ ?%\)$/,''), words = text.split(' ');
    return words.length < 8 && !/\d|[.!?;,]$/.test(text) && !PAPER.test(text) && words.every(word => SMALL.test(word) || /^\P{L}*\p{Lu}/u.test(word)) &&
      next.split(' ').length > 7 && (part !== 'must' && part !== 'nice' || TOPIC.test(text));
  }
  const WORK = /^(?:accurately |actively |effectively |proactively )?(?:provid|support|lead|manag|develop|coordinat|ensur|assist|perform|work|monitor|track|analy[sz]|prepar|maintain|build|creat|design|execut|deliver|driv|identif|collaborat|partner|participat|review|respond|handl|operat|conduct|implement|establish|communicat|contribut|recommend|resolv|gather|document|test|writ|report|plan|organi[sz]|facilitat|investigat|evaluat|act|serv|oversee|influenc|guid|follow|compl|administer|process|research|train|sell|greet|clean|answer|schedul|inspect|repair|install|advis|promot|negotiat|help|own|define|translat|configur)\w*\b/i;
  /** The points of a posting by part, and the lines that are not required. */
  function sections(description) {
    const parts = {duties:[],must:[],nice:[],benefits:[],about:[],start:[]};
    const optional = new Set();
    const lines = String(description || '').replace(/\*{2,}|_{3,}/g,'').split('\n').map(line => line.trim()).filter(line => line && !TAGS.test(line));
    const listed = lines.filter(line => MARK.test(line)).length > 5;
    let now = 'start', open = null;
    for (const [i,line] of lines.entries()) {
      const point = listed && MARK.test(line);
      // Where points carry a mark, a marked line is never a heading.
      const head = point && !/:$/.test(line) ? '' : headOf(line);
      if (head) {
        if (head !== 'other' && !(head === 'skip' && now === 'start')) now = head;
        open = null;
        continue;
      }
      // "Requirements: 3 years of Python" carries its heading in the line. "Our goal is clear: …" is a sentence.
      const inline = /^([^:]{4,48}):\s+(.{12,})$/.exec(line);
      const own = inline && (!point || now === 'start') && !/\b(?:is|are|was|were)\b/i.test(inline[1]) && headOf(`${inline[1]}:`);
      const named = !!own && own !== 'other';
      if (named) now = own;
      const text = tidy(bullet(named ? inline[2] : line));
      const list = parts[now], before = open;
      open = null;
      if (now === 'nice') optional.add(line);
      if (!list || text.length < 4 || HOLLOW.test(text) || noise.test(text)) continue;
      if (['duties','must'].includes(now) && /\b(?:401|insurance|paid (?:holidays?|time off|vacation)|rrsp|pension|benefits?)\b/i.test(text) && !/\b(?:experience|knowledge|manage|administer|ability|skills?)\b/i.test(text)) continue;
      if (listed && !point && !named) {
        // A line that was broken in the middle goes on with the point before it.
        if (/^\p{Ll}/u.test(text)) {
          if (before === list) list[list.length - 1] += ` ${text}`;
          open = before;
          continue;
        }
        // A few words without a mark, between marked points, head a group of them.
        if (text.split(' ').length < 8 && !/[.!?;]$/.test(text) && (text.match(/,/g) || []).length < 2) continue;
      }
      if (!listed && !named && topic(text,lines[i + 1] || '',now)) continue;
      list.push(text);
      open = list;
    }
    // Some employers list the work first and name only what comes after it.
    if (!parts.duties.length) {
      const work = parts.start.filter(text => WORK.test(text) && text.split(' ').length > 3);
      if (work.length > 2) parts.duties = work;
    }
    return {parts,optional};
  }
  /** The posting in short: what it asks for, what the work is and what comes with it. */
  function summary(description, {parts} = sections(description)) {
    const pick = (list, count) => [...new Set(list)].slice(0,count).map(text => cut(text,300));
    const out = {duties:pick(parts.duties,9),must:pick(parts.must,9),nice:pick(parts.nice,6),about:cut(parts.about.slice(0,3).join(' '),620)};
    return out.duties.length + out.must.length > 2 ? out : {...out,duties:[],must:[],nice:[],thin:true};
  }

  // ---- facts in the text ----
  /** Years the employer counts for itself: "40 years in business", but not "5 years in business analysis". */
  const OWN_STORY = /\b(?:we(?:'ve| have| bring)|our (?:company|firm|team|people|history) (?:has|have|brings?|is|was|spans?)|founded|years? in business(?= *(?:[.,;:!)–-]|and\b|with\b|as\b|since\b|$))|serving (?:our|the (?:community|public|industry))|well-established|established (?:in|since|company|firm|leader)|backed by|(?:our|rich|long|proud|company) history|warranty|years? old|since (?:19|20)\d\d)\b/i;
  function years(description) {
    const found = [];
    for (const line of String(description || '').split('\n')) {
      // Job Bank writes the span on a line of its own.
      const span = /^(\d{1,2}) (month|year)s?(?: to less than (\d{1,2}) (?:month|year)s?| or more)?$/i.exec(line.trim());
      if (span) {
        found.push({min:/^m/i.test(span[2]) ? 0 : Number(span[1]),max:Number(span[3]) || 0});
        continue;
      }
      if (OWN_STORY.test(tidy(line)) && !/\byou\b/i.test(line)) continue;
      const stated = /^\P{L}*\p{L}[^.:]{2,60}[ (](\d{1,2})\s*\+\s*(?:years?|yrs?)\)?$/u.exec(tidy(line));
      if (stated && Number(stated[1]) <= 15) found.push({min:Number(stated[1]),max:0});
      for (const hit of tidy(line).matchAll(/(?<!\d)(\d{1,2})\s*(?:\+|plus\b|or more\b)?\s*(?:(?:-|–|—|to)\s*(\d{1,2})\s*\+?\s*)?(?:years?|yrs?|ans)\b'?(.{0,90})/gi)) {
        const near = `${tidy(line).slice(Math.max(0,hit.index - 60),hit.index)} ${hit[3]}`;
        if (!/\b(?:experience|exp|expérience|background|working (?:in|with|as)|in an? [\w /&-]{3,50}(?:role|position|capacity|environment)|less than)\b/i.test(near)) continue;
        const low = Number(hit[1]);
        if (low <= 15) found.push({min:low,max:Number(hit[2]) > low ? Number(hit[2]) : 0});
        if (found.length > 4) break;
      }
    }
    if (found.length) return found.slice(0,4).reduce((best,item) => item.min > best.min ? item : best);
    return /\b(?:no (?:prior |previous )?experience (?:is )?(?:required|necessary|needed)|will train|experience an asset)\b/i.test(description || '') ? {min:0,max:0} : null;
  }
  const DEGREES = [
    [1,'High school',/\b(?:high school|secondary (?:\(high\) )?school|g\.?e\.?d\.?|oss?d)\b/i],
    [2,'College or diploma',/\b(?:associate'?s? degree|college (?:diploma|degree|program|cegep)|diploma|cegep|post[- ]?secondary (?:diploma|certificate)|trade(?:s)? certificate|apprenticeship)\b/i],
    [3,'Bachelor’s degree',/\b(?:bachelor'?s?|b\.?\s?sc?\.?(?=[ ,/])|b\.?a\.?(?=[ ,/])|undergraduate degree|university degree|b\.?eng|bs\/ms|baccalaur\w*|(?:4|four)[- ]year degree|degree in|relevant degree|post-?secondary degree|college degree)\b/i],
    [4,'Master’s degree',/\b(?:master'?s?(?: degree| of| in)|m\.?sc\.?(?=[ ,/])|mba|graduate degree|advanced degree|m\.?eng)\b/i],
    [5,'Doctorate',/\b(?:ph\.?\s?d\.?|doctorate|doctoral|m\.d\.|juris doctor|pharm\.?d)\b/i]
  ];
  /** The lowest schooling the posting accepts, and whether experience can stand in for it. */
  function education(description) {
    for (const line of String(description || '').split('\n')) {
      const text = tidy(line);
      if (/\b(?:prefer\w*|asset|plus|nice to have|bonus|ideally|tuition|reimburse\w*)\b/i.test(text)) continue;
      const hits = DEGREES.filter(([,,test]) => test.test(text));
      if (!hits.length || /\bscrum master|master data|webmaster/i.test(text)) continue;
      return {rank:hits[0][0],label:hits[0][1],flexible:/\b(?:or|and\/or) (?:an? )?(?:equivalent|related|relevant|comparable|combination|work)|equivalent (?:combination|experience|work)|in lieu\b/i.test(text)};
    }
    return null;
  }
  const RANKS = [[5,/ph\.?d|doctor|juris/i],[4,/master|mba|m\.?sc|post-?grad/i],[3,/bachelor|b\.?sc|b\.?a\b|undergraduate|honou?rs/i],[2,/diploma|associate|college|certificate/i],[1,/high school|secondary/i]];
  const schooling = degree => RANKS.find(([,test]) => test.test(degree || ''))?.[0] || 0;
  function sponsorship(description) {
    const text = tidy(description);
    if (/\b(?:not|unable|cannot|can't|don't|doesn't|won't|isn't|no longer)\b[^.\n]{0,60}\bsponsor\w*|\bwithout (?:the need for |requiring |current or future |employer |company |any )*(?:visa |work |employment |immigration )*sponsorship|\bno (?:visa |work |immigration )*sponsorship|\bsponsorship (?:is )?(?:not|un)(?: ?available| offered| provided)/i.test(text)) return 'no';
    if (/\b(?:visa |immigration |h-?1b |work permit )*sponsorship (?:is )?(?:available|offered|provided|possible|considered)|\b(?:we|will|can|happy to|able to|do) (?:also |gladly )?(?:sponsor (?:visas?|work|h-?1b)|(?:offer|provide) (?:visa |immigration )sponsorship)|\bLMIA (?:available|approved)/i.test(text)) return 'yes';
    return '';
  }
  const clearance = description => /\b(?:security clearance|secret clearance|top secret|ts\/sci|reliability status|clearance (?:is )?required|active clearance)\b/i.test(description || '');
  const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  function when(text) {
    let hit = /\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/.exec(text);
    if (hit) return Date.UTC(hit[1],hit[2] - 1,hit[3]);
    hit = /\b([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (20\d{2})\b/.exec(text);
    if (hit && MONTHS.includes(hit[1].slice(0,3).toLowerCase())) return Date.UTC(hit[3],MONTHS.indexOf(hit[1].slice(0,3).toLowerCase()),hit[2]);
    hit = /\b(\d{1,2})(?:st|nd|rd|th)? ([A-Za-z]{3,9})\.?,? (20\d{2})\b/.exec(text);
    if (hit && MONTHS.includes(hit[2].slice(0,3).toLowerCase())) return Date.UTC(hit[3],MONTHS.indexOf(hit[2].slice(0,3).toLowerCase()),hit[1]);
    return 0;
  }
  /** The last day to apply, from the index or the text. */
  function deadline(job, description) {
    const listed = Date.parse(job.application_deadline || '');
    if (listed) return listed;
    const hit = /\b(?:apply (?:by|before)|applications? (?:deadline|close[sd]?|due|accepted until|will be accepted until)|closing date|deadline(?: to apply| for applications)?|posting (?:end|close|closing) date|open until|advertised until|closes on)\b[^\n]{0,40}/i.exec(tidy(description));
    return hit ? when(hit[0]) : 0;
  }
  const BENEFITS = [
    ['Health insurance',/\b(?:health|medical)(?:,? ?(?:and|&|,)? ?(?:dental|vision|care|life))* (?:insurance|benefits?|coverage|plans?)|extended health|health care plan|medical,? (?:dental|vision)|assurance collective/i],
    ['Dental care',/\bdental\b/i],['Vision care',/\bvision(?: care| insurance| plan|,| and)/i],
    ['Retirement savings',/\b(?:401 ?\(?k\)?|rrsp|pension|retirement (?:plan|savings|program|benefits)|superannuation|registered retirement)\b/i],
    ['Unlimited time off',/\bunlimited (?:pto|paid time off|vacation|time off)\b/i],
    ['Paid vacation',/\b(?:paid (?:vacation|time off|holidays?|leave)|pto\b|vacation (?:days|time|pay)|annual leave|weeks(?:'| of)? vacation|days (?:of )?(?:vacation|holiday))/i],
    ['Parental leave',/\b(?:parental|maternity|paternity)[ /,\w]{0,20}(?:leave|top[- ]?up|benefits)/i],
    ['Life or disability insurance',/\b(?:life|disability)(?: and disability)? (?:insurance|benefits|coverage)|short[- ]term disability|long[- ]term disability/i],
    ['Bonus',/\b(?:performance|annual|quarterly|discretionary|year[- ]end|variable) (?:cash )?(?:bonus|incentive)|bonus (?:program|plan|eligible|structure)|profit[- ]sharing|incentive (?:plan|pay|program)/i],
    ['Stock or equity',/\b(?:stock options?|offers equity|(?:salary|bonus|competitive|meaningful|generous)[\w ,+&]{0,24} equity|equity (?:package|grants?|compensation|awards?|plan|program|incentives?|ownership|stake|in the company)|rsus?|restricted stock|share (?:purchase|ownership)|stock purchase|espp|employee ownership)\b/i],
    ['Learning budget',/\b(?:professional development|learning (?:and development|budget|stipend|opportunities)|tuition|education (?:assistance|reimbursement)|training (?:budget|opportunities|provided)|continuing education)\b/i],
    ['Flexible hours',/\bflexible (?:hours|schedul\w*|work(?:ing)?(?: hours| schedule| arrangements?| environment)?|time)\b|\bflex(?:ible)? time\b/i],
    ['Remote or hybrid work',/\b(?:remote[- ]first|hybrid (?:work|schedule|model|environment)|work(?:ing)? from home|remote work|work remotely)\b/i],
    ['Wellness program',/\b(?:wellness|well-?being|gym|fitness) ?(?:program|benefits?|stipend|allowance|account|membership|reimbursement|spending|initiatives)?\b/i],
    ['Employee assistance program',/\b(?:employee (?:and family )?assistance (?:program|plan)|EAP|EFAP)\b/],
    ['Commuter benefits',/\b(?:commut\w*|transit) (?:benefits?|subsidy|pass|allowance|stipend|assistance)|free parking|on-?site parking/i],
    ['Meals or snacks',/\b(?:free|catered|subsidized|complimentary|discounted) (?:lunch\w*|meals?|snacks?|food|breakfast)|discounted or free food/i],
    ['Home office stipend',/\b(?:home[- ]office|work from home|remote work|office setup) (?:stipend|allowance|budget|setup)|equipment (?:budget|stipend)/i],
    ['Volunteer time off',/\bvolunteer (?:time|days|hours|leave)|\bVTO\b/i],['Relocation help',/\brelocation (?:assistance|support|package|costs?|expenses|allowance)/i],
    ['Staff discount',/\b(?:employee|staff|product|store|merchandise|associate) discounts?\b|discounts? on/i],
    ['Family planning support',/\b(?:fertility|family[- ]planning|adoption (?:assistance|benefits)|child ?care (?:assistance|benefits|subsidy))\b/i],
    ['Signing bonus',/\b(?:signing|sign[- ]on)[- ]bonus/i]
  ];
  const benefits = description => {
    const text = String(description || '').split('\n').filter(line => !/\b(?:experience (?:in|with)|knowledge of|manage\w* (?:the )?(?:benefits|pension)|clients?|customers?|patients?)\b/i.test(line)).join('\n').replace(/[’‘]/g,"'");
    return BENEFITS.filter(([,test]) => test.test(text)).map(([name]) => name).filter((name,_,all) => name !== 'Paid vacation' || !all.includes('Unlimited time off')).slice(0,14);
  };

  // ---- what the applicant values ----
  const VALUES = [
    ['growth','Mentorship & skill development',/\b(?:mentor\w*|learning (?:and development|opportunities|budget|culture)|professional (?:development|growth)|career (?:growth|development|progression)|coaching|training program|grow your (?:career|skills))\b/i],
    ['balance','Work-life balance',/\b(?:work[-/ ]life|flexible (?:hours|schedul\w*|work\w*)|unlimited (?:pto|vacation|time off)|wellness|well-?being|no overtime|four[- ]day)\b/i],
    ['innovation','Innovative product & tech',/\b(?:innovat\w*|cutting[- ]edge|state[- ]of[- ]the[- ]art|next[- ]generation|emerging tech\w*|pioneer\w*|patent\w*)\b/i],
    ['inclusion','Diversity & inclusion',/\b(?:divers(?:e|ity)|inclusi(?:ve|on)|belonging|employee resource groups?)\b/i],
    ['impact','Impactful work',/\b(?:make (?:a|an) (?:real |meaningful |lasting |positive )?(?:difference|impact)|meaningful (?:work|impact)|improv\w* (?:the )?lives|mission[- ]driven|purpose[- ]driven|help(?:ing)? (?:people|communities|patients))\b/i],
    ['fast','Fast-growing company',/\b(?:fast[- ](?:growing|paced)|hyper-?growth|rapid(?:ly)? grow\w*|scal(?:e|ing)[- ]?up|start-?up|series [a-e]\b|high[- ]growth)\b/i],
    ['autonomy','Independence & autonomy',/\b(?:autonom\w*|ownership|self[- ](?:directed|starter|motivated)|independen(?:t|ce|tly)|entrepreneurial)\b/i],
    ['openness','Transparency & communication',/\b(?:transparen\w*|open (?:communication|culture|dialogue|feedback)|feedback culture|collaborative (?:culture|environment))\b/i],
    ['leadership','Progressive leadership',/\b(?:supportive (?:leader\w*|manager\w*|management|team)|servant leader\w*|leadership (?:development|opportunities|that)|empower\w*)\b/i],
    ['responsibility','Social responsibility & sustainability',/\b(?:sustainab\w*|social(?:ly)? responsib\w*|community (?:involvement|giving|impact)|net[- ]zero|climate|b[- ]corp|esg|environmental(?:ly)? (?:impact|responsib\w*))\b/i]
  ];
  const valueName = key => VALUES.find(([id]) => id === key)?.[1] || '';
  const values = (description, chosen = []) => VALUES.filter(([id,,test]) => chosen.includes(id) && test.test(description || '')).map(([id]) => id);

  // ---- the employer's own site ----
  // Written down here for employers whose postings carry no address of their own. Others show initials.
  const SITES = `accenture.com accenture;walmart.com walmart;dollartree.com dollar tree;familydollar.com family dollar;oreillyauto.com o reilly auto parts;cvshealth.com cvs health;advanceautoparts.com advance auto parts;circlek.com circle k;lowes.com lowe s;target.com target;tjx.com tjx;trinity-health.org trinity health;texasroadhouse.com texas roadhouse;pwc.com pwc;crackerbarrel.com cracker barrel;hpe.com hpe,hewlett packard enterprise;atkinsrealis.com atkinsrealis;hitachi.com hitachi;citi.com citi,citigroup;td.com td,td bank;whataburger.com whataburger;adventhealth.com adventhealth;rtx.com rtx;petco.com petco;thalesgroup.com thales,thales group;rbc.com rbc,royal bank of canada;jll.com jll;freseniusmedicalcare.com fresenius medical care;northropgrumman.com northrop grumman;johnsoncontrols.com johnson controls;airbus.com airbus;uhaul.com u haul;thermofisher.com thermo fisher scientific,thermo fisher;davita.com davita;lifetime.life life time;fivebelow.com five below;micron.com micron;michaels.com michaels,michaels companies;amentum.com amentum;abbott.com abbott;panerabread.com panera bread;omnicomgroup.com omnicom;marsh.com marsh;bmo.com bmo,bank of montreal;genpact.com genpact;nvidia.com nvidia;bridgestone.com bridgestone;tapestry.com tapestry;sysco.com sysco;dickssportinggoods.com dick s sporting goods;gevernova.com ge vernova;jabil.com jabil;leidos.com leidos;cibc.com cibc;abb.com abb;clevelandclinic.org cleveland clinic;fourseasons.com four seasons,four seasons hotels and resorts;capitalone.com capital one;bankofamerica.com bank of america;parsons.com parsons;pnc.com pnc;desjardins.com desjardins;t-mobile.com t mobile;kindercare.com kindercare;maersk.com a p moller maersk,maersk;wendys.com wendys,wendy s;gianttiger.com giant tiger;magna.com magna,magna international;sprouts.com sprouts farmers market;ryder.com ryder;boozallen.com booz allen hamilton;iqvia.com iqvia;dentalcorp.ca dentalcorp;gflenv.com gfl environmental;extendicare.com extendicare;blueorigin.com blue origin;boeing.com boeing;teleperformance.com teleperformance;petvalu.ca pet valu;amgen.com amgen;caci.com caci;takeda.com takeda;labcorp.com labcorp;papajohns.com papa john s;ups.com ups;roche.com roche;danaher.com danaher;jnj.com j j,johnson johnson;wawa.com wawa;republicservices.com republic,republic services;mango.com mango;dbs.com dbs;greystar.com greystar;stryker.com stryker;dxc.com dxc technology;otis.com otis;unitedrentals.com united rentals;levistrauss.com levi strauss co;airliquide.com air liquide;sutterhealth.org sutter health;mondelezinternational.com mondelez international;paloaltonetworks.com palo alto networks;wellsfargo.com wells fargo;mckesson.com mckesson;cisco.com cisco;ecolab.com ecolab;tranetechnologies.com trane technologies;cencora.com cencora;erm.com erm;richemont.com richemont;salesforce.com salesforce;livenation.com live nation;db.com deutsche bank;hp.com hp;carmax.com carmax;kohls.com kohl s;hubinternational.com hub international;aritzia.com aritzia;sanofi.com sanofi;att.com at t;gehealthcare.com ge healthcare;chanel.com chanel;visa.com visa;santander.com santander;zeiss.com zeiss,zeiss group;truist.com truist;morganstanley.com morgan stanley;rakuten.com rakuten;manulife.com manulife,manulife and john hancock;53.com fifth third;dutchbros.com dutch bros,dutch bros coffee;medline.com medline;fidelity.com fidelity;valeo.com valeo;gsk.com gsk;goodlifefitness.com goodlife fitness;kone.com kone;kbr.com kbr;asml.com asml;ellisdon.com ellisdon;dhl.com dhl;allianz.com allianz;bechtel.com bechtel;kuehne-nagel.com kuehne nagel;hugoboss.com hugo boss;dennys.com denny s;spacex.com spacex;anduril.com anduril industries,anduril;carvana.com carvana;stripe.com stripe;databricks.com databricks;anthropic.com anthropic;openai.com openai;lucidmotors.com lucid motors;rocketlabcorp.com rocket lab,rocket lab corporation;cloudflare.com cloudflare;hellofresh.com hellofresh;mongodb.com mongodb;axon.com axon;okta.com okta;braze.com braze;okx.com okx;samsara.com samsara;affirm.com affirm;doordash.com doordash,doordash usa;brex.com brex;elastic.co elastic;datadoghq.com datadog;verkada.com verkada;toasttab.com toast;relativityspace.com relativity space;coreweave.com coreweave;zscaler.com zscaler;gitlab.com gitlab;canonical.com canonical,canonical managed posts;nebius.com nebius;lyft.com lyft;sumup.com sumup;scotiabank.com scotiabank,bank of nova scotia;sunlife.com sun life,sun life financial;bell.ca bell,bell canada;rogers.com rogers,rogers communications;loblaw.ca loblaw,loblaw companies,loblaws;canadiantire.ca canadian tire,canadian tire corporation;aircanada.com air canada;westjet.com westjet;suncor.com suncor,suncor energy;enbridge.com enbridge;shopify.com shopify;ibm.com ibm;microsoft.com microsoft;google.com google;amazon.com amazon;apple.com apple;meta.com meta;oracle.com oracle;sap.com sap;adobe.com adobe;intel.com intel;amd.com amd;qualcomm.com qualcomm;dell.com dell,dell technologies;deloitte.com deloitte;ey.com ey;kpmg.com kpmg;capgemini.com capgemini;cgi.com cgi;cognizant.com cognizant;infosys.com infosys;nike.com nike;adidas.com adidas;ikea.com ikea;unilever.com unilever;nestle.com nestle;pepsico.com pepsico;coca-cola.com coca cola;mcdonalds.com mcdonald s;starbucks.com starbucks;netflix.com netflix;spotify.com spotify;uber.com uber;airbnb.com airbnb;intuit.com intuit;paypal.com paypal;mastercard.com mastercard;blackrock.com blackrock;jpmorganchase.com jpmorgan chase,jpmorganchase;hsbc.com hsbc;barclays.com barclays;siemens.com siemens;bosch.com bosch;philips.com philips;pfizer.com pfizer;merck.com merck;novartis.com novartis;medtronic.com medtronic;honeywell.com honeywell;caterpillar.com caterpillar;deere.com john deere;ge.com ge;lockheedmartin.com lockheed martin;baesystems.com bae systems;l3harris.com l3harris,l3harris technologies`;
  const sites = new Map(SITES.split(';').flatMap(entry => {
    const [,domain,names] = /^(\S+) (.+)$/.exec(entry) || [];
    return domain ? names.split(',').map(name => [name.trim(),domain.toLowerCase()]) : [];
  }));
  /** Employers in the list above are known to have an icon. */
  const listed = new Set(sites.values());
  const shared = /(?:^|\.)(?:jobbank\.gc\.ca|greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|myworkdaysite\.com|recruitee\.com|careers-page\.com|worklittle\.com|smartrecruiters\.com|workable\.com|icims\.com|jobvite\.com|bamboohr\.com|teamtailor\.com|breezy\.hr|applytojob\.com|taleo\.net|linkedin\.com|indeed\.com|oraclecloud\.com|successfactors\.(?:com|eu)|notion\.(?:so|site))$/i;
  const base = host => {
    const parts = host.toLowerCase().replace(/^www\./,'').split('.');
    const deep = /^(?:co|com|org|gov|net|ac|edu|qc|on|bc|ab|gc)$/.test(parts.at(-2) || '') && parts.at(-1).length === 2 ? 3 : 2;
    return parts.slice(-deep).join('.');
  };
  const hostOf = value => {
    try {
      const url = new URL(/^https?:/i.test(value) ? value : `https://${value}`);
      return url.hostname.includes('.') ? url.hostname : '';
    } catch { return ''; }
  };
  /** The employer's own domain, only when it is known for certain. */
  function domain(job) {
    const website = hostOf(job.site || job.company_website || '');
    if (website && !shared.test(website)) return base(website);
    const host = hostOf(job.url || '');
    if (host && !shared.test(host)) return base(host);
    const name = plain(job.company).replace(/ (?:inc|ltd|llc|limited|corp|corporation|plc|gmbh|usa|canada)$/,'');
    return sites.get(name) || sites.get(plain(String(job.company).split('(')[0])) || '';
  }

  /** The search filters that need more than words: level, kind of work and stated pay. */
  const fits = (job, filters) => !(filters.levels?.length && !levels(job.title).some(key => filters.levels.includes(key))) &&
    !(filters.cats?.length && !categories(job.title).some(key => filters.cats.includes(key))) &&
    !(filters.pay > 0 && !paysEnough(job.pay,filters.pay,filters.payPer || 'YEAR'));

  /** Everything the posting's text says, in one object. */
  function read(job, description) {
    const text = description || '';
    const code = job.countryCode || '', found = sections(text);
    // What is only nice to have does not count as asked for.
    const asked = text.split('\n').filter(line => !found.optional.has(line.trim())).join('\n');
    return {years:years(asked),education:education(asked),sponsorship:sponsorship(text),clearance:clearance(text),deadline:deadline(job,text),
      benefits:benefits(text),pay:job.pay || payIn(text,code),summary:summary(text,found)};
  }
  return {LEVELS,CATEGORIES:CATEGORIES.map(([id,name]) => [id,name]),VALUES:VALUES.map(([id,name]) => [id,name]),levels,levelFor,levelName,categories,categoryName,
    pay,payIn,payText,yearly,paysEnough,summary,years,education,schooling,sponsorship,clearance,deadline,benefits,values,valueName,domain,listed,fits,read};
})();
if (typeof module === 'object') module.exports = JobFacts;
