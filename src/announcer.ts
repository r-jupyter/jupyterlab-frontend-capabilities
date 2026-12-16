import type { ICapability } from './tokens';

/**
 * The protocol, documented in PROTOCOL.md: the comm target the kernel
 * registers, and the versions this plugin speaks.
 */
export const COMM_TARGET = 'r-jupyter.frontend-capabilities';
export const PROTOCOL_VERSION = 1;

/** What the announcer needs of a comm: JupyterLab's, or a fake in tests. */
export interface IAnnounceComm {
  open(data: Record<string, unknown>): unknown;
  send(data: Record<string, unknown>): unknown;
  close(): unknown;
  onClose: ((msg: unknown) => void) | undefined;
  readonly isDisposed: boolean;
}

/** What the announcer needs of a kernel connection. */
export interface IAnnounceKernel {
  readonly status: string;
  createComm(target: string): IAnnounceComm;
}

/** Statuses after which the kernel's process, and its comms, are gone. */
const ENDED = ['restarting', 'autorestarting', 'dead'];

/**
 * Announces capabilities to one kernel connection, over one comm.
 *
 * The comm is opened once the kernel is idle, after it starts and after
 * each restart. A kernel that closes it, because it has no such target (as
 * ipykernel) or doesn't speak the version, isn't asked again until it
 * restarts: there is no loop of refusals.
 *
 * In a page, JupyterLab lets one connection per kernel handle comms: a
 * console opened on a notebook's kernel can't open one, and needn't, since
 * the page has already announced to that kernel.
 */
export class KernelAnnouncer {
  constructor(
    private readonly _kernel: IAnnounceKernel,
    private readonly _capabilities: () => Record<string, ICapability>
  ) {
    this.onStatus(_kernel.status);
  }

  /** Whether the announcement is open on the kernel. */
  get announced(): boolean {
    return this._comm !== null && !this._comm.isDisposed;
  }

  /** Whether the kernel's current process refused the announcement. */
  get refused(): boolean {
    return this._refused;
  }

  /** Follows the kernel's status. */
  onStatus(status: string): void {
    if (ENDED.includes(status)) {
      this._comm = null;
      this._refused = false;
    } else if (status === 'idle' && !this.announced && !this._refused) {
      this._open();
    }
  }

  /** Sends what is announced now, after a registration changed. */
  update(): void {
    if (this.announced) {
      this._comm!.send({
        method: 'update',
        capabilities: this._capabilities()
      });
    }
  }

  /** Withdraws the announcement, as when the connection goes away. */
  withdraw(): void {
    const comm = this._comm;
    this._comm = null;
    if (comm !== null && !comm.isDisposed) {
      comm.onClose = undefined;
      comm.close();
    }
  }

  private _open(): void {
    let comm: IAnnounceComm;
    try {
      comm = this._kernel.createComm(COMM_TARGET);
    } catch {
      // A kernel without comms, or a connection that doesn't handle them.
      this._refused = true;
      return;
    }
    comm.onClose = () => {
      if (this._comm === comm) {
        this._comm = null;
        this._refused = true;
      }
    };
    this._comm = comm;
    comm.open({
      version: PROTOCOL_VERSION,
      capabilities: this._capabilities()
    });
  }

  private _comm: IAnnounceComm | null = null;
  private _refused = false;
}
