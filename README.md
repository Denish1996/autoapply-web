# AutoApply

[Open AutoApply](https://denish1996.github.io/autoapply-web/) on your phone or computer. The site is hosted on GitHub Pages. Search, résumé reading, letters, the queue and form filling all run in the browser. There is no application server. An optional browser extension helps on employers’ own websites. Sign-in uses Supabase accounts.

## The pages

- **Home** shows new matches, what to do next and how the search is going.
- **Matches** goes through jobs one at a time, the best first. The order comes from your roles, places, level, pay, earlier thumbs and the keywords on your résumé. Each job says why it is there.
- **Jobs** is the full search: the list on the left, the posting on the right. Filter by place, job type, level, field, pay, date, company and more. See [the search guide](SEARCH.md).
- **Autopilot** shows what runs now, what waits for you, the daily limit, and how much AutoApply may do by itself.
- **Tracker** is a board from Saved to Offer, or a list. Drag cards, archive them, add applications you made elsewhere, export a spreadsheet.
- **Documents** keeps your résumé files, the résumés made for jobs and the cover letters.
- **Referrals** reads the contacts file you download from LinkedIn and shows who works where. It drafts a message and links to LinkedIn searches for recruiters and alumni. Nothing is read from LinkedIn itself.
- Behind the initials: **Profile**, **Personal info** (contact details and screening), **Job preferences**, **Saved answers** (what employers asked and what you answered), **Settings and data**, **Report a problem**.

New people answer a few questions first: places, résumé, details, level, what they value, work permit, and how AutoApply should apply.

## Applying

1. **1-click jobs.** These employers use a hiring system with a public application API: [Recruitee](https://docs.recruitee.com/reference/intro-to-careers-site-api), [Manatal](https://developers.manatal.com) and [Worklittle](https://docs.worklittle.com/business/api/public-job-board). **Autopilot** on a job reads the form, makes a résumé for that job, shows it for approval, fills the form from the profile, writes a letter from that posting and sends it from the browser. If a required answer is missing it asks once, then sends. If the employer’s system refuses, the job moves to the employer’s own page.
2. **By itself.** With **Find jobs and apply by itself** on (off by default), AutoApply adds confirmed-open 1-click jobs that match your roles and preferences while it is open. The daily limit applies. The queue runs while the site is open and online. Leaving pauses it, returning resumes it. **Stop** holds until you press **Resume**.
3. **Employers’ own pages.** Greenhouse, Lever, Ashby, Workday and similar systems accept applications only on their own pages. On a computer the extension fills them in. On a phone the **Autofill button**, a bookmark set up once under Settings, does the same with one press.

## A résumé for each job

- **Work history.** AutoApply reads a PDF or Word résumé into jobs, schools, projects and certificates. Forms that ask for past jobs one by one are filled in from it. Beside you that works right away, because you see every field. Autopilot and tailored résumés wait until you have checked it once. Add months to the dates if you can, because many forms want them.
- **Keywords.** An open job shows which words of its posting are on your résumé and which are not. Press the ones you do have and they are saved for every later application.
- **Tailored résumé.** The points and skills closest to the posting go first and weak ones are left out, within two pages. Every line is your own wording. Employers, titles and dates never change and nothing is added. A posting that says too little gets your own file, or you paste its description.
- **Review before sending.** On unless you switch it off. Applications with a tailored résumé wait under **Autopilot** until you approve them, one by one or all at once. You can switch lines on and off, or send your own file instead.
- **What they received.** Each application keeps a copy of the file that employer got, and every answer that was on the form.

## Your answers

- When you go on from a page of a form, AutoApply notes what that page held. It is kept with the application: open one in the tracker and look under **What you answered**.
- What you typed or chose yourself is used again. The newest answer to a question goes first the next time.
- Employers word their lists differently, so earlier answers to the same question stay behind the newest one. When a form does not offer the first, the others are tried. You can add more, reorder and remove them under **Saved answers**.
- Personal questions such as gender, health and consent are repeated only where exactly the same question comes back. A work permit answer counts only for the country it was given for.
- Never kept: passwords, codes, identity numbers, dates of birth, signatures. Texts written for one employer stay with that application.

## The browser extension

[`extension/`](extension) is a Manifest V3 extension for Chrome, Edge and other Chromium browsers on a computer. It works in two ways.

- **Beside you.** On the page of a job at a common hiring system, a panel opens at the right. It shows how your résumé fits and makes one for that job. When the form opens it goes through the page once, then lists the questions that need you, in full. It keeps still until you press **Continue application** or the page’s own button; then the next page gets its turn. It stops the moment you type and does not touch what you typed. You press Submit. Drag the panel’s edge to change its width. It works while the AutoApply website is closed: a hidden page of the site without network access (`copilot.html`) answers from this browser’s storage.
- **By itself.** **Autopilot** on a job opens the employer’s form in a background tab, fills it in, creates or signs in to the employer account if one is needed, and presses Submit. This needs the website open, your standing go-ahead, and room under the daily limit.

Details:

- `extension-link.js` and `copilot.js` on the site answer the extension. Answers, past jobs, the daily limit, Stop and the choice to submit are read there each time. The extension stores no personal details.
- `panel.js` draws, `runner.js` works on the form, `guide.js` notices job pages on the hiring systems in the manifest, `background.js` connects them.
- The job is marked as sending before Autopilot presses the last button, so an unclear result is never sent twice. It counts as applied only after the employer’s confirmation page.
- Security checks are left to the applicant: the tab waits and carries on afterwards. It also waits when you start typing in its tab.
- Every past job and school gets an entry of its own. An entry is matched to the work history by employer, title and dates, so nothing is entered twice, and one that a site filled in wrongly from the résumé is put right.
- `extension/engine.js` is a copy of `autofill-engine.js`. A test keeps them equal.
- To use it before it is in a store: [download it](https://denish1996.github.io/autoapply-web/downloads/autoapply-extension.zip), unzip it, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick the unzipped folder. The same zip goes to the Chrome Web Store. It holds the contents of `extension/`; make it again when they change. A test compares the two. After publishing, put the store address in `listing` in `extension-link.js`. The **Browser extension** page then appears for everyone.

## The administrator and everyone else

The role comes from Supabase Auth’s server-managed `app_metadata.autoapply_role`, never from anything a browser can edit. Everyone without it is a member.

- **Members** see their own profile only. An import replaces it.
- **The administrator** also has the **Admin** page: other people’s profiles on this device (**Applying as**), problem reports, the link to manage users in Supabase, the extension package and the preview of paid plans. **View as a member** shows the site the way members see it.
- **Problem reports** need one table. Run [`supabase/reports.sql`](supabase/reports.sql) once in the Supabase SQL Editor. Its rules let people add reports and only the administrator read them. Until then the report text is handed to the person to pass on.
- **Paid plans** are off. `config.json` holds names, days and prices. They appear for members once every plan has a Stripe payment link and `enabled` is `true`. Nothing in AutoApply is locked behind them.

## What stays with the applicant

- CAPTCHAs, emailed links and, unless you allow Gmail in the extension, emailed codes. AutoApply does not solve or bypass security checks.
- Consent boxes and voluntary diversity questions, unless you saved a standing answer under **Personal info**. Marketing consent, background checks and signatures are always left to you.
- Work authorization and sponsorship are filled only when the posting’s country matches the saved one and the question is clear.
- Employer accounts. If you choose to, AutoApply keeps one password for them (it can be the one you sign in with), encrypted in this browser. It goes only to known hiring systems for a job you are tracking, or to a site you approve once. Reusing a password means one employer’s data breach affects every account with it; a password you use nowhere else is safer.
- Open your inbox before requesting a verification email, and use **Resend** on the employer’s site if the link expired.

## Privacy

Profiles, work history, résumés, contacts and applications are stored per account in the current browser and do not sync. Résumés are read, compared and made there too. **Settings and data** exports everything except contacts and the employer password, for import on another device. The export is not encrypted. Clearing site data deletes local copies. The last account used in a browser can open its saved data offline.

`bridge.html` answers the bookmark. It opens in a small window, checks which site is asking, and asks you before sharing details with a site it does not recognize. Its content policy blocks all network requests. The bookmark holds no personal data.

Company icons come from DuckDuckGo’s icon service, by the employer’s web address. Switch them off under Settings. Public postings that were read are kept on the device until the index changes, about a day.

## Development

Plain JavaScript with no build step. Run `node --test` for search, places, posting facts, queue, letter, résumé, form-filling and extension checks; no test sends an application. When a script changes, update its `?v=` in the HTML files and the list in `offline-shell.js`, and change that cache name.

- `dashboard.js` is the frame: icons, menus, dialogs, navigation. `style.css` holds every colour and size. [Figtree](fonts/OFL.txt) is the typeface.
- `home.js`, `matches.js`, `jobs.js`, `autopilot.js`, `tracker.js`, `documents.js`, `people.js`, `profiles.js`, `onboarding.js`, `admin.js` and `plans.js` are the pages. `job-view.js` shows one posting, `application.js` one application.
- `job-facts.js` reads level, field, pay, schooling and benefits from a posting. `places-v1.js` knows cities and their other names.
- `resume-reader.js` turns a PDF or Word file into a work history. `job-keywords.js` finds the words of `skill-list-v1.js` in postings and résumés. `resume-tailor.js` chooses and orders the lines for one job, `resume-file.js` lays them out, and `resume-review.js` shows them for approval.
- `autofill-engine.js` reads and fills forms, for the extension (as a copy) and for the bookmark. The bookmark carries `autofill-button.js`, a compact form of it, because Safari and Firefox do nothing with a bookmark of more than 65,536 characters. After changing the engine run `npm install --no-save terser`, then `node make-button.mjs`. A test checks that both belong together. `form-answers.js` decides which saved detail answers a question. `answer-book.js` keeps the answers people give, for the next form and with each application.
