# Job search on GitHub Pages

The Jobs tab uses the public [Stapply CC0 datasets](https://data.stapply.ai/). A browser worker reads selected columns in batches; it does not send search terms, account data, a résumé or coordinates to the catalog. Job Bank Canada contributes Canadian listings; the index also includes Workday, Greenhouse, Phenom, Ashby and Lever. Use **Search more employers** to read another batch. On browsers signaling data saver, catalog expansion is opt-in.

- Try `Business Analyst`, `QA`, `C++ Developer`, `Data Analyst, BI Analyst` or `"Product Manager"`. Quotes require a phrase; commas, `OR` and `|` separate alternatives. Terms match documented posting metadata, not the full description. Sort by **Most relevant**, **Newest first** or **Best title fit**. **Top matches** uses your saved target roles. **Save search** updates your saved terms; just searching does not.
- Pick any country, **All countries**, or **Use device location**. If you grant permission, coordinates are mapped locally. Add a city or region under **More filters**. The country selection filters the job list, but some countries have less coverage in the public sources.
- Listings need a usable HTTPS link and a recent posting date. The index does not guarantee a job is still available. **Verified open** requires a positive live employer-board check; some employers do not offer a board the browser can check. An unavailable check is not confirmation that a job is closed. When you reach an employer page, use it as the source of truth.
- **View posting** opens the employer’s posting. **Queue** saves it in this browser for preparation. **Add by link** works for public job postings even if they are missing from the index.

Run `node --test` to check matching and ranking. Licenses for the bundled browser readers are in [vendor notices](vendor/NOTICE.txt).
