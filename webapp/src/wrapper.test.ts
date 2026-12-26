import {FakeNotification} from '../tests/fake_notification';

import {wrapNotification} from './wrapper';

type Win = Window & typeof globalThis;

describe('wrapNotification', () => {
    let win: Win;

    beforeEach(() => {
        win = {Notification: FakeNotification} as unknown as Win;
    });

    test('constructs a real instance and reports it with its options', () => {
        const onCreated = jest.fn();
        wrapNotification(win, onCreated);

        const options = {body: 'hello', tag: 'post1'};
        const n = new win.Notification('Town Square', options);

        expect(n).toBeInstanceOf(FakeNotification);
        expect(n).toBeInstanceOf(win.Notification);
        expect(n.title).toBe('Town Square');
        expect(n.tag).toBe('post1');
        expect(onCreated).toHaveBeenCalledWith(n, options);
    });

    test('keeps the statics of the original constructor', async () => {
        wrapNotification(win, jest.fn());

        expect(win.Notification).not.toBe(FakeNotification);
        expect(win.Notification.permission).toBe('granted');
        await expect(win.Notification.requestPermission()).resolves.toBe('granted');
        expect(FakeNotification.requestPermission).toHaveBeenCalled();
        expect(win.Notification.name).toBe('Notification');
    });

    test('a failing callback does not stop the notification', () => {
        const error = jest.spyOn(console, 'error').mockImplementation(() => {});
        wrapNotification(win, () => {
            throw new Error('boom');
        });

        expect(() => new win.Notification('t')).not.toThrow();
        expect(error).toHaveBeenCalled();
        error.mockRestore();
    });

    test('calling without new throws like the browser does', () => {
        wrapNotification(win, jest.fn());
        expect(() => (win.Notification as unknown as (t: string) => void)('t')).toThrow(TypeError);
    });

    test('restore puts the original back', () => {
        const restore = wrapNotification(win, jest.fn());
        restore();
        expect(win.Notification).toBe(FakeNotification);
    });
});
