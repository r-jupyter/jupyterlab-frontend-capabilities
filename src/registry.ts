import { JSONExt } from '@lumino/coreutils';
import { DisposableDelegate } from '@lumino/disposable';
import type { IDisposable } from '@lumino/disposable';
import { Signal } from '@lumino/signaling';
import type { ISignal } from '@lumino/signaling';

import type { ICapability, IFrontendCapabilities } from './tokens';

/** The capabilities extensions registered, by name. */
export class CapabilityRegistry implements IFrontendCapabilities {
  register(name: string, capability: ICapability): IDisposable {
    if (typeof name !== 'string' || name === '') {
      throw new Error('A capability needs a name.');
    }
    const entry = JSONExt.deepCopy(capability);
    this._entries.set(name, entry);
    this._changed.emit();
    return new DisposableDelegate(() => {
      // A later registration under the same name replaced this one.
      if (this._entries.get(name) === entry) {
        this._entries.delete(name);
        this._changed.emit();
      }
    });
  }

  get capabilities(): Record<string, ICapability> {
    const result: Record<string, ICapability> = {};
    for (const [name, entry] of this._entries) {
      result[name] = JSONExt.deepCopy(entry);
    }
    return result;
  }

  /** Emitted when a capability is registered or withdrawn. */
  get changed(): ISignal<this, void> {
    return this._changed;
  }

  private readonly _entries = new Map<string, ICapability>();
  private readonly _changed = new Signal<this, void>(this);
}
