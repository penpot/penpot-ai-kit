# 05 — Anti-rationalization (component inventory)

> When you catch yourself reaching for one of these, stop and do the countermeasure instead.

| Excuse | Why it's wrong | Countermeasure |
|--------|----------------|----------------|
| "`Card` in Penpot is probably `ArticleCard` in code." | A guessed match hides a missing component — the exact thing the inventory exists to show. | Leave it *missing*; list it at the checkpoint; record the user's answer as an alias. |
| "Two candidates — I'll take the one in `components/`." | The tool does not know which one the designer meant. | It is an *ambiguity*: ask, then write the alias. |
| "It's obviously design-only, I'll mark it Penpot only." | *Penpot only* is a decision with a reason, and it is the user's. | Propose the wording; write it to the config only when confirmed. |
| "The scanner found 95 components, good enough." | Static analysis misses factories, re-exports and remote prop types — silently. | Spot-check components against source; read the scanner's notes; say what you corrected. |
| "The code has no `Large`, so the design drifted." | The comparison reads prop types; the value may live in CSS or under another name. | Present it as a lead; confirm in the source before it becomes `drift`. |
| "Hover is missing in code." | Interaction states are CSS, not props. | Never report them; the tool already excludes them. |
| "40 icons are missing in code." | They are one `Icon` component with a `name` prop. | Group them (`config.groups`); report the members that really are absent. |
| "There's no success token, I'll use the brand green I remember." | An invented or remembered colour is not the design system. | Leave the role on its neutral fallback and list it as unmapped. |
| "The tertiary text is a bit light, but it is the system's token." | The report's labels must be readable; the build measured it. | Map a stronger token to that role and tell the user why. |
| "I'll drop the story straight into `src/stories/`." | Writing into someone's Storybook is a change to their repo. | Agree the folder at the Phase 0 checkpoint; never overwrite an existing story silently. |
| "I'll upload the HTML somewhere so they can share it." | It carries team ids, board links and source paths. | Leave the file locally; publishing is the user's call. |
| "There's no code yet, so I'll scaffold a few components to compare against." | Nobody asked for code, and stubs would show as "built". | Design-only mode: inventory the Penpot side and report the shape each component implies. |
| "With no code there is nothing to report." | The design inventory, its families and naming loose ends are exactly what a team needs before building. | Run without `--code` and walk the user through the hints. |
| "The decisions should be in Penpot too — I'll write the annotations while I'm at it." | It is the one step that changes the user's file; it is theirs to ask for. | Offer Phase 6; dry run, show the plan, write only on a yes, after a restore point. |
| "There's no library yet, so I'll draw the components from the code." | That is a different job (`penpot-component-factory`), and nobody asked. | Code-only mode: report the inventory and the shape each component implies. |
| "The token values differ, so the code is wrong." | The difference is a fact; which side is right is a decision. | Report both values per mode and ask. |
| "The other Penpot file is not open — I'll skip it." | A partial inventory presented as whole is wrong. | Ask the user to open it (or to authorise navigation); otherwise state the scope in the report. |
| "Same config as last time, nothing to show." | Components get added, renamed and deleted on both sides. | On a refresh, diff against the previous data file and report what changed. |
