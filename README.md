# AutoApply

[Open AutoApply](https://denish1996.github.io/autoapply-web/) on your phone or computer. The site is hosted on GitHub Pages. Search, résumé reading, letters, the queue and form filling all run in the browser. There is no application server. An optional browser extension applies on employers’ own websites. Sign-in uses Supabase accounts.

## How it works

1. **Sign in or create an account.** New accounts confirm their email first. If an older password does not work, use **Forgot password**. Existing profiles that your account may see appear under **Applying as**. **Application setup** collects contact details, a résumé, common screening answers and how much AutoApply may do by itself, once. It then shows the work history it read from the résumé, for one check.
2. **1-click apply.** Jobs with this badge are with employers whose hiring system has a public application API: [Recruitee](https://docs.recruitee.com/reference/intro-to-careers-site-api), [Manatal](https://developers.manatal.com) and [Worklittle](https://docs.worklittle.com/business/api/public-job-board). **Apply** reads the form, makes a résumé for that job, shows it for approval, fills the form from the profile, writes a letter from that posting and sends it from the browser. If a required answer is missing it asks once, then sends. If the employer’s system refuses, the job moves to the employer’s own page. **Apply to top** does this for several jobs, and **Autopilot** (off by default) for good title matches while Jobs is open. The daily limit applies to all of them. The queue runs while the tab is visible and online. Leaving pauses it; returning resumes it. **Stop** holds until you press **Resume**.
3. **Every other employer: one press on their page.** Greenhouse, Lever, Ashby, Workday and similar systems accept applications only on their own pages. The **Autofill button** is a bookmark, set up once. Press it on the form and it fills the empty fields it is sure about, adds past jobs and schools where the form asks for them, and attaches the résumé and letter. With **Press Submit for me** on, it then counts down five seconds and submits, provided nothing required is missing and no security check is waiting. New employer questions appear under **For you**; answer once and they fill next time.
4. **With the browser extension, those employers need one press too.** See below.
5. **Save and open next job** records the application and goes to the next one that is waiting.

## A résumé for each job

- **Work history.** AutoApply reads a PDF or Word résumé into jobs, schools, projects and certificates. Nothing uses it until you have checked it once, under **Résumés → Work history**. After that, tailored résumés and forms that ask for past jobs one by one use it. Add months to the dates if you can, because many forms want them.
- **Keywords.** An open job shows which words of its posting are on your résumé and which are not. Press the ones you do have and they are saved for every later application. The job list shows the count by itself for boards that answer with little data: Greenhouse, Lever, Recruitee and some Manatal jobs.
- **Tailored résumé.** The points and skills closest to the posting go first and weak ones are left out, within two pages. Every line is your own wording. Employers, titles and dates never change and nothing is added. A posting that says too little gets your own file, or you paste its description.
- **Review before sending.** On unless you switch it off under **Résumés** or **Job preferences**. Applications with a tailored résumé wait in **Queue** until you approve them, one by one or with **Approve all**. You can switch lines on and off, or send your own file instead.
- **What they received.** Each application keeps a copy of the file that employer got.

## The browser extension

[`extension/`](extension) is a Manifest V3 extension for Chrome, Edge and other Chromium browsers on a computer. When it is installed, **Apply** on a Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Workable, iCIMS or similar job opens the employer’s form in a background tab, fills it in, creates or signs in to the employer account if one is needed, and presses Submit. All employer websites can be allowed in its popup.

- `extension-link.js` on the site answers it. Answers, past jobs, the daily limit, Stop and the choice to submit are read there each time. The extension stores no personal details.
- Past jobs and schools are added entry by entry, newest first. An entry the form cannot take as it is, for example because it wants a month nobody saved, is left out when another one is already in. Otherwise AutoApply asks.
- The job is marked as sending before the button is pressed, so an unclear result is never sent twice. It counts as applied only after the employer’s confirmation page.
- Missing answers are asked in **Queue**, then the application continues. Security checks are left to the applicant: the tab waits and carries on afterwards.
- `extension/engine.js` is a copy of `autofill-engine.js`. A test keeps them equal.
- To use it before it is in a store: [download it](https://denish1996.github.io/autoapply-web/downloads/autoapply-extension.zip), unzip it, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick the unzipped folder. The same zip goes to the Chrome Web Store. It holds the contents of `extension/`; make it again when they change. A test compares the two. After publishing, put the store address in `listing` in `extension-link.js`. The **Browser extension** page then appears for everyone.

## What stays with the applicant

- CAPTCHAs, emailed links and, unless you allow Gmail in the extension, emailed codes. AutoApply does not solve or bypass security checks.
- Consent boxes and voluntary diversity questions, unless you saved a standing answer in **Application setup**. Marketing consent, background checks and signatures are always left to you.
- Work authorization and sponsorship are filled only when the posting’s country matches the saved one and the question is clear.
- Employer accounts. If you choose to, AutoApply keeps one password for them (it can be the one you sign in with), encrypted in this browser, and the button fills it in on sign-up and sign-in pages. It goes only to known hiring systems for a job you are tracking, or to a site you approve once. Reusing a password means one employer’s data breach affects every account with it; a password you use nowhere else is safer.
- Open your inbox before requesting a verification email. **Waiting for an email** saves your place; use **Resend** on the employer’s site if the link expired. AutoApply does not read email, except for codes in Gmail if you switch that on in the extension.
- Some employer sites block bookmarks like this one. Every job panel has the same details ready to copy.

## Privacy

`bridge.html` answers the button. It opens in a small window, checks which site is asking, and asks you before sharing details with a site it does not recognize. Its content policy blocks all network requests. The bookmark holds no personal data.

Profiles, work history, résumés and the queue are stored per account in the current browser and do not sync. Résumés are read, compared and made there too. **Device data and backup** exports everything, including résumé files and the copies employers received, for import on another device. The export is not encrypted and leaves out the employer password. Sign out on a shared device; clearing site data deletes local copies. The last account used in a browser can open its saved data offline.

Admin access comes from Supabase Auth’s server-managed `app_metadata`, never from editable profile fields. Admins get a link to manage accounts in Supabase.

## Development

Plain JavaScript with no build step. Run `node --test` for search, location, queue, letter, résumé and form-filling checks; no test sends an application. When a script changes, update its `?v=` in the HTML and the list in `offline-shell.js`, and change that cache name. See [the search guide](SEARCH.md) for job sources.

- `resume-reader.js` turns a PDF or Word file into a work history. `work-history.js` stores it and has the page to check it.
- `job-keywords.js` finds the words of `skill-list-v1.js` in postings and résumés.
- `resume-tailor.js` chooses and orders the lines for one job, `resume-file.js` lays them out as PDF, Word and preview, and `resume-review.js` shows them for approval.
- `autofill-engine.js` fills forms, for the bookmark and, as a copy, for the extension.
