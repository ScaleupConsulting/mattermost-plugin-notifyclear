/** The parts of a post that decide which read state clears its notification. */
export type PostRef = {
    id: string;
    channel_id: string;
    root_id: string;
    create_at: number;
};

/** The slice of Mattermost's redux state the tracker reads. */
export type ReadState = {
    entities: {
        channels: {myMembers: Record<string, {last_viewed_at: number} | undefined>};
        threads: {threads: Record<string, {last_viewed_at?: number; unread_replies?: number; unread_mentions?: number} | undefined>};
    };
};

type Target = {kind: 'channel'; channelId: string} | {kind: 'thread'; threadId: string};

type Pending = {target: Target; createAt: number; recordedAt: number};

type Tracked = {
    notification: Notification;
    target: Target;
    createAt: number;
    baseLastViewedAt: number | undefined;
    sawUnread: boolean;
};

// A posted event reaches the Notification constructor within a few awaits; anything older was never shown.
const PENDING_TTL_MS = 60_000;

/**
 * Reads the last-viewed time and unread flag for a target from the store.
 * Both rules below need it, and the shapes differ between channels and threads.
 * @param state - the redux state
 * @param target - the channel or thread to read
 */
function readTarget(state: ReadState, target: Target): {lastViewedAt: number | undefined; isUnread: boolean} {
    if (target.kind === 'channel') {
        return {lastViewedAt: state.entities.channels.myMembers[target.channelId]?.last_viewed_at, isUnread: false};
    }
    const thread = state.entities.threads.threads[target.threadId];
    return {
        lastViewedAt: thread?.last_viewed_at,
        isUnread: Boolean(thread?.unread_replies) || Boolean(thread?.unread_mentions),
    };
}

/**
 * Tracks notifications from the moment their post is announced until their channel or thread is read.
 * Mattermost tags each notification with its post id, which is the only link back to the post.
 * @param now - clock for expiring unclaimed posts, injectable for tests
 */
export function createTracker(now: () => number = Date.now) {
    const pending = new Map<string, Pending>();
    const tracked = new Set<Tracked>();

    /**
     * Notes which channel or thread a post's notification belongs to, before the notification exists.
     * The desktop notification hook sees the post; the Notification constructor sees only its id.
     * @param post - the post about to be notified
     * @param isCollapsedThreads - whether a reply is read per thread rather than per channel
     */
    function recordPost(post: PostRef, isCollapsedThreads: boolean) {
        const at = now();
        for (const [id, entry] of pending) {
            if (at - entry.recordedAt > PENDING_TTL_MS) {
                pending.delete(id);
            }
        }
        const target: Target = isCollapsedThreads && post.root_id ? {kind: 'thread', threadId: post.root_id} : {kind: 'channel', channelId: post.channel_id};
        pending.set(post.id, {target, createAt: post.create_at, recordedAt: at});
    }

    /**
     * Starts tracking a notification whose tag names a recorded post, and ignores any other.
     * The baseline read state lets a later change, not a stale value, decide that it was read.
     * @param notification - the instance the page created
     * @param tag - the notification's tag, which Mattermost sets to the post id
     * @param state - the redux state at creation time
     */
    function attach(notification: Notification, tag: string | undefined, state: ReadState) {
        const entry = tag ? pending.get(tag) : undefined;
        if (!tag || !entry) {
            return;
        }
        pending.delete(tag);
        const base = readTarget(state, entry.target);
        const item: Tracked = {notification, target: entry.target, createAt: entry.createAt, baseLastViewedAt: base.lastViewedAt, sawUnread: base.isUnread};
        tracked.add(item);
        notification.addEventListener('close', () => tracked.delete(item));
    }

    /**
     * Closes every tracked notification whose channel or thread has become read since it was shown.
     * Runs on each store change, which is where views from this and other devices land.
     * @param state - the current redux state
     */
    function check(state: ReadState) {
        for (const item of tracked) {
            const {lastViewedAt, isUnread} = readTarget(state, item.target);
            const isViewedSince = lastViewedAt !== undefined && lastViewedAt !== item.baseLastViewedAt && lastViewedAt >= item.createAt;

            // Marking all threads read zeroes the counts without moving last_viewed_at.
            const isCountsCleared = item.target.kind === 'thread' && item.sawUnread && !isUnread;
            if (isViewedSince || isCountsCleared) {
                tracked.delete(item);
                item.notification.close();
            } else if (isUnread) {
                item.sawUnread = true;
            }
        }
    }

    /** Reports how many notifications are open and tracked, so callers can skip work when none are. */
    function size() {
        return tracked.size;
    }

    return {recordPost, attach, check, size};
}

export type Tracker = ReturnType<typeof createTracker>;
