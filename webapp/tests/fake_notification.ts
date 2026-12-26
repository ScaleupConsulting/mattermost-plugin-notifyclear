/** A stand-in for the browser Notification, which jsdom lacks; close() fires 'close' as browsers do. */
export class FakeNotification extends EventTarget {
    static permission: NotificationPermission = 'granted';
    static requestPermission = jest.fn(async () => FakeNotification.permission);
    title: string;
    tag: string;
    closeCount = 0;

    /**
     * Records the arguments so tests can check they passed through unchanged.
     * @param title - the notification title
     * @param options - the notification options
     */
    constructor(title: string, options?: NotificationOptions) {
        super();
        this.title = title;
        this.tag = options?.tag ?? '';
    }

    /** Counts closes and fires the close event, like a browser closing a shown notification. */
    close() {
        this.closeCount++;
        this.dispatchEvent(new Event('close'));
    }
}
