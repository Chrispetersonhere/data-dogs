# Filing parser fixtures

Synthetic 10-K / 10-Q HTML used by the section-parser tests. These are NOT
real SEC filings — they're hand-crafted to exercise specific parser edge
cases (TOC vs body precedence, nested divs, non-breaking spaces, missing
sections). Real 10-Ks are megabytes; copying them into the repo would be
wasteful and would invite "did the upstream filing change?" flakiness.

The files are deliberately small. Their only contract is the section
structure the parser is asked to extract.
