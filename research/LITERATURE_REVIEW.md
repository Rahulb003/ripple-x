# Research and feasibility notes
This implementation is a stage-A demonstrator. Its research question is whether low-cost capacity interventions chosen using paired schedule samples remain useful under held-out disruptions. Current samples establish software behavior only.

| Prior work | Relevance and limitation for this study |
|---|---|
| [Jira Plans](https://www.atlassian.com/software/jira/features/roadmaps) | Roadmaps, planning views and dependencies already exist. A workspace and branching interface alone cannot establish originality. |
| [Palantir Foundry Ontology](https://www.palantir.com/docs/foundry/ontology/overview) | Operational objects and links are existing platform concepts. Our domain schema is narrower and its input can be inspected locally. |
| [Google OR-Tools job-shop scheduling](https://developers.google.com/optimization/scheduling/job_shop) | Precedence and resource exclusion have mature constraint formulations. Our deterministic list scheduler provides a feasible heuristic. An exact small-instance solver is an appropriate future comparator. |
| [PSPLIB](https://www.om-db.wi.tum.de/psplib/) | Resource-constrained project benchmarks support independent objective-quality comparisons. They do not supply calibrated disruption frequencies for a particular team. The demo uses original synthetic fixtures. |
| [Rockafellar and Uryasev, Optimization of Conditional Value-at-Risk, 2000](https://doi.org/10.21314/JOR.2000.038) | Tail expectation is an established objective for robustness research. Future search should compare empirical tail loss with quantile constraints on held-out samples. |
 
The planning, scheduling and risk primitives have substantial precedent. RIFT is a proposed hybrid framework. Its research gap, incremental counterfactual computation and empirical advantage require investigation. The implemented bounded search is a reproducible baseline for that future work. No observational relationship in the demo establishes causal identification.

## Methodological sources
- Rainer Kolisch (1996), *Serial and parallel resource-constrained project scheduling methods revisited: Theory and computation*. Serial schedule generation has established theory and empirical comparisons. RIPPLE X uses a simpler deterministic priority order and does not provide an optimality guarantee. [DOI](https://doi.org/10.1016/0377-2217(95)00357-6)
- Dimitris Bertsimas and Melvyn Sim (2004), *The Price of Robustness*. Budgeted uncertainty formulations provide a principled comparison for future disruption budgets. The demo's single fixed shock is a conditional scenario. [DOI](https://doi.org/10.1287/opre.1030.0065)
- Judea Pearl (2009), *Causal inference in statistics: An overview*. Intervention semantics and identification assumptions motivate the separation between declared task dependencies and learned causal explanations. No causal discovery is performed here. [DOI](https://doi.org/10.1214/09-SS057)

Publisher or official product pages were checked for the sources in the table. Crossref metadata was checked for the three papers above and the CVaR paper. This is a focused feasibility survey. A systematic review with explicit inclusion criteria, citation tracing, competing commercial evaluations and replication is a later research deliverable.
