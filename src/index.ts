import type {
  JupyterFrontEnd,
  JupyterFrontEndPlugin
} from '@jupyterlab/application';
import type { ISessionContext } from '@jupyterlab/apputils';
import { IConsoleTracker } from '@jupyterlab/console';
import { INotebookTracker } from '@jupyterlab/notebook';
import type { Kernel } from '@jupyterlab/services';
import type { JSONObject } from '@lumino/coreutils';

import type { IAnnounceComm, IAnnounceKernel } from './announcer';
import { COMM_TARGET, KernelAnnouncer, PROTOCOL_VERSION } from './announcer';
import { CapabilityRegistry } from './registry';
import { IFrontendCapabilities } from './tokens';

export { IFrontendCapabilities } from './tokens';

/**
 * The command through which extensions that don't depend on this package
 * register a capability, with `{ name, protocols }`. It returns the
 * registration, a disposable.
 */
export const REGISTER_COMMAND = 'frontend-capabilities:register';
export type { ICapability } from './tokens';

/** A kernel connection, as the announcer uses it. */
function announceKernel(kernel: Kernel.IKernelConnection): IAnnounceKernel {
  return {
    get status() {
      return kernel.status;
    },
    createComm: (target: string): IAnnounceComm => {
      const comm = kernel.createComm(target);
      let handler: ((msg: unknown) => void) | undefined;
      comm.onClose = msg => handler?.(msg);
      return {
        open: data => comm.open(data as JSONObject),
        send: data => comm.send(data as JSONObject),
        close: () => comm.close(),
        get onClose() {
          return handler;
        },
        set onClose(value) {
          handler = value;
        },
        get isDisposed() {
          return comm.isDisposed;
        }
      };
    }
  };
}

/**
 * Announces on each kernel connection of a session: when it connects, and
 * after each restart. Closing the notebook or console, or changing its
 * kernel, withdraws the announcement.
 */
function watch(
  sessionContext: ISessionContext,
  registry: CapabilityRegistry,
  announcers: Set<KernelAnnouncer>
): void {
  let kernel: Kernel.IKernelConnection | null = null;
  let announcer: KernelAnnouncer | null = null;

  const onStatus = (_: Kernel.IKernelConnection, status: Kernel.Status) => {
    announcer?.onStatus(status);
  };

  const release = () => {
    kernel?.statusChanged.disconnect(onStatus);
    if (announcer !== null) {
      announcer.withdraw();
      announcers.delete(announcer);
    }
    kernel = null;
    announcer = null;
  };

  const connect = () => {
    const next = sessionContext.session?.kernel ?? null;
    if (next === kernel) {
      return;
    }
    release();
    if (next === null) {
      return;
    }
    kernel = next;
    announcer = new KernelAnnouncer(
      announceKernel(next),
      () => registry.capabilities
    );
    announcers.add(announcer);
    next.statusChanged.connect(onStatus);
    next.disposed.connect(() => {
      if (kernel === next) {
        release();
      }
    });
  };

  sessionContext.kernelChanged.connect(connect);
  sessionContext.disposed.connect(() => {
    sessionContext.kernelChanged.disconnect(connect);
    release();
  });
  connect();
}

const plugin: JupyterFrontEndPlugin<IFrontendCapabilities> = {
  id: '@r-jupyter/jupyterlab-frontend-capabilities:plugin',
  description: 'Tells kernels what this frontend supports',
  autoStart: true,
  provides: IFrontendCapabilities,
  optional: [INotebookTracker, IConsoleTracker],
  activate: (
    app: JupyterFrontEnd,
    notebooks: INotebookTracker | null,
    consoles: IConsoleTracker | null
  ): IFrontendCapabilities => {
    const registry = new CapabilityRegistry();
    const announcers = new Set<KernelAnnouncer>();

    // The plugin announces itself, so that a kernel can tell it is there
    // even when no other extension registers.
    registry.register(COMM_TARGET, { protocols: [PROTOCOL_VERSION] });

    // Extensions can't share the token without depending on this package:
    // a command is found by its id.
    app.commands.addCommand(REGISTER_COMMAND, {
      label: 'Announce a capability to kernels',
      describedBy: {
        args: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            protocols: { type: 'array', items: { type: 'integer' } }
          },
          required: ['name', 'protocols']
        }
      },
      execute: args => {
        const { name, protocols } = args as {
          name: string;
          protocols: number[];
        };
        if (
          !Array.isArray(protocols) ||
          !protocols.every(version => Number.isInteger(version))
        ) {
          throw new Error(`${REGISTER_COMMAND}: protocols must be integers.`);
        }
        return registry.register(name, { protocols });
      }
    });

    registry.changed.connect(() => {
      for (const announcer of announcers) {
        announcer.update();
      }
    });

    // A page that goes away withdraws its announcements: the kernel can't
    // tell a page closed from its websocket. A page that is restored from
    // the browser's cache announces again once its kernels are idle.
    window.addEventListener('pagehide', () => {
      for (const announcer of announcers) {
        announcer.withdraw();
      }
    });

    for (const tracker of [notebooks, consoles]) {
      tracker?.forEach(panel =>
        watch(panel.sessionContext, registry, announcers)
      );
      tracker?.widgetAdded.connect((_, panel) =>
        watch(panel.sessionContext, registry, announcers)
      );
    }

    console.log(
      'JupyterLab extension @r-jupyter/jupyterlab-frontend-capabilities is activated!'
    );
    return registry;
  }
};

export default plugin;
