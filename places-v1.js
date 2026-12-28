// Places people search in: whole countries, remote work in a country, and cities with the
// other names postings use for them. Shared by the pages and the search worker. Everything
// here runs on the device. Nothing about a chosen place is sent anywhere.
const Places = (() => {
  // "Shown name|other name|other name". A posting has to name one of them and be in the country.
  const CITIES = {
    US:['New York City|New York|NYC|Manhattan|Brooklyn','San Francisco Bay Area|Bay Area|San Francisco|San Jose|Oakland|Palo Alto|Mountain View|Sunnyvale|Santa Clara|Menlo Park|Redwood City|San Mateo|Fremont|Cupertino','Los Angeles|Santa Monica|Culver City|Irvine|Burbank','Seattle|Bellevue|Redmond|Kirkland','Boston|Cambridge MA|Waltham|Burlington MA','Chicago','Washington D.C.|Washington DC|Arlington VA|McLean|Reston|Bethesda','Austin','Dallas|Fort Worth|Plano|Irving','Atlanta','Denver|Boulder','Houston','Miami|Fort Lauderdale','Philadelphia','San Diego','Phoenix|Scottsdale|Tempe','Minneapolis|Saint Paul|St Paul','Detroit|Dearborn|Ann Arbor','Raleigh-Durham|Raleigh|Durham NC|Cary','Portland','Salt Lake City|Lehi','Charlotte','Nashville','Pittsburgh','Columbus','Tampa','Orlando','Las Vegas'],
    CA:['Toronto|North York|Scarborough|Etobicoke|Greater Toronto Area|GTA','Vancouver|Burnaby|North Vancouver|Richmond BC|Surrey BC','Montreal|Laval|Saint Laurent','Ottawa|Kanata|Gatineau|Nepean','Calgary','Edmonton','Quebec City|Ville de Quebec|Quebec QC','Winnipeg','Mississauga|Brampton|Oakville','Markham|Vaughan|Richmond Hill','Waterloo Region|Waterloo|Kitchener|Cambridge ON|Guelph','Halifax|Dartmouth','Hamilton','London|London ON|London Ontario','Victoria','Saskatoon','Regina','St. John\'s|St Johns|Saint John\'s'],
    GB:['London','Manchester|Salford','Birmingham','Liverpool','Leeds','Bristol','Edinburgh','Glasgow','Cambridge','Oxford','Reading','Belfast','Cardiff'],
    AE:['Dubai','Abu Dhabi','Sharjah'], AR:['Buenos Aires','Cordoba','Rosario'],
    AT:['Vienna|Wien','Graz','Linz','Salzburg'], AU:['Sydney|North Sydney|Parramatta','Melbourne','Brisbane','Perth','Adelaide','Canberra'],
    BE:['Brussels|Bruxelles|Brussel','Antwerp|Antwerpen','Ghent|Gent','Leuven'], BR:['Sao Paulo','Rio de Janeiro','Belo Horizonte','Curitiba'],
    CH:['Zurich','Geneva|Geneve','Basel','Lausanne','Bern'], CL:['Santiago'], CO:['Bogota','Medellin'], CR:['San Jose|Heredia'],
    CZ:['Prague|Praha','Brno'], DE:['Berlin','Munich|Muenchen|Munchen','Hamburg','Frankfurt','Cologne|Koeln|Koln','Stuttgart','Dusseldorf|Duesseldorf','Leipzig'],
    DK:['Copenhagen|Kobenhavn','Aarhus'], EE:['Tallinn'], EG:['Cairo'], ES:['Madrid','Barcelona','Valencia','Malaga','Seville|Sevilla'], FI:['Helsinki|Espoo','Tampere'],
    FR:['Paris|La Defense|Boulogne Billancourt','Lyon','Toulouse','Marseille','Lille','Nantes','Bordeaux'], GR:['Athens'], HK:['Hong Kong'], HU:['Budapest'],
    IE:['Dublin','Cork','Galway','Limerick'], IL:['Tel Aviv|Herzliya|Ramat Gan','Haifa','Jerusalem'],
    IN:['Bengaluru|Bangalore','Hyderabad','Pune','Mumbai|Navi Mumbai|Thane','Delhi NCR|Delhi|New Delhi|Gurgaon|Gurugram|Noida','Chennai','Kolkata','Ahmedabad'],
    IT:['Milan|Milano','Rome|Roma','Turin|Torino','Bologna'], JP:['Tokyo','Osaka','Kyoto','Yokohama'], KE:['Nairobi'], KR:['Seoul|Seongnam'], LT:['Vilnius','Kaunas'], LU:['Luxembourg'],
    MX:['Mexico City|Ciudad de Mexico|CDMX','Guadalajara|Zapopan','Monterrey','Queretaro'], MY:['Kuala Lumpur|Petaling Jaya','Penang'], NG:['Lagos','Abuja'],
    NL:['Amsterdam|Amstelveen','Rotterdam','Utrecht','The Hague|Den Haag','Eindhoven'], NO:['Oslo','Bergen'], NZ:['Auckland','Wellington','Christchurch'],
    PH:['Metro Manila|Manila|Makati|Taguig|Quezon City|Pasig','Cebu'], PK:['Karachi','Lahore','Islamabad'], PL:['Warsaw|Warszawa','Krakow','Wroclaw','Gdansk','Poznan'], PT:['Lisbon|Lisboa','Porto'],
    RO:['Bucharest|Bucuresti','Cluj Napoca|Cluj','Iasi'], SA:['Riyadh','Jeddah'], SE:['Stockholm','Gothenburg|Goteborg','Malmo'], SG:['Singapore'], TH:['Bangkok'], TR:['Istanbul','Ankara'],
    TW:['Taipei','Hsinchu'], UA:['Kyiv|Kiev','Lviv'], VN:['Ho Chi Minh City|Ho Chi Minh','Hanoi'], ZA:['Johannesburg|Sandton','Cape Town','Pretoria|Centurion']
  };
  const cities = new Map(Object.entries(CITIES).map(([code,list]) => [code,list.map(entry => {
    const [name,...others] = entry.split('|');
    return {id:`${code}:${name}`,name,words:[...new Set([name,...others].map(JobSearch.clean))]};
  })]));
  const byId = new Map([...cities.values()].flat().map(city => [city.id,city]));
  const SHOWN = 8;
  const known = code => /^[A-Z]{2}$/.test(code) && COUNTRY_INDEX.countries.some(([id]) => id === code);
  const country = code => JobCountries.label(code);
  const short = {US:'USA',GB:'UK'};
  /** "CA", "CA:remote", "CA:Toronto", "CA:~Kelowna" (typed by hand) and "~Lisbon" are places. */
  function read(id) {
    const text = String(id || '');
    if (text.startsWith('~')) return text.length > 2 ? {id:text,code:'',typed:text.slice(1,60)} : null;
    const [,code,rest] = /^([A-Z]{2})(?::(.{1,60}))?$/.exec(text) || [];
    if (!code || !known(code)) return null;
    if (!rest) return {id:text,code};
    if (rest === 'remote') return {id:text,code,remote:true};
    if (rest.startsWith('~')) return {id:text,code,typed:rest.slice(1)};
    return byId.has(text) ? {id:text,code,city:byId.get(text)} : {id:text,code,typed:rest};
  }
  const clean = ids => [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(id => read(id)).slice(0,30);
  function label(id) {
    const place = read(id);
    if (!place) return '';
    return place.remote ? `Remote in ${short[place.code] || country(place.code)}` : place.city?.name || place.typed || country(place.code);
  }
  const long = id => {
    const place = read(id);
    return !place ? '' : place.code && (place.city || place.typed) ? `${label(id)}, ${country(place.code)}` : label(id);
  };
  /** The countries of the setup screen: home first, then the big job markets, then A to Z. */
  function groups(home = '') {
    const lead = [...new Set([home,'US','CA','GB'])].filter(code => cities.has(code));
    const rest = [...cities.keys()].filter(code => !lead.includes(code)).sort((a,b) => country(a).localeCompare(country(b),'en'));
    return [...lead,...rest].map(code => ({code,name:country(code),
      places:[{id:`${code}:remote`,label:label(`${code}:remote`),remote:true},...(cities.get(code).length > 1 ? cities.get(code).slice(0,SHOWN - 1) : []).map(city => ({id:city.id,label:city.name}))]}));
  }
  /** What a few typed letters could mean. The words themselves are always one of the answers. */
  function search(text, only = '') {
    const key = JobSearch.clean(text);
    if (!key) return [];
    const found = [];
    const rate = name => name === key ? 0 : name.startsWith(key) ? 1 : ` ${name}`.includes(` ${key}`) ? 2 : 9;
    for (const [code,list] of cities) {
      if (only && code !== only) continue;
      for (const city of list) {
        const rank = Math.min(...city.words.map(rate));
        if (rank < 9) found.push({id:city.id,label:city.name,hint:country(code),rank:rank + (code === only ? 0 : .5)});
      }
    }
    if (!only) for (const [code,,name] of COUNTRY_INDEX.countries) {
      const rank = Math.min(rate(JobSearch.clean(name)),JobCountries.resolve(text) === code ? 0 : 9);
      if (rank < 9) found.push({id:code,label:name,hint:'Country',rank},{id:`${code}:remote`,label:`Remote in ${short[code] || name}`,hint:'Remote',rank:rank + .2});
    }
    found.sort((a,b) => a.rank - b.rank || a.label.length - b.label.length);
    const typed = String(text).replace(/\s+/g,' ').trim().slice(0,58);
    if (key.length > 1 && !found.some(item => item.rank < 1)) found.push({id:only ? `${only}:~${typed}` : `~${typed}`,label:typed,hint:only ? `Anywhere in ${country(only)} that says this` : 'Postings that name this place'});
    return found.slice(0,8);
  }
  /** Ready for the search: one test for each place. */
  const compile = ids => clean(ids).map(read).map(({code,remote,city,typed}) => ({code,...(remote ? {remote} : {}),...(city || typed ? {words:city?.words || [JobSearch.clean(typed)]} : {})}));
  const codes = places => places.every(place => place.code) ? [...new Set(places.map(place => place.code))] : [];
  /** Whether a posting is in one of the places. No places means anywhere. */
  function match(job, places) {
    if (!places?.length) return true;
    let text = null;
    return places.some(({code,remote,words}) => {
      if (code && !JobCountries.matches(job,code)) return false;
      if (remote) return job.workplace === 'remote';
      if (!words) return true;
      text ??= ` ${JobSearch.clean(job.location)} `;
      return words.some(word => text.includes(` ${word} `));
    });
  }
  /** Where the applicant lives, as a place to start from. */
  function home(profile) {
    const code = JobCountries.resolve(profile?.location?.country || '') || '';
    if (!code) return [];
    const city = JobSearch.clean(profile.location?.city || '');
    const own = city && cities.get(code)?.find(item => item.words.includes(city));
    return own ? [own.id,`${code}:remote`] : [code];
  }
  return {groups,label,long,search,compile,codes,match,clean,read,home,country};
})();
