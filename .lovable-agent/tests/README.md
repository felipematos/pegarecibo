# Lovable Preview tests

Canonical workspace for Preview test plans, profiles, and results (Lovable Agent Skills).

- Plans: `plans/`
- Profiles: `profiles/`
- Results: `results/`

Automatic runs (see `.lovable-agent/config.json`):

- After implementing a feature: affected plans (`testing.test_after_implementation`)
- After a YOLO deploy: smoke plans (`testing.test_after_deploy: smoke`)

If no plans exist yet, create them with `/lovable:test-init` (or the test wizard). Do not block
implementation when browser Preview is unavailable; provide a manual checklist instead.

Never commit `.lovable-agent/preview-token.local`.
