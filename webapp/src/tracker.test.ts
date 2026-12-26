import {FakeNotification} from '../tests/fake_notification';

import {createTracker} from './tracker';
import type {ReadState} from './tracker';

type ThreadEntry = {last_viewed_at?: number; unread_replies?: number; unread_mentions?: number};

/**
 * Builds the store slice the tracker reads.
 * @param members - channel id to last_viewed_at
 * @param threads - thread id to thread read state
 */
function state(members: Record<string, number> = {}, threads: Record<string, ThreadEntry> = {}): ReadState {
    const myMembers = Object.fromEntries(Object.entries(members).map(([id, at]) => [id, {last_viewed_at: at}]));
    return {entities: {channels: {myMembers}, threads: {threads}}};
}

const post = {id: 'p1', channel_id: 'c1', root_id: '', create_at: 1000};
const reply = {id: 'p2', channel_id: 'c1', root_id: 'r1', create_at: 2000};

/** Creates a fake notification cast to the DOM type the tracker takes. */
function notify(tag: string) {
    return new FakeNotification('t', {tag}) as unknown as Notification & FakeNotification;
}

describe('channel notifications', () => {
    test('close when the channel is viewed after the post', () => {
        const tracker = createTracker();
        tracker.recordPost(post, true);
        const n = notify('p1');
        tracker.attach(n, 'p1', state({c1: 500}));

        tracker.check(state({c1: 500}));
        expect(n.closeCount).toBe(0);

        tracker.check(state({c1: 1500}));
        expect(n.closeCount).toBe(1);
        expect(tracker.size()).toBe(0);
    });

    test('a view older than the post does not close it', () => {
        const tracker = createTracker();
        tracker.recordPost(post, true);
        const n = notify('p1');
        tracker.attach(n, 'p1', state({c1: 500}));

        tracker.check(state({c1: 900}));
        expect(n.closeCount).toBe(0);
    });

    test('a last_viewed_at already past the post at creation is not treated as a read', () => {
        const tracker = createTracker();
        tracker.recordPost(post, true);
        const n = notify('p1');
        tracker.attach(n, 'p1', state({c1: 1200}));

        tracker.check(state({c1: 1200}));
        expect(n.closeCount).toBe(0);
    });

    test('a reply without collapsed threads closes with its channel', () => {
        const tracker = createTracker();
        tracker.recordPost(reply, false);
        const n = notify('p2');
        tracker.attach(n, 'p2', state({c1: 500}));

        tracker.check(state({c1: 2500}));
        expect(n.closeCount).toBe(1);
    });

    test('closes every notification of the channel', () => {
        const tracker = createTracker();
        tracker.recordPost(post, true);
        tracker.recordPost({...post, id: 'p3', create_at: 1100}, true);
        const a = notify('p1');
        const b = notify('p3');
        tracker.attach(a, 'p1', state({c1: 500}));
        tracker.attach(b, 'p3', state({c1: 500}));

        tracker.check(state({c1: 1200}));
        expect([a.closeCount, b.closeCount]).toEqual([1, 1]);
    });
});

describe('thread notifications', () => {
    test('a collapsed-threads reply closes when the thread is read, not the channel', () => {
        const tracker = createTracker();
        tracker.recordPost(reply, true);
        const n = notify('p2');
        tracker.attach(n, 'p2', state({c1: 500}, {r1: {last_viewed_at: 100}}));

        tracker.check(state({c1: 3000}, {r1: {last_viewed_at: 100, unread_replies: 1}}));
        expect(n.closeCount).toBe(0);

        tracker.check(state({c1: 3000}, {r1: {last_viewed_at: 2100, unread_replies: 0}}));
        expect(n.closeCount).toBe(1);
    });

    test('a thread read for the first time creates its entry and closes', () => {
        const tracker = createTracker();
        tracker.recordPost(reply, true);
        const n = notify('p2');
        tracker.attach(n, 'p2', state());

        tracker.check(state({}, {r1: {last_viewed_at: 2100, unread_replies: 0, unread_mentions: 0}}));
        expect(n.closeCount).toBe(1);
    });

    test('mark all threads read zeroes the counts and closes', () => {
        const tracker = createTracker();
        tracker.recordPost(reply, true);
        const n = notify('p2');
        tracker.attach(n, 'p2', state({}, {r1: {last_viewed_at: 100, unread_replies: 0}}));

        tracker.check(state({}, {r1: {last_viewed_at: 100, unread_replies: 0}}));
        expect(n.closeCount).toBe(0);

        tracker.check(state({}, {r1: {last_viewed_at: 100, unread_replies: 1, unread_mentions: 1}}));
        expect(n.closeCount).toBe(0);

        tracker.check(state({}, {r1: {last_viewed_at: 100, unread_replies: 0, unread_mentions: 0}}));
        expect(n.closeCount).toBe(1);
    });
});

describe('correlation and lifetime', () => {
    test('ignores notifications without a recorded post', () => {
        const tracker = createTracker();
        tracker.attach(notify(''), '', state());
        tracker.attach(notify('other'), 'other', state());
        expect(tracker.size()).toBe(0);
    });

    test('a recorded post is claimed by one notification only', () => {
        const tracker = createTracker();
        tracker.recordPost(post, true);
        tracker.attach(notify('p1'), 'p1', state());
        tracker.attach(notify('p1'), 'p1', state());
        expect(tracker.size()).toBe(1);
    });

    test('a notification closed by the user or browser stops being tracked', () => {
        const tracker = createTracker();
        tracker.recordPost(post, true);
        const n = notify('p1');
        tracker.attach(n, 'p1', state({c1: 500}));

        n.dispatchEvent(new Event('close'));
        expect(tracker.size()).toBe(0);

        tracker.check(state({c1: 1500}));
        expect(n.closeCount).toBe(0);
    });

    test('a recorded post nobody claims expires', () => {
        let now = 0;
        const tracker = createTracker(() => now);
        tracker.recordPost(post, true);
        now = 61_000;
        tracker.recordPost(reply, true);

        tracker.attach(notify('p1'), 'p1', state());
        expect(tracker.size()).toBe(0);
        tracker.attach(notify('p2'), 'p2', state());
        expect(tracker.size()).toBe(1);
    });
});
