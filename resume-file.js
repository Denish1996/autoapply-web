// Lays out a résumé once and writes that layout as a PDF, as a picture for the preview and,
// on request, as a Word file. The PDF holds real text in reading order in one column, which
// employers' systems can read. Everything happens in this browser.
const ResumeFile = (() => {
  const word = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const sizes = {letter:[612,792],a4:[595.28,841.89]};
  // Letter widths of Helvetica and Helvetica Bold for the 224 characters a simple PDF font has.
  const widths = ['7q7q9vfgfgopij5b9999atg87q997q7qfgfgfgfgfgfgfgfgfgfg7q7qg8g8g8fgs7ijijk2k2ijgzlmk27qdwijfgn5k2lmijlmk2ijgzk2ijq8ijijgz7q7q7qd1fg99fgfgdwfgfg7qfgfg6666dw66n5fgfgfgfg99dw7qfgdwk2dwdwdw9a789ag89qfg9q66fg99rsfgfg99rsij99rs9qgz9q9q666699999qfgrs99rsdw99q89qdwij7q99fgfgfgfg78fg99khaafgg899kh99b4g8999999fgex7q9999a5fgn6n6n6gzijijijijijijrsk2ijijijij7q7q7q7qk2k2lmlmlmlmlmg8lmk2k2k2k2ijijgzfgfgfgfgfgfgopdwfgfgfgfg7q7q7q7qfgfgfgfgfgfgfgg8gzfgfgfgfgdwfgdw','7q99d6fgfgopk26m9999atg87q997q7qfgfgfgfgfgfgfgfgfgfg9999g8g8g8gzr3k2k2k2k2ijgzlmk27qfgk2gzn5k2lmijlmk2ijgzk2ijq8ijijgz997q99g8fg99fggzfggzfg99gzgz7q7qfg7qopgzgzgzgzatfg99gzfglmfgfgdwat7satg89qfg9q7qfgdwrsfgfg99rsij99rs9qgz9q9q7q7qdwdw9qfgrs99rsfg99q89qdwij7q99fgfgfgfg7sfg99khaafgg899kh99b4g8999999gzfg7q9999a5fgn6n6n6gzk2k2k2k2k2k2rsk2ijijijij7q7q7q7qk2k2lmlmlmlmlmg8lmk2k2k2k2ijijgzfgfgfgfgfgfgopfgfgfgfgfg7q7q7q7qgzgzgzgzgzgzgzg8gzgzgzgzgzfggzfg'].map(text => Array.from({length:224},(_,i) => parseInt(text.slice(i * 2,i * 2 + 2),36)));
  const upper = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
  const swaps = {'→':'->','⇒':'=>','≥':'>=','≤':'<=','≈':'~','₹':'Rs. ','✓':'-','✔':'-','●':'•','▪':'•','■':'•','◦':'•','‣':'•','‑':'-','‐':'-','−':'-','‒':'–','―':'—','⁄':'/','│':'|','′':"'",'″':'"','ﬁ':'fi','ﬂ':'fl'};
  const plain = text => String(text ?? '').normalize('NFC').replace(/[→⇒≥≤≈₹✓✔●▪■◦‣‑‐−‒―⁄│′″ﬁﬂ]/g,sign => swaps[sign]).replace(/[\u2000-\u200a\u202f\u00a0\t]/g,' ').replace(/[\u200b-\u200f\ufeff\u00ad]/g,'');
  function code(letter) {
    const at = letter.codePointAt(0);
    if (at >= 32 && at < 127 || at >= 160 && at < 256) return at;
    const extra = upper.indexOf(letter);
    return extra >= 0 && at > 255 ? 128 + extra : -1;
  }
  const measure = (text, size, bold = false) => {
    let sum = 0;
    for (const letter of text) sum += widths[bold ? 1 : 0][Math.max(0,code(letter) - 32)] || 556;
    return sum * size / 1000;
  };
  /** Whether the PDF fonts have every letter. Names in other alphabets go into a Word file. */
  function writable({contact, sections}) {
    const texts = [contact.name,contact.headline,...contact.line.map(item => item.text),...sections.flatMap(section => [section.title,...(section.points || []).map(point => point.text),
      ...(section.entries || []).flatMap(entry => [entry.title,entry.place,entry.dates,...entry.points.map(point => point.text)])])];
    return texts.every(text => [...plain(text)].every(letter => code(letter) >= 0));
  }
  function wrap(text, size, bold, full, inset = 0) {
    const lines = [];
    let line = '', width = full - inset;
    for (let part of plain(text).trim().split(/ +/)) {
      while (measure(part,size,bold) > full) {
        // A web address longer than the line.
        let cut = part.length - 1;
        while (cut > 1 && measure(part.slice(0,cut),size,bold) > full) cut--;
        if (line) lines.push(line);
        lines.push(part.slice(0,cut));
        width = full;
        [line,part] = ['',part.slice(cut)];
      }
      const next = line ? `${line} ${part}` : part;
      if (measure(next,size,bold) > width) {
        lines.push(line);
        line = part;
        width = full;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  /** Every piece of text with its place on the page. */
  function layout({contact, sections}, {paper = 'letter', scale = 1} = {}) {
    const [wide,high] = sizes[paper];
    const side = 54, top = 50, foot = 46;
    const width = wide - side * 2;
    const pages = [{items:[],rules:[],width:wide,height:high}];
    let y = top;
    const base = 10 * scale, lead = 13.3 * scale;
    const put = (text, x, size, extra = {}) => pages.at(-1).items.push({text,x,y,size,width:measure(text,size,extra.bold),...extra});
    const left = () => high - foot - y;
    const turn = () => {
      pages.push({items:[],rules:[],width:wide,height:high});
      y = top;
    };
    const need = height => { if (left() < height && y > top) turn(); };
    const paragraph = (text, {x = side, size = base, step = lead, bold = false, indent = 0, bullet = false, name = ''} = {}) => {
      // A bold name in front, as in "Tools: Excel, SQL".
      const before = name ? measure(`${plain(name)}: `,size,true) : 0;
      const lines = wrap(text,size,bold,width - (x - side) - indent,before);
      // Two lines of the same point stay together.
      need(step * Math.min(lines.length,lines.length === 3 ? 3 : 2));
      lines.forEach((line,i) => {
        need(step);
        y += step;
        if (bullet && !i) put('•',x,size);
        if (name && !i) put(`${plain(name)}: `,x,size,{bold:true});
        if (line) put(line,x + indent + (i ? 0 : before),size,{bold});
      });
    };
    y += 14 * scale;
    put(plain(contact.name),side,20 * scale,{bold:true});
    if (contact.headline) {
      y += 16 * scale;
      put(plain(contact.headline),side,11.5 * scale,{gray:true});
    }
    // Contact details, broken between two of them and never inside one.
    y += 4 * scale;
    const small = 9.5 * scale, gap = measure(' | ',small);
    let x = 0;
    contact.line.forEach(({text,url},i) => {
      const own = plain(text), size = measure(own,small);
      if (!i || x + gap + size > side + width) {
        y += 12.5 * scale;
        x = side;
      } else {
        put(' | ',x,small,{gray:true});
        x += gap;
      }
      put(own,x,small,{url});
      x += size;
    });
    y += 3 * scale;
    const heading = (title, next) => {
      need(lead * 1.9 + next);
      y += 20 * scale;
      put(plain(title).toUpperCase(),side,10.5 * scale,{bold:true});
      pages.at(-1).rules.push({x:side,y:y + 4 * scale,width});
      y += 4.5 * scale;
    };
    for (const section of sections) {
      if (section.entries) section.entries.forEach((entry,i) => {
        const ahead = lead * (entry.place ? 2 : 1) + (entry.points.length ? lead * 2 : 0);
        if (!i) heading(section.title,ahead);
        else {
          y += 5 * scale;
          need(ahead);
        }
        const when = plain(entry.dates), space = measure(when,base);
        const title = wrap(entry.title || entry.place,10.5 * scale,true,width - space - 14);
        title.forEach((line,n) => {
          y += n ? lead : lead + 1.5 * scale;
          put(line,side,10.5 * scale,{bold:true});
          if (!n && when) put(when,side + width - space,base,{gray:true});
        });
        if (entry.title && entry.place) for (const line of wrap(entry.place,base,false,width)) {
          y += lead;
          put(line,side,base,{gray:true,url:entry.url});
        }
        if (entry.points.length) y += 1.5 * scale;
        for (const point of entry.points) paragraph(point.text,{x:side + 4,indent:10,bullet:true});
      });
      else if (section.kind === 'words') {
        heading(section.title,lead);
        for (const line of section.lines || [{title:'',text:section.points.map(point => point.text).join(', ')}]) paragraph(line.text,{name:line.title});
      } else {
        heading(section.title,lead * 2);
        const list = section.kind === 'points' && section.points.length > 1;
        for (const point of section.points) paragraph(point.text,list ? {x:side + 4,indent:10,bullet:true} : {});
      }
    }
    // How much of the last page is used, from 0 to 1.
    pages.forEach((page,i) => { page.bottom = i < pages.length - 1 ? 1 : (y - top) / (high - top - foot); });
    return pages;
  }

  // ---- PDF ----
  const number = value => String(Math.round(value * 100) / 100);
  const literal = text => `(${[...text].map(letter => {
    const at = code(letter);
    return at < 0 ? '?' : '()\\'.includes(letter) ? `\\${letter}` : String.fromCharCode(at);
  }).join('')})`;
  const label = text => `<FEFF${[...String(text)].flatMap(letter => letter.length > 1 ? [letter.charCodeAt(0),letter.charCodeAt(1)] : [letter.charCodeAt(0)]).map(at => at.toString(16).padStart(4,'0')).join('').toUpperCase()}>`;
  const address = text => `(${encodeURI(decodeURI(String(text).replace(/%(?![\da-f]{2})/gi,'%25'))).replace(/[()\\]/g,sign => `\\${sign}`)})`;
  function pdf(pages, {title = '', author = ''} = {}) {
    const objects = ['<< /Type /Catalog /Pages 2 0 R /Lang (en) /ViewerPreferences << /DisplayDocTitle true >> >>','',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Title ${label(title)} /Author ${label(author)} >>`];
    const add = body => objects.push(body);
    const kids = [];
    for (const page of pages) {
      const flip = y => page.height - y;
      const marks = [];
      for (const item of page.items) {
        marks.push(`BT /${item.bold ? 'F2' : 'F1'} ${number(item.size)} Tf ${item.gray ? '0.3 g' : '0.08 g'} 1 0 0 1 ${number(item.x)} ${number(flip(item.y))} Tm ${literal(item.text)} Tj ET`);
      }
      for (const rule of page.rules) marks.push(`0.75 G 0.6 w ${number(rule.x)} ${number(flip(rule.y))} m ${number(rule.x + rule.width)} ${number(flip(rule.y))} l S`);
      const links = page.items.filter(item => item.url && /^(?:https?:\/\/|mailto:)/i.test(item.url)).map(item => add(`<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${number(item.x)} ${number(flip(item.y) - 2)} ${number(item.x + item.width)} ${number(flip(item.y) + item.size * .8)}] /A << /S /URI /URI ${address(item.url)} >> >>`));
      const stream = marks.join('\n');
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(page.width)} ${number(page.height)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R${links.length ? ` /Annots [${links.map(id => `${id} 0 R`).join(' ')}]` : ''} >>`));
    }
    objects[1] = `<< /Type /Pages /Kids [${kids.map(id => `${id} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
    const at = objects.map((body,i) => {
      const start = out.length;
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
      return start;
    });
    const table = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map(start => `${String(start).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${table}\n%%EOF\n`;
    return Uint8Array.from(out,letter => letter.charCodeAt(0));
  }

  // ---- preview ----
  const safe = text => String(text).replace(/[&<>"]/g,sign => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[sign]));
  // The empty lower part of the last page is not worth scrolling past.
  const seen = page => Math.min(page.height,Math.max(page.height * .3,...page.items.map(item => item.y + 44)));
  /** The same pages as pictures. What is shown here is what the file holds. */
  const svg = pages => pages.map((page,i) => `<svg class="cv-page" viewBox="0 0 ${page.width} ${number(seen(page))}" role="img" aria-label="Résumé, page ${i + 1} of ${pages.length}" font-family="Helvetica,Arial,'Liberation Sans',sans-serif">
    <rect width="${page.width}" height="${page.height}" fill="#fff"/>${page.rules.map(rule => `<path d="M${number(rule.x)} ${number(rule.y)}h${number(rule.width)}" stroke="#bfbfbf" stroke-width=".6"/>`).join('')}
    ${page.items.map(item => `<text x="${number(item.x)}" y="${number(item.y)}" font-size="${number(item.size)}"${item.bold ? ' font-weight="700"' : ''} fill="${item.gray ? '#4d4d4d' : '#141414'}" xml:space="preserve"${item.text.length > 3 ? ` textLength="${number(item.width)}" lengthAdjust="spacingAndGlyphs"` : ''}>${safe(item.text)}</text>`).join('')}</svg>`).join('');

  // ---- Word ----
  async function docx({contact, sections}, {paper = 'letter'} = {}) {
    const [wide,high] = sizes[paper].map(value => Math.round(value * 20));
    const xml = value => safe(String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,''));
    const run = (text, {bold, size = 20, gray} = {}) => `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${bold ? '<w:b/>' : ''}${gray ? '<w:color w:val="4D4D4D"/>' : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>${String(text).split('\t').map((part,i) => `${i ? '<w:tab/>' : ''}<w:t xml:space="preserve">${xml(part)}</w:t>`).join('')}</w:r>`;
    const paragraph = (runs, props = '') => `<w:p><w:pPr>${props}</w:pPr>${runs}</w:p>`;
    const space = (before,after) => `<w:spacing w:before="${before}" w:after="${after}" w:line="259" w:lineRule="auto"/>`;
    const right = `<w:tabs><w:tab w:val="right" w:pos="${wide - 2160}"/></w:tabs>`;
    const bullet = text => paragraph(run(text),`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>${space(0,20)}<w:ind w:left="300" w:hanging="220"/>`);
    const body = [paragraph(run(contact.name,{bold:true,size:40}),space(0,20))];
    if (contact.headline) body.push(paragraph(run(contact.headline,{size:23,gray:true}),space(0,40)));
    body.push(paragraph(run(contact.line.map(item => item.text).join(' | '),{size:19}),space(0,60)));
    for (const section of sections) {
      body.push(paragraph(run(section.title.toUpperCase(),{bold:true,size:21}),`<w:pStyle w:val="Heading1"/><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="BFBFBF"/></w:pBdr>${space(200,60)}<w:outlineLvl w:val="0"/>`));
      if (section.entries) for (const entry of section.entries) {
        body.push(paragraph(run(entry.title || entry.place,{bold:true,size:21}) + (entry.dates ? run(`\t${entry.dates}`,{gray:true}) : ''),`<w:keepNext/>${right}${space(80,0)}`));
        if (entry.title && entry.place) body.push(paragraph(run(entry.place,{gray:true}),`${entry.points.length ? '<w:keepNext/>' : ''}${space(0,20)}`));
        body.push(...entry.points.map(point => bullet(point.text)));
      }
      else if (section.kind === 'words') for (const line of section.lines || [{title:'',text:section.points.map(point => point.text).join(', ')}]) body.push(paragraph((line.title ? run(`${line.title}: `,{bold:true}) : '') + run(line.text),space(0,20)));
      else body.push(...section.points.map(point => section.points.length > 1 ? bullet(point.text) : paragraph(run(point.text),space(0,20))));
    }
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const main = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pack = 'http://schemas.openxmlformats.org/package/2006';
    const part = name => `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${name === 'document' ? 'document.main' : name}+xml"/>`;
    const zip = new JSZip();
    zip.file('[Content_Types].xml',`${head}<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${['document','styles','numbering'].map(part).join('')}</Types>`);
    zip.file('_rels/.rels',`${head}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="word/document.xml"/></Relationships>`);
    zip.file('word/_rels/document.xml.rels',`${head}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${office}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${office}/numbering" Target="numbering.xml"/></Relationships>`);
    zip.file('word/styles.xml',`${head}<w:styles xmlns:w="${main}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/></w:style></w:styles>`);
    zip.file('word/numbering.xml',`${head}<w:numbering xmlns:w="${main}"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`);
    zip.file('word/document.xml',`${head}<w:document xmlns:w="${main}"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="${wide}" w:h="${high}"/><w:pgMar w:top="1000" w:right="1080" w:bottom="920" w:left="1080" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`);
    return zip.generateAsync({type:'blob',mimeType:word,compression:'DEFLATE'});
  }
  const name = (person, item) => `Resume - ${[person.profile.firstName,person.profile.lastName].filter(Boolean).join(' ') || 'Applicant'} - ${item.company || 'Employer'}`
    .replace(/[^\p{L}\p{N} .,&'-]+/gu,' ').replace(/\s+/g,' ').trim().slice(0,110).replace(/[ .]+$/,'');
  return {layout,pdf,svg,docx,name,writable,measure,wrap,word};
})();
