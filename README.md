# jupyterlab-frontend-capabilities

A JupyterLab plugin through which extensions tell the kernel what the
frontend supports, so that code in the kernel knows whether a frontend will
show what it sends, and can send a frontend that connects later the state it
missed. It knows nothing of the kernel's language.

Work in progress: see [r-jupyter/hera#25](https://github.com/r-jupyter/hera/issues/25).
