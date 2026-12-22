# AGENTS.md

Instructions for coding agents and contributors.

## What this is

The JupyterLab plugin `@r-jupyter/jupyterlab-frontend-capabilities` (Python
package `jupyterlab_frontend_capabilities`): extensions register the
protocols they implement, and the plugin announces them to each kernel, over
the comm protocol of [PROTOCOL.md](PROTOCOL.md). The xeus-r kernel receives
them, and [hera](https://github.com/r-jupyter/hera) reads them for R
packages. Created from the JupyterLab extension template
(`.copier-answers.yml`).

- `PROTOCOL.md`: the protocol, independent of any language.
- `src/tokens.ts`: the token other extensions use, `IFrontendCapabilities`.
- `src/registry.ts`: what is registered, by name.
- `src/announcer.ts`: the announcement to one kernel connection: opened when
  the kernel is connected, again after a restart, updated, withdrawn.
- `src/settings.ts`: the settings of extensions, announced to kernels, and
  changed when kernels ask.
- `src/index.ts`: the two plugins, announcements and settings; follows the
  kernels of notebooks and consoles, and withdraws when the page goes away.

## Build and check

With [pixi](https://pixi.sh): `pixi run build`, `pixi run test` (Jest),
`pixi run lint`, and `pixi run ui-test` (Playwright, `ui-tests/`), which runs
with the Python kernel, or with xeus-r's with `CAPABILITIES_KERNEL=xr` (see
`CONTRIBUTING.md`). Releases: `RELEASE.md`.

## Invariants

- `PROTOCOL.md` is the contract with kernels, released separately. A change
  that an older side would misunderstand gets a new version
  (`PROTOCOL_VERSION` in `src/announcer.ts`), and PROTOCOL.md changes first.
- The plugin knows nothing of R: no check of the kernel's language. A kernel
  without the target refuses the comm, and the plugin doesn't ask it again
  until it restarts.
- Settings are shared only by the extensions whose schema says so
  (`r-jupyter.settings`), to read and to change alike. The setting registry
  keeps and validates them: the plugin has no settings of its own, and knows
  none of those it shares.
- No UI, but for the notification that says why a setting couldn't change. The
  plugin announces; what kernels do with it is theirs.
- Other extensions depend on it through the optional token only, and keep
  working without it.
