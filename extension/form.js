// Runs only in the isolated world of the one employer tab created for this job.
// Each call does one bounded step. Never keep a delayed Submit on the page.
function applicationStep(command) {
  const manual = message => ({ kind: 'manual', message, notSent: true });
  if (location.origin !== command.origin) return manual('The employer redirected this application.');
  if (command.stage === 'fill' || command.stage === 'submit') {
    const jobPath = command.jobPath.replace(/\/(apply|application)\/?$/i, '').replace(/\/$/, '');
    const currentPath = location.pathname.replace(/\/$/, '');
    if (!jobPath || (currentPath !== jobPath && !currentPath.startsWith(jobPath + '/'))) {
      return manual('The employer changed the job address. Verify the position before continuing manually.');
    }
  }
  const visible = element => element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility !== 'hidden' && !element.closest('[inert],[aria-hidden="true"]');
  const find = selector => Array.from(document.querySelectorAll(selector)).filter(visible);
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const normalized = value => clean(value).toLowerCase().replace(/[?*✱:]+/g, '').trim();
  const text = clean(document.body?.innerText);
  const confirmation = /(?:thank you|thanks) for (?:applying|submitting your application)|(?:we have|we've|we) (?:successfully )?received your application|your application (?:has been |was )?(?:successfully )?(?:submitted|received|sent)\b|application submitted successfully/i;
  if (confirmation.test(text)) return { kind: 'confirmed' };
  if (command.stage === 'confirm' || command.stage === 'check') return { kind: 'wait' };
  if (/job (?:is )?no longer available|position (?:has been |is )?(?:closed|filled)|already (?:submitted|applied)|no longer accepting applications/i.test(text)) {
    return manual('The position may be closed or already applied to. Please check the job site.');
  }
  if (find('input[type=password],input[autocomplete=one-time-code],iframe[title*="challenge" i]').length ||
      /verify (?:you are|that you are|you're) (?:a )?human|enter (?:the |your )?(?:security|verification|one-time) code/i.test(text)) {
    return manual('Complete the sign-in or human check in the employer tab, then continue.');
  }
  const buttonText = el => normalized(el.innerText || el.value || el.getAttribute('aria-label'));
  const buttons = find('button,[role=button],input[type=submit],input[type=button]');
  const controls = find('input:not([type=hidden]),select,textarea').filter(el =>
    !['search','button','submit','reset','password'].includes(el.type) && !el.disabled && !el.readOnly);
  const labelFor = el => {
    const byId = clean(el.getAttribute('aria-labelledby')).split(' ').map(id => document.getElementById(id)?.innerText).join(' ');
    const label = [el.getAttribute('aria-label'), byId, ...(el.labels ?? [])].map(v => clean(v?.innerText || v?.textContent || v)).find(Boolean);
    return normalized(label || el.placeholder || (el.name || el.id || '').replace(/[_\[\]-]/g,' '));
  };
  const isUpload = el => {
    const name = normalized([labelFor(el), el.name, el.id, el.getAttribute('data-automation-id')].join(' '));
    return /resum[eé]|résumé|\bcv\b/.test(name) && !/cover|letter|additional/.test(name);
  };
  const uploads = Array.from(document.querySelectorAll('input[type=file]:not(:disabled)')).filter(isUpload);
  const submits = buttons.filter(el => /^(?:submit(?: (?:my |your )?application)?|send (?:my |your )?application|finish application|submit candidate application)$/i.test(buttonText(el)));
  const canSend = submits.length === 1 && !submits[0].disabled && submits[0].getAttribute('aria-disabled') !== 'true';
  const contact = controls.filter(el => !['radio','checkbox','file'].includes(el.type) &&
    /first name|last name|full name|legal name|given name|family name|e-?mail|phone|^name$/.test(labelFor(el)));
  const hasForm = contact.length >= 2 || uploads.length > 0 || command.touched;
  const waiting = () => command.stage === 'submit' ? manual('The form changed. Please verify it yourself.') : { kind: 'wait' };
  if (!hasForm) {
    if (command.stage === 'fill' && !command.opened) {
      const candidates = [...buttons, ...find('a[href]')].filter(el =>
        /^(apply|apply now|apply for this (job|position)( online)?|application|i['’]m interested)$/.test(buttonText(el)) &&
        !el.form && el.target !== '_blank' && !el.disabled && (!el.href || new URL(el.href).origin === location.origin));
      if (candidates.length === 1) {
        candidates[0].click();
        return { kind: 'opening' };
      }
    }
    if (find('iframe[src]').length && /application form/i.test(text)) return manual('Finish the embedded form in the employer tab.');
    return waiting();
  }

  const p = command.profile;
  const locationInfo = p.location || {};
  const fullName = clean([p.firstName, p.lastName].filter(Boolean).join(' '));
  const boolean = value => value === true ? 'Yes' : value === false ? 'No' : '';
  const answers = Object.entries(command.answers || {}).filter(([key, value]) =>
    normalized(key).length >= 4 && typeof value === 'string' && clean(value)).sort(([a], [b]) => b.length - a.length);
  function answer(key) {
    if (/password|verification|security code|one.time|passcode|signature|initials|i certify|consent|date of birth|social security|referr|emergency contact|reference|bank account|credit card/.test(key)) return '';
    if (/^(?:legal |your )?(?:first name|given name|firstname)$/.test(key)) return p.firstName;
    if (/^(?:legal |your )?(?:last name|family name|surname|lastname)$/.test(key)) return p.lastName;
    if (/^(?:your )?(?:full (?:legal )?name|name)$/.test(key)) return fullName;
    if (/^preferred (?:first )?name$/.test(key)) return p.preferredName;
    if (/^(?:your |personal |confirm )?e-?mail( address)?$/.test(key)) return p.email;
    if (/^(?:your |primary )?(?:phone|mobile|mobile phone|telephone|cell phone)( number)?$/.test(key)) return p.phone;
    if (/^(your )?linkedin( profile)?( url| link)?$/.test(key)) return p.links?.linkedin;
    if (/^github( profile)?( url| link)?$/.test(key)) return p.links?.github;
    if (/^(?:portfolio|personal website)( url| link)?$/.test(key)) return p.links?.portfolio;
    if (/^(?:current )?(company|employer)( name)?$/.test(key)) return p.currentCompany;
    if (/^current (job title|role|position|title)$/.test(key)) return p.currentTitle;
    if (/^(?:current )?(?:location|location \(city\)|city|town|city or town)$/.test(key)) return locationInfo.city;
    if (/^(state|province|state\/province|region)$/.test(key)) return locationInfo.state;
    if (/^(country|country of residence)$/.test(key)) return locationInfo.country;
    if (/^(postal code|zip|zip code|postcode)$/.test(key)) return locationInfo.postalCode;
    if (/^(street address|address line 1)$/.test(key)) return locationInfo.address;
    if (/^how did you hear/.test(key)) return p.howDidYouHear;
    if (/^(notice period|availability)$/.test(key)) return p.availability;
    if (/^(?:total )?years of (?:professional )?experience$/.test(key)) return p.yearsExperience;
    const match = answers.find(([question]) => normalized(question) === key);
    if (match) return match[1];
    const home = normalized(locationInfo.country);
    if (home && key.includes(home) && !/not authorized|without sponsorship/.test(key)) {
      if (/authorized to work|legally eligible to work/.test(key)) return boolean(p.workAuthorization?.authorized);
      if (/require.*sponsor/.test(key)) return boolean(p.workAuthorization?.requiresSponsorship);
    }
    return '';
  }
  const setValue = (el, value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype :
      el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
  };
  // Check for an existing identity before attaching a different person's résumé.
  const emailFields = contact.filter(el => el.type === 'email' || /^e-?mail( address)?$/.test(labelFor(el)));
  if (emailFields.some(el => clean(el.value) && normalized(el.value) !== normalized(p.email))) {
    return manual('The email on the form differs from this profile. Check the signed-in account.');
  }
  if (command.stage === 'fill') {
    if (command.touched && emailFields.some(el => !el.value)) {
      return manual('An email field needs your attention.');
    }
    if (!command.hasResume && uploads.length === 1 && !uploads[0].files?.length && command.pdf) {
      const raw = atob(command.pdf);
      const bytes = Uint8Array.from(raw, char => char.charCodeAt(0));
      const files = new DataTransfer();
      files.items.add(new File([bytes], 'Resume.pdf', { type: 'application/pdf' }));
      uploads[0].files = files.files;
      uploads[0].dispatchEvent(new Event('input', { bubbles: true }));
      uploads[0].dispatchEvent(new Event('change', { bubbles: true }));
      return { kind: 'filled', attached: true };
    }
    let changed = false;
    for (const el of controls) {
      if (!el.isConnected || el.type === 'file' || el.type === 'checkbox' || el.getAttribute('role') === 'combobox') continue;
      if (el.type === 'radio') {
        const legend = el.closest('fieldset')?.querySelector('legend');
        const group = controls.filter(other => other.type === 'radio' && other.name === el.name && other.form === el.form);
        if (legend && el.name && !group.some(other => other.checked)) {
          const choice = normalized(answer(normalized(legend.innerText)));
          if (choice && labelFor(el) === choice) {
            el.click();
            changed = true;
          }
        }
        continue;
      }
      if (clean(el.value) || el.closest('[role=search]')) continue;
      const value = clean(answer(labelFor(el)));
      if (!value) continue;
      if (el instanceof HTMLSelectElement) {
        const option = Array.from(el.options).find(o => !o.disabled && normalized(o.text) === normalized(value));
        if (!option) continue;
        setValue(el, option.value);
      } else if (['text','tel','email','url','number','textarea'].includes(el.type)) {
        setValue(el, value);
      } else continue;
      changed = true;
    }
    if (changed) return { kind: 'filled', touched: true };
  }

  const invalid = controls.some(el => !el.validity.valid || el.getAttribute('aria-invalid') === 'true' ||
    (el.getAttribute('aria-required') === 'true' && !clean(el.value)));
  if (invalid || find('[role=alert]').some(el => /required|must be|not valid|invalid/i.test(el.innerText))) {
    return manual('Complete the required or invalid fields, then continue.');
  }
  if (find('iframe[src*="recaptcha"],iframe[src*="hcaptcha"],.g-recaptcha,.h-captcha').length) {
    return manual('Complete the human check and submit in the employer tab. Then check for confirmation here.');
  }
  if (!submits.length) {
    const next = buttons.filter(b => /^(save and continue|next|next step)$/.test(buttonText(b)) && !b.disabled);
    if (command.touched && next.length === 1 && command.stage === 'fill' && !command.dryRun) {
      next[0].click();
      return { kind: 'next' };
    }
    return manual('Please review the form in the employer tab.');
  }
  if (!canSend || !command.touched) return manual('Check the form before submitting it yourself.');
  const target = submits[0];
  const form = target.form || target.closest('form');
  if (!form || (form.action && new URL(form.action).origin !== location.origin) ||
      (target.hasAttribute('formaction') && new URL(target.formAction).origin !== location.origin) ||
      form.querySelector(':invalid') || contact.some(el => !el.value && el.required)) {
    return manual('Verify the application and finish it in the employer tab.');
  }
  if (!emailFields.some(el => normalized(el.value) === normalized(p.email) && el.form === form) ||
      !command.hasResume || !contact.some(el => el.form === form && clean(el.value) && !emailFields.includes(el))) {
    return manual('Please verify your identity and résumé on this site before submitting.');
  }
  if (uploads.length && !uploads.some(el => el.form === form && el.files?.length)) {
    return manual('Please verify that the employer accepted your résumé before submitting it yourself.');
  }
  if (command.stage !== 'submit' || command.dryRun) return { kind: 'ready' };
  target.click();
  return { kind: 'clicked' };
}
