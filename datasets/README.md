# Synthetic data
atlas.json is an original authored example for software project scheduling. It contains twenty-four tasks (including three milestones) and five resource pools. The three risk nodes are derived at runtime. Values are hypothetical. There is no personally identifying or external project data. Machine examples are distributed with the project.

Generate a bounded project with `python datasets/generate.py --tasks 36 --teams 5 --seed 74 > sample.json`. Edges point from earlier to later generated tasks. Use --invalid cycle, missing, or duplicate to create validation fixtures. The generator is not a calibrated model of organizational behavior.

PSPLIB is a candidate for later comparative benchmarks. Third-party instances are not redistributed. Verify data-use terms before ingestion. External repository activity would need consent, privacy handling, temporal splits and outcome labels before it could support prediction evaluation.
