# Job search on GitHub Pages

Jobs, Matches and Autopilot use the public [Stapply CC0 datasets](https://data.stapply.ai/). A browser worker reads selected columns in batches; it does not send search terms, account data, a résumé or coordinates to the catalog. Job Bank Canada contributes Canadian listings; the index also includes Workday, Greenhouse, Phenom, Ashby, Lever, Recruitee and Manatal.

A search reads on by itself until it has about 60 jobs, on a computer through the whole index if needed. What was read is kept on the device until the index changes, about once a day, so the next search or filter downloads next to nothing. Phones stop after two batches, and with data saver or a metered connection extra batches are opt-in. **Search more employers** reads on.

- **Words.** Try `Business Analyst`, `QA`, `C++ Developer`, `Data Analyst, BI Analyst` or `"Product Manager"`. Quotes require a phrase; commas, `OR` and `|` separate alternatives. Terms match titles and companies, not the full description. With no search typed, the list follows your saved searches or your own titles; **Show all jobs** or a chosen category removes that.
- **Places.** Combine whole countries, cities, remote work in a country and places you type. A city matches its other names too: `Toronto` finds North York and Scarborough. If you allow it, your device’s location is mapped to a country on the device.
- **Level and category** are read from the title. A plain title such as “Data Analyst” counts as junior and mid-level. **Pay** uses the posting’s own numbers. A minimum shows only jobs that state their pay, and currencies are not converted.
- **1-click jobs** are those AutoApply can send itself, from Recruitee and Manatal boards, and with the extension also those on employers’ own pages.
- **Still open?** Listings need a usable HTTPS link and a recent posting date. The index does not guarantee a job is still available. **Confirmed open** requires a positive live employer-board check; some employers do not offer a board the browser can check. Manatal listings have no date in the index, so they appear only after the employer’s board confirms when they were added. When you reach an employer page, use it as the source of truth.
- **One posting.** Summary, requirements, benefits and the last day to apply are picked out of the posting’s own text by fixed rules. What a posting does not state is left out. **Full posting** shows all of it.
- **Add a job by link** works for public job postings even if they are missing from the index.

Run `node --test` to check matching and ranking. Licenses for the bundled browser readers are in [vendor notices](vendor/NOTICE.txt).
