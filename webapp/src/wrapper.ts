/** Called with each notification the page constructs, after the browser has created it. */
export type OnNotificationCreated = (notification: Notification, options: NotificationOptions | undefined) => void;

/**
 * Replaces window.Notification with a constructor that behaves the same but reports each instance.
 * Mattermost discards the handle to every notification it shows, so this is the only place to get one.
 * Returns a function that puts the original constructor back.
 * @param win - the window whose Notification to wrap
 * @param onCreated - receives each new instance and the options it was created with
 */
export function wrapNotification(win: Window & typeof globalThis, onCreated: OnNotificationCreated): () => void {
    const Original = win.Notification;

    /**
     * Constructs a real Notification, so instanceof, statics and events are the browser's own.
     * @param title - the notification title
     * @param options - the notification options, passed through unchanged
     */
    const Wrapped = function Notification(this: unknown, title: string, options?: NotificationOptions) {
        if (!new.target) {
            throw new TypeError("Failed to construct 'Notification': Please use the 'new' operator.");
        }
        const notification = Reflect.construct(Original, [title, options], new.target) as Notification;
        try {
            onCreated(notification, options);
        } catch (error) {
            // Tracking must never break a notification the page asked for.
            console.error('notifyclear: tracking failed', error); // eslint-disable-line no-console
        }
        return notification;
    } as unknown as typeof Notification;

    // Statics (permission, requestPermission, maxActions) resolve through the original constructor.
    Object.setPrototypeOf(Wrapped, Original);
    Object.defineProperty(Wrapped, 'prototype', {value: Original.prototype});

    win.Notification = Wrapped;
    return () => {
        if (win.Notification === Wrapped) {
            win.Notification = Original;
        }
    };
}
