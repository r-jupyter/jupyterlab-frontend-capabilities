# jupyterlab-frontend-capabilities

[![Github Actions Status](https://github.com/r-jupyter/jupyterlab-frontend-capabilities/workflows/Build/badge.svg)](https://github.com/r-jupyter/jupyterlab-frontend-capabilities/actions/workflows/build.yml)

> [!IMPORTANT]
> This repository is archived. r-jupyter's JupyterLab extensions now tell
> kernels what they support themselves, and don't need this one.
>
> - The protocol, and how an extension announces what it speaks:
>   [hera's PROTOCOL.md](https://github.com/r-jupyter/hera/blob/main/PROTOCOL.md).
> - The settings shared with kernels:
>   [jupyter's PROTOCOL.md](https://github.com/r-jupyter/jupyter/blob/main/PROTOCOL.md),
>   implemented by
>   [jupyterlab-r-progress](https://github.com/r-jupyter/jupyterlab-r-progress).

A JupyterLab plugin through which extensions tell the kernel what the
frontend supports. Code in the kernel can then tell whether a frontend will
show what it sends, and send a frontend that connects later the state it
missed: the status items already shown, say.

It speaks the comm protocol of [PROTOCOL.md](PROTOCOL.md), which knows
nothing of the kernel's language. The xeus-r kernel speaks it from 1.0.0
([jupyter-xeus/xeus-r#352](https://github.com/jupyter-xeus/xeus-r/pull/352)),
and [hera](https://github.com/r-jupyter/hera) reads it for R packages:

```r
hera::frontend_has("r-jupyter.statusbar", protocol = 1)
hera::frontend_on_announce(function(capabilities, connection) {
  # send what a frontend that just connected missed
})
```

## For extensions

Register the protocols your extension implements, under the name of its comm
target or MIME type:

```ts
import { IFrontendCapabilities } from '@r-jupyter/jupyterlab-frontend-capabilities';

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'my-extension:plugin',
  autoStart: true,
  optional: [IFrontendCapabilities],
  activate: (app, capabilities: IFrontendCapabilities | null) => {
    capabilities?.register('my-extension.target', { protocols: [1] });
  }
};
```

Make the token optional: the extension keeps working without the plugin, and
kernels just don't know about it.

The token needs this package as a shared dependency. Without it, register
through the command `frontend-capabilities:register`, once the application is
restored, when the plugin is there:

```ts
void app.restored.then(() => {
  if (app.commands.hasCommand('frontend-capabilities:register')) {
    void app.commands.execute('frontend-capabilities:register', {
      name: 'my-extension.target',
      protocols: [1]
    });
  }
});
```

The command returns the registration: disposing it withdraws the capability.

## Settings

Extensions can share their settings with kernels, so that a choice made in the
Settings Editor applies to the code of notebooks. Say so at the top of the
extension's schema, in `schema/plugin.json`:

```json
"r-jupyter.settings": true
```

Kernels then have its effective settings, and hear when they change. They can
also change them, when code asks to: the schema decides what is accepted. The
settings of other extensions are never shared. In R, see
[`settings_get()` and `settings_bind()`](https://paon.science/jupyter/) of
the jupyter package.

It is a plugin of its own, `@r-jupyter/jupyterlab-frontend-capabilities:settings`,
which `jupyter labextension disable` turns off.

## Requirements

- JupyterLab >= 4.0.0

## Install

```bash
pip install jupyterlab_frontend_capabilities
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), and [AGENTS.md](AGENTS.md) for how
the code is organised.
