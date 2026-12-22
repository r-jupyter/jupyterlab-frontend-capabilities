# Frontend capabilities protocol

Version 1. A frontend tells the kernel which protocols it implements, so that
code in the kernel knows whether a frontend will show what it sends, and can
send a frontend that connects later the state it missed.

Nothing in it is specific to a language. The kernel registers the comm
target, and the frontend opens comms to it: the reverse of most comm
protocols, because only the frontend knows when it connects.

## Transport

The kernel registers the comm target `r-jupyter.frontend-capabilities`. The
frontend opens one comm to it per kernel it connects to, as soon as it is
connected, and again after each restart. The kernel then has the announcement
before the first cell, also when a notebook is restarted and run at once.

A kernel without the target closes the comm, as Jupyter kernels do with an
unknown target: the frontend doesn't open it again until the kernel restarts.

## Announcing

The data of `comm_open`:

```json
{
  "version": 1,
  "capabilities": {
    "r-jupyter.frontend-capabilities": { "protocols": [1] },
    "r-jupyter.statusbar": { "protocols": [1] }
  }
}
```

- `version`: the version of this protocol.
- `capabilities`: what the frontend supports, by name. A name is the comm
  target or the MIME type of the protocol it implements, and `protocols` the
  versions of it the frontend speaks. The frontend announces this protocol
  itself, so that a kernel can tell it is there when nothing else is.

A capability can have other fields, which its own protocol defines, as
[settings](#settings) does. A kernel ignores those it doesn't know.

When what it supports changes, as when an extension is loaded later, the
frontend sends what it supports now, in full:

```json
{ "method": "update", "capabilities": { "...": { "protocols": [1] } } }
```

## Versions

A kernel that doesn't speak the version closes the comm with the versions it
speaks:

```json
{ "reason": "unsupported-version", "versions": [1] }
```

and an announcement it can't read with `{ "reason": "invalid" }`. The frontend
then doesn't announce again until the kernel restarts.

## Withdrawing

Closing the comm withdraws what it announced. The frontend closes it when the
notebook or console is closed or changes kernel, and when the page goes away
(`pagehide`): the kernel can't tell a closed page from its websocket.

A page that crashes, or loses its connection for good, can't close it, and
what it announced stays until the kernel restarts. A kernel should take an
announcement to mean that a frontend may support a protocol, not that one is
there to see what it sends.

## Connections

In a page, JupyterLab lets one connection per kernel handle comms: a console
opened on a notebook's kernel shares the notebook's announcement. Each page,
and each frontend, announces separately.

## Settings

The capability `r-jupyter.settings`, version 1, shares the settings of the
frontend's extensions with the kernel, so that what the user chooses once, in
the frontend, applies to the code of every notebook. The frontend is where
settings are kept, declared and validated.

### Which settings

Only those of the extensions that say so, with a field at the top of the schema
that declares them:

```json
{ "title": "Progress", "r-jupyter.settings": true, "properties": {} }
```

The others are never sent, and can't be changed: they may hold secrets, and a
kernel may run on another computer.

### From the frontend to the kernel

The capability has a field `settings`, by plugin, then by setting:

```json
{
  "r-jupyter.settings": {
    "protocols": [1],
    "settings": {
      "@r-jupyter/jupyterlab-progress:plugin": { "display": "cell" }
    }
  }
}
```

These are the effective settings: what the user chose, and the defaults for the
rest. A setting without either is absent. When one changes, however it does, the
frontend announces what it supports again, with an `update`.

An announcement repeats what it said before when something else changes, and a
page may not know of a change made in another. A kernel with several connections
should take as a change only what differs from what the same connection said
last.

### From the kernel to the frontend

The kernel opens a comm to the target `r-jupyter.settings` for each change, with
the data of `comm_open`:

```json
{
  "version": 1,
  "method": "set",
  "plugin": "@r-jupyter/jupyterlab-progress:plugin",
  "key": "display",
  "value": "statusbar"
}
```

- `set` changes the setting for good, as the user would. The schema of the
  extension must accept the value.
- `reset`, without a `value`, goes back to the default.

This changes what the user saved: a kernel does it only when code explicitly
asks for it, never because a variable or an option of the session changed.

The frontend closes the comm with its answer:

```json
{ "status": "ok" }
```

```json
{ "status": "error", "message": "..." }
```

or, for a version it doesn't speak,
`{ "status": "error", "reason": "unsupported-version", "versions": [1] }`. It
also shows errors to the user, since the kernel hears of them after the cell has
ended. When the setting changed, the kernel hears of its value through the
announcement, as for any change.

Every page connected to the kernel receives the request, and does the same
change. The kernel takes the first answer.
