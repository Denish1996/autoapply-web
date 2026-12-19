// Local-only field suggestions. The user reviews changes before they are saved.
const ProfileReader = (() => {
  const PROVINCES = { ON: "Ontario", QC: "Quebec", BC: "British Columbia", AB: "Alberta", MB: "Manitoba", SK: "Saskatchewan", NS: "Nova Scotia", NB: "New Brunswick", NL: "Newfoundland and Labrador", PE: "Prince Edward Island", YT: "Yukon", NT: "Northwest Territories", NU: "Nunavut" };
  const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia" };
  const COUNTRIES = ["Canada", "United States", "USA", "United Kingdom", "UK", "India", "Australia", "Germany", "Ireland", "Netherlands", "France", "Singapore", "United Arab Emirates", "New Zealand"];
  const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
  const DATE = `(?:${MONTH}\\s*\\d{4}|\\d{1,2}/\\d{4}|\\d{4})`;
  const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to)\\s*(${DATE}|present|current|now|today)`, "i");
  const SKILLS = ["ServiceNow", "CMDB", "ITOM", "ITSM", "ITAM", "SAM", "HAM", "CSDM", "Discovery", "Service Mapping", "ITIL", "JavaScript", "TypeScript", "Python", "Java", "Kotlin", "Swift", "C#", "C++", "Go", "Ruby", "PHP", "SQL", "PostgreSQL", "MySQL", "MongoDB", "React", "Angular", "Vue", "Node.js", "Express", "Django", "Flask", "Spring", ".NET", "Android", "iOS", "AWS", "Azure", "GCP", "Docker", "Kubernetes", "Terraform", "Linux", "Git", "REST", "GraphQL", "Power BI", "Tableau", "Excel", "VBA", "Salesforce", "SAP", "Jira", "Confluence", "Agile", "Scrum", "Figma", "Machine Learning", "Data Analysis", "Project Management", "Business Analysis", "QuickBooks", "Customer Service", "Accounting", "Marketing", "SEO"];

  const titleCase = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  // "S r. Configur at i on Anal ys t" (letter-spaced PDFs) -> best effort: drop spaces inside broken words
  const unspace = (s) => s.replace(/\b(\w{1,3}) (?=\w{1,3}\b)/g, (m, a) => a).replace(/\s{2,}/g, " ");
  function yearOf(d) {
    if (/present|current|now|today/i.test(d)) return new Date().getFullYear() + new Date().getMonth() / 12;
    const y = Number(d.match(/\d{4}/)?.[0]);
    const m = d.match(new RegExp(MONTH, "i"))?.[0]?.slice(0, 3).toLowerCase();
    const mi = m ? ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m) : 0;
    return y + Math.max(0, mi) / 12;
  }

  // Words that make a line a job title (and not a project, a client or a sentence).
  const ROLE = /\b(engineer|developer|programmer|analyst|manager|consultant|specialist|coordinator|administrator|admin|architect|scientist|designer|lead|director|associate|intern|officer|technician|assistant|representative|accountant|advisor|adviser|tester|head|vp|president|clerk|agent|nurse|teacher|instructor|operator|owner|founder|strategist|writer|editor|researcher|supervisor|partner|executive|controller|auditor|recruiter|planner|buyer|coach|trainer|tutor|cashier|associate|support|devops|sre|qa|staff|principal)\b/i;
  const NOT_A_JOB = /^(project|projects|client|clients|customer|environment|technologies|tech stack|tools|course|thesis|award|certification)s?\s*[:|–—-]/i;
  const SECTION_HEAD = /^(work |professional |relevant |employment )?(experience|employment|work history|career history|projects?|personal projects|academic projects|education|certifications?|skills|technical skills|summary|profile|awards|publications|volunteer(ing)?|activities|interests|references|languages|courses|training)\b[:\s]*$/i;
  const cleanLabel = (s) => String(s).replace(/^(title|role|position|designation)\s*:\s*/i, "").trim();
  const looksLikeTitle = (s) => !!s && s.length <= 80 && !NOT_A_JOB.test(s) && ROLE.test(s) && !/[.!?]$/.test(s) && s.split(/\s+/).length <= 10;

  /**
   * A job title as a search term that job postings actually use: no seniority, no brackets, and for long or combined
   * titles ("Senior Python GenAI / AI Engineer") the short role at the end ("AI Engineer").
   */
  function searchableTitle(title) {
    const t = String(title ?? "").replace(/\s*\(.*?\)\s*/g, " ").replace(/\b(senior|junior|sr|jr|snr|intermediate|entry[- ]level)\b\.?\s*/gi, "").replace(/\s+co-?op$/i, "").replace(/\s+/g, " ").trim();
    const parts = t.split(/\s*[\/,&]\s*|\s+and\s+/i).filter((p) => ROLE.test(p));
    let best = (parts.at(-1) ?? t).trim();
    const words = best.split(" ");
    const roleAt = words.findLastIndex((w) => ROLE.test(w));
    if (roleAt >= 0) best = words.slice(Math.max(0, roleAt - 2), roleAt + 1).join(" ");
    return best.length >= 3 ? best : "";
  }

  /** For each line: "work" (inside an experience section, or before any section heading) or "other" (projects, education…). */
  function sectionOf(lines) {
    let cur = "work";
    return lines.map((l) => {
      const h = l.replace(/[:\s]+$/, "");
      // projects/volunteering hold dated lines that are not jobs; education, skills, languages… are often a side column
      // that two-column PDFs interleave with the job list, so a clear "Title  Mon YYYY – Mon YYYY" line there still counts
      if (h.length <= 40 && SECTION_HEAD.test(h)) cur = /experience|employment|history/i.test(h) ? "work" : /project|volunteer|activit|publication|award/i.test(h) ? "other" : "side";
      return cur;
    });
  }

  /** Profile fields a resume shows. Returns { profile (partial), found: [labels], targetTitles }. */
  /** "Master of Electrical…" → "Master's Degree": the level job sites list in their degree drop-downs. */
  function degreeLevel(degree) {
    const d = String(degree ?? "");
    if (/\b(ph\.?\s?d|doctor)/i.test(d)) return "Doctorate";
    if (/\b(master|m\.?\s?sc|mba|m\.?\s?eng|m\.?\s?tech|m\.?\s?s\.|m\.?\s?a\.)/i.test(d)) return "Master's Degree";
    if (/\b(bachelor|b\.?\s?sc|b\.?\s?eng|b\.?\s?tech|b\.?\s?e\.|b\.?\s?a\.|b\.?\s?com|b\.?\s?s\.)/i.test(d)) return "Bachelor's Degree";
    if (/\bassociate/i.test(d)) return "Associate's Degree";
    if (/diploma|certificate|post-?graduate/i.test(d)) return "Diploma";
    return null;
  }

  function profileFromResume(text) {
    // letter-spaced PDFs break words ("C urrent", "A pr 2023"): mend the words dates need; drop markdown marks
    const MEND = ["current", "present", "january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december", "sept", "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    let t = String(text ?? "").replace(/\*\*|__/g, "").replace(/^\*|\*$/gm, "").replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$2");
    for (const w of MEND) t = t.replace(new RegExp(`\\b${w.split("").join("\\s?")}\\b`, "gi"), (m) => m.replace(/\s/g, ""));
    const lines = t.split(/\r?\n/).map((s) => s.replace(/^#+\s*/, "").trim()).filter(Boolean);
    const p = { location: {}, links: {}, education: {} };
    const found = [];

    const email = t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0];
    if (email) { p.email = email.toLowerCase(); found.push("email"); }
    const phone = t.match(/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/)?.[0];
    if (phone) { p.phone = phone.trim(); found.push("phone"); }
    const li = t.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[\w%-]+\/?/i)?.[0];
    if (li) { p.links.linkedin = li.startsWith("http") ? li : `https://${li}`; found.push("LinkedIn"); }
    const gh = t.match(/(?:https?:\/\/)?github\.com\/[\w-]+/i)?.[0];
    if (gh) { p.links.github = gh.startsWith("http") ? gh : `https://${gh}`; found.push("GitHub"); }

    // name: the first short line of words (before contact details)
    const nameLine = lines.slice(0, 5).find((l) => !/@|\d{3}|http|linkedin|resume|curriculum/i.test(l) && /^[A-Za-zÀ-ÿ'’. -]{3,40}$/.test(l) && l.split(/\s+/).length <= 4);
    if (nameLine) {
      const parts = (nameLine === nameLine.toUpperCase() ? titleCase(nameLine) : nameLine).split(/\s+/);
      p.firstName = parts[0]; p.lastName = parts.slice(1).join(" "); found.push("name");
    } else {
      // glued first line like "DenishKakadiya": split on the capital
      const glued = lines[0]?.match(/^([A-Z][a-z]+)([A-Z][a-z]+)$/);
      if (glued) { p.firstName = glued[1]; p.lastName = glued[2]; found.push("name"); }
    }

    // location: in the first lines, "City, ON", "City, Province, Country", "ON, Canada", "Austin, TX"
    const head = lines.slice(0, 6).join(" ");
    const cityRe = /([A-Z][A-Za-zÀ-ÿ.' -]{1,30}),\s*([A-Z]{2})\b(?:,?\s*(Canada|USA|United States))?/;
    const m1 = lines.slice(0, 6).map((l) => l.match(cityRe)).find((m) => m && (PROVINCES[m[2]] || STATES[m[2]])); // per line, so the name line can't join in
    const m2 = head.match(/\b([A-Z]{2}),?\s*(Canada|USA|United States)\b/);
    const country = COUNTRIES.find((c) => new RegExp(`\\b${c}\\b`).test(head));
    if (m1 && (PROVINCES[m1[2]] || STATES[m1[2]])) {
      const city = m1[1].split(/[·|•]/).pop().trim();
      if (city && !/linkedin|http/i.test(city)) p.location.city = city;
      p.location.state = PROVINCES[m1[2]] ?? STATES[m1[2]];
      p.location.country = PROVINCES[m1[2]] ? "Canada" : "United States";
    } else if (m2 && (PROVINCES[m2[1]] || STATES[m2[1]])) {
      p.location.state = PROVINCES[m2[1]] ?? STATES[m2[1]];
      p.location.country = PROVINCES[m2[1]] ? "Canada" : "United States";
    } else if (country) {
      // "Mumbai, India – 400051"
      const cm = lines.slice(0, 6).map((l) => l.match(new RegExp(`([A-Z][A-Za-z.' -]{1,30}),\\s*${country}\\b`))).find(Boolean);
      const city = cm?.[1].split(/[·|•]|\s{2,}|\S+\.\S+/).pop().trim();
      if (city && !/linkedin|github|http|www/i.test(city)) p.location.city = city;
      p.location.country = /^(USA|United States)$/.test(country) ? "United States" : country === "UK" ? "United Kingdom" : country;
    }
    if (p.location.country) found.push(p.location.city ? "city" : "country");

    // experience: date ranges; the line with the most recent range and the next title-like line.
    // Only inside the work-experience part: project, education and volunteer sections also have dates, and a project
    // name ("Project: VeritasAI – …") is not a job title.
    const section = sectionOf(lines);
    const jobs = [];
    lines.forEach((l, i) => {
      const r = l.match(RANGE);
      if (!r || section[i] === "other" || (section[i] === "side" && !looksLikeTitle(cleanLabel(l.replace(RANGE, "")))) || /(college|university|school|institute|bachelor|master|diploma|certificate)/i.test(l + " " + (lines[i + 1] ?? ""))) return;
      const rest = cleanLabel(l.replace(RANGE, "").replace(/^[\s|•·,–—()*-]+|[\s|•·,–—()*-]+$/g, "").trim());
      if (NOT_A_JOB.test(rest)) return; // "Project: …", "Client: …" lines are details of the job above, not a new job
      const parts = (x) => x.split(/\s+(?:—|–|\||@|at)\s+|\s+-\s+/);
      let title = null, comp = rest;
      const prev = cleanLabel(lines[i - 1] ?? "");
      if (!rest && lines[i - 1]) { const pp = parts(prev); title = pp[0]; comp = pp[1] ?? ""; } // "Title — Company" then a dates-only line
      else if (parts(rest).length === 2 && !/^(royal|bank|the)\b/i.test(rest)) {
        [title, comp] = parts(rest); // "Title — Company  dates"
        // …unless that "company" is a department and the line above is the employer ("Marsh McLennan Mumbai, IND")
        if ((comp.length <= 12 || /&/.test(comp)) && /^[A-Z][\w&.,' -]{1,60}$/.test(prev) && !looksLikeTitle(prev) && !SECTION_HEAD.test(prev) && !prev.match(RANGE)) {
          title = `${title} – ${comp}`; comp = prev.replace(/\s+[A-Z][a-z]+,\s*[A-Z]{2,3}$/, "").trim();
        }
      }
      else if (looksLikeTitle(rest)) { title = rest; comp = prev && !prev.match(RANGE) && !/^[•\-*●]/.test(prev) && !SECTION_HEAD.test(prev) ? prev.replace(/^(client|company|employer)\s*:\s*/i, "").replace(/\s+[A-Z][a-z]+,\s*[A-Z][A-Za-z]+$/, "").trim() : ""; } // "Company City, ON" then "Title  dates"
      else if (lines[i + 1] && !lines[i + 1].match(RANGE) && !/^[•\-*●]/.test(lines[i + 1]) && lines[i + 1].length < 70) title = cleanLabel(lines[i + 1]); // "Company  dates" then the title
      if (title && !looksLikeTitle(title)) { if (looksLikeTitle(comp)) [title, comp] = [comp, title]; else title = null; }
      jobs.push({ company: unspace(comp), title: title ? unspace(title) : null, from: yearOf(r[1]), to: yearOf(r[2]), current: /present|current|now|today/i.test(r[2]) });
    });
    if (jobs.length) {
      const cur = jobs.find((j) => j.current) ?? jobs.sort((a, b) => b.to - a.to)[0];
      if (cur.company) { p.currentCompany = cur.company.replace(/\s*[–—-]\s*\w+$/, (m) => (m.length < 8 ? "" : m)).trim() || cur.company; found.push("current employer"); }
      if (cur.title) { p.currentTitle = cur.title; found.push("current title"); }
      const first = Math.min(...jobs.map((j) => j.from)), last = Math.max(...jobs.map((j) => j.to));
      const years = Math.round(last - first);
      if (years >= 0 && years < 50) { p.yearsExperience = years; found.push("years of experience"); }
    }

    // education: highest degree line, then the school, field of study and graduation year around it
    const eduStart = lines.findIndex((l) => /^education\b/i.test(l));
    const isEdu = (i) => eduStart >= 0 ? i > eduStart : true;
    const DEG = [/\b(ph\.?\s?d|doctor(ate)?)\b/i, /\b(master'?s?|m\.?\s?sc|mba|m\.?\s?eng|m\.?\s?tech|m\.?\s?s\.|m\.?\s?a\.)\b/i, /\b(bachelor'?s?|b\.?\s?sc|b\.?\s?eng|b\.?\s?tech|b\.?\s?e\.|b\.?\s?a\.|b\.?\s?com|b\.?\s?s\.)/i, /\b(diploma|graduate certificate|post-?graduate|associate)/i];
    let degIdx = -1;
    for (const re of DEG) { degIdx = lines.findIndex((l, i) => isEdu(i) && re.test(l) && l.length < 160 && !/^[•\-*●]/.test(l)); if (degIdx >= 0) break; }
    if (degIdx < 0) for (const re of DEG) { degIdx = lines.findIndex((l) => re.test(l) && l.length < 120 && !/^[•\-*●]/.test(l)); if (degIdx >= 0) break; }
    if (degIdx >= 0) {
      // two-column PDFs wrap: "Bachelor of Engineering in" / "E&TC from Mumbai" / "University," / "July 2013 – May 2017"
      let degLine = lines[degIdx];
      if (/\b(in|of|from|at|and|&)$|,$/i.test(degLine)) {
        for (let k = 1; k <= 4 && lines[degIdx + k] && !SECTION_HEAD.test(lines[degIdx + k]) && lines[degIdx + k].length < 60; k++) {
          degLine = `${degLine} ${lines[degIdx + k]}`;
          if (RANGE.test(lines[degIdx + k])) break; // the dates close the entry
        }
      }
      const SCHOOL = /(university|college|institute|school|polytechnic|academy|iit\b|nit\b)/i;
      const [deg, sch] = degLine.replace(RANGE, "").replace(/\s{2,}/g, " ").trim().split(/\s+(?:—|–|\||,|@|at|from)\s+|\s*\|\s*/);
      p.education.degree = deg.replace(/[|,–—-]+$/, "").trim();
      if (sch && SCHOOL.test(sch)) p.education.school = sch.replace(RANGE, "").replace(/\d{4}.*$/, "").replace(/[\s,|–—-]+$/, "").trim();
      let schoolIdx = -1;
      // the school may sit a line or two above or below ("University of X" / "2004 - 2009" / "Bachelor's …")
      if (!p.education.school) {
        for (const d of [-1, 1, -2, 2, -3]) {
          const l = lines[degIdx + d];
          if (!l || SECTION_HEAD.test(l) || (d < 0 && eduStart >= 0 && degIdx + d <= eduStart)) continue;
          if (SCHOOL.test(l) && !DEG.some((re) => re.test(l))) { schoolIdx = degIdx + d; p.education.school = l.replace(RANGE, "").replace(/\b(19|20)\d{2}\b.*$/, "").replace(/[|,–—-]\s*$/, "").replace(/\s{2,}/g, " ").trim(); break; }
        }
      }
      // field: "… in Computer Science", "(Information Technology)", or "Master of Electrical and Computer Engineering"
      const GENERIC = /^(science|arts|engineering|technology|commerce|business administration|applied science|laws?|education|fine arts|philosophy)$/i;
      const field = p.education.degree.match(/\(([^)]+)\)/)?.[1] ?? p.education.degree.match(/\bin\s+([A-Z][\w &,/-]+)/)?.[1]
        ?? p.education.degree.match(/\bof\s+([A-Z][\w &,/-]+)/)?.[1];
      if (field && !GENERIC.test(field.trim())) p.education.field = field.replace(/\s*\(.*$/, "").trim();
      // graduation: the end of the date range on the degree line or right next to it (not an ongoing "present")
      for (const l of [degLine, lines[schoolIdx], lines[degIdx + 1], lines[degIdx - 1]]) {
        if (!l) continue;
        const r = l.match(RANGE);
        if (r && !/present|current|now|today/i.test(r[2])) { p.education.graduationYear = String(Math.floor(yearOf(r[2]))); break; }
        const y = l === degLine || /^\W*(\w+\.?\s*)?(19|20)\d{2}\W*$/.test(l) ? l.match(/\b(19|20)\d{2}\b(?!.*\b(19|20)\d{2}\b)/)?.[0] : null;
        if (y) { p.education.graduationYear = y; break; }
      }
      p.education.level = degreeLevel(p.education.degree);
      found.push("education");
    }

    const flat = t.replace(/\s+/g, " "), squashed = t.replace(/\s+/g, "").toLowerCase(); // squashed: letter-spaced PDFs
    const skills = SKILLS.filter((s) => new RegExp(`(^|[^\\w])${s.replace(/[.+#]/g, "\\$&")}([^\\w]|$)`, "i").test(flat) || (s.length >= 5 && squashed.includes(s.replace(/\s+/g, "").toLowerCase())));
    if (skills.length) { p.skills = skills.slice(0, 20); found.push(`${skills.length} skills`); }

    // jobs to look for: the current title, plus earlier titles that look like the same line of work
    const targetTitles = [...new Set(jobs.map((j) => j.title).filter(looksLikeTitle).filter((s) => jobs.length < 2 || !/\b(intern|internship|co-?op|student|trainee)\b/i.test(s)).map(searchableTitle).filter(Boolean))].slice(0, 3);
    return { profile: p, found, targetTitles };
  }


  async function pdfText(file) {
    const pdf = await import('./vendor/pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs',location.href).href;
    const loader = pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),
      isEvalSupported:false, useSystemFonts:false, disableFontFace:true, verbosity:0});
    try {
      const doc = await loader.promise;
      const rows = [];
      for (let index=1; index<=Math.min(doc.numPages,12); index++) {
        const page = await doc.getPage(index);
        const {items} = await page.getTextContent();
        let y;
        let line = '';
        for (const token of items) {
          const top = token.transform?.[5];
          if (y != null && top != null && Math.abs(top-y)>2) {
            rows.push(line);
            line = '';
          }
          y = top;
          line += token.str || '';
          if (token.hasEOL) { rows.push(line); line = ''; y = null; }
        }
        rows.push(line);
        page.cleanup();
      }
      return rows.join('\n');
    } finally { await loader.destroy(); }
  }
  async function wordText(file) {
    const archive = await JSZip.loadAsync(await file.arrayBuffer());
    const entry = archive.file('word/document.xml');
    if (!entry || !(entry._data?.uncompressedSize <= 5000000)) throw new Error('Invalid or too large document.');
    const xml = await entry.async('string');
    if (/<!DOCTYPE/i.test(xml)) throw new Error('Unsupported document.');
    const body = new DOMParser().parseFromString(xml,'application/xml');
    return Array.from(body.getElementsByTagNameNS('*','p'),paragraph=>paragraph.textContent).join('\n');
  }
  async function suggest(file) {
    const pdf = /\.pdf$/i.test(file.name);
    if (!file.size || file.size > 20*1024*1024 || !/\.(?:docx|pdf)$/i.test(file.name)) {
      throw new Error('Select a PDF or Word résumé up to 20 MB.');
    }
    const bytes = new Uint8Array(await file.slice(0,5).arrayBuffer());
    const prefix = String.fromCharCode(...bytes);
    if (pdf ? prefix !== '%PDF-' : !prefix.startsWith('PK')) throw new Error('The file does not match its format. Choose another résumé.');
    const text = await (pdf ? pdfText(file) : wordText(file)).catch(()=> '');
    if (!text.trim()) return {profile:{},targetTitles:[],found:[]};
    return profileFromResume(text.slice(0,60000));
  }
  return {suggest,profileFromResume};
})();
