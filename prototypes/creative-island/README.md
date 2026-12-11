# Creative Island standalone entry

This entry renders the same creative-world components used by the opt-in app modal, without account or production app providers.

```bash
node scripts/build-creative-island-preview.cjs
python3 -m http.server 8082 --bind 127.0.0.1 --directory dist/creative-island
```

Open `http://127.0.0.1:8082`. All assets are bundled in the generated HTML, and outgoing connections are blocked by its content-security policy. Saved preview creations and checkpoints remain in a separate local collection for this browser origin; export copies before changing origins or clearing browser data. No account or real progress records are used.

See [the complete preview guide](../../docs/creative-island-prototype.md) for the isolated Mac checkout, Metro commands, compatible development-client requirements, interaction test, validation evidence, and remaining work.
