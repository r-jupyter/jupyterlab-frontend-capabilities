import { Token } from '@lumino/coreutils';
import type { PartialJSONValue } from '@lumino/coreutils';
import type { IDisposable } from '@lumino/disposable';

/** What an extension announces for a capability. */
export interface ICapability {
  /** The versions of the capability's protocol the extension speaks. */
  protocols: number[];
  /** Whatever else the capability's protocol announces, as JSON. */
  [field: string]: PartialJSONValue | undefined;
}

/**
 * The capabilities this frontend announces to the kernels it connects to.
 *
 * An extension registers the protocols it implements, under the name of its
 * comm target or MIME type, and code in the kernel can then tell whether a
 * frontend will show what it sends.
 */
export interface IFrontendCapabilities {
  /**
   * Announces a capability to every kernel, now and when they restart.
   * Disposing the result withdraws it.
   */
  register(name: string, capability: ICapability): IDisposable;

  /** What is announced, by name. */
  readonly capabilities: Record<string, ICapability>;
}

export const IFrontendCapabilities = new Token<IFrontendCapabilities>(
  '@r-jupyter/jupyterlab-frontend-capabilities:IFrontendCapabilities',
  'Tells kernels what this frontend supports. Register the protocols your extension implements.'
);
