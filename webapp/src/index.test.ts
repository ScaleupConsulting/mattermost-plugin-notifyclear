import {FakeNotification} from '../tests/fake_notification';

type Listener = () => void;
type Hook = (post: unknown, msgProps: unknown, channel: unknown, teamId: string, args: unknown) => Promise<{args: unknown}>;

/**
 * A minimal redux-like store whose state tests replace to simulate a read landing.
 * @param initial - the starting state
 */
function fakeStore(initial: unknown) {
    let current = initial;
    const listeners = new Set<Listener>();
    return {
        getState: () => current,
        subscribe: (l: Listener) => {
            listeners.add(l);
            return () => listeners.delete(l);
        },
        setState: (next: unknown) => {
            current = next;
            listeners.forEach((l) => l());
        },
    };
}

/**
 * Builds a state with collapsed threads always on and one channel member.
 * @param lastViewedAt - the channel member's last_viewed_at
 */
function storeState(lastViewedAt: number) {
    return {
        entities: {
            general: {config: {CollapsedThreads: 'always_on'}},
            preferences: {myPreferences: {}},
            channels: {myMembers: {c1: {last_viewed_at: lastViewedAt}}},
            threads: {threads: {}},
        },
    };
}

/** Loads the plugin module fresh and returns the instance it registered. */
function loadPlugin() {
    let registered: {initialize: (r: unknown, s: unknown) => Promise<void>; uninitialize: () => void} | undefined;
    window.registerPlugin = (_id: string, plugin: unknown) => {
        registered = plugin as typeof registered;
    };
    jest.isolateModules(() => {
        require('./index'); // eslint-disable-line global-require
    });
    return registered!;
}

describe('Plugin', () => {
    const userAgent = window.navigator.userAgent;

    beforeEach(() => {
        (window as unknown as {Notification: unknown}).Notification = FakeNotification;
    });

    afterEach(() => {
        Object.defineProperty(window.navigator, 'userAgent', {value: userAgent, configurable: true});
    });

    test('closes a hooked post notification once its channel is read', async () => {
        const plugin = loadPlugin();
        let hook: Hook | undefined;
        const registry = {registerDesktopNotificationHook: (h: Hook) => {
            hook = h;
            return 'id';
        }};
        const store = fakeStore(storeState(500));
        await plugin.initialize(registry, store);

        const args = {title: 't', notify: true};
        await expect(hook!({id: 'p1', channel_id: 'c1', root_id: '', create_at: 1000}, {}, {}, 'team', args)).resolves.toEqual({args});

        const n = new window.Notification('t', {tag: 'p1'}) as unknown as FakeNotification;
        expect(n).toBeInstanceOf(FakeNotification);

        store.setState(storeState(1500));
        expect(n.closeCount).toBe(1);

        plugin.uninitialize();
        expect(window.Notification).toBe(FakeNotification);
    });

    test('does nothing in the desktop app', async () => {
        Object.defineProperty(window.navigator, 'userAgent', {value: 'Mozilla/5.0 Mattermost/6.0.0 Electron/38.0.0', configurable: true});
        const plugin = loadPlugin();
        const registry = {registerDesktopNotificationHook: jest.fn()};
        await plugin.initialize(registry, fakeStore(storeState(500)));

        expect(registry.registerDesktopNotificationHook).not.toHaveBeenCalled();
        expect(window.Notification).toBe(FakeNotification);
    });
});
