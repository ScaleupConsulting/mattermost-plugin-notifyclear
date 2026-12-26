import type {Store} from 'redux';

import {isCollapsedThreadsEnabled} from 'mattermost-redux/selectors/entities/preferences';

import manifest from 'manifest';

import {createTracker} from './tracker';
import type {PostRef, ReadState} from './tracker';
import {wrapNotification} from './wrapper';

type DesktopNotificationHook = (post: PostRef, msgProps: unknown, channel: unknown, teamId: string, args: unknown) => Promise<{args: unknown}>;

type PluginRegistry = {
    registerDesktopNotificationHook(hook: DesktopNotificationHook): string;
};

/**
 * Detects the Mattermost desktop app, the same test the webapp's own isDesktopApp makes.
 * The desktop app shows notifications through its own bridge, so there is nothing here to close.
 */
export function isDesktopApp(): boolean {
    const ua = window.navigator.userAgent;
    return ua.indexOf('Mattermost') !== -1 && ua.indexOf('Electron') !== -1;
}

export default class Plugin {
    private restore?: () => void;
    private unsubscribe?: () => void;

    /**
     * Wraps the Notification constructor, records each notified post, and closes notifications as they are read.
     * @param registry - the webapp plugin registry
     * @param store - the webapp redux store
     */
    public async initialize(registry: PluginRegistry, store: Store) {
        if (isDesktopApp() || !('Notification' in window)) {
            return;
        }
        const tracker = createTracker();

        registry.registerDesktopNotificationHook(async (post, _msgProps, _channel, _teamId, args) => {
            tracker.recordPost(post, isCollapsedThreadsEnabled(store.getState()));
            return {args};
        });

        this.restore = wrapNotification(window, (notification, options) => {
            tracker.attach(notification, options?.tag, store.getState() as ReadState);
        });

        this.unsubscribe = store.subscribe(() => {
            if (tracker.size() > 0) {
                tracker.check(store.getState() as ReadState);
            }
        });
    }

    /** Puts the browser's Notification back and stops watching the store when the plugin is disabled. */
    public uninitialize() {
        this.unsubscribe?.();
        this.restore?.();
    }
}

declare global {
    interface Window {
        registerPlugin(pluginId: string, plugin: Plugin): void;
    }
}

window.registerPlugin(manifest.id, new Plugin());
