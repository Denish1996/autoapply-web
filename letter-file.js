// Turns a reviewed cover letter into a small Word document on this device.
const LetterFile = (() => {
  const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const xml = value => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'')
    .replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const paragraph = text => `<w:p><w:pPr><w:spacing w:after="200" w:line="276" w:lineRule="auto"/></w:pPr>${text.split('\n').map((line,i) =>
    `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr>${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${xml(line)}</w:t></w:r>`).join('')}</w:p>`;
  async function docx(letter) {
    const zip = new JSZip();
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    zip.file('[Content_Types].xml',`${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${type}.main+xml"/></Types>`);
    zip.file('_rels/.rels',`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
    zip.file('word/document.xml',`${head}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${letter.trim().split(/\n{2,}/).map(paragraph).join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`);
    return zip.generateAsync({type:'blob',mimeType:type,compression:'DEFLATE'});
  }
  const name = (person,item) => `Cover letter - ${[person.profile.firstName,person.profile.lastName].filter(Boolean).join(' ') || 'Applicant'} - ${item.company || 'Employer'}`
    .replace(/[^\p{L}\p{N} .,&'-]+/gu,' ').replace(/\s+/g,' ').trim().slice(0,110) + '.docx';
  return {docx,name,type};
})();
