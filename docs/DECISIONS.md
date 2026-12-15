# Architecture decision records
1. Adopt software delivery as the first domain. Precedence and resource capacity have explicit feasibility constraints and hand-checkable cases.
2. Use a modular monolith. The scheduler and web pages share small, bounded inputs. Separate deployment and message-broker overhead have no measured benefit here.
3. Separate model revisions from simulations. Version snapshots simplify deterministic branch replay and keep hypothetical actions isolated.
4. Use transparent rules for risk alerts. Missing empirical outcomes prevent calibration of arbitrary risk probabilities.
5. Use paired seeded trials and finite search. This exposes the action catalogue and termination bound. Minimum cost refers to the tested one-team policies.
6. Default to Command Centre with original synthetic data. Put the product explanation and interactive introduction on a separate route. This supplies immediate exploratory value without onboarding barriers.
7. Keep the working preview owner-private. Durable public deployment, network exposure, paid resources and sharing require separate authorization and readiness checks.
