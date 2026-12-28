# Vendored three.js 0.187.0

MIT licence, see [LICENSE](LICENSE). Copied from the npm package so the site build needs no network and the page loads no third-party code.

- Source: `npm pack three@0.187.0`, integrity `sha512-Qiu7R+Cmh8CstZsY1uJOSWnVlfo7ZtNLV7mF8Jltk3LB3AtDu9cRZlcnRKkAk8Y4z6KKw35z7Y7Urd7jWY8etA==`
- `three.module.js` and `three.core.js` come from `build/`, unchanged.
- `OrbitControls.js` and `RoundedBoxGeometry.js` come from `examples/jsm/`. The only change is the import path: `'three'` became `'./three.module.js'`.

To update: repeat the steps with the new version, change the integrity value here, then build the blog image and open `/3d/`.
