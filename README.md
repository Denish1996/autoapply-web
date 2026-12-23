# AutoApply

[Open AutoApply](https://denish1996.github.io/autoapply-web/) on your phone or computer. The site is hosted on GitHub Pages. Search, résumé reading, letters, the queue and form filling all run in the browser. There is no application server and no extension. Sign-in uses Supabase accounts.

## How it works

1. **Sign in or create an account.** New accounts confirm their email first. If an older password does not work, use **Forgot password**. Existing profiles that your account may see appear under **Applying as**. **Application setup** collects contact details, a résumé, common screening answers and how much AutoApply may do by itself, once.
2. **1-click apply.** Jobs with this badge are with employers whose hiring system has a public application API: [Recruitee](https://docs.recruitee.com/reference/intro-to-careers-site-api), [Manatal](https://developers.manatal.com) and [Worklittle](https://docs.worklittle.com/business/api/public-job-board). **Apply** reads the form, fills it from the profile and résumé, writes a letter from that posting and sends it from the browser. If a required answer is missing it asks once, then sends. If the employer’s system refuses, the job moves to the employer’s own page. **Apply to top** does this for several jobs, and **Autopilot** (off by default) for good title matches while Jobs is open. The daily limit applies to all of them. The queue runs while the tab is visible and online. Leaving pauses it; returning resumes it. **Stop** holds until you press **Resume**.
3. **Every other employer: one press on their page.** Greenhouse, Lever, Ashby, Workday and similar systems accept applications only on their own pages. The **Autofill button** is a bookmark, set up once. Press it on the form and it fills the empty fields it is sure about and attaches the résumé and letter. With **Press Submit for me** on, it then counts down five seconds and submits, provided nothing required is missing and no security check is waiting. New employer questions appear under **For you**; answer once and they fill next time.
4. **Save and open next job** records the application and goes to the next one that is waiting.

## What stays with the applicant

- CAPTCHAs and emailed codes or links. AutoApply does not solve, bypass or read them.
- Consent boxes and voluntary diversity questions, unless you saved a standing answer in **Application setup**. Marketing consent, background checks and signatures are always left to you.
- Work authorization and sponsorship are filled only when the posting’s country matches the saved one and the question is clear.
- Employer accounts. If you choose to, AutoApply keeps one password for them (it can be the one you sign in with), encrypted in this browser, and the button fills it in on sign-up and sign-in pages. It goes only to known hiring systems for a job you are tracking, or to a site you approve once. Reusing a password means one employer’s data breach affects every account with it; a password you use nowhere else is safer.
- Open your inbox before requesting a verification email. **Waiting for an email** saves your place; use **Resend** on the employer’s site if the link expired. AutoApply does not read email.
- Some employer sites block bookmarks like this one. Every job panel has the same details ready to copy.

## Privacy

`bridge.html` answers the button. It opens in a small window, checks which site is asking, and asks you before sharing details with a site it does not recognize. Its content policy blocks all network requests. The bookmark holds no personal data.

Profiles, résumés and the queue are stored per account in the current browser and do not sync. **Device data and backup** exports everything, including résumé files, for import on another device. The export is not encrypted and leaves out the employer password. Sign out on a shared device; clearing site data deletes local copies. The last account used in a browser can open its saved data offline.

Admin access comes from Supabase Auth’s server-managed `app_metadata`, never from editable profile fields. Admins get a link to manage accounts in Supabase.

## Development

Plain JavaScript with no build step. Run `node --test` for search, location, queue, letter and form-filling checks; no test sends an application. When a script changes, update its `?v=` in the HTML and the list in `offline-shell.js`, and change that cache name. See [the search guide](SEARCH.md) for job sources.
