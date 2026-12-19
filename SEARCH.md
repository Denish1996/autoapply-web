# Keyword search on GitHub Pages

The Jobs tab combines two sources without changing a user's saved preferences when they submit a query.

- **Account jobs** come from the existing feed service, with ordinary filters, history and résumé scores. The client requests title variants and a small set of anchor terms, then checks the actual title, company or confirmed description hits. A previous board search flag is not a keyword match. Use **Save search** to add the terms to regular discovery. This preserves existing terms, countries and permissions.
- **Daily index** uses the [Stapply CC0 datasets](https://data.stapply.ai/) in a dedicated browser worker. It loads selected columns by anonymous byte range from fixed dataset URLs. No keywords, coordinates, profile, account token or résumé go to the index. Searches read batches, not the entire database. Use **Search more employers** for another batch. Job Bank Canada is included for Canada and All countries; Workday, Greenhouse and Phenom contribute international results. Additional batches include Ashby and Lever. Browser memory caches up to 18 MB of compressed ranges; a new session can require another download. On browsers signaling data saver, expansion is opt-in.

The public results are recent (at most 30 days) and need a usable HTTPS link, location and posting date. A stale dataset, stale listing or passed deadline is excluded. The index is not a guarantee a position is still open. **Verified open** requires a current positive employer-board check. Not all sites support this in the browser. Checks use bounded batches, and unsupported or temporarily unreachable boards are not treated as proof of closure. Employer and index data may change after a search.

## Controls

- Try `Business Analyst`, `QA`, `C++ Developer`, `Data Analyst, BI Analyst` or `"Product Manager"`. Quotes require the phrase; commas, `OR` and `|` separate alternatives. Use **Most relevant**, **Newest first** or **Best résumé match** to sort keyword searches. The regular feed has its own sort.
- Skills can match confirmed account descriptions. Enable **Include description matches** for role descriptions or **Title matches only** to narrow the results. The public catalog does not download descriptions.
- **Top matches** shows scored account jobs. Advanced filters requiring salary, experience, degree, sponsorship or résumé scores use only the account feed. **Search everywhere** must be on for supplemental public results.
- **View posting** opens the original site. **Add job** opens the existing import-by-link dialog for review. Public suggestions have no tracker ID or résumé score. They are not eligible for batch applications. **Auto Apply only** excludes manual listings. No applications are started by a search or an import.

Run `node --test tests/job-search.test.mjs tests/job-countries.test.mjs` from this repository to test search and location matching without using any account. The bundled browser reader and its MIT notices are in the vendor directory.
