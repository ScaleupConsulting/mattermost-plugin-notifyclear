# Notification Clear (com.scaleupconsulting.notifyclear)

Closes the browser desktop notifications Mattermost web shows once their channel or thread has been read, on this device or any other. Requires Mattermost 12.0+.

- Mattermost web keeps no handle to the notifications it shows (webapp `channels/src/utils/notifications.ts`), so they stay in the browser and the desktop's notification list until dismissed by hand.
- The plugin wraps `window.Notification` and records each instance against the post in its `tag`, which Mattermost sets to the post id. A desktop notification hook supplies that post's channel and thread.
- A notification closes when its channel's `last_viewed_at` moves past the post, or, with collapsed reply threads, when its thread is read. Reads from other devices arrive over the `multiple_channels_viewed` and `thread_read_changed` websocket events, so `ServiceSettings.EnableChannelViewedMessages` must stay on.
- Webapp only. It does nothing in the Mattermost desktop app, which raises notifications through its own bridge, or on mobile.
- Whether a closed notification also leaves the desktop's notification list is up to the browser and the desktop. Only notifications raised while the plugin was loaded can be closed, and a reload forgets them.

## Build and test

- `build/docker-build.sh` (needs only Docker) runs the jest tests and `tsc`, builds the bundle, and writes `dist/com.scaleupconsulting.notifyclear-<version>.tar.gz`. Upload it in System Console > Plugins > Plugin Management.
