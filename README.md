# AutoApply

[Open AutoApply](https://denish1996.github.io/autoapply-web/) on your phone or computer. The site is hosted on GitHub Pages. Search, résumé reading, letters, the queue and form filling all run in the browser. There is no application server and no extension. Sign-in uses Supabase accounts.

## How it works

1. **Sign in or create an account.** New accounts confirm their email first. If an older password does not work, use **Forgot password**. Existing profiles that your account may see appear under **Applying as**. **Application setup** collects contact details, a résumé and common screening answers once.
2. **Find jobs and queue them.** Select a title to read the posting in AutoApply. The queue prepares each job (résumé, answers and a letter written from that employer’s posting) while the tab is visible and online. Leaving pauses it; returning resumes it. **Stop** holds until you press **Resume**.
3. **Fill the employer’s form with the Autofill button.** This is a bookmark, set up once under **Autofill button**. Open the application, press it, and it fills the empty fields it is sure about, attaches the résumé and letter, and lists required fields that are left. New employer questions appear under **For you**; answer once and they fill next time.
4. **Review and submit on the employer’s site.** Then choose **I submitted it** so the tracker is right. For supported [Worklittle](https://docs.worklittle.com/business/api/public-job-board) boards, **Send application** submits directly after you approve the exact fields.

## What stays with the applicant

- The button never presses Submit and never fills passwords, CAPTCHAs, consent boxes, or identity and equal-opportunity questions.
- Work authorization and sponsorship are filled only when the posting’s country matches the saved one and the question is clear.
- Use a separate password for each employer, saved by your browser. AutoApply never keeps or reuses your sign-in password.
- Open your inbox before requesting a verification email. **Waiting for an email** saves your place; use **Resend** on the employer’s site if the link expired. AutoApply does not read email.
- Some employer sites block bookmarks like this one. Every job panel has the same details ready to copy.

## Privacy

`bridge.html` answers the button. It opens in a small window, checks which site is asking, and asks you before sharing details with a site it does not recognize. Its content policy blocks all network requests. The bookmark holds no personal data.

Profiles, résumés and the queue are stored per account in the current browser and do not sync. **Device data and backup** exports everything, including résumé files, for import on another device. The export is not encrypted. Sign out on a shared device; clearing site data deletes local copies. The last account used in a browser can open its saved data offline.

Admin access comes from Supabase Auth’s server-managed `app_metadata`, never from editable profile fields. Admins get a link to manage accounts in Supabase.

## Development

Plain JavaScript with no build step. Run `node --test` for search, location, queue, letter and form-filling checks; no test sends an application. When a script changes, update its `?v=` in the HTML and the list in `offline-shell.js`, and change that cache name. See [the search guide](SEARCH.md) for job sources.
