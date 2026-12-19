// The feed API recognizes only a subset of countries. Match the board location,
// including current verification results, before computing counts or batch targets.
const JobCountries = (() => {
  const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const aliases = {
    BA: ['Bosnia'], CC: ['Cocos Islands'], HM: ['Heard and McDonald Islands'],
    KN: ['Saint Kitts and Nevis'], LC: ['Saint Lucia'], VC: ['Saint Vincent and the Grenadines'],
    BL: ['Saint Barthélemy'], MF: ['Saint Martin'], PM: ['Saint Pierre and Miquelon'], SH: ['Saint Helena'],
    US: ['United States of America', 'U.S.', 'U.S.A.'],
    GB: ['UK', 'U.K.', 'Great Britain', 'Britain', 'England', 'Scotland', 'Wales', 'Northern Ireland'],
    AE: ['UAE', 'U.A.E.'], CH: ['Schweiz', 'Suisse', 'Svizzera'],
    DE: ['Deutschland'], AT: ['Österreich'], IT: ['Italia'], ES: ['España'],
    NL: ['Holland', 'Nederland'], CZ: ['Czech Republic'], TR: ['Turkey'],
    CN: ['Mainland China', 'PRC'], KR: ['Republic of Korea', 'Korea South'],
    KG: ['Kyrgyz Republic'], LA: ['Lao PDR'], MO: ['Macau'],
    VN: ['Viet Nam'], CI: ['Ivory Coast'], MM: ['Burma'], MK: ['Macedonia'],
    SZ: ['Swaziland'], CV: ['Cape Verde'], TL: ['East Timor'], VA: ['Holy See'],
    PS: ['Palestinian Territories'], CD: ['DR Congo', 'Congo Kinshasa', 'DRC'], CG: ['Congo Brazzaville'],
    BR: ['Brasil'], BE: ['België', 'Belgique'], PL: ['Polska'], FI: ['Suomi'],
    SE: ['Sverige'], DK: ['Danmark'], NO: ['Norge'], IE: ['Éire'],
    RU: ['Russian Federation'], MD: ['Republic of Moldova'], BO: ['Plurinational State of Bolivia'],
    JP: ['日本'], IN: ['Bharat'], ZA: ['RSA'], SA: ['KSA'], NZ: ['Aotearoa']
  };
  const options = COUNTRY_INDEX.countries.map(([id, three, label]) => {
    const names = [label, ...(aliases[id] || [])];
    return { id, three, label, names, find: [id, three, ...names].map(fold) };
  }).sort((a, b) => a.label.localeCompare(b.label, 'en', { sensitivity: 'base' }));
  const countries = new Map(options.map(option => [option.id, option]));
  const exact = new Map();
  const phrases = new Map();
  for (const option of options) {
    for (const name of option.find) exact.set(name, option.id);
    for (const name of option.names) phrases.set(fold(name), option.id);
  }
  const label = code => countries.get(code)?.label || 'All countries';
  const resolve = name => exact.get(fold(name)) || '';
  const cities = new Map();
  for (const [code, names] of Object.entries(COUNTRY_INDEX.cities)) {
    for (const city of names) cities.set(city, code);
  }
  const usaStates = new Set('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' '));
  const caProvinces = new Set('AB BC MB NB NL NS NT NU ON PE QC SK YT'.split(' '));
  const auStates = new Set('NSW QLD SA TAS VIC WA ACT NT'.split(' '));
  const regions = {
    CA: 'Alberta|British Columbia|Manitoba|New Brunswick|Newfoundland and Labrador|Northwest Territories|Nova Scotia|Nunavut|Ontario|Prince Edward Island|Quebec|Saskatchewan|Yukon',
    US: 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia',
    AU: 'Queensland|New South Wales|South Australia|Western Australia|Tasmania|Australian Capital Territory',
    IN: 'Gujarat|Karnataka|Maharashtra|Tamil Nadu|Telangana|Rajasthan|West Bengal|Uttar Pradesh|Haryana|Kerala|Odisha|Madhya Pradesh|Uttarakhand',
    DE: 'Bavaria|Bayern|Berlin|Hesse|Hessen|Nordrhein Westfalen'
  };
  const states = new Map();
  for (const [id, values] of Object.entries(regions)) {
    for (const item of values.split('|')) states.set(fold(item),id);
  }

  function readSegment(raw) {
    const cleaned = String(raw).replace(/\b(remote|hybrid|onsite|on-site|office|work from home|based in)\b/gi, ' ')
      .replace(/\(\s*\)/g, ' ').trim();
    const name = fold(cleaned);
    if (!name) return '';
    if (exact.has(name)) return exact.get(name);
    if (states.has(name)) return states.get(name);
    if (cities.has(name)) return cities.get(name);

    // Distinguish CA (Canada) from San Jose, CA (California) and IN (India)
    // from Indianapolis, IN. A trailing ISO code after a state is a country.
    const address = /^(.+?)(?:\s*,\s*|\s+\(?)([A-Z]{2,3})\)?(?:\s+\d{4,6})?$/.exec(cleaned);
    if (address) {
      const prefix = address[1];
      const suffix = address[2];
      const code = resolve(suffix);
      const city = cities.get(fold(prefix));
      if (code && (city === code || prefix.includes(','))) return code;
      if (code === 'IN' && (states.get(fold(prefix)) === 'IN' || /\b(?:india|bharat)\b/i.test(prefix))) return 'IN';
      if (city === 'AU' && auStates.has(suffix)) return 'AU';
      if (suffix === 'CA' && caProvinces.has(prefix.toUpperCase())) return 'CA';
      if (caProvinces.has(suffix) && (!code || city === 'CA' || !city)) return 'CA';
      if (usaStates.has(suffix) && (!code || !city || city === 'US' || city === 'CA' || suffix === 'MA' || suffix === 'CA')) return 'US';
      if (code) return code;
      if (city) return city;
    }
    if (/\batlanta[ ,]+georgia\b/i.test(cleaned)) return 'US';
    if (/\bnew (mexico|jersey)\b/i.test(cleaned) && !/\b(united kingdom|canada|uk)\b/i.test(cleaned)) return 'US';
    const parts = name.split(' ');
    for (const dict of [phrases, states, cities]) {
      for (let n = Math.min(parts.length, 6); n > 0; n--) {
        for (let i = parts.length - n; i >= 0; i--) {
          const found = dict.get(parts.slice(i, i+n).join(' '));
          if (found) return found;
        }
      }
    }
    const code = cleaned.match(/(?:^|[,(\s\-])([A-Z]{2,3})(?=$|[,\s)\-])/)?.[1];
    return code && !['ON','OR','AT','TO','AND','THE'].includes(code) ? resolve(code) : '';
  }

  function jobCodes(job) {
    const ids = new Set();
    function add(value) {
      const code = resolve(value);
      if (code) ids.add(code);
    }
    function readPlace(value) {
      if (typeof value !== 'string') return;
      if (resolve(value)) {
        add(value);
        return;
      }
      for (const piece of value.split(/\s*(?:[·;|/\n]|\s+(?:or|&)\s+)\s*/i)) {
        const part = piece.replace(/\b(remote|hybrid|onsite|on-site)\b/gi, ' ')
          .replace(/\(\s*\)/g, '').replace(/^[\s:–—-]+|[\s:–—-]+$/g,'').trim();
        const entries = part.split(/\s*(?:,|\band\b)\s*/i);
        const usAddress = entries.length === 2 && part.includes(',') && (
          (/^united states/i.test(entries[0]) && usaStates.has(entries[1])) ||
          (entries.some(place => fold(place) === 'georgia') && entries.some(place => resolve(place) === 'US'))
        );
        if (usAddress) {
          ids.add('US');
        } else if (entries.length > 1 && entries.every(entry => resolve(entry))) {
          for (const item of entries) add(item);
        } else {
          const code = readSegment(part);
          if (code) ids.add(code);
        }
      }
    }
    // Prefer structured countries from the live employer over stale feed tags.
    for (const value of job.freshness?.countries || []) add(value);
    if (!ids.size && !job.freshness?.changed) {
      for (const value of [job.countryCode, job.country, job.location?.country, job.location?.countryCode]) add(value);
      if (Array.isArray(job.locations)) {
        for (const place of job.locations) {
          if (typeof place === 'string') readPlace(place);
          else add(place?.country ?? place?.countryCode);
        }
      }
    }
    const location = typeof job.location === 'string' ? job.location : job.location?.name || '';
    const parts = location.split(/\s*[·;|/\n]\s*/);
    const addresses = parts.filter(value => value.trim() && !/^(?:remote|onsite|on-site|hybrid)$/i.test(value.trim()));
    if (!ids.size || addresses.length > 1) readPlace(location);
    for (const place of job.freshness?.otherLocations || []) readPlace(place);
    if (!ids.size && Array.isArray(job.places) && !job.freshness?.changed && !/\b(?:north|south|latin) america\b/i.test(location)) {
      for (const place of job.places) add(place);
    }
    return ids;
  }

  function matches(job, country) {
    return !country || jobCodes(job).has(country);
  }

  // Public-domain Natural Earth 1:10m map units (ne_10m_admin_0_map_units).
  // Each polygon contains [country, minX, minY, maxX, maxY, outer, ...holes].
  // Rings store a start position then deltas in ten-thousandths of a degree.
  // Browser coordinates are consumed here only. No reverse-geocoding endpoint.
  function inside(x, y, points) {
    let lastX = points[0];
    let lastY = points[1];
    let within = false;
    for (let i = 2; i < points.length; i += 2) {
      const nextX = lastX + points[i];
      const nextY = lastY + points[i+1];
      if ((lastY > y) !== (nextY > y) && x < lastX + (nextX-lastX)*(y-lastY)/(nextY-lastY)) {
        within = !within;
      }
      lastX = nextX;
      lastY = nextY;
    }
    return within;
  }
  // A simplified coastline can miss a harbor or tiny island. Only bridge
  // small gaps, using the nearest shore within about 1.5 km, never a web lookup.
  function nearestShore(map, x, y) {
    const aspect = Math.max(0.01, Math.cos(y * Math.PI / 1800000));
    const margin = 135;
    let nearest = '';
    let best = margin * margin;
    for (const [code, west, south, east, north, ...rings] of map) {
      if (y < south - margin || y > north + margin || x < west - margin / aspect || x > east + margin / aspect) continue;
      for (const ring of rings) {
        let ax = (ring[0] - x) * aspect;
        let ay = ring[1] - y;
        for (let i = 2; i < ring.length; i += 2) {
          const dx = ring[i] * aspect;
          const dy = ring[i+1];
          const length2 = dx * dx + dy * dy;
          const t = length2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2)) : 0;
          const distance2 = (ax + t * dx) ** 2 + (ay + t * dy) ** 2;
          if (distance2 < best) {
            nearest = code;
            best = distance2;
          }
          ax += dx;
          ay += dy;
        }
      }
    }
    return nearest;
  }
  function findCountry(map, longitude, latitude) {
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 90) return '';
    const x = longitude * 10000;
    const y = latitude * 10000;
    for (const area of map) {
      if (x < area[1] || x > area[3] || y < area[2] || y > area[4]) continue;
      if (inside(x, y, area[5]) && !area.slice(6).some(hole => inside(x, y, hole))) return area[0];
    }
    return nearestShore(map, x, y);
  }
  let countryMap;
  let inFlight;
  async function detect() {
    if (!navigator.geolocation || !window.isSecureContext) throw new Error('Location is not available in this browser.');
    if (inFlight) return inFlight;
    inFlight = (async () => {
      const result = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false, timeout: 10000, maximumAge: 900000
        });
      });
      if (!countryMap) {
        const response = await fetch('./country-map-v1.json', {
          credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(16000)
        });
        if (!response.ok) throw new Error('Could not load the country map.');
        countryMap = await response.json();
      }
      const id = findCountry(countryMap, result.coords.longitude, result.coords.latitude);
      if (!countries.has(id)) throw new Error('Select a country manually.');
      return id;
    })();
    try { return await inFlight; }
    finally { inFlight = null; }
  }

  const attempted = new Set();
  let attached;
  function initialize(feed, user) {
    if (!feed.countryMode) {
      const legacy = String(feed.where || feed.loc?.join('; ') || '');
      const previous = resolve(legacy);
      feed.countryMode = previous ? 'manual' : 'auto';
      feed.country = previous || resolve(user.profile?.location?.country) ||
        (user.search?.locations?.length === 1 ? resolve(user.search.locations[0]) : '');
      feed.where = previous ? '' : legacy;
      feed.loc = [];
    }
    if (!countries.has(feed.country)) feed.country = '';
  }

  function mount(feed, changed) {
    attached?.abort();
    const listeners = new AbortController();
    attached = listeners;
    const { signal } = listeners;
    const root = document.getElementById('countryPicker');
    const control = root.querySelector('#placeIn');
    const selected = root.querySelector('#countrySelected');
    const popover = root.querySelector('#countryMenu');
    const input = root.querySelector('#countrySearch');
    const list = root.querySelector('#countryList');
    const locate = root.querySelector('#detectCountry');
    const hint = root.querySelector('#countryHint');
    const owner = feed.uid;
    const valid = () => !signal.aborted && root.isConnected && feed === S.feed && owner === S.userId;
    let version = 0;
    let finding = false;
    let activeIndex = -1;
    let visible = [];

    function update() {
      const name = label(feed.country);
      selected.textContent = finding ? 'Locating…' : name;
      control.title = feed.countryMode === 'auto' && feed.country ? `Default country: ${name}` : name;
      control.setAttribute('aria-label', `Job country: ${name}`);
      locate.textContent = finding ? 'Detecting country…' : 'Use my location';
      locate.disabled = finding;
    }
    function emphasize(index, scroll = true) {
      list.querySelector('.highlight')?.classList.remove('highlight');
      if (!visible.length || index < 0) {
        activeIndex = -1;
        input.removeAttribute('aria-activedescendant');
        return;
      }
      activeIndex = Math.min(index, visible.length - 1);
      const row = list.children[activeIndex];
      row.classList.add('highlight');
      input.setAttribute('aria-activedescendant', row.id);
      if (scroll) row.scrollIntoView({ block: 'nearest' });
    }
    function drawList() {
      const needle = fold(input.value);
      visible = [{id:'',label:'All countries',find:['all countries','anywhere']}, ...options]
        .filter(item => !needle || item.find.some(val => val.includes(needle)));
      if (needle) {
        const rank = option => option.find.includes(needle) ? 0 : option.find.some(key => key.startsWith(needle)) ? 1 : 2;
        visible.sort((a, b) => rank(a) - rank(b));
      }
      const nodes = visible.map((option, index) => {
        const row = document.createElement('div');
        row.id = `jobCountry-${option.id || 'all'}`;
        row.setAttribute('role','option');
        row.setAttribute('aria-selected', String(option.id === feed.country));
        row.dataset.index = String(index);
        row.dataset.country = option.id;
        const name = document.createElement('span');
        name.textContent = option.label;
        const suffix = document.createElement('span');
        suffix.textContent = option.id === feed.country ? '✓' : option.id;
        suffix.setAttribute('aria-hidden','true');
        row.append(name, suffix);
        return row;
      });
      list.replaceChildren(...nodes);
      if (!visible.length) {
        const message = document.createElement('div');
        message.className = 'country-empty';
        message.textContent = 'No countries found';
        list.append(message);
      }
      list.scrollTop = 0;
      emphasize(needle ? 0 : -1, false);
    }
    function close(focus = false) {
      popover.hidden = true;
      control.setAttribute('aria-expanded', 'false');
      input.setAttribute('aria-expanded', 'false');
      if (focus) control.focus({ preventScroll:true });
    }
    function open() {
      popover.hidden = false;
      control.setAttribute('aria-expanded', 'true');
      input.setAttribute('aria-expanded', 'true');
      input.value = '';
      drawList();
      popover.style.transform = '';
      const box = popover.getBoundingClientRect();
      const delta = Math.max(8 - box.left, Math.min(0, innerWidth - box.right - 8));
      popover.style.transform = `translateX(${delta}px)`;
      input.focus({ preventScroll:true });
      if (box.bottom > innerHeight - 8) root.scrollIntoView({block:'start'});
    }
    function choose(code, mode, manual) {
      version++;
      const different = code !== feed.country;
      feed.country = code;
      feed.countryMode = mode;
      if (different || manual) {
        feed.where = '';
        const city = document.getElementById('cityFilter');
        if (city) city.value = '';
      }
      finding = false;
      hint.textContent = '';
      if (manual) close(true);
      else if (!popover.hidden) drawList();
      update();
      changed(code, manual, different);
    }
    async function locateDevice(manual) {
      const sequence = ++version;
      finding = true;
      attempted.add(owner);
      hint.textContent = '';
      update();
      try {
        const id = await detect();
        if (!valid() || sequence !== version) return;
        choose(id, 'auto', manual);
      } catch {
        if (!valid() || sequence !== version) return;
        finding = false;
        update();
        hint.textContent = 'Location unavailable. Choose a country below.';
        if (manual) input.focus();
      }
    }
    function selectIndex(index) {
      if (visible[index]) choose(visible[index].id, 'manual', true);
    }
    control.onclick = () => popover.hidden ? open() : close(true);
    control.onkeydown = event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        open();
        emphasize(Math.max(0,visible.findIndex(item => item.id === feed.country)));
      }
    };
    locate.onclick = () => locateDevice(true);
    input.oninput = drawList;
    input.onkeydown = event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (activeIndex >= 0) selectIndex(activeIndex);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        emphasize(activeIndex < 0 ? 0 : Math.max(0,activeIndex + direction));
      }
    };
    list.onclick = event => {
      const row = event.target.closest('[data-index]');
      if (row) selectIndex(Number(row.dataset.index));
    };
    root.onkeydown = event => {
      if (event.key !== 'Escape' || popover.hidden) return;
      event.stopPropagation();
      event.preventDefault();
      close(true);
    };
    root.onfocusout = event => {
      if (event.relatedTarget && !root.contains(event.relatedTarget)) close();
    };
    document.addEventListener('pointerdown', event => {
      if (!root.contains(event.target)) close();
    }, {signal});
    update();
    if (feed.countryMode === 'auto' && (inFlight || !attempted.has(owner))) locateDevice(false);
  }
  return { initialize, mount, matches, label, resolve, findCountry, jobCodes };
})();
