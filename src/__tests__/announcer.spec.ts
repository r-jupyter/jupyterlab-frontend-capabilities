import type { IAnnounceComm, IAnnounceKernel } from '../announcer';
import { COMM_TARGET, KernelAnnouncer } from '../announcer';
import { CapabilityRegistry } from '../registry';

/** A kernel that records the comms opened to it. */
class FakeKernel implements IAnnounceKernel {
  status = 'idle';
  connectionStatus = 'connecting';
  comms: FakeComm[] = [];

  createComm(target: string): IAnnounceComm {
    const comm = new FakeComm(target);
    this.comms.push(comm);
    return comm;
  }

  /** The kernel closes the last comm, as one without the target does. */
  refuse(): void {
    const comm = this.comms[this.comms.length - 1];
    comm.isDisposed = true;
    comm.onClose?.({});
  }
}

class FakeComm implements IAnnounceComm {
  constructor(readonly target: string) {}
  sent: Array<[string, Record<string, unknown>]> = [];
  isDisposed = false;
  onClose: ((msg: unknown) => void) | undefined = undefined;

  open(data: Record<string, unknown>) {
    this.sent.push(['open', data]);
  }
  send(data: Record<string, unknown>) {
    this.sent.push(['send', data]);
  }
  close() {
    this.sent.push(['close', {}]);
    this.isDisposed = true;
  }
}

describe('KernelAnnouncer', () => {
  let registry: CapabilityRegistry;
  const capabilities = () => registry.capabilities;

  beforeEach(() => {
    registry = new CapabilityRegistry();
    registry.register('r-jupyter.statusbar', { protocols: [1] });
  });

  it('announces as soon as the kernel is connected, before it is idle', () => {
    const kernel = new FakeKernel();
    kernel.status = 'unknown';
    const announcer = new KernelAnnouncer(kernel, capabilities);
    expect(kernel.comms).toHaveLength(0);
    announcer.onConnectionStatus('connected');
    announcer.onStatus('idle');
    expect(kernel.comms).toHaveLength(1);

    // JupyterLab connects again after a restart.
    kernel.comms[0].isDisposed = true;
    announcer.onStatus('restarting');
    announcer.onConnectionStatus('connecting');
    expect(kernel.comms).toHaveLength(1);
    announcer.onConnectionStatus('connected');
    announcer.onStatus('idle');
    expect(kernel.comms).toHaveLength(2);
  });

  it('keeps its announcement when only the connection was lost', () => {
    const kernel = new FakeKernel();
    kernel.connectionStatus = 'connected';
    const announcer = new KernelAnnouncer(kernel, capabilities);
    announcer.onStatus('unknown');
    announcer.onConnectionStatus('connecting');
    announcer.onConnectionStatus('connected');
    expect(kernel.comms).toHaveLength(1);
  });

  it('does not ask a kernel that refused when it connects again', () => {
    const kernel = new FakeKernel();
    const announcer = new KernelAnnouncer(kernel, capabilities);
    kernel.refuse();
    announcer.onConnectionStatus('connected');
    expect(kernel.comms).toHaveLength(1);
  });

  it('announces once the kernel is idle', () => {
    const kernel = new FakeKernel();
    kernel.status = 'starting';
    const announcer = new KernelAnnouncer(kernel, capabilities);
    expect(kernel.comms).toHaveLength(0);

    announcer.onStatus('idle');
    announcer.onStatus('busy');
    announcer.onStatus('idle');
    expect(kernel.comms).toHaveLength(1);
    expect(kernel.comms[0].target).toBe(COMM_TARGET);
    expect(kernel.comms[0].sent).toEqual([
      [
        'open',
        {
          version: 1,
          capabilities: { 'r-jupyter.statusbar': { protocols: [1] } }
        }
      ]
    ]);
    expect(announcer.announced).toBe(true);
  });

  it('sends updates when registrations change', () => {
    const kernel = new FakeKernel();
    const announcer = new KernelAnnouncer(kernel, capabilities);
    const registration = registry.register('b', { protocols: [2] });
    announcer.update();
    registration.dispose();
    announcer.update();

    const sent = kernel.comms[0].sent;
    expect(sent[1]).toEqual([
      'send',
      {
        method: 'update',
        capabilities: {
          'r-jupyter.statusbar': { protocols: [1] },
          b: { protocols: [2] }
        }
      }
    ]);
    expect(sent[2][1].capabilities).toEqual({
      'r-jupyter.statusbar': { protocols: [1] }
    });
  });

  it('announces again after a restart', () => {
    const kernel = new FakeKernel();
    const announcer = new KernelAnnouncer(kernel, capabilities);
    kernel.comms[0].isDisposed = true;

    announcer.onStatus('restarting');
    expect(announcer.announced).toBe(false);
    announcer.onStatus('starting');
    announcer.onStatus('idle');
    expect(kernel.comms).toHaveLength(2);
  });

  it("doesn't ask a kernel that refused again, until it restarts", () => {
    const kernel = new FakeKernel();
    const announcer = new KernelAnnouncer(kernel, capabilities);
    kernel.refuse();
    expect(announcer.refused).toBe(true);

    announcer.onStatus('busy');
    announcer.onStatus('idle');
    announcer.update();
    expect(kernel.comms).toHaveLength(1);

    announcer.onStatus('autorestarting');
    announcer.onStatus('idle');
    expect(kernel.comms).toHaveLength(2);
  });

  it('withdraws by closing the comm', () => {
    const kernel = new FakeKernel();
    const announcer = new KernelAnnouncer(kernel, capabilities);
    announcer.withdraw();
    announcer.withdraw();

    expect(kernel.comms[0].sent.map(([type]) => type)).toEqual([
      'open',
      'close'
    ]);
    expect(announcer.announced).toBe(false);
    expect(announcer.refused).toBe(false);
  });

  it('gives up on kernels without comms', () => {
    const kernel = new FakeKernel();
    kernel.createComm = () => {
      throw new Error('no comms');
    };
    const announcer = new KernelAnnouncer(kernel, capabilities);
    expect(announcer.refused).toBe(true);
  });
});

describe('CapabilityRegistry', () => {
  it('registers, replaces and withdraws capabilities', () => {
    const registry = new CapabilityRegistry();
    let changes = 0;
    registry.changed.connect(() => changes++);

    const first = registry.register('a', { protocols: [1] });
    const second = registry.register('a', { protocols: [1, 2] });
    expect(registry.capabilities).toEqual({ a: { protocols: [1, 2] } });

    // The replaced registration no longer withdraws it.
    first.dispose();
    expect(registry.capabilities).toEqual({ a: { protocols: [1, 2] } });

    second.dispose();
    expect(registry.capabilities).toEqual({});
    expect(changes).toBe(3);
  });

  it('copies what it is given', () => {
    const registry = new CapabilityRegistry();
    const protocols = [1];
    registry.register('a', { protocols });
    protocols.push(2);
    registry.capabilities.a.protocols.push(3);
    expect(registry.capabilities).toEqual({ a: { protocols: [1] } });
  });

  it('needs a name', () => {
    expect(() =>
      new CapabilityRegistry().register('', { protocols: [1] })
    ).toThrow();
  });
});
